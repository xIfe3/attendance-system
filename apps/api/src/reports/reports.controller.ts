import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import type { CourseReport } from '@app/shared';
import { Roles } from '../auth/auth.decorators';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { courseReportCsv } from './report-utils';
import { ReportsService } from './reports.service';

@Controller('courses')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get(':id/report')
  @Roles('lecturer', 'admin')
  getCourseReport(
    @Param('id') courseId: string,
    @Query('threshold') threshold: string | undefined,
    @Req() request: AuthenticatedRequest,
  ): Promise<CourseReport> {
    return this.reportsService.getCourseReport(
      courseId,
      this.parseThreshold(threshold),
      request.user!,
    );
  }

  @Get(':id/report.csv')
  @Roles('lecturer', 'admin')
  async downloadCourseReport(
    @Param('id') courseId: string,
    @Query('threshold') threshold: string | undefined,
    @Req() request: AuthenticatedRequest,
    @Res() response: Response,
  ): Promise<void> {
    const report = await this.reportsService.getCourseReport(
      courseId,
      this.parseThreshold(threshold),
      request.user!,
    );
    response
      .status(200)
      .setHeader('Content-Type', 'text/csv; charset=utf-8')
      .setHeader(
        'Content-Disposition',
        `attachment; filename="attendance-report-${courseId}.csv"`,
      )
      .send(courseReportCsv(report));
  }

  private parseThreshold(value: string | undefined): number {
    if (value === undefined) {
      return 75;
    }
    if (!value.trim()) {
      throw new BadRequestException('threshold must be a number from 0 to 100');
    }
    const threshold = Number(value);
    if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100) {
      throw new BadRequestException('threshold must be a number from 0 to 100');
    }
    return threshold;
  }
}
