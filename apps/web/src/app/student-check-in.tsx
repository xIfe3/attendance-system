"use client";

import {
  ArrowClockwise,
  Camera,
  CheckCircle,
  CloudArrowDown,
  CloudArrowUp,
  WarningCircle,
} from "@phosphor-icons/react";
import {
  parseToken,
  type AttendanceSessionCourse,
  type Device,
  type RejectReason,
} from "@app/shared";
import type { Html5Qrcode } from "html5-qrcode";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  AttendanceSyncError,
  attendanceDb,
  getAttendanceQueueState,
  registerBackgroundAttendanceSync,
  syncQueuedAttendance,
  type StoredAttendanceOutcome,
} from "./offline-attendance";
import { getAccessToken } from "./providers";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000/api/v1";
const SCANNER_ELEMENT_ID = "student-attendance-qr-reader";

interface StudentCheckInProps {
  studentId: string;
}

interface CachedDevice {
  id: string;
  approved: boolean;
}

interface ScanConfirmation {
  clientId: string;
  sessionId: string;
  status: "saved" | "synced" | "duplicate" | "rejected";
  courseLookup: "waiting" | "loading" | "ready" | "unavailable";
  course?: AttendanceSessionCourse;
  courseError?: string;
  resultMessage?: string;
}

const rejectionMessages: Record<RejectReason, string> = {
  INVALID_TOKEN: "This QR code could not be verified.",
  TOKEN_EXPIRED: "This QR code is outside the session time window.",
  SESSION_NOT_FOUND: "The class session for this QR code could not be found.",
  SESSION_NOT_OPEN: "This class session is not open.",
  NOT_ENROLLED: "You are not enrolled in this course.",
  DEVICE_NOT_APPROVED: "This device needs lecturer approval before check-in.",
  DEVICE_MISMATCH: "This check-in belongs to a different registered device.",
};

