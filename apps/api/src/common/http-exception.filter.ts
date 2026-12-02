import {
  ArgumentsHost,
  Catch,
  HttpException,
  HttpStatus,
} from "@nestjs/common";
import { BaseExceptionFilter } from "@nestjs/core";

@Catch()
export class HttpExceptionFilter extends BaseExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<{
      status(statusCode: number): {
        json(body: unknown): unknown;
      };
    }>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const exceptionResponse = exception.getResponse();
      const message =
        typeof exceptionResponse === "string"
          ? exceptionResponse
          : typeof exceptionResponse === "object" &&
              "message" in exceptionResponse
            ? String(exceptionResponse.message)
            : exception.message;

      response.status(status).json({
        error: {
          code: exception.constructor.name
            .replace(/Exception$/, "")
            .toUpperCase(),
          message,
          details: {},
        },
      });
      return;
    }

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred",
        details: {},
      },
    });
  }
}
