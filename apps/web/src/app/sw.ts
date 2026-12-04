/// <reference lib="esnext" />
/// <reference lib="webworker" />

import { defaultCache } from "@serwist/turbopack/worker";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import { Serwist } from "serwist";
import {
  AttendanceSyncError,
  attendanceDb,
  syncQueuedAttendance,
} from "./offline-attendance";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: defaultCache,
  fallbacks: {
    entries: [
      {
        url: "/offline",
        matcher({ request }) {
          return request.destination === "document";
        },
      },
    ],
  },
});

serwist.addEventListeners();

interface AttendanceSyncEvent extends ExtendableEvent {
  tag: string;
}

const worker = self as ServiceWorkerGlobalScope & {
  addEventListener(
    type: "sync",
    listener: (event: AttendanceSyncEvent) => void,
  ): void;
};

worker.addEventListener("sync", (event) => {
  if (event.tag !== "attendance-sync") {
    return;
  }
  event.waitUntil(syncAttendanceInBackground());
});

async function syncAttendanceInBackground(): Promise<void> {
  const auth = await attendanceDb.auth.get("current");
  if (!auth) {
    return;
  }

  try {
    await syncQueuedAttendance(auth.accessToken, auth.apiBaseUrl, auth.studentId);
  } catch (error) {
    if (error instanceof AttendanceSyncError && error.status === 401) {
      await attendanceDb.auth.delete("current");
      await notifyAttendanceClients("attendance-sync-auth-expired");
      return;
    }
    throw error;
  }

  await notifyAttendanceClients("attendance-sync-complete");
}

async function notifyAttendanceClients(type: string): Promise<void> {
  const clients = await worker.clients.matchAll({ type: "window" });
  clients.forEach((client) => {
    client.postMessage({ type });
  });
}
