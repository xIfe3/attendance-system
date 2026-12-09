import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { and, eq, or } from 'drizzle-orm';
import type {
  LecturerRegistrationRequest,
  LoginRequest,
  LoginResponse,
  RegistrationResponse,
  StudentRegistrationRequest,
  User,
} from '@app/shared';
import { db } from '../database/client';
import { users } from '../database/schema';
import { hashPassword, verifyPassword } from './password';

@Injectable()
export class AuthService {
  constructor(private readonly jwtService: JwtService) {}

  async registerStudent(
    body: StudentRegistrationRequest,
  ): Promise<RegistrationResponse> {
    if (
      !body ||
      typeof body.matricNo !== 'string' ||
      typeof body.fullName !== 'string'
    ) {
      throw new BadRequestException(
        'Matriculation number and full name are required',
      );
    }
    this.validatePassword(body.password);
    const matricNo = body.matricNo.trim().toUpperCase();
    const fullName = body.fullName.trim().replace(/\s+/g, ' ').toLowerCase();
    if (!matricNo) {
      throw new BadRequestException('Matriculation number is required');
    }
    if (!fullName) {
      throw new BadRequestException('Full name is required');
    }

    const [rosterEntry] = await db
      .select({ id: users.id, fullName: users.fullName })
      .from(users)
      .where(
        and(
          eq(users.matricNo, matricNo),
          eq(users.role, 'student'),
          eq(users.accountStatus, 'unclaimed'),
        ),
      )
      .limit(1);
    if (!rosterEntry) {
      throw new ConflictException(
        'That matriculation number is not available for registration. Check it or contact the coordinator.',
      );
    }
    if (
      rosterEntry.fullName.trim().replace(/\s+/g, ' ').toLowerCase() !==
      fullName
    ) {
      throw new ConflictException(
        'The name does not match the student roster. Check it or contact the coordinator.',
      );
    }

    const [claimed] = await db
      .update(users)
      .set({
        passwordHash: hashPassword(body.password),
        accountStatus: 'pending',
      })
      .where(
        and(eq(users.id, rosterEntry.id), eq(users.accountStatus, 'unclaimed')),
      )
      .returning({ id: users.id });
    if (!claimed) {
      throw new ConflictException(
        'That matriculation number is not available for registration. Check it or contact the coordinator.',
      );
    }

    return {
      status: 'pending',
      message:
        'Registration submitted. The coordinator must approve your account before you can sign in.',
    };
  }

  async registerLecturer(
    body: LecturerRegistrationRequest,
  ): Promise<RegistrationResponse> {
    if (
      !body ||
      typeof body.email !== 'string' ||
      typeof body.fullName !== 'string'
    ) {
      throw new BadRequestException(
        'University email and full name are required',
      );
    }
    const email = body.email.trim().toLowerCase();
    const fullName = body.fullName.trim();
    this.validatePassword(body.password);
    if (!/^[^\s@]+@gouni\.edu\.ng$/i.test(email)) {
      throw new BadRequestException(
        'Use your @gouni.edu.ng university email address',
      );
    }
    if (!fullName) {
      throw new BadRequestException('Full name is required');
    }

    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    if (existing) {
      throw new ConflictException(
        'An account already uses that university email address',
      );
    }

    const [created] = await db
      .insert(users)
      .values({
        matricNo: null,
        email,
        fullName,
        passwordHash: hashPassword(body.password),
        role: 'lecturer',
        accountStatus: 'pending',
      })
      .onConflictDoNothing()
      .returning({ id: users.id });
    if (!created) {
      throw new ConflictException(
        'An account already uses that university email address',
      );
    }

    return {
      status: 'pending',
      message:
        'Registration submitted. The coordinator must approve your account before you can sign in.',
    };
  }

  async login(body: LoginRequest): Promise<LoginResponse> {
    const [record] = await db
      .select()
      .from(users)
      .where(
        or(
          eq(users.matricNo, body.identifier),
          eq(users.email, body.identifier),
        ),
      )
      .limit(1);

    if (!record || !verifyPassword(body.password, record.passwordHash)) {
      throw new UnauthorizedException('Invalid credentials');
    }
    if (record.accountStatus === 'pending') {
      throw new ForbiddenException(
        'Your account is waiting for coordinator approval.',
      );
    }
    if (record.accountStatus !== 'active') {
      throw new ForbiddenException(
        'This account cannot sign in. Contact the coordinator for help.',
      );
    }

    const user: User = {
      id: record.id,
      matricNo: record.matricNo,
      email: record.email,
      fullName: record.fullName,
      role: record.role,
    };

    const accessToken = this.jwtService.sign({
      sub: user.id,
      matricNo: user.matricNo,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
    });

    return { accessToken, user };
  }

  private validatePassword(password: string): void {
    if (typeof password !== 'string' || password.length < 12) {
      throw new BadRequestException('Password must be at least 12 characters.');
    }
  }
}
