import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type {
  ImportStudentRosterResponse,
  RegistrationRequestSummary,
  User,
} from '@app/shared';
import { Roles } from '../auth/auth.decorators';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { AdminService } from './admin.service';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Post('students/import')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 1_048_576 } }))
  importStudentRoster(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() request: AuthenticatedRequest,
  ): Promise<ImportStudentRosterResponse> {
    if (!file) {
      throw new BadRequestException('Student roster CSV file is required');
    }
    return this.adminService.importStudentRoster(file, request.user!);
  }

  @Get('registration-requests')
  getRegistrationRequests(): Promise<RegistrationRequestSummary[]> {
    return this.adminService.getRegistrationRequests();
  }

  @Post('registration-requests/:id/approve')
  approveRegistration(
    @Param('id') requestId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<void> {
    this.validateRequestId(requestId);
    return this.adminService.decideRegistration(
      requestId,
      'active',
      request.user!,
    );
  }

  @Post('registration-requests/:id/reject')
  rejectRegistration(
    @Param('id') requestId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<void> {
    this.validateRequestId(requestId);
    return this.adminService.decideRegistration(
      requestId,
      'rejected',
      request.user!,
    );
  }

  @Get('lecturers')
  getActiveLecturers(): Promise<User[]> {
    return this.adminService.getActiveLecturers();
  }

  private validateRequestId(requestId: string): void {
    if (!UUID_PATTERN.test(requestId)) {
      throw new BadRequestException('Registration id must be a UUID');
    }
  }
}
