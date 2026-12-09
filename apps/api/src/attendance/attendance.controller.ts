import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type {
  AttendanceSessionCourse,
  MyAttendanceResponse,
  SyncRequest,
  SyncResponse,
} from '@app/shared';
import { Roles } from '../auth/auth.decorators';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { AttendanceService } from './attendance.service';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Controller('attendance')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AttendanceController {
  constructor(private readonly attendanceService: AttendanceService) {}

  @Get('me')
  @Roles('student')
  getMyAttendance(
    @Req() request: AuthenticatedRequest,
  ): Promise<MyAttendanceResponse> {
    return this.attendanceService.getMyAttendance(request.user!);
  }

  @Get('sessions/:sessionId/course')
  @Roles('student')
  getSessionCourse(
    @Param('sessionId') sessionId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<AttendanceSessionCourse> {
    if (!UUID_PATTERN.test(sessionId)) {
      throw new BadRequestException('sessionId must be a UUID');
    }
    return this.attendanceService.getSessionCourse(sessionId, request.user!);
  }

  @Post('sync')
  @Roles('student')
  sync(
    @Body() body: SyncRequest,
    @Req() request: AuthenticatedRequest,
  ): Promise<SyncResponse> {
    if (!body.items || body.items.length < 1 || body.items.length > 50) {
      throw new BadRequestException('Sync batch must contain 1 to 50 items');
    }
    return this.attendanceService.sync(
      body.items,
      request.user!,
      this.getClientIp(request),
    );
  }

  private getClientIp(request: AuthenticatedRequest): string {
    const forwarded = request.headers['x-forwarded-for'];
    if (typeof forwarded === 'string') {
      return forwarded.split(',')[0].trim();
    }
    return request.ip ?? 'unknown';
  }
}
