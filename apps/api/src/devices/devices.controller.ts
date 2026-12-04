import { Body, Controller, Post, Req, UseGuards } from '@nestjs/common';
import type { Device, RegisterDeviceRequest } from '@app/shared';
import { Roles } from '../auth/auth.decorators';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { DevicesService } from './devices.service';

@Controller('devices')
@UseGuards(JwtAuthGuard, RolesGuard)
export class DevicesController {
  constructor(private readonly devicesService: DevicesService) {}

  @Post('register')
  @Roles('student')
  register(
    @Body() body: RegisterDeviceRequest,
    @Req() request: AuthenticatedRequest,
  ): Promise<Device> {
    return this.devicesService.register(body.fingerprint, request.user!.id);
  }
}
