import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import type {
  OpenSessionRequest,
  OpenSessionResponse,
  ManualMarkRequest,
  SessionRecord,
  SessionSummary,
} from '@app/shared';
import { AllowQueryToken, Roles } from '../auth/auth.decorators';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { SessionsService } from './sessions.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import {
  SessionLiveEvents,
  type SessionLiveEvent,
} from './session-live-events.service';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class SessionsController {
  constructor(
    private readonly sessionsService: SessionsService,
    private readonly liveEvents: SessionLiveEvents,
  ) {}

  @Post('courses/:id/sessions')
  @Roles('lecturer')
  openSession(
    @Param('id') courseId: string,
    @Body() body: OpenSessionRequest,
    @Req() request: AuthenticatedRequest,
  ): Promise<OpenSessionResponse> {
    return this.sessionsService.openSession(courseId, body, request.user!);
  }

  @Post('sessions/:id/close')
  @Roles('lecturer')
  closeSession(
    @Param('id') sessionId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<SessionSummary> {
    return this.sessionsService.closeSession(sessionId, request.user!);
  }

  @Get('sessions/:id')
  @Roles('lecturer')
  getSession(
    @Param('id') sessionId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<SessionSummary> {
    return this.sessionsService.getSession(sessionId, request.user!);
  }

  @Get('sessions/:id/records')
  @Roles('lecturer')
  getRecords(
    @Param('id') sessionId: string,
    @Query('flagged') flagged: string | undefined,
    @Req() request: AuthenticatedRequest,
  ): Promise<SessionRecord[]> {
    if (flagged !== undefined && flagged !== 'true' && flagged !== 'false') {
      throw new BadRequestException('flagged must be true or false');
    }
    return this.sessionsService.getRecords(
      sessionId,
      request.user!,
      flagged === 'true',
    );
  }

  @Post('sessions/:id/records')
  @Roles('lecturer')
  manualMark(
    @Param('id') sessionId: string,
    @Body() body: ManualMarkRequest,
    @Req() request: AuthenticatedRequest,
  ): Promise<SessionRecord> {
    if (
      !body ||
      typeof body.studentId !== 'string' ||
      !UUID_PATTERN.test(body.studentId) ||
      typeof body.reason !== 'string'
    ) {
      throw new BadRequestException('studentId and reason are required');
    }
    return this.sessionsService.manualMark(sessionId, body, request.user!);
  }

  @Delete('sessions/:id/records/:studentId')
  @Roles('lecturer')
  deleteRecord(
    @Param('id') sessionId: string,
    @Param('studentId') studentId: string,
    @Query('reason') reason: string | undefined,
    @Req() request: AuthenticatedRequest,
  ): Promise<void> {
    if (!UUID_PATTERN.test(studentId)) {
      throw new BadRequestException('studentId must be a UUID');
    }
    if (reason === undefined) {
      throw new BadRequestException('reason is required');
    }
    return this.sessionsService.deleteRecord(
      sessionId,
      studentId,
      reason,
      request.user!,
    );
  }

  @Get('sessions/:id/live')
  @Roles('lecturer')
  @AllowQueryToken()
  async live(
    @Param('id') sessionId: string,
    @Req() request: AuthenticatedRequest,
    @Res() response: Response,
  ): Promise<void> {
    await this.sessionsService.getSession(sessionId, request.user!);

    response.status(200);
    response.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    response.setHeader('Cache-Control', 'no-cache, no-transform');
    response.setHeader('Connection', 'keep-alive');
    response.setHeader('X-Accel-Buffering', 'no');

    const writeEvent = (event: SessionLiveEvent) => {
      response.write(
        `event: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`,
      );
      if (event.event === 'closed') {
        response.end();
      }
    };

    let initialized = false;
    const pendingEvents: SessionLiveEvent[] = [];
    const unsubscribe = this.liveEvents.subscribe(sessionId, (event) => {
      if (initialized) {
        writeEvent(event);
      } else {
        pendingEvents.push(event);
      }
    });

    const cleanup = () => {
      clearInterval(heartbeat);
      unsubscribe();
    };
    response.once('close', cleanup);

    const heartbeat = setInterval(() => {
      response.write(': heartbeat\n\n');
    }, 15_000);

    try {
      const summary = await this.sessionsService.getSession(
        sessionId,
        request.user!,
      );
      writeEvent({
        event: 'count',
        data: { count: summary.attendeeCount, flagged: summary.flaggedCount },
      });
      initialized = true;
      pendingEvents.forEach(writeEvent);
    } catch (error) {
      cleanup();
      response.removeListener('close', cleanup);
      throw error;
    }
  }
}
