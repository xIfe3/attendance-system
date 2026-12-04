"use client";

import {
  ArrowClockwise,
  CheckCircle,
  Clock,
  DownloadSimple,
  FloppyDisk,
  QrCode,
  Stop,
  Trash,
  Users,
  WarningCircle,
} from "@phosphor-icons/react";
import {
  generateToken,
  type Course,
  type CourseReport,
  type LiveCountEvent,
  type LiveScanEvent,
  type ManualMarkRequest,
  type OpenSessionResponse,
  type SessionRecord,
} from "@app/shared";
import QRCode from "qrcode";
import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { getAccessToken } from "./providers";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000/api/v1";

interface LecturerWorkspaceProps {
  courses: Course[];
}

interface ActiveSession extends OpenSessionResponse {
  course: Course;
  attendeeCount: number;
  flaggedCount: number;
  closed: boolean;
}

interface RecentScan extends LiveScanEvent {
  id: string;
}

type LiveConnection = "connecting" | "live" | "reconnecting" | "closed";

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

function eventPayload<T>(event: Event): T {
  return JSON.parse((event as MessageEvent<string>).data) as T;
}

function isSessionRecords(value: unknown): value is SessionRecord[] {
  return (
    Array.isArray(value) &&
    value.every(
      (record) =>
        record &&
        typeof record.studentId === "string" &&
        typeof record.fullName === "string" &&
        typeof record.matricNo === "string",
    )
  );
}

function isCourseReport(value: unknown): value is CourseReport {
  return (
    !!value &&
    typeof value === "object" &&
    typeof (value as CourseReport).courseId === "string" &&
    Array.isArray((value as CourseReport).rows)
  );
}

const flagLabels = {
  MANY_FROM_ONE_IP: "Many check-ins from one network",
  TIGHT_CLUSTER: "Check-ins clustered in one window",
  LATE_SYNC: "Synced more than 24 hours later",
} as const;

