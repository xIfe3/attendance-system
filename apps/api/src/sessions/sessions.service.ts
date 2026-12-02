import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { and, eq, count } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import type {
  OpenSessionRequest,
  OpenSessionResponse,
  SessionSummary,
} from "@app/shared";
import type { AuthenticatedUser } from "../auth/auth.types";
import { db } from "../database/client";
import {
  attendanceRecords,
  classSessions,
  courses,
} from "../database/schema";

@Injectable()
export class SessionsService {
  async openSession(
    courseId: string,
    body: OpenSessionRequest,
    lecturer: AuthenticatedUser,
  ): Promise<OpenSessionResponse> {
    const [course] = await db
      .select()
      .from(courses)
      .where(eq(courses.id, courseId))
      .limit(1);
    if (!course) {
      throw new NotFoundException("Course not found");
    }
    if (course.lecturerId !== lecturer.id) {
      throw new ForbiddenException("You do not own this course");
    }

    const durationMinutes =
      Number.isInteger(body.durationMinutes) && body.durationMinutes > 0
        ? body.durationMinutes
        : 60;
    const windowSeconds =
      body.windowSeconds === undefined ? 10 : body.windowSeconds;
    if (!Number.isInteger(windowSeconds) || windowSeconds <= 0) {
      throw new ForbiddenException("windowSeconds must be a positive integer");
    }

    const opensAt = new Date();
    const closesAt = new Date(opensAt.getTime() + durationMinutes * 60_000);
    const secret = randomBytes(32);

    const [session] = await db
      .insert(classSessions)
      .values({
        courseId,
        secret,
        status: "open",
        opensAt,
        closesAt,
        windowSeconds,
      })
      .returning();

    return {
      sessionId: session.id,
      secret: secret.toString("base64"),
      opensAt: opensAt.toISOString(),
      closesAt: closesAt.toISOString(),
      windowSeconds,
    };
  }

  async closeSession(
    sessionId: string,
    lecturer: AuthenticatedUser,
  ): Promise<SessionSummary> {
    await this.ensureOwnedSession(sessionId, lecturer.id);
    const [session] = await db
      .select()
      .from(classSessions)
      .where(eq(classSessions.id, sessionId))
      .limit(1);
    const now = new Date();
    const closesAt =
      session.closesAt && session.closesAt.getTime() < now.getTime()
        ? session.closesAt
        : now;

    await db
      .update(classSessions)
      .set({ status: "closed", closesAt })
      .where(eq(classSessions.id, sessionId));
    return this.getSession(sessionId, lecturer);
  }

  async getSession(
    sessionId: string,
    lecturer: AuthenticatedUser,
  ): Promise<SessionSummary> {
    await this.ensureOwnedSession(sessionId, lecturer.id);
    const [session] = await db
      .select()
      .from(classSessions)
      .where(eq(classSessions.id, sessionId))
      .limit(1);

    const [totals] = await db
      .select({
        attendeeCount: count(attendanceRecords.id),
      })
      .from(attendanceRecords)
      .where(eq(attendanceRecords.sessionId, sessionId));

    const [flagged] = await db
      .select({ flaggedCount: count(attendanceRecords.id) })
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.sessionId, sessionId),
          eq(attendanceRecords.flagged, true),
        ),
      );

    return {
      id: session.id,
      courseId: session.courseId,
      status: session.status,
      opensAt: session.opensAt?.toISOString() ?? "",
      closesAt: session.closesAt?.toISOString() ?? "",
      windowSeconds: session.windowSeconds ?? 10,
      attendeeCount: totals.attendeeCount,
      flaggedCount: flagged.flaggedCount,
    };
  }

  private async ensureOwnedSession(
    sessionId: string,
    lecturerId: string,
  ): Promise<void> {
    const [row] = await db
      .select({ courseLecturerId: courses.lecturerId })
      .from(classSessions)
      .innerJoin(courses, eq(classSessions.courseId, courses.id))
      .where(eq(classSessions.id, sessionId))
      .limit(1);
    if (!row) {
      throw new NotFoundException("Session not found");
    }
    if (row.courseLecturerId !== lecturerId) {
      throw new ForbiddenException("You do not own this session");
    }
  }
}
