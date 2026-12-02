import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { Request } from "express";
import { Reflector } from "@nestjs/core";
import type { AuthenticatedRequest, AuthenticatedUser } from "./auth.types";
import { IS_PUBLIC_KEY } from "./auth.decorators";

interface JwtPayload {
  sub: string;
  matricNo: string | null;
  email: string;
  fullName: string;
  role: AuthenticatedUser["role"];
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly reflector: Reflector,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authorization = request.headers.authorization;
    if (!authorization?.startsWith("Bearer ")) {
      throw new UnauthorizedException("Missing bearer token");
    }

    try {
      const payload = this.jwtService.verify<JwtPayload>(
        authorization.slice("Bearer ".length),
      );
      request.user = {
        id: payload.sub,
        matricNo: payload.matricNo,
        email: payload.email,
        fullName: payload.fullName,
        role: payload.role,
      };
      return true;
    } catch {
      throw new UnauthorizedException("Invalid or expired access token");
    }
  }
}
