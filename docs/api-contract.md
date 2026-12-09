# API Contract

Base URL: `/api/v1`. JSON everywhere except the CSV endpoints and the SSE stream.
Types live in `packages/shared/src/types.ts` and are the source of truth. This file is the index and the rules.

## Conventions

- **Auth:** `Authorization: Bearer <accessToken>` on everything except the public auth endpoints.
- **Roles:** `student`, `lecturer`, `admin`. Wrong role returns 403.
- **IDs:** UUIDs. **Timestamps:** ISO 8601 UTC strings.
- **Error shape (all non-2xx):**
  ```json
  {
    "error": {
      "code": "SESSION_CLOSED",
      "message": "Human readable",
      "details": {}
    }
  }
  ```
- **Defaults assumed (change with one migration if wrong):**
  - Students log in with matric number, staff with email.
  - One lecturer per course (`courses.lecturer_id`).
  - A student's first registered device is auto-approved. Any further device is `approved=false` until an admin or lecturer approves it.
  - Student and lecturer registrations start `pending`; a coordinator verifies the person before approval.
  - The coordinator imports the trusted student roster and creates courses. Lecturers run sessions for assigned courses.

## QR token spec (shared, `packages/shared`)

```
window = floor(unixSeconds / windowSeconds)      // windowSeconds default 10
sig    = base64url(HMAC_SHA256(secret, `${sessionId}|${window}`))
token  = `${sessionId}.${window}.${sig}`
```

Server verification:

1. Parse token, load session by id.
2. Recompute sig with the session secret, constant-time compare.
3. `window * windowSeconds` must lie within `[opens_at - grace, closes_at + grace]`, grace = one window.
4. Student must be enrolled in the session's course.
5. Device must belong to the student and be approved.

The server never trusts the phone's clock. `scanned_at` stored = `window * windowSeconds` (derived from the token).

## Auth

| Method | Path                      | Role   | Notes                                                                                                  |
| ------ | ------------------------- | ------ | ------------------------------------------------------------------------------------------------------ |
| POST   | `/auth/login`             | public | `LoginRequest` returns `LoginResponse`. Only active accounts can sign in.                              |
| POST   | `/auth/register/student`  | public | `StudentRegistrationRequest`; details must match an unclaimed roster entry. Creates a pending account. |
| POST   | `/auth/register/lecturer` | public | `LecturerRegistrationRequest`; requires an `@gouni.edu.ng` address. Creates a pending account.         |
| GET    | `/auth/me`                | any    | returns `User`                                                                                         |

Pending accounts cannot sign in until approved by a coordinator. Matric number and university email are identifiers, not proof of identity; the coordinator must verify the person outside this system before approval. There is no email verification integration.

## Coordinator

| Method | Path                                       | Role  | Notes                                                                |
| ------ | ------------------------------------------ | ----- | -------------------------------------------------------------------- |
| POST   | `/admin/students/import`                   | admin | Multipart CSV with `matric_no,full_name`; creates unclaimed entries. |
| GET    | `/admin/registration-requests`             | admin | Returns pending student and lecturer registrations.                  |
| POST   | `/admin/registration-requests/:id/approve` | admin | Activates the account and writes `audit_log`.                        |
| POST   | `/admin/registration-requests/:id/reject`  | admin | Rejects the request and writes `audit_log`.                          |
| GET    | `/admin/lecturers`                         | admin | Returns approved lecturers available for course assignment.          |

## Courses

| Method | Path                              | Role                  | Notes                                                                                                    |
| ------ | --------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------- |
| GET    | `/courses`                        | lecturer, student     | Lecturer: own courses. Student: enrolled courses. Admin: all.                                            |
| POST   | `/courses`                        | admin                 | `CreateCourseRequest`; lecturer must be approved.                                                        |
| POST   | `/courses/:id/enrollments/import` | admin, lecturer (own) | Multipart CSV, column `matric_no`. Idempotent. Admin may enroll roster entries before students register. |

Coordinator setup order: import the student roster, create a course and assign an approved lecturer, then import that course's enrollment CSV. Students can request an account only for an unclaimed roster entry; the account becomes usable after coordinator approval.

## Sessions

