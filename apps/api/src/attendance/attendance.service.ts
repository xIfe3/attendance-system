import { Injectable, NotFoundException } from '@nestjs/common';
import { and, count, desc, eq, inArray } from 'drizzle-orm';
import {
  type AttendanceSessionCourse,
  isTokenInsideWindow,
  parseToken,
  verifyTokenSignature,
  type AttendanceHistoryEntry,
  type CourseAttendanceSummary,
  type MyAttendanceResponse,
  type RejectReason,
  type SyncItem,
  type SyncItemResult,
  type SyncResponse,
} from '@app/shared';
import { determineFlagReason } from './flag-reason';
import type { AuthenticatedUser } from '../auth/auth.types';
import { db } from '../database/client';
import {
  attendanceRecords,
  classSessions,
  courses,
  devices,
  enrollments,
} from '../database/schema';
import { SessionLiveEvents } from '../sessions/session-live-events.service';

@Injectable()
export class AttendanceService {
  constructor(private readonly liveEvents: SessionLiveEvents) {}

  async sync(
    items: SyncItem[],
    student: AuthenticatedUser,
    ipAddress: string,
  ): Promise<SyncResponse> {
    const results: SyncItemResult[] = [];
    for (const item of items) {
      results.push(await this.processItem(item, student, ipAddress));
    }
    return { results };
  }

  async getMyAttendance(
    student: AuthenticatedUser,
  ): Promise<MyAttendanceResponse> {
    const enrolledCourses = await db
      .select({
        courseId: courses.id,
        courseCode: courses.courseCode,
      })
      .from(enrollments)
      .innerJoin(courses, eq(enrollments.courseId, courses.id))
      .where(eq(enrollments.studentId, student.id));
    if (!enrolledCourses.length) {
      return { courses: [], history: [] };
    }

    const courseIds = enrolledCourses.map((course) => course.courseId);
    const completedSessions = await db
      .select({ id: classSessions.id, courseId: classSessions.courseId })
      .from(classSessions)
      .where(
        and(
          inArray(classSessions.courseId, courseIds),
          eq(classSessions.status, 'closed'),
        ),
      );
    const completedSessionIds = new Set(
      completedSessions.map((session) => session.id),
    );
    const completedSessionsByCourse = new Map<string, number>();
    for (const session of completedSessions) {
      completedSessionsByCourse.set(
        session.courseId,
        (completedSessionsByCourse.get(session.courseId) ?? 0) + 1,
      );
    }

    const historyRows = await db
      .select({
        sessionId: attendanceRecords.sessionId,
        courseId: courses.id,
        courseCode: courses.courseCode,
        scannedAt: attendanceRecords.scannedAt,
        method: attendanceRecords.method,
      })
      .from(attendanceRecords)
      .innerJoin(
        classSessions,
        eq(attendanceRecords.sessionId, classSessions.id),
      )
      .innerJoin(courses, eq(classSessions.courseId, courses.id))
      .where(eq(attendanceRecords.studentId, student.id))
      .orderBy(desc(attendanceRecords.scannedAt));

    const attendedByCourse = new Map<string, Set<string>>();
    for (const entry of historyRows) {
      if (!completedSessionIds.has(entry.sessionId)) {
        continue;
      }
      const attendedSessions =
        attendedByCourse.get(entry.courseId) ?? new Set<string>();
      attendedSessions.add(entry.sessionId);
      attendedByCourse.set(entry.courseId, attendedSessions);
    }

    const summaries: CourseAttendanceSummary[] = enrolledCourses.map(
      (course) => {
        const totalSessions =
          completedSessionsByCourse.get(course.courseId) ?? 0;
        const attended = attendedByCourse.get(course.courseId)?.size ?? 0;
        return {
          courseId: course.courseId,
          courseCode: course.courseCode,
          attended,
          totalSessions,
          percentage: totalSessions
            ? Math.round((attended / totalSessions) * 1000) / 10
            : 0,
        };
      },
    );

    const history: AttendanceHistoryEntry[] = historyRows.map((entry) => ({
      sessionId: entry.sessionId,
      courseCode: entry.courseCode,
      scannedAt: entry.scannedAt.toISOString(),
      method: entry.method,
    }));

    return { courses: summaries, history };
  }

  async getSessionCourse(
    sessionId: string,
    student: AuthenticatedUser,
  ): Promise<AttendanceSessionCourse> {
    const [sessionCourse] = await db
      .select({
        sessionId: classSessions.id,
        courseCode: courses.courseCode,
        courseTitle: courses.title,
      })
      .from(classSessions)
      .innerJoin(courses, eq(classSessions.courseId, courses.id))
      .innerJoin(
        enrollments,
        and(
          eq(enrollments.courseId, classSessions.courseId),
          eq(enrollments.studentId, student.id),
        ),
      )
      .where(eq(classSessions.id, sessionId))
      .limit(1);

    if (!sessionCourse) {
      throw new NotFoundException('Session course is unavailable');
    }

    return sessionCourse;
  }

