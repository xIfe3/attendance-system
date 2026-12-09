"use client";

import {
  ArrowClockwise,
  CheckCircle,
  CloudArrowUp,
  FileCsv,
  UserPlus,
  X,
} from "@phosphor-icons/react";
import type {
  Course,
  ImportEnrollmentsResponse,
  ImportStudentRosterResponse,
  RegistrationRequestSummary,
  User,
} from "@app/shared";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import { getAccessToken } from "./providers";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000/api/v1";

interface CoordinatorWorkspaceProps {
  courses: Course[];
}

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

function isRegistrationRequests(
  value: unknown,
): value is RegistrationRequestSummary[] {
  return (
    Array.isArray(value) &&
    value.every(
      (request) =>
        request &&
        typeof request.id === "string" &&
        typeof request.fullName === "string" &&
        (request.role === "student" || request.role === "lecturer"),
    )
  );
}

function isUser(value: unknown): value is User {
  return (
    !!value &&
    typeof value === "object" &&
    typeof (value as User).id === "string" &&
    typeof (value as User).fullName === "string" &&
    ((value as User).email === null ||
      typeof (value as User).email === "string") &&
    (value as User).role === "lecturer"
  );
}

function isCourse(value: unknown): value is Course {
  return (
    !!value &&
    typeof value === "object" &&
    typeof (value as Course).id === "string" &&
    typeof (value as Course).code === "string" &&
    typeof (value as Course).title === "string"
  );
}

