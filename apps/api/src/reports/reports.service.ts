import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { CourseReport } from '@app/shared';
import type { AuthenticatedUser } from '../auth/auth.types';
import { db } from '../database/client';
import {
  attendanceRecords,
  classSessions,
  courses,
  enrollments,
  users,
} from '../database/schema';
import { buildCourseReport } from './report-utils';

@Injectable()
export class ReportsService {
  async getCourseReport(
    courseId: string,
    threshold: number,
    actor: AuthenticatedUser,
  ): Promise<CourseReport> {
    const [course] = await db
      .select()
      .from(courses)
      .where(eq(courses.id, courseId))
      .limit(1);
    if (!course) {
      throw new NotFoundException('Course not found');
    }
    if (actor.role === 'lecturer' && course.lecturerId !== actor.id) {
      throw new ForbiddenException('You do not own this course');
    }

    const closedSessions = await db
      .select({ id: classSessions.id })
      .from(classSessions)
      .where(
        and(
          eq(classSessions.courseId, courseId),
          eq(classSessions.status, 'closed'),
        ),
      );
    const enrolledStudents = await db
      .select({
        studentId: users.id,
        matricNo: users.matricNo,
        fullName: users.fullName,
      })
      .from(enrollments)
      .innerJoin(users, eq(enrollments.studentId, users.id))
      .where(eq(enrollments.courseId, courseId))
      .orderBy(asc(users.fullName));

    const records = closedSessions.length
      ? await db
          .select({
            sessionId: attendanceRecords.sessionId,
            studentId: attendanceRecords.studentId,
          })
          .from(attendanceRecords)
          .where(
            inArray(
              attendanceRecords.sessionId,
              closedSessions.map((session) => session.id),
            ),
          )
      : [];

    return buildCourseReport(
      courseId,
      threshold,
      closedSessions.map((session) => session.id),
      enrolledStudents,
      records,
    );
  }
}