function messageFrom(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

async function responseError(
  response: Response,
  fallback: string,
): Promise<string> {
  const payload = (await response.json()) as {
    error?: { message?: string };
  };
  return payload.error?.message ?? fallback;
}

function isDevice(value: unknown): value is Device {
  if (!value || typeof value !== "object") {
    return false;
  }
  const device = value as Partial<Device>;
  return (
    typeof device.id === "string" &&
    typeof device.approved === "boolean" &&
    typeof device.fingerprint === "string"
  );
}

function isAttendanceSessionCourse(
  value: unknown,
): value is AttendanceSessionCourse {
  if (!value || typeof value !== "object") {
    return false;
  }
  const course = value as Partial<AttendanceSessionCourse>;
  return (
    typeof course.sessionId === "string" &&
    typeof course.courseCode === "string" &&
    typeof course.courseTitle === "string"
  );
}

function outcomeText(outcome: StoredAttendanceOutcome): string {
  if (outcome.status === "accepted") {
    return outcome.duplicate
      ? "Attendance was already recorded for this class."
      : "Attendance synced successfully.";
  }
  return rejectionMessages[outcome.reason];
}

function subscribeToNetwork(onChange: () => void): () => void {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

function getNetworkSnapshot(): boolean {
  return navigator.onLine;
}

function getServerNetworkSnapshot(): boolean {
  return true;
}

export function StudentCheckIn({ studentId }: StudentCheckInProps) {
  const [deviceId, setDeviceId] = useState("");
  const [deviceApproved, setDeviceApproved] = useState(false);
  const [deviceMessage, setDeviceMessage] = useState("Preparing this device…");
  const [deviceError, setDeviceError] = useState("");
  const isOnline = useSyncExternalStore(
    subscribeToNetwork,
    getNetworkSnapshot,
    getServerNetworkSnapshot,
  );
  const [isScanning, setIsScanning] = useState(false);
  const [isCameraStarting, setIsCameraStarting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [recentOutcomes, setRecentOutcomes] = useState<
    StoredAttendanceOutcome[]
  >([]);
  const [scanConfirmation, setScanConfirmation] =
    useState<ScanConfirmation | null>(null);
  const [scanMessage, setScanMessage] = useState("");
  const [syncError, setSyncError] = useState("");
  const [backgroundSyncAvailable, setBackgroundSyncAvailable] = useState<
    boolean | null
  >(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const scanningRef = useRef(false);
  const scanProcessingRef = useRef(false);
  const cameraStartingRef = useRef(false);
  const componentMountedRef = useRef(false);
  const syncingRef = useRef(false);

  const refreshQueueState = useCallback(async () => {
    const state = await getAttendanceQueueState(studentId);
    setPendingCount(state.pendingCount);
    setRecentOutcomes(state.recentOutcomes);
  }, [studentId]);

  const syncNow = useCallback(async () => {
    if (syncingRef.current || !navigator.onLine) {
      return;
    }

    const accessToken = getAccessToken();
    if (!accessToken) {
      setSyncError(
        "Your sign-in has expired. Sign in again to sync queued check-ins.",
      );
      return;
    }

    syncingRef.current = true;
    setIsSyncing(true);
    setSyncError("");
    try {
      const results = await syncQueuedAttendance(
        accessToken,
        API_BASE_URL,
        studentId,
      );
      for (const result of results) {
        setScanConfirmation((current) => {
          if (!current || current.clientId !== result.clientId) {
            return current;
          }
          if (result.status === "rejected") {
            return {
              ...current,
              status: "rejected",
              resultMessage: rejectionMessages[result.reason],
            };
          }
          return {
            ...current,
            status: result.duplicate ? "duplicate" : "synced",
            resultMessage: result.duplicate
              ? "Attendance was already recorded for this class."
              : "Attendance recorded.",
          };
        });
      }
      await refreshQueueState();
    } catch (error) {
      setSyncError(
        error instanceof AttendanceSyncError && error.status === 401
          ? "Your sign-in has expired. Sign in again to sync queued check-ins."
          : messageFrom(
              error,
              "Attendance is still queued and will retry when connected.",
            ),
      );
      await refreshQueueState();
    } finally {
      syncingRef.current = false;
      setIsSyncing(false);
    }
  }, [refreshQueueState, studentId]);

  const loadSessionCourse = useCallback(
    async (sessionId: string, clientId: string) => {
      setScanConfirmation((current) =>
        current?.clientId === clientId
          ? { ...current, courseLookup: "loading", courseError: undefined }
          : current,
      );
      try {
        const accessToken = getAccessToken();
        if (!accessToken) {
          throw new Error(
            "Your sign-in has expired. Sign in again to view course details.",
          );
        }
        const response = await fetch(
          `${API_BASE_URL}/attendance/sessions/${sessionId}/course`,
          { headers: { Authorization: `Bearer ${accessToken}` } },
        );
        if (!response.ok) {
          throw new Error(
            await responseError(response, "Course details are unavailable."),
          );
        }
        const payload: unknown = await response.json();
        if (!isAttendanceSessionCourse(payload)) {
          throw new Error("The server returned invalid course details.");
        }
        setScanConfirmation((current) =>
          current?.clientId === clientId
            ? {
                ...current,
                courseLookup: "ready",
                course: payload,
                courseError: undefined,
              }
            : current,
        );
      } catch (error) {
        setScanConfirmation((current) =>
          current?.clientId === clientId
            ? {
                ...current,
                courseLookup: navigator.onLine ? "unavailable" : "waiting",
                courseError: navigator.onLine
                  ? messageFrom(error, "Course details are unavailable.")
                  : "Course details will load when you reconnect.",
              }
            : current,
        );
      }
    },
    [],
  );

  const courseLookupPending = scanConfirmation?.courseLookup === "waiting";
  const courseLookupClientId = scanConfirmation?.clientId;
  const courseLookupSessionId = scanConfirmation?.sessionId;

  useEffect(() => {
    if (
      !isOnline ||
      !courseLookupPending ||
      !courseLookupClientId ||
      !courseLookupSessionId
    ) {
      return;
    }
    void loadSessionCourse(courseLookupSessionId, courseLookupClientId);
  }, [
    isOnline,
    courseLookupClientId,
    courseLookupPending,
    courseLookupSessionId,
    loadSessionCourse,
  ]);

  const registerDevice = useCallback(async () => {
    const accessToken = getAccessToken();
    if (!accessToken) {
      setDeviceError(
        "Your sign-in has expired. Sign in again to register this device.",
      );
      return;
    }

    const deviceStorageKey = `gou-attendance-device:${studentId}`;
    try {
      await attendanceDb.auth.put({
        key: "current",
        accessToken,
        apiBaseUrl: API_BASE_URL,
        studentId,
      });

      const storedDevice = localStorage.getItem(deviceStorageKey);
      if (storedDevice) {
        const cached = JSON.parse(storedDevice) as CachedDevice;
        if (
          typeof cached.id === "string" &&
          typeof cached.approved === "boolean"
        ) {
          setDeviceId(cached.id);
          setDeviceApproved(cached.approved);
        }
      }

      if (!navigator.onLine) {
        setDeviceMessage(
          storedDevice
            ? "Using this device’s saved registration. Check-ins will sync when connected."
            : "Connect once to register this device before scanning offline.",
        );
        return;
      }

      const fingerprintKey = `gou-attendance-fingerprint:${studentId}`;
      const fingerprint =
        localStorage.getItem(fingerprintKey) ?? globalThis.crypto.randomUUID();
      localStorage.setItem(fingerprintKey, fingerprint);

      const response = await fetch(`${API_BASE_URL}/devices/register`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ fingerprint }),
      });
      if (!response.ok) {
        throw new Error(
          await responseError(response, "Unable to register this device."),
        );
      }
      const payload: unknown = await response.json();
      if (!isDevice(payload)) {
        throw new Error("The server returned an invalid device registration.");
      }

      localStorage.setItem(
        deviceStorageKey,
        JSON.stringify({ id: payload.id, approved: payload.approved }),
      );
      setDeviceId(payload.id);
      setDeviceApproved(payload.approved);
      setDeviceMessage(
        payload.approved
          ? "This device is approved for attendance check-in."
          : "This device is waiting for lecturer approval.",
      );
      setDeviceError("");
    } catch (error) {
      setDeviceError(messageFrom(error, "Unable to prepare this device."));
    }
  }, [studentId]);

  useEffect(() => {
    const initialize = window.setTimeout(() => {
      void registerDevice();
      void refreshQueueState().catch((error: unknown) => {
        setSyncError(messageFrom(error, "Unable to load saved check-ins."));
      });
      if (navigator.onLine) {
        void syncNow();
      }
    }, 0);
    return () => window.clearTimeout(initialize);
  }, [refreshQueueState, registerDevice, syncNow]);

  useEffect(() => {
    const handleOnline = () => {
      void registerDevice();
      void syncNow();
    };
    const handleWorkerMessage = (event: MessageEvent<{ type?: string }>) => {
      if (event.data?.type === "attendance-sync-complete") {
        void refreshQueueState();
      } else if (event.data?.type === "attendance-sync-auth-expired") {
        setSyncError(
          "Your sign-in has expired. Sign in again to sync queued check-ins.",
        );
      }
    };

    window.addEventListener("online", handleOnline);
    navigator.serviceWorker?.addEventListener("message", handleWorkerMessage);
    return () => {
      window.removeEventListener("online", handleOnline);
      navigator.serviceWorker?.removeEventListener(
        "message",
        handleWorkerMessage,
      );
    };
  }, [refreshQueueState, registerDevice, syncNow]);

  useEffect(() => {
    componentMountedRef.current = true;
    return () => {
      componentMountedRef.current = false;
      const scanner = scannerRef.current;
      if (scanner?.isScanning) {
        void scanner
          .stop()
          .then(() => scanner.clear())
          .catch((error: unknown) => {
            console.error(
              "Could not stop the attendance scanner cleanly.",
              error,
            );
          });
      }
    };
  }, []);

  const stopCamera = useCallback(async (): Promise<boolean> => {
    const scanner = scannerRef.current;
    if (!scanner) {
      setIsScanning(false);
      scanningRef.current = false;
      return true;
    }
    try {
      if (scanner.isScanning) {
        await scanner.stop();
      }
    } catch (error) {
      setDeviceError(messageFrom(error, "Unable to stop the camera."));
      return false;
    }
    scanningRef.current = false;
    setIsScanning(false);
    try {
      await scanner.clear();
    } catch (error) {
      setDeviceError(messageFrom(error, "Unable to release the camera."));
    } finally {
      scannerRef.current = null;
    }
    return true;
  }, []);

  const handleDecodedToken = useCallback(
    async (rawToken: string) => {
      if (scanProcessingRef.current) {
        return;
      }
      const parsed = parseToken(rawToken);
      if (!parsed) {
        setScanMessage("That QR code is not an attendance token.");
        return;
      }

      scanProcessingRef.current = true;
      setScanMessage("");
      try {
        if (!(await stopCamera())) {
          return;
        }
        if (!getAccessToken() || !deviceId || !deviceApproved) {
          setDeviceError(
            "This device must be registered and approved before scanning.",
          );
          return;
        }

        const existing = await attendanceDb.scans
          .where("ownerId")
          .equals(studentId)
          .filter((item) => item.sessionId === parsed.sessionId)
          .first();
        if (existing) {
          setScanConfirmation({
            clientId: existing.clientId,
            sessionId: existing.sessionId,
            status: "saved",
            courseLookup: "waiting",
          });
          return;
        }

        const clientId = globalThis.crypto.randomUUID();
        await attendanceDb.scans.add({
          clientId,
          sessionId: parsed.sessionId,
          token: rawToken,
          deviceId,
          ownerId: studentId,
          queuedAt: Date.now(),
        });
        setScanConfirmation({
          clientId,
          sessionId: parsed.sessionId,
          status: "saved",
          courseLookup: "waiting",
        });
        setSyncError("");
        await refreshQueueState();

        if (navigator.onLine) {
          await syncNow();
        } else {
          try {
            const supported = await registerBackgroundAttendanceSync();
            setBackgroundSyncAvailable(supported);
          } catch (error) {
            setSyncError(
              `Check-in is safely queued. Background sync could not be scheduled: ${messageFrom(error, "retry from this screen when online")}`,
            );
          }
        }
      } catch (error) {
        setScanMessage(
          messageFrom(error, "Could not save this check-in on the device."),
        );
      } finally {
        scanProcessingRef.current = false;
      }
    },
    [
      deviceApproved,
      deviceId,
      refreshQueueState,
      stopCamera,
      studentId,
      syncNow,
    ],
  );

  async function startCamera() {
    if (scanningRef.current || cameraStartingRef.current) {
      return;
    }
    if (!deviceId || !deviceApproved) {
      setDeviceError("Register and approve this device before scanning.");
      return;
    }

    setDeviceError("");
    setScanMessage("");
    cameraStartingRef.current = true;
    setIsCameraStarting(true);
    let scanner: Html5Qrcode | null = null;
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      if (!componentMountedRef.current) {
        return;
      }
      scanner = new Html5Qrcode(SCANNER_ELEMENT_ID);
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: "environment" },
        {
          fps: 10,
          qrbox: (width, height) => {
            const edge = Math.min(
              Math.floor(width * 0.8),
              Math.floor(height * 0.8),
              300,
            );
            return { width: edge, height: edge };
          },
        },
        (decodedText) => {
          void handleDecodedToken(decodedText);
        },
        () => undefined,
      );
      if (!componentMountedRef.current) {
        if (scanner.isScanning) {
          await scanner.stop();
        }
        await scanner.clear();
        scannerRef.current = null;
        scanningRef.current = false;
        return;
      }
      scanningRef.current = true;
      setIsScanning(true);
    } catch (error) {
      try {
        if (scanner?.isScanning) {
          await scanner.stop();
        }
        await scanner?.clear();
      } catch (cleanupError) {
        console.error(
          "Could not clean up the attendance scanner.",
          cleanupError,
        );
      }
      scannerRef.current = null;
      scanningRef.current = false;
      if (componentMountedRef.current) {
        setIsScanning(false);
        setDeviceError(
          messageFrom(
            error,
            "Camera access failed. Allow camera permission and try again.",
          ),
        );
      }
    } finally {
      cameraStartingRef.current = false;
      if (componentMountedRef.current) {
        setIsCameraStarting(false);
      }
    }
  }

  const connectionLabel = isOnline ? "Online" : "Offline";
  const checkInError = syncError || scanMessage;

  return (
    <div className="student-checkin">
      <div className="checkin-status-row">
        <span className={`connection-pill ${isOnline ? "online" : "offline"}`}>
          {isOnline ? <CloudArrowUp size={16} /> : <CloudArrowDown size={16} />}
          {connectionLabel}
        </span>
        <span className="pending-count">
          {pendingCount} {pendingCount === 1 ? "check-in" : "check-ins"} waiting
          to sync
        </span>
      </div>

      <div
        className={`device-status ${deviceApproved ? "approved" : "pending"}`}
        role={deviceError ? "alert" : "status"}
      >
        {deviceError || !deviceApproved ? (
          <WarningCircle size={18} />
        ) : (
          <CheckCircle size={18} />
        )}
        <span>{deviceError || deviceMessage}</span>
      </div>

      <div className="scanner-panel">
        <div className="scanner-instructions">
          <div className="scanner-icon">
            <Camera size={24} />
          </div>
          <div>
            <h3>Scan your class QR code</h3>
            <p>
              Keep the code in view. Your check-in is saved on this device if
              the connection drops.
            </p>
          </div>
        </div>
        <div
          aria-label="Attendance QR code camera preview"
          className="scanner-camera"
          id={SCANNER_ELEMENT_ID}
        />
        {scanConfirmation && (
          <div
            className={`scan-confirmation ${
              scanConfirmation.status === "rejected" ? "rejected" : "confirmed"
            }`}
            role={scanConfirmation.status === "rejected" ? "alert" : "status"}
            aria-live="polite"
          >
            {scanConfirmation.status === "rejected" ? (
              <WarningCircle size={25} weight="fill" />
            ) : (
              <CheckCircle size={25} weight="fill" />
            )}
            <div>
              <strong>
                {scanConfirmation.status === "rejected"
                  ? "Check-in needs attention"
                  : scanConfirmation.status === "synced" ||
                      scanConfirmation.status === "duplicate"
                    ? "You’re checked in"
                    : "Check-in saved on this phone"}
              </strong>
              {scanConfirmation.course ? (
                <span>
                  {scanConfirmation.course.courseCode} ·{" "}
                  {scanConfirmation.course.courseTitle}
                </span>
              ) : (
                <span>
                  {scanConfirmation.courseError ??
                    (scanConfirmation.courseLookup === "loading"
                      ? "Loading course details…"
                      : "Course details will load when you reconnect.")}
                </span>
              )}
              {scanConfirmation.resultMessage && (
                <span>{scanConfirmation.resultMessage}</span>
              )}
            </div>
          </div>
        )}
        <div className="scanner-actions">
          {isScanning ? (
            <button
              className="checkin-button-secondary"
              onClick={() => void stopCamera()}
              type="button"
            >
              Stop camera
            </button>
          ) : (
            <button
              className="checkin-button-primary"
              disabled={!deviceId || !deviceApproved || isCameraStarting}
              onClick={() => void startCamera()}
              type="button"
            >
              {isCameraStarting ? (
                <ArrowClockwise className="spin" size={18} />
              ) : (
                <Camera size={18} />
              )}
              {isCameraStarting
                ? "Opening camera"
                : scanConfirmation
                  ? "Scan another code"
                  : "Start camera"}
            </button>
          )}
          {isOnline && pendingCount > 0 && (
            <button
              className="checkin-button-secondary"
              disabled={isSyncing}
              onClick={() => void syncNow()}
              type="button"
            >
              <ArrowClockwise className={isSyncing ? "spin" : ""} size={17} />
              {isSyncing ? "Syncing" : "Sync now"}
            </button>
          )}
        </div>
      </div>

      {(scanMessage || syncError || backgroundSyncAvailable === false) && (
        <div
          className={`inline-message ${checkInError ? "error-message" : "success-message"}`}
          role={checkInError ? "alert" : "status"}
        >
          {checkInError ||
            (backgroundSyncAvailable === false
              ? "Check-ins sync automatically while this screen is open when you reconnect."
              : scanMessage)}
        </div>
      )}

      <div className="checkin-history">
        <div className="checkin-history-heading">
          <h3>Recent check-ins</h3>
          {isSyncing && (
            <span>
              <ArrowClockwise className="spin" size={14} /> Syncing
            </span>
          )}
        </div>
        {recentOutcomes.length === 0 ? (
          <p className="checkin-history-empty">
            Your synced check-ins and any issues will appear here.
          </p>
        ) : (
          <ul>
            {recentOutcomes.map((outcome) => (
              <li
                className={
                  outcome.status === "rejected" ? "outcome-rejected" : ""
                }
                key={outcome.clientId}
              >
                {outcome.status === "accepted" ? (
                  <CheckCircle size={18} />
                ) : (
                  <WarningCircle size={18} />
                )}
                <span>{outcomeText(outcome)}</span>
                <time dateTime={new Date(outcome.resolvedAt).toISOString()}>
                  {new Date(outcome.resolvedAt).toLocaleTimeString([], {
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </time>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
