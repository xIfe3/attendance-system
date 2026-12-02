import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UploadedFile,
  UseInterceptors,
  UseGuards,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { CreateCourseRequest, ImportEnrollmentsResponse } from "@app/shared";
import { Roles } from "../auth/auth.decorators";
import type { AuthenticatedRequest } from "../auth/auth.types";
import { CoursesService } from "./courses.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { RolesGuard } from "../auth/roles.guard";

@Controller("courses")
@UseGuards(JwtAuthGuard, RolesGuard)
export class CoursesController {
  constructor(private readonly coursesService: CoursesService) {}

  @Get()
  getCourses(@Req() request: AuthenticatedRequest) {
    return this.coursesService.getCourses(request.user!);
  }

  @Post()
  @Roles("admin")
  createCourse(@Body() body: CreateCourseRequest) {
    return this.coursesService.createCourse(body);
  }

  @Post(":id/enrollments/import")
  @Roles("admin", "lecturer")
  @UseInterceptors(FileInterceptor("file"))
  importEnrollments(
    @Param("id") courseId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() request: AuthenticatedRequest,
  ): Promise<ImportEnrollmentsResponse> {
    if (!file) {
      throw new BadRequestException("CSV file is required");
    }
    return this.coursesService.importEnrollments(courseId, file, request.user!);
  }
}
