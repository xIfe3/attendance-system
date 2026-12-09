import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { parse } from 'csv-parse/sync';
import { and, asc, eq } from 'drizzle-orm';
import type {
  ImportStudentRosterResponse,
  RegistrationRequestSummary,
  User,
} from '@app/shared';
import type { AuthenticatedUser } from '../auth/auth.types';
import { hashPassword } from '../auth/password';
import { db } from '../database/client';
import { auditLog, users } from '../database/schema';

interface StudentRosterEntry {
  matricNo: string;
  fullName: string;
}

@Injectable()
export class AdminService {
  async importStudentRoster(
    file: Express.Multer.File,
    actor: AuthenticatedUser,
  ): Promise<ImportStudentRosterResponse> {
    const records = this.parseRoster(file);
    const roster = new Map<string, string>();
    let invalidRows = 0;

    for (const record of records) {
      const matricNo = record.matric_no?.trim().toUpperCase();
      const fullName = record.full_name?.trim().replace(/\s+/g, ' ');
      if (!matricNo || !fullName || roster.has(matricNo)) {
        invalidRows += 1;
        continue;
      }
      roster.set(matricNo, fullName);
    }

    if (!roster.size) {
      throw new BadRequestException(
        'The CSV has no valid students. Each row needs matric_no and full_name.',
      );
    }

    const placeholderPasswordHash = hashPassword(
      randomBytes(32).toString('hex'),
    );
    const entries: StudentRosterEntry[] = [...roster].map(
      ([matricNo, fullName]) => ({ matricNo, fullName }),
    );

    return db.transaction(async (tx) => {
      const inserted = await tx
        .insert(users)
        .values(
          entries.map(({ matricNo, fullName }) => ({
            matricNo,
            email: null,
            fullName,
            passwordHash: placeholderPasswordHash,
            role: 'student' as const,
            accountStatus: 'unclaimed' as const,
          })),
        )
        .onConflictDoNothing({ target: users.matricNo })
        .returning({ matricNo: users.matricNo });

      if (inserted.length) {
        await tx.insert(auditLog).values({
          actorId: actor.id,
          action: 'STUDENT_ROSTER_IMPORTED',
          targetType: 'user',
          meta: {
            created: inserted.length,
            alreadyPresent: entries.length - inserted.length,
            invalidRows,
          },
        });
      }

      return {
        created: inserted.length,
        alreadyPresent: entries.length - inserted.length,
        invalidRows,
      };
    });
  }

  async getRegistrationRequests(): Promise<RegistrationRequestSummary[]> {
    const rows = await db
      .select({
        id: users.id,
        matricNo: users.matricNo,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.accountStatus, 'pending'))
      .orderBy(asc(users.createdAt));

    return rows.map((row) => ({
      ...row,
      createdAt: row.createdAt?.toISOString() ?? null,
    }));
  }

  async decideRegistration(
    requestId: string,
    decision: 'active' | 'rejected',
    actor: AuthenticatedUser,
  ): Promise<void> {
    await db.transaction(async (tx) => {
      const [request] = await tx
        .update(users)
        .set({ accountStatus: decision })
        .where(and(eq(users.id, requestId), eq(users.accountStatus, 'pending')))
        .returning({
          id: users.id,
          role: users.role,
          matricNo: users.matricNo,
          email: users.email,
        });
      if (!request) {
        throw new NotFoundException('Pending registration not found');
      }

      await tx.insert(auditLog).values({
        actorId: actor.id,
        action:
          decision === 'active'
            ? 'REGISTRATION_APPROVED'
            : 'REGISTRATION_REJECTED',
        targetType: 'user',
        targetId: request.id,
        meta: {
          role: request.role,
          matricNo: request.matricNo,
          email: request.email,
        },
      });
    });
  }

  async getActiveLecturers(): Promise<User[]> {
    const lecturers = await db
      .select({
        id: users.id,
        matricNo: users.matricNo,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
      })
      .from(users)
      .where(and(eq(users.role, 'lecturer'), eq(users.accountStatus, 'active')))
      .orderBy(asc(users.fullName));

    return lecturers;
  }

  private parseRoster(file: Express.Multer.File): Record<string, string>[] {
    let records: Record<string, string>[];
    try {
      records = parse<Record<string, string>>(file.buffer.toString('utf8'), {
        columns: true,
        trim: true,
        skip_empty_lines: true,
        bom: true,
      });
    } catch (error) {
      if (error instanceof Error) {
        throw new BadRequestException(`Invalid student CSV: ${error.message}`);
      }
      throw error;
    }

    const headers = records[0] ? Object.keys(records[0]) : [];
    if (!headers.includes('matric_no') || !headers.includes('full_name')) {
      throw new BadRequestException(
        'Student CSV must have matric_no and full_name columns.',
      );
    }
    if (records.length > 5000) {
      throw new BadRequestException(
        'Student CSV cannot contain more than 5,000 rows.',
      );
    }
    return records;
  }
}