export function LecturerWorkspace({ courses }: LecturerWorkspaceProps) {
  const [activeSession, setActiveSession] = useState<ActiveSession | null>(
    null,
  );
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [openingCourseId, setOpeningCourseId] = useState("");
  const [closingSession, setClosingSession] = useState(false);
  const [pageError, setPageError] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [qrError, setQrError] = useState("");
  const [secondsRemaining, setSecondsRemaining] = useState(10);
  const [connection, setConnection] = useState<LiveConnection>("connecting");
  const [recentScans, setRecentScans] = useState<RecentScan[]>([]);
  const [recordsState, setRecordsState] = useState<{
    sessionId: string;
    status: "loading" | "ready" | "error";
    records: SessionRecord[];
    error: string;
  }>({ sessionId: "", status: "loading", records: [], error: "" });
  const [recordsActionError, setRecordsActionError] = useState("");
  const [manualStudentId, setManualStudentId] = useState("");
  const [changeReason, setChangeReason] = useState("");
  const [manualSaving, setManualSaving] = useState(false);
  const [removingStudentId, setRemovingStudentId] = useState("");
  const [reportCourseId, setReportCourseId] = useState(courses[0]?.id ?? "");
  const [reportThreshold, setReportThreshold] = useState(75);
  const [reportState, setReportState] = useState<{
    requestKey: string;
    status: "loading" | "ready" | "error";
    report: CourseReport | null;
    error: string;
  }>({ requestKey: "", status: "loading", report: null, error: "" });
  const [reportActionError, setReportActionError] = useState("");
  const [reportDownloading, setReportDownloading] = useState(false);
  const [reportReloadKey, setReportReloadKey] = useState(0);
  const qrSessionId = activeSession?.sessionId;
  const qrSecret = activeSession?.secret;
  const qrWindowSeconds = activeSession?.windowSeconds;
  const qrSessionClosed = activeSession?.closed;
  const liveSessionId = activeSession?.sessionId;
  const liveSessionClosed = activeSession?.closed;
  const reportRequestKey = `${reportCourseId}:${reportThreshold}:${reportReloadKey}`;
  const report =
    reportState.requestKey === reportRequestKey ? reportState.report : null;
  const reportLoading =
    Boolean(reportCourseId) &&
    (reportState.requestKey !== reportRequestKey ||
      reportState.status === "loading");
  const reportError =
    reportActionError ||
    (reportState.requestKey === reportRequestKey &&
    reportState.status === "error"
      ? reportState.error
      : "");
  const sessionRecords =
    recordsState.sessionId === liveSessionId ? recordsState.records : [];
  const recordsLoading =
    Boolean(liveSessionId) &&
    (recordsState.sessionId !== liveSessionId ||
      recordsState.status === "loading");
  const recordsError =
    recordsActionError ||
    (liveSessionId &&
    recordsState.sessionId === liveSessionId &&
    recordsState.status === "error"
      ? recordsState.error
      : "");

  const fetchSessionRecords = useCallback(async (sessionId: string) => {
    const accessToken = getAccessToken();
    if (!accessToken) {
      throw new Error("Your sign-in has expired. Please sign in again.");
    }
    const response = await fetch(
      `${API_BASE_URL}/sessions/${sessionId}/records`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );
    if (!response.ok) {
      throw new Error(
        await responseError(response, "Unable to load session records."),
      );
    }
    const payload: unknown = await response.json();
    if (!isSessionRecords(payload)) {
      throw new Error("The server returned invalid session records.");
    }
    return payload;
  }, []);

  const loadSessionRecords = useCallback(
    async (sessionId: string) => {
      try {
        const records = await fetchSessionRecords(sessionId);
        setRecordsState({ sessionId, status: "ready", records, error: "" });
      } catch (error) {
        setRecordsState({
          sessionId,
          status: "error",
          records: [],
          error: messageFrom(error, "Unable to load session records."),
        });
      }
    },
    [fetchSessionRecords],
  );

  useEffect(() => {
    if (!reportCourseId) {
      return;
    }

    let active = true;
    const accessToken = getAccessToken();
    if (!accessToken) {
      void Promise.resolve().then(() => {
        if (active) {
          setReportState({
            requestKey: reportRequestKey,
            status: "error",
            report: null,
            error: "Your sign-in has expired. Please sign in again.",
          });
        }
      });
      return () => {
        active = false;
      };
    }

    void fetch(
      `${API_BASE_URL}/courses/${reportCourseId}/report?threshold=${reportThreshold}`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    )
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(
            await responseError(response, "Unable to load this report."),
          );
        }
        const payload: unknown = await response.json();
        if (!isCourseReport(payload)) {
          throw new Error("The server returned an invalid course report.");
        }
        if (active) {
          setReportState({
            requestKey: reportRequestKey,
            status: "ready",
            report: payload,
            error: "",
          });
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setReportState({
            requestKey: reportRequestKey,
            status: "error",
            report: null,
            error: messageFrom(error, "Unable to load this report."),
          });
        }
      });

    return () => {
      active = false;
    };
  }, [reportCourseId, reportRequestKey, reportThreshold]);

  useEffect(() => {
    if (liveSessionId) {
      void Promise.resolve().then(() => loadSessionRecords(liveSessionId));
    }
  }, [liveSessionId, loadSessionRecords]);

  async function manualMark() {
    if (!activeSession || !manualStudentId || !changeReason.trim()) {
      setRecordsActionError(
        "Choose a student and enter a reason before marking attendance.",
      );
      return;
    }
    const accessToken = getAccessToken();
    if (!accessToken) {
      setRecordsActionError("Your sign-in has expired. Please sign in again.");
      return;
    }

    setManualSaving(true);
    setRecordsActionError("");
    try {
      const request: ManualMarkRequest = {
        studentId: manualStudentId,
        reason: changeReason.trim(),
      };
      const response = await fetch(
        `${API_BASE_URL}/sessions/${activeSession.sessionId}/records`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(request),
        },
      );
      if (!response.ok) {
        throw new Error(
          await responseError(response, "Unable to mark attendance."),
        );
      }
      setManualStudentId("");
      setChangeReason("");
      setReportReloadKey((current) => current + 1);
      await loadSessionRecords(activeSession.sessionId);
    } catch (error) {
      setRecordsActionError(messageFrom(error, "Unable to mark attendance."));
    } finally {
      setManualSaving(false);
    }
  }

  async function removeRecord(record: SessionRecord) {
    if (!activeSession || !changeReason.trim()) {
      setRecordsActionError("Enter a reason before removing an attendance record.");
      return;
    }
    if (
      !window.confirm(
        `Remove attendance for ${record.fullName}? This action is audited.`,
      )
    ) {
      return;
    }
    const accessToken = getAccessToken();
    if (!accessToken) {
      setRecordsActionError("Your sign-in has expired. Please sign in again.");
      return;
    }

    setRemovingStudentId(record.studentId);
    setRecordsActionError("");
    try {
      const query = new URLSearchParams({ reason: changeReason.trim() });
      const response = await fetch(
        `${API_BASE_URL}/sessions/${activeSession.sessionId}/records/${record.studentId}?${query}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${accessToken}` },
        },
      );
      if (!response.ok) {
        throw new Error(
          await responseError(response, "Unable to remove this record."),
        );
      }
      setChangeReason("");
      setReportReloadKey((current) => current + 1);
      await loadSessionRecords(activeSession.sessionId);
    } catch (error) {
      setRecordsActionError(messageFrom(error, "Unable to remove this record."));
    } finally {
      setRemovingStudentId("");
    }
  }

  async function downloadReport() {
    const accessToken = getAccessToken();
    if (!accessToken || !reportCourseId) {
      setReportActionError("Sign in again before downloading the report.");
      return;
    }
    setReportDownloading(true);
    setReportActionError("");
    try {
      const response = await fetch(
        `${API_BASE_URL}/courses/${reportCourseId}/report.csv?threshold=${reportThreshold}`,
        { headers: { Authorization: `Bearer ${accessToken}` } },
      );
      if (!response.ok) {
        throw new Error(
          await responseError(response, "Unable to download this report."),
        );
      }
      const objectUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `attendance-report-${reportCourseId}.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000);
    } catch (error) {
      setReportActionError(messageFrom(error, "Unable to download this report."));
    } finally {
      setReportDownloading(false);
    }
  }

  async function openSession(course: Course) {
    const accessToken = getAccessToken();
    if (!accessToken) {
      setPageError("Your sign-in has expired. Please sign in again.");
      return;
    }

    setPageError("");
    setOpeningCourseId(course.id);
    try {
      const response = await fetch(
        `${API_BASE_URL}/courses/${course.id}/sessions`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ durationMinutes }),
        },
      );
      if (!response.ok) {
        throw new Error(
          await responseError(response, "Unable to open this session."),
        );
      }

      const session = (await response.json()) as OpenSessionResponse;
      setActiveSession({
        ...session,
        course,
        attendeeCount: 0,
        flaggedCount: 0,
        closed: false,
      });
      setReportCourseId(course.id);
      setReportActionError("");
      setQrDataUrl("");
      setRecentScans([]);
      setConnection("connecting");
    } catch (error) {
      setPageError(messageFrom(error, "Unable to open this session."));
    } finally {
      setOpeningCourseId("");
    }
  }

  async function closeSession() {
    if (!activeSession || activeSession.closed) {
      return;
    }
    if (
      !window.confirm(
        `End the ${activeSession.course.code} attendance session?`,
      )
    ) {
      return;
    }

    const accessToken = getAccessToken();
    if (!accessToken) {
      setPageError("Your sign-in has expired. Please sign in again.");
      return;
    }

    setPageError("");
    setClosingSession(true);
    try {
      const response = await fetch(
        `${API_BASE_URL}/sessions/${activeSession.sessionId}/close`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}` },
        },
      );
      if (!response.ok) {
        throw new Error(
          await responseError(response, "Unable to close this session."),
        );
      }
      setActiveSession((current) => current && { ...current, closed: true });
      setConnection("closed");
      setReportReloadKey((current) => current + 1);
    } catch (error) {
      setPageError(messageFrom(error, "Unable to close this session."));
    } finally {
      setClosingSession(false);
    }
  }

  useEffect(() => {
    if (!qrSessionId || !qrSecret || !qrWindowSeconds || qrSessionClosed) {
      return;
    }
    const sessionId = qrSessionId;
    const secret = qrSecret;
    const windowSeconds = qrWindowSeconds;

    let active = true;
    let lastWindow = -1;
    let generating = false;

    async function refreshQr() {
      const nowSeconds = Math.floor(Date.now() / 1000);
      setSecondsRemaining(windowSeconds - (nowSeconds % windowSeconds));
      const currentWindow = Math.floor(nowSeconds / windowSeconds);
      if (currentWindow === lastWindow || generating) {
        return;
      }

      generating = true;
      lastWindow = currentWindow;
      try {
        const token = await generateToken(
          sessionId,
          secret,
          nowSeconds,
          windowSeconds,
        );
        const dataUrl = await QRCode.toDataURL(token, {
          width: 320,
          margin: 2,
          color: { dark: "#113791", light: "#ffffff" },
        });
        if (active) {
          setQrDataUrl(dataUrl);
          setQrError("");
        }
      } catch (error) {
        if (active) {
          setQrError(
            messageFrom(error, "Unable to generate the session QR code."),
          );
        }
      } finally {
        generating = false;
      }
    }

    void refreshQr();
    const timer = window.setInterval(() => {
      void refreshQr();
    }, 250);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [qrSessionId, qrSecret, qrWindowSeconds, qrSessionClosed]);

  useEffect(() => {
    if (!liveSessionId || liveSessionClosed) {
      return;
    }

    const accessToken = getAccessToken();
    if (!accessToken) {
      return;
    }

    const eventSource = new EventSource(
      `${API_BASE_URL}/sessions/${liveSessionId}/live?token=${encodeURIComponent(accessToken)}`,
    );
    eventSource.onopen = () => setConnection("live");
    eventSource.onerror = () => setConnection("reconnecting");

    eventSource.addEventListener("count", (event) => {
      try {
        const count = eventPayload<LiveCountEvent>(event);
        setActiveSession((current) =>
          current
            ? {
                ...current,
                attendeeCount: count.count,
                flaggedCount: count.flagged,
              }
            : current,
        );
      } catch {
        setPageError(
          "The live attendance stream returned an unreadable count.",
        );
      }
    });

    eventSource.addEventListener("scan", (event) => {
      try {
        const scan = eventPayload<LiveScanEvent>(event);
        setRecentScans((current) =>
          [{ ...scan, id: `${scan.studentId}-${scan.at}` }, ...current].slice(
            0,
            6,
          ),
        );
        void loadSessionRecords(liveSessionId);
      } catch {
        setPageError("The live attendance stream returned an unreadable scan.");
      }
    });

    eventSource.addEventListener("closed", () => {
      eventSource.close();
      setConnection("closed");
      setActiveSession((current) => current && { ...current, closed: true });
      setReportReloadKey((current) => current + 1);
    });

    return () => eventSource.close();
  }, [liveSessionId, liveSessionClosed, loadSessionRecords]);

  const availableManualStudents =
    reportCourseId === activeSession?.course.id
      ? (report?.rows.filter(
          (row) =>
            !sessionRecords.some(
              (record) => record.studentId === row.studentId,
            ),
        ) ?? [])
      : [];
  const manualStudentAvailable = availableManualStudents.some(
    (student) => student.studentId === manualStudentId,
  );

  return (
    <>
      <section className="content-section" id="courses">
        <div className="section-heading">
          <div>
            <h2>My courses</h2>
            <p>Open a class to display its rotating attendance code</p>
          </div>
          <label className="duration-select">
            Session length
            <select
              onChange={(event) =>
                setDurationMinutes(Number(event.target.value))
              }
              value={durationMinutes}
            >
              <option value={45}>45 minutes</option>
              <option value={60}>60 minutes</option>
              <option value={90}>90 minutes</option>
            </select>
          </label>
        </div>

        {pageError && (
          <div className="inline-message error-message" role="alert">
            {pageError}
          </div>
        )}

        {courses.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">
              <WarningCircle size={24} />
            </div>
            <h3>No courses assigned</h3>
            <p>Courses assigned to your lecturer account will appear here.</p>
          </div>
        ) : (
          <div className="course-list">
            {courses.map((course) => (
              <article
                className="course-row lecturer-course-row"
                key={course.id}
              >
                <div className="course-code">{course.code.slice(0, 2)}</div>
                <div className="course-details">
                  <strong>{course.code}</strong>
                  <span>{course.title}</span>
                </div>
                <button
                  className="course-action-button"
                  disabled={
                    Boolean(activeSession && !activeSession.closed) ||
                    Boolean(openingCourseId)
                  }
                  onClick={() => void openSession(course)}
                  type="button"
                >
                  {openingCourseId === course.id ? (
                    <>
                      <ArrowClockwise className="spin" size={16} />
                      Opening
                    </>
                  ) : (
                    <>
                      <QrCode size={16} />
                      Open session
                    </>
                  )}
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="content-section" id="sessions">
        <div className="section-heading">
          <div>
            <h2>Class session</h2>
            <p>Live check-ins for the current class</p>
          </div>
          {activeSession && (
            <span className={`live-status ${connection}`}>
              <span aria-hidden="true" />
              {connection === "live"
                ? "Live"
                : connection === "closed"
                  ? "Closed"
                  : connection === "connecting"
                    ? "Connecting"
                    : "Reconnecting"}
            </span>
          )}
        </div>

        {!activeSession ? (
          <div className="empty-state compact">
            <div className="empty-icon">
              <QrCode size={24} />
            </div>
            <h3>No session is open</h3>
            <p>Choose one of your courses above to begin taking attendance.</p>
          </div>
        ) : (
          <div className="active-session">
            <div className="active-session-heading">
              <div>
                <p className="eyebrow">{activeSession.course.code}</p>
                <h3>{activeSession.course.title}</h3>
                <p>
                  Closes at{" "}
                  {new Date(activeSession.closesAt).toLocaleTimeString([], {
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </p>
              </div>
              {!activeSession.closed && (
                <button
                  className="session-end-button"
                  disabled={closingSession}
                  onClick={() => void closeSession()}
                  type="button"
                >
                  {closingSession ? (
                    <ArrowClockwise className="spin" size={16} />
                  ) : (
                    <Stop size={16} weight="fill" />
                  )}
                  {closingSession ? "Ending session" : "End session"}
                </button>
              )}
            </div>

            {activeSession.closed ? (
              <div className="session-closed-message" role="status">
                <CheckCircle size={20} />
                This session is closed. Its final attendance count is{" "}
                {activeSession.attendeeCount}.
              </div>
            ) : (
              <div className="session-live-grid">
                <div className="session-qr-card">
                  {qrDataUrl ? (
                    <Image
                      alt={`Rotating attendance QR code for ${activeSession.course.code}`}
                      className="session-qr-image"
                      height={320}
                      src={qrDataUrl}
                      unoptimized
                      width={320}
                    />
                  ) : (
                    <div
                      className="session-qr-placeholder"
                      aria-label="Generating attendance QR code"
                    >
                      <ArrowClockwise className="spin" size={28} />
                    </div>
                  )}
                  {qrError && (
                    <p className="inline-message error-message">{qrError}</p>
                  )}
                  <p className="qr-refresh-label">
                    <Clock size={15} />
                    New code in {secondsRemaining}s
                  </p>
                </div>

                <div className="session-live-details">
                  <div className="session-metrics">
                    <article>
                      <Users size={20} />
                      <strong>{activeSession.attendeeCount}</strong>
                      <span>checked in</span>
                    </article>
                    <article
                      className={
                        activeSession.flaggedCount ? "metric-flagged" : ""
                      }
                    >
                      <WarningCircle size={20} />
                      <strong>{activeSession.flaggedCount}</strong>
                      <span>flagged</span>
                    </article>
                  </div>
                  <div className="session-scan-feed">
                    <h4>Recent check-ins</h4>
                    {recentScans.length === 0 ? (
                      <p className="scan-feed-empty">
                        Scanned students will appear here as they sync.
                      </p>
                    ) : (
                      <ul>
                        {recentScans.map((scan) => (
                          <li key={scan.id}>
                            <span className="scan-feed-check">
                              <CheckCircle size={17} />
                            </span>
                            <span className="scan-feed-name">
                              <strong>{scan.fullName}</strong>
                              <small>{scan.matricNo}</small>
                            </span>
                            <time dateTime={scan.at}>
                              {new Date(scan.at).toLocaleTimeString([], {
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
              </div>
            )}
          </div>
        )}
      </section>

      {activeSession && (
        <section className="content-section" id="session-records">
          <div className="section-heading">
            <div>
              <h2>Attendance records</h2>
              <p>Review check-ins and make audited corrections</p>
            </div>
            <button
              className="checkin-button-secondary"
              disabled={recordsLoading}
              onClick={() => {
                setRecordsActionError("");
                setRecordsState((current) => ({
                  ...current,
                  sessionId: activeSession.sessionId,
                  status: "loading",
                  error: "",
                }));
                void loadSessionRecords(activeSession.sessionId);
              }}
              type="button"
            >
              <ArrowClockwise
                className={recordsLoading ? "spin" : ""}
                size={16}
              />
              Refresh
            </button>
          </div>

          {recordsError && (
            <div className="inline-message error-message" role="alert">
              {recordsError}
            </div>
          )}

          <div className="session-change-form">
            <label>
              Enrolled student
              <select
                onChange={(event) => setManualStudentId(event.target.value)}
                value={manualStudentId}
              >
                <option value="">
                  {reportLoading
                    ? "Loading student roster"
                    : reportError
                      ? "Roster unavailable"
                      : availableManualStudents.length
                        ? "Select a student"
                        : "No unmarked students available"}
                </option>
                {availableManualStudents.map((student) => (
                  <option key={student.studentId} value={student.studentId}>
                    {student.fullName} · {student.matricNo}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Reason for manual marks or removals
              <input
                maxLength={500}
                onChange={(event) => setChangeReason(event.target.value)}
                placeholder="For example, verified attendance at the classroom door"
                value={changeReason}
              />
            </label>
            <button
              className="course-action-button"
              disabled={
                !manualStudentAvailable || !changeReason.trim() || manualSaving
              }
              onClick={() => void manualMark()}
              type="button"
            >
              {manualSaving ? (
                <ArrowClockwise className="spin" size={16} />
              ) : (
                <FloppyDisk size={16} />
              )}
              {manualSaving ? "Saving mark" : "Mark present"}
            </button>
          </div>

          {recordsLoading ? (
            <div
              className="course-list"
              aria-label="Loading attendance records"
            >
              <div className="course-skeleton" />
              <div className="course-skeleton" />
            </div>
          ) : sessionRecords.length === 0 ? (
            <div className="empty-state compact">
              <div className="empty-icon">
                <Users size={24} />
              </div>
              <h3>No attendance records yet</h3>
              <p>QR check-ins and manual marks will appear here.</p>
            </div>
          ) : (
            <div className="report-table-scroll">
              <table className="report-table">
                <thead>
                  <tr>
                    <th scope="col">Student</th>
                    <th scope="col">Method</th>
                    <th scope="col">Flag</th>
                    <th scope="col">Checked in</th>
                    <th scope="col">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {sessionRecords.map((record) => (
                    <tr key={record.studentId}>
                      <td>
                        <strong>{record.fullName}</strong>
                        <small>{record.matricNo}</small>
                      </td>
                      <td>{record.method === "manual" ? "Manual" : "QR"}</td>
                      <td>
                        {record.flagged && record.flagReason ? (
                          <span className="flag-reason">
                            {flagLabels[record.flagReason]}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        {new Date(record.scannedAt).toLocaleString([], {
                          month: "short",
                          day: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        })}
                      </td>
                      <td>
                        <button
                          aria-label={`Remove attendance for ${record.fullName}`}
                          className="record-remove-button"
                          disabled={
                            !changeReason.trim() || Boolean(removingStudentId)
                          }
                          onClick={() => void removeRecord(record)}
                          type="button"
                        >
                          {removingStudentId === record.studentId ? (
                            <ArrowClockwise className="spin" size={15} />
                          ) : (
                            <Trash size={15} />
                          )}
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <section className="content-section" id="reports">
        <div className="section-heading">
          <div>
            <h2>Course attendance report</h2>
            <p>
              Completed sessions, attendance percentages, and students below
              threshold
            </p>
          </div>
          <button
            className="checkin-button-secondary"
            disabled={reportDownloading || !reportCourseId}
            onClick={() => void downloadReport()}
            type="button"
          >
            {reportDownloading ? (
              <ArrowClockwise className="spin" size={16} />
            ) : (
              <DownloadSimple size={16} />
            )}
            {reportDownloading ? "Preparing CSV" : "Download CSV"}
          </button>
        </div>

        <div className="report-controls">
          <label>
            Course
            <select
              onChange={(event) => {
                setReportActionError("");
                setReportCourseId(event.target.value);
              }}
              value={reportCourseId}
            >
              {courses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.code} · {course.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            At-risk threshold
            <span className="threshold-input">
              <input
                max={100}
                min={0}
                onChange={(event) => {
                  setReportActionError("");
                  setReportThreshold(Number(event.target.value));
                }}
                type="number"
                value={reportThreshold}
              />
              <span>%</span>
            </span>
          </label>
        </div>

        {reportError && (
          <div className="inline-message error-message" role="alert">
            <span>{reportError}</span>
            <button
              className="text-button"
              onClick={() => {
                setReportActionError("");
                setReportReloadKey((current) => current + 1);
              }}
              type="button"
            >
              Try again
            </button>
          </div>
        )}

        {reportLoading ? (
          <div className="course-list" aria-label="Loading attendance report">
            <div className="course-skeleton" />
            <div className="course-skeleton" />
          </div>
        ) : report && report.rows.length ? (
          <>
            <div className="report-summary">
              <span>{report.totalSessions} completed sessions</span>
              <span>
                {report.rows.filter((row) => row.atRisk).length} students below{" "}
                {report.threshold}% attendance
              </span>
            </div>
            {report.totalSessions === 0 && (
              <p className="report-note">
                At-risk status starts after the first session closes.
              </p>
            )}
            <div className="report-table-scroll">
              <table className="report-table">
                <thead>
                  <tr>
                    <th scope="col">Student</th>
                    <th scope="col">Attendance</th>
                    <th scope="col">Rate</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {report.rows.map((row) => (
                    <tr
                      className={row.atRisk ? "at-risk-row" : ""}
                      key={row.studentId}
                    >
                      <td>
                        <strong>{row.fullName}</strong>
                        <small>{row.matricNo}</small>
                      </td>
                      <td>
                        {row.attended} of {row.totalSessions}
                      </td>
                      <td>{row.percentage}%</td>
                      <td>
                        <span
                          className={
                            row.atRisk
                              ? "report-status at-risk"
                              : "report-status"
                          }
                        >
                          {row.atRisk ? "At risk" : "On track"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : !reportError ? (
          <div className="empty-state compact">
            <div className="empty-icon">
              <Users size={24} />
            </div>
            <h3>No students enrolled</h3>
            <p>Import the course roster to build an attendance report.</p>
          </div>
        ) : null}
      </section>
    </>
  );
}
