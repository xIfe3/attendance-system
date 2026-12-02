import { Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { scryptSync, timingSafeEqual } from "node:crypto";
import { eq, or } from "drizzle-orm";
import type { LoginRequest, LoginResponse, User } from "@app/shared";
import { db } from "../database/client";
import { users } from "../database/schema";

@Injectable()
export class AuthService {
  constructor(private readonly jwtService: JwtService) {}

  async login(body: LoginRequest): Promise<LoginResponse> {
    const [record] = await db
      .select()
      .from(users)
      .where(or(eq(users.matricNo, body.identifier), eq(users.email, body.identifier)))
      .limit(1);

    if (!record || !this.verifyPassword(body.password, record.passwordHash)) {
      throw new UnauthorizedException("Invalid credentials");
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

  private verifyPassword(password: string, stored: string): boolean {
    const parts = stored.split(":");
    if (parts.length !== 3 || parts[0] !== "scrypt") {
      return false;
    }

    try {
      const salt = parts[1];
      const expected = Buffer.from(parts[2], "hex");
      const actual = scryptSync(password, salt, expected.length);
      return timingSafeEqual(actual, expected);
    } catch {
      return false;
    }
  }
}
