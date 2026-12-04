"use client";

import { ArrowClockwise, CalendarBlank } from "@phosphor-icons/react";
import type { MyAttendanceResponse } from "@app/shared";
import { useEffect, useState } from "react";
import { getAccessToken } from "./providers";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000/api/v1";

interface StudentAttendanceSummaryProps {
  studentId: string;
}

function isAttendanceResponse(value: unknown): value is MyAttendanceResponse {
  if (!value || typeof value !== "object") {
    return false;
  }
  const response = value as Partial<MyAttendanceResponse>;
  return Array.isArray(response.courses) && Array.isArray(response.history);
}

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Attendance information is temporarily unavailable.";
}

export function StudentAttendanceSummary({
  studentId,
}: StudentAttendanceSummaryProps) {
  const [reloadKey, setReloadKey] = useState(0);
  const [requestState, setRequestState] = useState<{
    requestKey: string;
    status: "loading" | "ready" | "error";
    attendance: MyAttendanceResponse | null;
    error: string;
  }>({
    requestKey: "",
    status: "loading",
    attendance: null,
    error: "",
  });
  const requestKey = `${studentId}:${reloadKey}`;
  const loading =
    requestState.requestKey !== requestKey ||
    requestState.status === "loading";
  const error =
    requestState.requestKey === requestKey &&
    requestState.status === "error"
      ? requestState.error
      : "";
  const attendance =
    requestState.requestKey === requestKey ? requestState.attendance : null;

  useEffect(() => {
    let active = true;
    const token = getAccessToken();

    if (!token) {
      void Promise.resolve().then(() => {
        if (active) {
          setRequestState({
            requestKey,
            status: "error",
            attendance: null,
            error: "Your sign-in has expired. Sign in again to view attendance.",
          });
        }
      });
      return () => {
        active = false;
      };
    }

    void fetch(`${API_BASE_URL}/attendance/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (response) => {
        if (!response.ok) {
          const payload = (await response.json()) as {
            error?: { message?: string };
          };
          throw new Error(
            payload.error?.message ??
              "Attendance information is temporarily unavailable.",
          );
        }
        const payload: unknown = await response.json();
        if (!isAttendanceResponse(payload)) {
          throw new Error(
            "The server returned invalid attendance information.",
          );
        }
        if (active) {
          setRequestState({
            requestKey,
            status: "ready",
            attendance: payload,
            error: "",
          });
        }
      })
      .catch((requestError: unknown) => {
        if (active) {
          setRequestState({
            requestKey,
            status: "error",
            attendance: null,
            error: errorMessage(requestError),
          });
        }
      });

    return () => {
      active = false;
    };
  }, [requestKey, studentId]);

  return (
    <section
      className="content-section student-attendance-summary"
      id="attendance-history"
    >
      <div className="section-heading">
        <div>
          <h2>Attendance summary</h2>
          <p>Attendance is calculated from completed class sessions</p>
        </div>
        <button
          className="checkin-button-secondary"
          disabled={loading}
          onClick={() => setReloadKey((current) => current + 1)}
          type="button"
        >
          <ArrowClockwise className={loading ? "spin" : ""} size={16} />
          Refresh
        </button>
      </div>

      {loading ? (
        <div className="course-list" aria-label="Loading attendance summary">
          <div className="course-skeleton" />
          <div className="course-skeleton" />
        </div>
      ) : error ? (
        <div className="inline-message error-message" role="alert">
          <span>{error}</span>
          <button
            className="text-button"
            onClick={() => setReloadKey((current) => current + 1)}
            type="button"
          >
            Try again
          </button>
        </div>
      ) : attendance?.courses.length ? (
        <div className="student-attendance-grid">
          <div className="attendance-course-list">
            {attendance.courses.map((course) => (
              <article className="attendance-course-row" key={course.courseId}>
                <div>
                  <strong>{course.courseCode}</strong>
                  <span>
                    {course.attended} of {course.totalSessions} completed
                    sessions
                  </span>
                </div>
                <strong className="attendance-percentage">
                  {course.percentage}%
                </strong>
                <div
                  aria-label={`${course.courseCode} attendance ${course.percentage}%`}
                  aria-valuemax={100}
                  aria-valuemin={0}
                  aria-valuenow={course.percentage}
                  className="attendance-progress"
                  role="progressbar"
                >
                  <span style={{ width: `${course.percentage}%` }} />
                </div>
              </article>
            ))}
          </div>

          <div className="attendance-history">
            <h3>Recent check-ins</h3>
            {attendance.history.length === 0 ? (
              <div className="attendance-history-empty">
                <CalendarBlank size={18} />
                No attendance has been recorded yet.
              </div>
            ) : (
              <ul>
                {attendance.history.slice(0, 6).map((entry) => (
                  <li key={`${entry.sessionId}-${entry.courseCode}`}>
                    <span>
                      <strong>{entry.courseCode}</strong>
                      <small>
                        {entry.method === "manual"
                          ? "Manual mark"
                          : "QR check-in"}
                      </small>
                    </span>
                    <time dateTime={entry.scannedAt}>
                      {new Date(entry.scannedAt).toLocaleDateString([], {
                        month: "short",
                        day: "numeric",
                      })}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : (
        <div className="empty-state compact">
          <div className="empty-icon">
            <CalendarBlank size={24} />
          </div>
          <h3>No course attendance yet</h3>
          <p>
            Your course attendance will appear after a class session is
            completed.
          </p>
        </div>
      )}
    </section>
  );
}
