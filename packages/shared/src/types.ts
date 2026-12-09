// packages/shared/src/types.ts
// Source of truth for the API contract. Imported by both apps/api and apps/web.

export type UserRole = "student" | "lecturer" | "admin";
export type AccountStatus = "unclaimed" | "pending" | "active" | "rejected";
export type SessionStatus = "draft" | "open" | "closed";
export type AttendanceMethod = "qr" | "manual";

export type RejectReason =
  | "INVALID_TOKEN"
  | "TOKEN_EXPIRED"
  | "SESSION_NOT_FOUND"
  | "SESSION_NOT_OPEN"
  | "NOT_ENROLLED"
  | "DEVICE_NOT_APPROVED"
  | "DEVICE_MISMATCH";

export type FlagReason = "MANY_FROM_ONE_IP" | "TIGHT_CLUSTER" | "LATE_SYNC";

export interface ApiError {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}

// ---------- Auth ----------

export interface User {
  id: string;
  matricNo: string | null; // null for staff
  email: string | null;
  fullName: string;
  role: UserRole;
}

export interface LoginRequest {
  identifier: string; // matric number (students) or email (staff)
  password: string;
}

export interface StudentRegistrationRequest {
  matricNo: string;
  fullName: string;
  password: string;
}

export interface LecturerRegistrationRequest {
  email: string;
  fullName: string;
  password: string;
}

export interface RegistrationResponse {
  status: "pending";
  message: string;
}

export interface LoginResponse {
  accessToken: string;
  user: User;
}

export interface RegistrationRequestSummary {
  id: string;
  matricNo: string | null;
  email: string | null;
  fullName: string;
  role: UserRole;
  createdAt: string | null;
}

// ---------- Courses ----------

export interface Course {
  id: string;
  code: string;
  title: string;
  lecturerId: string | null;
}

export interface CreateCourseRequest {
  code: string;
  title: string;
  lecturerId: string;
}

export interface ImportEnrollmentsResponse {
  enrolled: number;
  alreadyEnrolled: number;
  unknownMatricNos: string[];
}

export interface ImportStudentRosterResponse {
  created: number;
  alreadyPresent: number;
  invalidRows: number;
}

// ---------- Sessions ----------

export interface OpenSessionRequest {
  durationMinutes: number; // sets closes_at = now + duration
  windowSeconds?: number; // default 10
}

export interface OpenSessionResponse {
  sessionId: string;
  secret: string; // base64. Lecturer only. Never returned by any other endpoint.
  opensAt: string;
  closesAt: string;
  windowSeconds: number;
}

export interface SessionSummary {
  id: string;
  courseId: string;
  status: SessionStatus;
  opensAt: string;
  closesAt: string;
  windowSeconds: number;
  attendeeCount: number;
  flaggedCount: number;
}

export interface SessionRecord {
  studentId: string;
  matricNo: string;
  fullName: string;
  method: AttendanceMethod;
  scannedAt: string;
  syncedAt: string | null;
  flagged: boolean;
  flagReason: FlagReason | null;
}

export interface ManualMarkRequest {
  studentId: string;
  reason: string;
}

// SSE payloads for GET /sessions/:id/live
export interface LiveCountEvent {
  count: number;
  flagged: number;
}
export interface LiveScanEvent {
  studentId: string;
  fullName: string;
  matricNo: string;
  at: string;
}

// ---------- Attendance sync ----------

export interface SyncItem {
  clientId: string; // UUID generated on the phone at scan time
  sessionId: string;
  token: string;
  deviceId: string;
}

export interface SyncRequest {
  items: SyncItem[]; // max 50
}

export type SyncItemResult =
  | { clientId: string; status: "accepted"; duplicate: boolean }
  | { clientId: string; status: "rejected"; reason: RejectReason };

export interface SyncResponse {
  results: SyncItemResult[];
}

export interface CourseAttendanceSummary {
  courseId: string;
  courseCode: string;
  attended: number;
  totalSessions: number;
  percentage: number; // 0-100, one decimal
}

export interface AttendanceHistoryEntry {
  sessionId: string;
  courseCode: string;
  scannedAt: string;
  method: AttendanceMethod;
}

export interface MyAttendanceResponse {
  courses: CourseAttendanceSummary[];
  history: AttendanceHistoryEntry[];
}

export interface AttendanceSessionCourse {
  sessionId: string;
  courseCode: string;
  courseTitle: string;
}

// ---------- Devices ----------

export interface RegisterDeviceRequest {
  fingerprint: string; // client-generated UUID, persisted locally
}

export interface Device {
  id: string;
  userId: string;
  fingerprint: string;
  approved: boolean;
  createdAt: string;
}

// ---------- Reports ----------

export interface StudentReportRow {
  studentId: string;
  matricNo: string;
  fullName: string;
  attended: number;
  totalSessions: number;
  percentage: number;
  atRisk: boolean;
}

export interface CourseReport {
  courseId: string;
  threshold: number;
  totalSessions: number;
  rows: StudentReportRow[];
}

// ---------- QR token (shared logic lives in token.ts) ----------

export interface ParsedToken {
  sessionId: string;
  window: number;
  signature: string;
}
