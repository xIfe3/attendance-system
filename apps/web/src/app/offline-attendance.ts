import Dexie, { type Table } from "dexie";
import type {
  ApiError,
  RejectReason,
  SyncItem,
  SyncItemResult,
  SyncResponse,
} from "@app/shared";

export interface QueuedAttendance extends SyncItem {
  ownerId: string;
  queuedAt: number;
}

export interface StoredAttendanceAuth {
  key: "current";
  accessToken: string;
  apiBaseUrl: string;
  studentId: string;
}

export type StoredAttendanceOutcome = SyncItemResult & {
  ownerId: string;
  resolvedAt: number;
};

class AttendanceDatabase extends Dexie {
  scans!: Table<QueuedAttendance, string>;
  auth!: Table<StoredAttendanceAuth, string>;
  outcomes!: Table<StoredAttendanceOutcome, string>;

  constructor() {
    super("gou-attendance");
    this.version(1).stores({
      scans: "clientId, sessionId, ownerId, queuedAt",
      auth: "key",
      outcomes: "clientId, ownerId, resolvedAt",
    });
  }
}

export const attendanceDb = new AttendanceDatabase();

export class AttendanceSyncError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "AttendanceSyncError";
  }
}

const rejectReasons: RejectReason[] = [
  "INVALID_TOKEN",
  "TOKEN_EXPIRED",
  "SESSION_NOT_FOUND",
  "SESSION_NOT_OPEN",
  "NOT_ENROLLED",
  "DEVICE_NOT_APPROVED",
  "DEVICE_MISMATCH",
];

function isSyncItemResult(value: unknown): value is SyncItemResult {
  if (!value || typeof value !== "object" || !("clientId" in value) || !("status" in value)) {
    return false;
  }
  const result = value as { clientId: unknown; status: unknown; duplicate?: unknown; reason?: unknown };
  if (typeof result.clientId !== "string") {
    return false;
  }
  if (result.status === "accepted") {
    return typeof result.duplicate === "boolean";
  }
  return (
    result.status === "rejected" &&
    typeof result.reason === "string" &&
    rejectReasons.includes(result.reason as RejectReason)
  );
}

export async function syncQueuedAttendance(
  accessToken: string,
  apiBaseUrl: string,
  studentId: string,
): Promise<SyncItemResult[]> {
  const allResults: SyncItemResult[] = [];

  while (true) {
    const queued = (await attendanceDb.scans
      .where("ownerId")
      .equals(studentId)
      .sortBy("queuedAt")).slice(0, 50);
    if (queued.length === 0) {
      return allResults;
    }

    const response = await fetch(`${apiBaseUrl}/attendance/sync`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        items: queued.map(({ clientId, sessionId, token, deviceId }) => ({
          clientId,
          sessionId,
          token,
          deviceId,
        })),
      }),
    });
    if (!response.ok) {
      const payload = (await response.json()) as ApiError;
      throw new AttendanceSyncError(
        payload.error?.message ?? "Attendance sync failed.",
        response.status,
      );
    }

    const payload = (await response.json()) as SyncResponse;
    if (
      !payload ||
      !Array.isArray(payload.results) ||
      !payload.results.every(isSyncItemResult)
    ) {
      throw new AttendanceSyncError("The server returned an invalid sync response.");
    }

    const sentIds = new Set(queued.map((item) => item.clientId));
    const receivedIds = new Set<string>();
    const resolvedAt = Date.now();
    await attendanceDb.transaction(
      "rw",
      attendanceDb.scans,
      attendanceDb.outcomes,
      async () => {
        for (const result of payload.results) {
          if (!sentIds.has(result.clientId) || receivedIds.has(result.clientId)) {
            continue;
          }
          receivedIds.add(result.clientId);
          await attendanceDb.scans.delete(result.clientId);
          await attendanceDb.outcomes.put({ ...result, ownerId: studentId, resolvedAt });
          allResults.push(result);
        }

        const oldOutcomeIds = await attendanceDb.outcomes
          .orderBy("resolvedAt")
          .reverse()
          .offset(20)
          .primaryKeys();
        await attendanceDb.outcomes.bulkDelete(oldOutcomeIds);
      },
    );

    if (receivedIds.size !== queued.length) {
      throw new AttendanceSyncError(
        "The server did not return a result for every queued scan.",
      );
    }
  }
}

export async function getAttendanceQueueState(studentId: string): Promise<{
  pendingCount: number;
  recentOutcomes: StoredAttendanceOutcome[];
}> {
  const [pendingCount, outcomes] = await Promise.all([
    attendanceDb.scans.where("ownerId").equals(studentId).count(),
    attendanceDb.outcomes.where("ownerId").equals(studentId).sortBy("resolvedAt"),
  ]);
  return {
    pendingCount,
    recentOutcomes: outcomes.reverse().slice(0, 6),
  };
}

export async function registerBackgroundAttendanceSync(): Promise<boolean> {
  if (!("serviceWorker" in navigator)) {
    return false;
  }

  const registration = await navigator.serviceWorker.ready;
  const syncRegistration = registration as ServiceWorkerRegistration & {
    sync?: { register: (tag: string) => Promise<void> };
  };
  if (!syncRegistration.sync) {
    return false;
  }

  await syncRegistration.sync.register("attendance-sync");
  return true;
}