export function CoordinatorWorkspace({ courses }: CoordinatorWorkspaceProps) {
  const [courseList, setCourseList] = useState(courses);
  const [requests, setRequests] = useState<RegistrationRequestSummary[]>([]);
  const [lecturers, setLecturers] = useState<User[]>([]);
  const [requestsLoading, setRequestsLoading] = useState(true);
  const [requestsError, setRequestsError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [requestActionId, setRequestActionId] = useState("");
  const [rosterImporting, setRosterImporting] = useState(false);
  const [courseSaving, setCourseSaving] = useState(false);
  const [enrollmentCourseId, setEnrollmentCourseId] = useState("");
  const [courseCode, setCourseCode] = useState("");
  const [courseTitle, setCourseTitle] = useState("");
  const [lecturerId, setLecturerId] = useState("");

  const lecturerNames = useMemo(
    () =>
      new Map(lecturers.map((lecturer) => [lecturer.id, lecturer.fullName])),
    [lecturers],
  );

  const loadCoordinatorData = useCallback(async () => {
    const accessToken = getAccessToken();
    if (!accessToken) {
      throw new Error("Your sign-in has expired. Sign in again.");
    }
    const headers = { Authorization: `Bearer ${accessToken}` };
    const [requestsResponse, lecturersResponse] = await Promise.all([
      fetch(`${API_BASE_URL}/admin/registration-requests`, { headers }),
      fetch(`${API_BASE_URL}/admin/lecturers`, { headers }),
    ]);
    if (!requestsResponse.ok) {
      throw new Error(
        await responseError(
          requestsResponse,
          "Unable to load account requests.",
        ),
      );
    }
    if (!lecturersResponse.ok) {
      throw new Error(
        await responseError(lecturersResponse, "Unable to load lecturers."),
      );
    }

    const requestsPayload: unknown = await requestsResponse.json();
    const lecturersPayload: unknown = await lecturersResponse.json();
    if (
      !isRegistrationRequests(requestsPayload) ||
      !Array.isArray(lecturersPayload) ||
      !lecturersPayload.every(isUser)
    ) {
      throw new Error("The server returned invalid coordinator data.");
    }
    return { requests: requestsPayload, lecturers: lecturersPayload };
  }, []);

  useEffect(() => {
    let active = true;
    void loadCoordinatorData()
      .then(({ requests: nextRequests, lecturers: nextLecturers }) => {
        if (active) {
          setRequests(nextRequests);
          setLecturers(nextLecturers);
          setRequestsError("");
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setRequestsError(
            messageFrom(error, "Unable to load coordinator information."),
          );
        }
      })
      .finally(() => {
        if (active) {
          setRequestsLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [loadCoordinatorData]);

  async function decideRequest(
    requestId: string,
    decision: "approve" | "reject",
  ) {
    const accessToken = getAccessToken();
    if (!accessToken) {
      setActionError("Your sign-in has expired. Sign in again.");
      return;
    }
    setRequestActionId(requestId);
    setActionError("");
    setNotice("");
    try {
      const response = await fetch(
        `${API_BASE_URL}/admin/registration-requests/${requestId}/${decision}`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}` },
        },
      );
      if (!response.ok) {
        throw new Error(
          await responseError(response, "Unable to update this request."),
        );
      }
      setNotice(
        decision === "approve"
          ? "Account approved. The person can now sign in."
          : "Registration request rejected.",
      );
      const { requests: nextRequests, lecturers: nextLecturers } =
        await loadCoordinatorData();
      setRequests(nextRequests);
      setLecturers(nextLecturers);
      setRequestsError("");
    } catch (error) {
      setActionError(messageFrom(error, "Unable to update this request."));
    } finally {
      setRequestActionId("");
    }
  }

  async function importRoster(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get("file");
    if (!(file instanceof File) || file.size === 0) {
      setActionError("Choose a student roster CSV file first.");
      return;
    }
    const accessToken = getAccessToken();
    if (!accessToken) {
      setActionError("Your sign-in has expired. Sign in again.");
      return;
    }

    setRosterImporting(true);
    setActionError("");
    setNotice("");
    try {
      const response = await fetch(`${API_BASE_URL}/admin/students/import`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
        body: new FormData(form),
      });
      if (!response.ok) {
        throw new Error(
          await responseError(response, "Unable to import this roster."),
        );
      }
      const result = (await response.json()) as ImportStudentRosterResponse;
      setNotice(
        `Roster imported: ${result.created} added, ${result.alreadyPresent} already listed, ${result.invalidRows} invalid rows.`,
      );
      form.reset();
    } catch (error) {
      setActionError(messageFrom(error, "Unable to import this roster."));
    } finally {
      setRosterImporting(false);
    }
  }

  async function createCourse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accessToken = getAccessToken();
    if (!accessToken) {
      setActionError("Your sign-in has expired. Sign in again.");
      return;
    }
    setCourseSaving(true);
    setActionError("");
    setNotice("");
    try {
      const response = await fetch(`${API_BASE_URL}/courses`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          code: courseCode.trim().toUpperCase(),
          title: courseTitle.trim(),
          lecturerId,
        }),
      });
      if (!response.ok) {
        throw new Error(
          await responseError(response, "Unable to create this course."),
        );
      }
      const payload: unknown = await response.json();
      if (!isCourse(payload)) {
        throw new Error("The server returned invalid course information.");
      }
      setCourseList((current) => [...current, payload]);
      setCourseCode("");
      setCourseTitle("");
      setNotice(`${payload.code} has been added.`);
    } catch (error) {
      setActionError(messageFrom(error, "Unable to create this course."));
    } finally {
      setCourseSaving(false);
    }
  }

  async function importEnrollments(
    event: FormEvent<HTMLFormElement>,
    courseId: string,
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get("file");
    if (!(file instanceof File) || file.size === 0) {
      setActionError("Choose an enrollment CSV file first.");
      return;
    }
    const accessToken = getAccessToken();
    if (!accessToken) {
      setActionError("Your sign-in has expired. Sign in again.");
      return;
    }

    setEnrollmentCourseId(courseId);
    setActionError("");
    setNotice("");
    try {
      const response = await fetch(
        `${API_BASE_URL}/courses/${courseId}/enrollments/import`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}` },
          body: new FormData(form),
        },
      );
      if (!response.ok) {
        throw new Error(
          await responseError(response, "Unable to import enrollments."),
        );
      }
      const result = (await response.json()) as ImportEnrollmentsResponse;
      const unknownCount = result.unknownMatricNos.length;
      setNotice(
        `Enrollments updated: ${result.enrolled} added, ${result.alreadyEnrolled} already enrolled${unknownCount ? `, ${unknownCount} matric numbers not found` : ""}.`,
      );
      form.reset();
    } catch (error) {
      setActionError(messageFrom(error, "Unable to import enrollments."));
    } finally {
      setEnrollmentCourseId("");
    }
  }

  return (
    <div className="coordinator-workspace">
      {actionError && (
        <div className="inline-message error-message" role="alert">
          {actionError}
        </div>
      )}
      {notice && (
        <div className="inline-message success-message" role="status">
          {notice}
        </div>
      )}

      <section className="content-section coordinator-section" id="roster">
        <div className="section-heading">
          <div>
            <h2>Student roster</h2>
            <p>Import the official student list before students register.</p>
          </div>
        </div>
        <form className="coordinator-upload" onSubmit={importRoster}>
          <div>
            <label htmlFor="student-roster-file">Roster CSV</label>
            <p>Required columns: matric_no, full_name</p>
          </div>
          <input
            accept=".csv,text/csv"
            id="student-roster-file"
            name="file"
            required
            type="file"
          />
          <button
            className="checkin-button-primary"
            disabled={rosterImporting}
            type="submit"
          >
            {rosterImporting ? (
              <ArrowClockwise className="spin" size={17} />
            ) : (
              <CloudArrowUp size={18} />
            )}
            {rosterImporting ? "Importing" : "Import roster"}
          </button>
        </form>
      </section>

      <section className="content-section coordinator-section" id="requests">
        <div className="section-heading">
          <div>
            <h2>Account requests</h2>
            <p>Check each person against university records before approval.</p>
          </div>
          <span className="count-label">
            {requestsLoading ? "Loading" : `${requests.length} pending`}
          </span>
        </div>
        {requestsLoading ? (
          <div className="course-list" aria-label="Loading account requests">
            <div className="course-skeleton" />
          </div>
        ) : requestsError ? (
          <div className="inline-message error-message" role="alert">
            {requestsError}
          </div>
        ) : requests.length === 0 ? (
          <div className="empty-state compact">
            <div className="empty-icon">
              <CheckCircle size={23} />
            </div>
            <h3>No requests to review</h3>
            <p>New student and lecturer registrations will appear here.</p>
          </div>
        ) : (
          <ul className="registration-request-list">
            {requests.map((request) => (
              <li key={request.id}>
                <div className="registration-request-person">
                  <span className="request-avatar">
                    {request.role === "student" ? (
                      <UserPlus size={19} />
                    ) : (
                      <FileCsv size={19} />
                    )}
                  </span>
                  <div>
                    <strong>{request.fullName}</strong>
                    <span>
                      {request.role === "student"
                        ? request.matricNo
                        : request.email}
                    </span>
                    <small>
                      {request.role === "student" ? "Student" : "Lecturer"}
                      {request.createdAt
                        ? ` · ${new Date(request.createdAt).toLocaleDateString()}`
                        : ""}
                    </small>
                  </div>
                </div>
                <div className="registration-request-actions">
                  <button
                    className="checkin-button-primary"
                    disabled={requestActionId !== ""}
                    onClick={() => void decideRequest(request.id, "approve")}
                    type="button"
                  >
                    {requestActionId === request.id ? (
                      <ArrowClockwise className="spin" size={16} />
                    ) : (
                      <CheckCircle size={17} />
                    )}
                    Approve
                  </button>
                  <button
                    className="checkin-button-secondary"
                    disabled={requestActionId !== ""}
                    onClick={() => void decideRequest(request.id, "reject")}
                    type="button"
                  >
                    <X size={17} />
                    Reject
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="content-section coordinator-section" id="courses">
        <div className="section-heading">
          <div>
            <h2>Courses</h2>
            <p>Create courses and assign an approved lecturer.</p>
          </div>
        </div>
        <form className="coordinator-course-form" onSubmit={createCourse}>
          <label>
            Course code
            <input
              onChange={(event) => setCourseCode(event.target.value)}
              placeholder="CSC201"
              required
              value={courseCode}
            />
          </label>
          <label>
            Course title
            <input
              onChange={(event) => setCourseTitle(event.target.value)}
              placeholder="Data Structures"
              required
              value={courseTitle}
            />
          </label>
          <label>
            Lecturer
            <select
              onChange={(event) => setLecturerId(event.target.value)}
              required
              value={lecturerId}
            >
              <option value="">Select a lecturer</option>
              {lecturers.map((lecturer) => (
                <option key={lecturer.id} value={lecturer.id}>
                  {lecturer.fullName}
                </option>
              ))}
            </select>
          </label>
          <button
            className="checkin-button-primary"
            disabled={courseSaving || lecturers.length === 0}
            type="submit"
          >
            {courseSaving ? "Adding course" : "Add course"}
          </button>
        </form>
        {lecturers.length === 0 && !requestsLoading && (
          <p className="coordinator-hint">
            Approve a lecturer account before assigning courses.
          </p>
        )}
        {courseList.length === 0 ? (
          <div className="empty-state compact">
            <div className="empty-icon">
              <FileCsv size={23} />
            </div>
            <h3>No courses yet</h3>
            <p>Add a course after approving its lecturer.</p>
          </div>
        ) : (
          <div className="coordinator-course-list">
            {courseList.map((course) => (
              <article className="coordinator-course" key={course.id}>
                <div className="coordinator-course-heading">
                  <div className="course-code">{course.code.slice(0, 2)}</div>
                  <div>
                    <strong>{course.code}</strong>
                    <span>{course.title}</span>
                  </div>
                  <small>
                    {course.lecturerId
                      ? (lecturerNames.get(course.lecturerId) ??
                        "Assigned lecturer")
                      : "No lecturer assigned"}
                  </small>
                </div>
                <form
                  className="coordinator-enrollment-form"
                  onSubmit={(event) => void importEnrollments(event, course.id)}
                >
                  <label htmlFor={`enroll-${course.id}`}>
                    Enroll students from CSV (matric_no column)
                  </label>
                  <input
                    accept=".csv,text/csv"
                    id={`enroll-${course.id}`}
                    name="file"
                    required
                    type="file"
                  />
                  <button
                    className="checkin-button-secondary"
                    disabled={enrollmentCourseId === course.id}
                    type="submit"
                  >
                    {enrollmentCourseId === course.id ? (
                      <ArrowClockwise className="spin" size={16} />
                    ) : (
                      <CloudArrowUp size={17} />
                    )}
                    Import enrollments
                  </button>
                </form>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
