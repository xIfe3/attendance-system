import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import type {
  LecturerRegistrationRequest,
  LoginRequest,
  LoginResponse,
  RegistrationResponse,
  StudentRegistrationRequest,
  User,
} from '@app/shared';
import { AuthService } from './auth.service';
import { Public } from './auth.decorators';
import type { AuthenticatedRequest } from './auth.types';
import { JwtAuthGuard } from './jwt-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  login(@Body() body: LoginRequest): Promise<LoginResponse> {
    return this.authService.login(body);
  }

  @Public()
  @Post('register/student')
  registerStudent(
    @Body() body: StudentRegistrationRequest,
  ): Promise<RegistrationResponse> {
    return this.authService.registerStudent(body);
  }

  @Public()
  @Post('register/lecturer')
  registerLecturer(
    @Body() body: LecturerRegistrationRequest,
  ): Promise<RegistrationResponse> {
    return this.authService.registerLecturer(body);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@Req() request: AuthenticatedRequest): User {
    const user = request.user;
    if (!user) {
      throw new Error('Authenticated user is missing');
    }
    return {
      id: user.id,
      matricNo: user.matricNo,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
    };
  }
}
