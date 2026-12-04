"use client";

import {
  ArrowRight,
  BookOpenText,
  CalendarBlank,
  DoorOpen,
  GraduationCap,
  House,
  SquaresFour,
} from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Course } from "@app/shared";
import { getAccessToken, useAuth, useRequireRole } from "./providers";
import { UniversityBrand } from "./university-brand";
import { LecturerWorkspace } from "./lecturer-workspace";
import { StudentCheckIn } from "./student-check-in";
import { StudentAttendanceSummary } from "./student-attendance-summary";
import { attendanceDb } from "./offline-attendance";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000/api/v1";

interface DashboardShellProps {
  role: "student" | "lecturer";
}

export function DashboardShell({ role }: DashboardShellProps) {
  const { user, ready } = useRequireRole(role);
  const { logout } = useAuth();
  const router = useRouter();
  const [courses, setCourses] = useState<Course[]>([]);
  const [coursesLoading, setCoursesLoading] = useState(true);
  const [coursesError, setCoursesError] = useState("");
  const [signOutError, setSignOutError] = useState("");

  useEffect(() => {
    if (!ready || !user) {
      return;
    }

    let active = true;
    const token = getAccessToken();
    Promise.resolve()
      .then(() => {
        if (!token) {
          throw new Error("Your sign-in has expired. Please sign in again.");
        }
        return fetch(`${API_BASE_URL}/courses`, {
          headers: { Authorization: `Bearer ${token}` },
        });
      })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error("Course information is temporarily unavailable.");
        }
        const courses = (await response.json()) as Course[];
        if (active) {
          setCourses(courses);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setCoursesError(
            error instanceof Error
              ? error.message
              : "Course information is temporarily unavailable.",
          );
        }
      })
      .finally(() => {
        if (active) {
          setCoursesLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [ready, user]);

  async function signOut() {
    try {
      await attendanceDb.auth.delete("current");
      logout();
      router.replace("/login");
    } catch {
      setSignOutError(
        "Could not clear offline sync credentials. Please try signing out again.",
      );
    }
  }

  if (
    !ready ||
    !user ||
    (user.role !== role && !(role === "lecturer" && user.role === "admin"))
  ) {
    return (
      <main className="page-loading" aria-label="Loading account">
        <div className="loading-mark">G</div>
        <p>Loading your account</p>
      </main>
    );
  }

  const isStudent = role === "student";
  const links = isStudent
    ? [
        { label: "Overview", href: "/student", icon: House, active: true },
        {
          label: "My courses",
          href: "/student#courses",
          icon: BookOpenText,
          active: false,
        },
        {
          label: "Attendance",
          href: "/student#attendance",
          icon: CalendarBlank,
          active: false,
        },
      ]
    : [
        { label: "Overview", href: "/lecturer", icon: House, active: true },
        {
          label: "My courses",
          href: "/lecturer#courses",
          icon: BookOpenText,
          active: false,
        },
        {
          label: "Sessions",
          href: "/lecturer#sessions",
          icon: SquaresFour,
          active: false,
        },
        {
          label: "Reports",
          href: "/lecturer#reports",
          icon: CalendarBlank,
          active: false,
        },
      ];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <UniversityBrand className="sidebar-brand" />
        <p className="sidebar-section-label">Workspace</p>
        <nav className="side-nav" aria-label="Main navigation">
          {links.map(({ label, href, icon: Icon, active }) => (
            <a
              aria-current={active ? "page" : undefined}
              className={active ? "side-link active" : "side-link"}
              href={href}
              key={label}
            >
              <Icon size={20} weight={active ? "fill" : "regular"} />
              {label}
            </a>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="role-chip">
            <span className="role-avatar">
              {isStudent ? (
                <GraduationCap size={18} />
              ) : (
                <BookOpenText size={18} />
              )}
            </span>
            <span>
              <strong>
                {isStudent ? "Student account" : "Lecturer account"}
              </strong>
              <small>{user.email}</small>
            </span>
          </div>
          <button
            className="side-link sign-out-link"
            onClick={signOut}
            type="button"
          >
            <DoorOpen size={20} />
            Sign out
          </button>
        </div>
      </aside>

      <main className="dashboard-main">
        <header className="dashboard-header">
          <UniversityBrand className="mobile-brand" />
          <div className="header-account">
            <span className="account-name">{user.fullName}</span>
            <button className="mobile-signout" onClick={signOut} type="button">
              Sign out
            </button>
          </div>
        </header>

        <div className="dashboard-content">
          <div className="welcome-block">
            <p className="eyebrow">
              {isStudent ? "Student workspace" : "Teaching workspace"}
            </p>
            <h1>
              {isStudent
                ? `Welcome, ${user.fullName.split(" ")[0]}`
                : "Your classes"}
            </h1>
            <p>
              {isStudent
                ? "Scan a class QR code. Check-ins are saved on your device if the network drops."
                : "Open a class session, display its rotating QR code, and follow check-ins live."}
            </p>
          </div>

          <section className="connection-card" aria-label="Connection status">
            <div className="connection-symbol" aria-hidden="true">
              <CalendarBlank size={22} />
            </div>
            <div>
              <h2>
                {isStudent
                  ? "Offline check-ins are ready"
                  : "Class attendance tools"}
              </h2>
              <p>
                {isStudent
                  ? "Your queued scans sync automatically when the connection returns."
                  : "QR codes refresh every 10 seconds. New check-ins appear as students sync."}
              </p>
            </div>
            <span className="connection-label">
              {isStudent ? "Offline ready" : "Live attendance"}
            </span>
          </section>

          {signOutError && (
            <div className="inline-message error-message" role="alert">
              {signOutError}
            </div>
          )}

          {isStudent ? (
            <>
              <section className="content-section" id="courses">
                <div className="section-heading">
                  <div>
                    <h2>My courses</h2>
                    <p>Courses you are enrolled in</p>
                  </div>
                  <span className="count-label">
                    {coursesLoading
                      ? "Loading"
                      : `${courses.length} ${courses.length === 1 ? "course" : "courses"}`}
                  </span>
                </div>

                {coursesLoading ? (
                  <div className="course-list" aria-label="Loading courses">
                    <div className="course-skeleton" />
                    <div className="course-skeleton" />
                  </div>
                ) : coursesError ? (
                  <div className="inline-message error-message" role="alert">
                    {coursesError}
                  </div>
                ) : courses.length === 0 ? (
                  <div className="empty-state">
                    <div className="empty-icon">
                      <BookOpenText size={24} />
                    </div>
                    <h3>No courses to show</h3>
                    <p>Your enrolled courses will appear here.</p>
                  </div>
                ) : (
                  <div className="course-list">
                    {courses.map((course) => (
                      <article className="course-row" key={course.id}>
                        <div className="course-code">
                          {course.code.slice(0, 2)}
                        </div>
                        <div className="course-details">
                          <strong>{course.code}</strong>
                          <span>{course.title}</span>
                        </div>
                        <span className="course-lecturer">Enrolled</span>
                        <ArrowRight className="course-arrow" size={18} />
                      </article>
                    ))}
                  </div>
                )}
              </section>

              <section
                className="content-section attendance-preview"
                id="attendance"
              >
                <div className="section-heading">
                  <div>
                    <h2>Check in to class</h2>
                    <p>Scan the QR code displayed by your lecturer</p>
                  </div>
                </div>
                <StudentCheckIn studentId={user.id} />
              </section>
              <StudentAttendanceSummary studentId={user.id} />
            </>
          ) : coursesLoading ? (
            <section
              className="content-section"
              aria-label="Loading lecturer courses"
            >
              <div className="section-heading">
                <div>
                  <h2>My courses</h2>
                  <p>Courses assigned to you</p>
                </div>
              </div>
              <div className="course-list">
                <div className="course-skeleton" />
                <div className="course-skeleton" />
              </div>
            </section>
          ) : coursesError ? (
            <section className="content-section" aria-label="Lecturer courses">
              <div className="inline-message error-message" role="alert">
                {coursesError}
              </div>
            </section>
          ) : (
            <LecturerWorkspace courses={courses} />
          )}
        </div>
      </main>
    </div>
  );
}