  private async processItem(
    item: SyncItem,
    student: AuthenticatedUser,
    ipAddress: string,
  ): Promise<SyncItemResult> {
    const parsed = parseToken(item.token);
    if (!parsed || parsed.sessionId !== item.sessionId) {
      return this.rejected(item.clientId, 'INVALID_TOKEN');
    }

    const [session] = await db
      .select()
      .from(classSessions)
      .where(eq(classSessions.id, item.sessionId))
      .limit(1);
    if (!session) {
      return this.rejected(item.clientId, 'SESSION_NOT_FOUND');
    }

    let secret: string;
    try {
      secret = Buffer.from(session.secret).toString('base64');
    } catch {
      return this.rejected(item.clientId, 'INVALID_TOKEN');
    }

    if (!(await verifyTokenSignature(item.token, secret))) {
      return this.rejected(item.clientId, 'INVALID_TOKEN');
    }
    if (session.status === 'draft') {
      return this.rejected(item.clientId, 'SESSION_NOT_OPEN');
    }

    const windowSeconds = session.windowSeconds ?? 10;
    if (
      !session.opensAt ||
      !session.closesAt ||
      !isTokenInsideWindow(
        item.token,
        session.opensAt,
        session.closesAt,
        windowSeconds,
      )
    ) {
      return this.rejected(item.clientId, 'TOKEN_EXPIRED');
    }

    const [enrollment] = await db
      .select()
      .from(enrollments)
      .where(
        and(
          eq(enrollments.courseId, session.courseId),
          eq(enrollments.studentId, student.id),
        ),
      )
      .limit(1);
    if (!enrollment) {
      return this.rejected(item.clientId, 'NOT_ENROLLED');
    }

    const [device] = await db
      .select()
      .from(devices)
      .where(eq(devices.id, item.deviceId))
      .limit(1);
    if (!device || device.userId !== student.id) {
      return this.rejected(item.clientId, 'DEVICE_MISMATCH');
    }
    if (!device.approved) {
      return this.rejected(item.clientId, 'DEVICE_NOT_APPROVED');
    }

    const [existing] = await db
      .select({ id: attendanceRecords.id })
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.sessionId, session.id),
          eq(attendanceRecords.studentId, student.id),
        ),
      )
      .limit(1);
    if (existing) {
      return { clientId: item.clientId, status: 'accepted', duplicate: true };
    }

    const windowStartSeconds = parsed.window * windowSeconds;
    const scannedAt = new Date(windowStartSeconds * 1000);
    const syncedAt = new Date();

    const [manyFromOneIp] = await db
      .select({ accepted: count(attendanceRecords.id) })
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.sessionId, session.id),
          eq(attendanceRecords.ipAddress, ipAddress),
        ),
      );

    const [tightCluster] = await db
      .select({ accepted: count(attendanceRecords.id) })
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.sessionId, session.id),
          eq(attendanceRecords.ipAddress, ipAddress),
          eq(attendanceRecords.scannedAt, scannedAt),
        ),
      );

    const flagReason = determineFlagReason({
      acceptedFromIpBeforeScan: manyFromOneIp.accepted,
      acceptedSameWindowFromIpBeforeScan: tightCluster.accepted,
      scannedAt,
      syncedAt,
    });

    const inserted = await db
      .insert(attendanceRecords)
      .values({
        sessionId: session.id,
        studentId: student.id,
        deviceId: device.id,
        method: 'qr',
        scannedAt,
        syncedAt,
        ipAddress,
        flagged: flagReason !== null,
        flagReason,
      })
      .onConflictDoNothing({
        target: [attendanceRecords.sessionId, attendanceRecords.studentId],
      })
      .returning({ id: attendanceRecords.id });

    if (!inserted.length) {
      return { clientId: item.clientId, status: 'accepted', duplicate: true };
    }

    const [totals] = await db
      .select({ attendeeCount: count(attendanceRecords.id) })
      .from(attendanceRecords)
      .where(eq(attendanceRecords.sessionId, session.id));
    const [flagged] = await db
      .select({ flaggedCount: count(attendanceRecords.id) })
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.sessionId, session.id),
          eq(attendanceRecords.flagged, true),
        ),
      );

    this.liveEvents.publish(session.id, {
      event: 'scan',
      data: {
        studentId: student.id,
        fullName: student.fullName,
        matricNo: student.matricNo ?? '',
        at: scannedAt.toISOString(),
      },
    });
    this.liveEvents.publish(session.id, {
      event: 'count',
      data: {
        count: totals.attendeeCount,
        flagged: flagged.flaggedCount,
      },
    });

    return { clientId: item.clientId, status: 'accepted', duplicate: false };
  }

  private rejected(clientId: string, reason: RejectReason): SyncItemResult {
    return { clientId, status: 'rejected', reason };
  }
}
