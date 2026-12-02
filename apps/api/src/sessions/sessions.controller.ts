import { Body, Controller, Get, Param, Post, Req, UseGuards } from "@nestjs/common";
import type {
  OpenSessionRequest,
  OpenSessionResponse,
  SessionSummary,
} from "@app/shared";
import { Roles } from "../auth/auth.decorators";
import type { AuthenticatedRequest } from "../auth/auth.types";
import { SessionsService } from "./sessions.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class SessionsController {
  constructor(private readonly sessionsService: SessionsService) {}

  @Post("courses/:id/sessions")
  @Roles("lecturer")
  openSession(
    @Param("id") courseId: string,
    @Body() body: OpenSessionRequest,
    @Req() request: AuthenticatedRequest,
  ): Promise<OpenSessionResponse> {
    return this.sessionsService.openSession(courseId, body, request.user!);
  }

  @Post("sessions/:id/close")
  @Roles("lecturer")
  closeSession(
    @Param("id") sessionId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<SessionSummary> {
    return this.sessionsService.closeSession(sessionId, request.user!);
  }

  @Get("sessions/:id")
  @Roles("lecturer")
  getSession(
    @Param("id") sessionId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<SessionSummary> {
    return this.sessionsService.getSession(sessionId, request.user!);
  }
}
