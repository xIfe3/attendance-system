import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, count, eq } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import type {
  ManualMarkRequest,
  OpenSessionRequest,
  OpenSessionResponse,
  SessionRecord,
  SessionSummary,
} from '@app/shared';
import type { AuthenticatedUser } from '../auth/auth.types';
import { db } from '../database/client';
import {
  attendanceRecords,
  auditLog,
  classSessions,
  courses,
  enrollments,
  users,
} from '../database/schema';
import { SessionLiveEvents } from './session-live-events.service';

function storedFlagReason(value: string | null): SessionRecord['flagReason'] {
  if (
    value === null ||
    value === 'MANY_FROM_ONE_IP' ||
    value === 'TIGHT_CLUSTER' ||
    value === 'LATE_SYNC'
  ) {
    return value;
  }
  throw new Error(`Unknown attendance flag reason stored: ${value}`);
}

@Injectable()
export class SessionsService {
  constructor(private readonly liveEvents: SessionLiveEvents) {}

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
      throw new NotFoundException('Course not found');
    }
    if (course.lecturerId !== lecturer.id) {
      throw new ForbiddenException('You do not own this course');
    }

    const durationMinutes =
      Number.isInteger(body.durationMinutes) && body.durationMinutes > 0
        ? body.durationMinutes
        : 60;
    const windowSeconds =
      body.windowSeconds === undefined ? 10 : body.windowSeconds;
    if (!Number.isInteger(windowSeconds) || windowSeconds <= 0) {
      throw new ForbiddenException('windowSeconds must be a positive integer');
    }

    const opensAt = new Date();
    const closesAt = new Date(opensAt.getTime() + durationMinutes * 60_000);
    const secret = randomBytes(32);

    const [session] = await db
      .insert(classSessions)
      .values({
        courseId,
        secret,
        status: 'open',
        opensAt,
        closesAt,
        windowSeconds,
      })
      .returning();

    return {
      sessionId: session.id,
      secret: secret.toString('base64'),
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
      .set({ status: 'closed', closesAt })
      .where(eq(classSessions.id, sessionId));
    this.liveEvents.publish(sessionId, { event: 'closed', data: {} });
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
      opensAt: session.opensAt?.toISOString() ?? '',
      closesAt: session.closesAt?.toISOString() ?? '',
      windowSeconds: session.windowSeconds ?? 10,
      attendeeCount: totals.attendeeCount,
      flaggedCount: flagged.flaggedCount,
    };
  }

  async getRecords(
    sessionId: string,
    lecturer: AuthenticatedUser,
    flaggedOnly = false,
  ): Promise<SessionRecord[]> {
    await this.ensureOwnedSession(sessionId, lecturer.id);
    const rows = await db
      .select({
        studentId: users.id,
        matricNo: users.matricNo,
        fullName: users.fullName,
        method: attendanceRecords.method,
        scannedAt: attendanceRecords.scannedAt,
        syncedAt: attendanceRecords.syncedAt,
        flagged: attendanceRecords.flagged,
        flagReason: attendanceRecords.flagReason,
      })
      .from(attendanceRecords)
      .innerJoin(users, eq(attendanceRecords.studentId, users.id))
      .where(
        flaggedOnly
          ? and(
              eq(attendanceRecords.sessionId, sessionId),
              eq(attendanceRecords.flagged, true),
            )
          : eq(attendanceRecords.sessionId, sessionId),
      )
      .orderBy(asc(attendanceRecords.scannedAt));

    return rows.map((row) => ({
      studentId: row.studentId,
      matricNo: row.matricNo ?? '',
      fullName: row.fullName,
      method: row.method,
      scannedAt: row.scannedAt.toISOString(),
      syncedAt: row.syncedAt?.toISOString() ?? null,
      flagged: row.flagged ?? false,
      flagReason: storedFlagReason(row.flagReason),
    }));
  }

  async manualMark(
    sessionId: string,
    body: ManualMarkRequest,
    lecturer: AuthenticatedUser,
  ): Promise<SessionRecord> {
    const reason = body.reason.trim();
    if (!reason || reason.length > 500) {
      throw new BadRequestException(
        'A reason of 1 to 500 characters is required',
      );
    }

    await this.ensureOwnedSession(sessionId, lecturer.id);
    const [session] = await db
      .select({
        courseId: classSessions.courseId,
        status: classSessions.status,
      })
      .from(classSessions)
      .where(eq(classSessions.id, sessionId))
      .limit(1);
    if (session.status === 'draft') {
      throw new BadRequestException(
        'Attendance cannot be marked for a draft session',
      );
    }

    const [student] = await db
      .select({
        id: users.id,
        matricNo: users.matricNo,
        fullName: users.fullName,
      })
      .from(enrollments)
      .innerJoin(users, eq(enrollments.studentId, users.id))
      .where(
        and(
          eq(enrollments.courseId, session.courseId),
          eq(users.id, body.studentId),
          eq(users.role, 'student'),
        ),
      )
      .limit(1);
    if (!student) {
      throw new BadRequestException('Student is not enrolled in this course');
    }

    const scannedAt = new Date();
    const { attendeeCount, flaggedCount } = await db.transaction(async (tx) => {
      const [record] = await tx
        .insert(attendanceRecords)
        .values({
          sessionId,
          studentId: student.id,
          deviceId: null,
          method: 'manual',
          scannedAt,
          syncedAt: null,
          flagged: false,
          flagReason: null,
        })
        .onConflictDoNothing({
          target: [attendanceRecords.sessionId, attendanceRecords.studentId],
        })
        .returning({ id: attendanceRecords.id });
      if (!record) {
        throw new ConflictException(
          'Attendance is already recorded for this student',
        );
      }

      await tx.insert(auditLog).values({
        actorId: lecturer.id,
        action: 'ATTENDANCE_MANUAL_MARKED',
        targetType: 'attendance_record',
        targetId: record.id,
        meta: { sessionId, studentId: student.id, reason },
      });

      const [totals] = await tx
        .select({ attendeeCount: count(attendanceRecords.id) })
        .from(attendanceRecords)
        .where(eq(attendanceRecords.sessionId, sessionId));
      const [flagged] = await tx
        .select({ flaggedCount: count(attendanceRecords.id) })
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.sessionId, sessionId),
            eq(attendanceRecords.flagged, true),
          ),
        );
      return {
        attendeeCount: totals.attendeeCount,
        flaggedCount: flagged.flaggedCount,
      };
    });

    this.liveEvents.publish(sessionId, {
      event: 'scan',
      data: {
        studentId: student.id,
        fullName: student.fullName,
        matricNo: student.matricNo ?? '',
        at: scannedAt.toISOString(),
      },
    });
    this.liveEvents.publish(sessionId, {
      event: 'count',
      data: { count: attendeeCount, flagged: flaggedCount },
    });

    return {
      studentId: student.id,
      matricNo: student.matricNo ?? '',
      fullName: student.fullName,
      method: 'manual',
      scannedAt: scannedAt.toISOString(),
      syncedAt: null,
      flagged: false,
      flagReason: null,
    };
  }

  async deleteRecord(
    sessionId: string,
    studentId: string,
    reason: string,
    lecturer: AuthenticatedUser,
  ): Promise<void> {
    const normalizedReason = reason.trim();
    if (!normalizedReason || normalizedReason.length > 500) {
      throw new BadRequestException(
        'A reason of 1 to 500 characters is required',
      );
    }

    await this.ensureOwnedSession(sessionId, lecturer.id);
    const counts = await db.transaction(async (tx) => {
      const [record] = await tx
        .select({
          id: attendanceRecords.id,
          method: attendanceRecords.method,
        })
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.sessionId, sessionId),
            eq(attendanceRecords.studentId, studentId),
          ),
        )
        .limit(1);
      if (!record) {
        throw new NotFoundException('Attendance record not found');
      }

      await tx.insert(auditLog).values({
        actorId: lecturer.id,
        action: 'ATTENDANCE_RECORD_DELETED',
        targetType: 'attendance_record',
        targetId: record.id,
        meta: {
          sessionId,
          studentId,
          method: record.method,
          reason: normalizedReason,
        },
      });
      await tx
        .delete(attendanceRecords)
        .where(eq(attendanceRecords.id, record.id));

      const [totals] = await tx
        .select({ attendeeCount: count(attendanceRecords.id) })
        .from(attendanceRecords)
        .where(eq(attendanceRecords.sessionId, sessionId));
      const [flagged] = await tx
        .select({ flaggedCount: count(attendanceRecords.id) })
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.sessionId, sessionId),
            eq(attendanceRecords.flagged, true),
          ),
        );
      return {
        attendeeCount: totals.attendeeCount,
        flaggedCount: flagged.flaggedCount,
      };
    });

    this.liveEvents.publish(sessionId, {
      event: 'count',
      data: { count: counts.attendeeCount, flagged: counts.flaggedCount },
    });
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
      throw new NotFoundException('Session not found');
    }
    if (row.courseLecturerId !== lecturerId) {
      throw new ForbiddenException('You do not own this session');
    }
  }
}
