import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import { parse } from 'csv-parse/sync';
import type {
  Course,
  CreateCourseRequest,
  ImportEnrollmentsResponse,
} from '@app/shared';
import { db } from '../database/client';
import { courses, enrollments, users } from '../database/schema';
import type { AuthenticatedUser } from '../auth/auth.types';

@Injectable()
export class CoursesService {
  async getCourses(user: AuthenticatedUser): Promise<Course[]> {
    if (user.role === 'admin') {
      return this.mapCourses(await db.select().from(courses));
    }
    if (user.role === 'lecturer') {
      return this.mapCourses(
        await db.select().from(courses).where(eq(courses.lecturerId, user.id)),
      );
    }

    const rows = await db
      .select({ course: courses })
      .from(enrollments)
      .innerJoin(courses, eq(enrollments.courseId, courses.id))
      .where(eq(enrollments.studentId, user.id));
    return rows.map(({ course }) => ({
      id: course.id,
      code: course.courseCode,
      title: course.title,
      lecturerId: course.lecturerId,
    }));
  }

  async createCourse(body: CreateCourseRequest): Promise<Course> {
    const [lecturer] = await db
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(users.id, body.lecturerId),
          eq(users.role, 'lecturer'),
          eq(users.accountStatus, 'active'),
        ),
      )
      .limit(1);
    if (!lecturer) {
      throw new NotFoundException('Lecturer not found');
    }

    const [course] = await db
      .insert(courses)
      .values({
        courseCode: body.code,
        title: body.title,
        lecturerId: lecturer.id,
      })
      .returning();
    return {
      id: course.id,
      code: course.courseCode,
      title: course.title,
      lecturerId: course.lecturerId,
    };
  }

  async importEnrollments(
    courseId: string,
    file: Express.Multer.File,
    actor: AuthenticatedUser,
  ): Promise<ImportEnrollmentsResponse> {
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

    const records = parse<Record<string, string>>(
      file.buffer.toString('utf8'),
      {
        columns: true,
        trim: true,
        skip_empty_lines: true,
      },
    );
    const matricNos = records
      .map((record) => record.matric_no?.trim())
      .filter((value): value is string => Boolean(value));
    const uniqueMatricNos = [...new Set(matricNos)];
    if (!uniqueMatricNos.length) {
      return { enrolled: 0, alreadyEnrolled: 0, unknownMatricNos: [] };
    }

    const foundStudents = await db
      .select({ id: users.id, matricNo: users.matricNo })
      .from(users)
      .where(
        and(
          eq(users.role, 'student'),
          inArray(users.matricNo, uniqueMatricNos),
        ),
      );
    const foundIds = new Map(
      foundStudents.map((student) => [student.matricNo, student.id]),
    );
    const unknownMatricNos = uniqueMatricNos.filter(
      (matricNo) => !foundIds.has(matricNo),
    );

    let enrolled = 0;
    let alreadyEnrolled = 0;
    for (const studentId of foundIds.values()) {
      const [existing] = await db
        .select()
        .from(enrollments)
        .where(
          and(
            eq(enrollments.courseId, courseId),
            eq(enrollments.studentId, studentId),
          ),
        )
        .limit(1);
      if (existing) {
        alreadyEnrolled += 1;
        continue;
      }
      await db.insert(enrollments).values({ courseId, studentId });
      enrolled += 1;
    }

    return { enrolled, alreadyEnrolled, unknownMatricNos };
  }

  private mapCourses(rows: Array<typeof courses.$inferSelect>): Course[] {
    return rows.map((course) => ({
      id: course.id,
      code: course.courseCode,
      title: course.title,
      lecturerId: course.lecturerId,
    }));
  }
}