| Method | Path                               | Role                  | Notes                                                                                      |
| ------ | ---------------------------------- | --------------------- | ------------------------------------------------------------------------------------------ |
| POST   | `/courses/:id/sessions`            | lecturer (own course) | Creates and opens. `OpenSessionRequest` returns `OpenSessionResponse` (includes `secret`). |
| POST   | `/sessions/:id/close`              | lecturer (own)        | Sets status=closed, closes_at=now if earlier than planned.                                 |
| GET    | `/sessions/:id`                    | lecturer (own)        | `SessionSummary`. Never includes `secret` (only the open response does).                   |
| GET    | `/sessions/:id/live`               | lecturer (own)        | SSE stream, see below.                                                                     |
| GET    | `/sessions/:id/records`            | lecturer (own)        | `SessionRecord[]`; `?flagged=true` returns only flagged records.                           |
| POST   | `/sessions/:id/records`            | lecturer (own)        | Manual mark for an enrolled student. Server-timestamped, device-less, with audit_log.      |
| DELETE | `/sessions/:id/records/:studentId` | lecturer (own)        | Remove record. Requires `reason` query param. Writes audit_log.                            |

**SSE events on `/sessions/:id/live`:**

```
event: count    data: { "count": 42, "flagged": 1 }
event: scan     data: { "studentId": "...", "fullName": "...", "matricNo": "...", "at": "..." }
event: closed   data: {}
```

Send a `count` event on connect and a heartbeat comment every 15s. EventSource cannot set headers, so accept the access token via `?token=` on this endpoint only.

## Attendance (student)

| Method | Path                              | Role    | Notes                                                                                                                                          |
| ------ | --------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/attendance/sync`                | student | Batch. `SyncRequest` returns `SyncResponse`.                                                                                                   |
| GET    | `/attendance/me`                  | student | `MyAttendanceResponse`: per-course percentage plus history.                                                                                    |
| GET    | `/attendance/sessions/:id/course` | student | Returns `AttendanceSessionCourse` only when the student is enrolled in that session's course; otherwise 404. Never returns the session secret. |

**Sync rules:**

- Max 50 items per request. Processed independently, one bad item does not fail the batch. The HTTP status is 200 even if some items are rejected.
- Idempotent: insert uses `ON CONFLICT (session_id, student_id) DO NOTHING`. A duplicate returns `status: "accepted"` (with `duplicate: true`), never an error. The client clears accepted items from IndexedDB.
- Rejected items are not retried by the client. Show the reason to the student.
- `clientId` is a UUID generated at scan time. It is echoed back so the client can match results to its queue.

**Rejection reasons (`RejectReason`):** `INVALID_TOKEN`, `TOKEN_EXPIRED`, `SESSION_NOT_FOUND`, `SESSION_NOT_OPEN`, `NOT_ENROLLED`, `DEVICE_NOT_APPROVED`, `DEVICE_MISMATCH`.

## Devices

| Method | Path                      | Role            | Notes                                                   |
| ------ | ------------------------- | --------------- | ------------------------------------------------------- |
| POST   | `/devices/register`       | student         | `RegisterDeviceRequest`. First device is auto-approved. |
| GET    | `/devices?approved=false` | admin, lecturer | Pending approvals.                                      |
| POST   | `/devices/:id/approve`    | admin, lecturer | Writes audit_log.                                       |
| POST   | `/devices/:id/revoke`     | admin           | Writes audit_log.                                       |

`fingerprint` is a UUID generated client-side and stored in localStorage and IndexedDB on first run. It is a weak binding, not true hardware identity. State this limit in the demo.

## Reports

| Method | Path                      | Role                  | Notes                                                                         |
| ------ | ------------------------- | --------------------- | ----------------------------------------------------------------------------- |
| GET    | `/courses/:id/report`     | lecturer (own), admin | `CourseReport`. Per-student attendance %, at-risk list below `?threshold=75`. |
| GET    | `/courses/:id/report.csv` | lecturer (own), admin | CSV download.                                                                 |

Course percentages use closed sessions only. Students are at risk only when their
percentage is strictly below the requested threshold; before the first session closes,
the percentage is 0 and no student is marked at risk.

## Flagging (server-side, at sync time)

A record is inserted with `flagged=true` and a `flag_reason` when:

- `MANY_FROM_ONE_IP`: more than 5 accepted scans for the same session from one IP.
- `TIGHT_CLUSTER`: more than 10 scans with identical token window and the same IP.
- `LATE_SYNC`: informational, synced more than 24h after the token window.

Flagged records are still accepted. The lecturer reviews them.

## Out of scope (do not build)

Face recognition, GPS geofencing, notifications, timetable integration, native apps.
