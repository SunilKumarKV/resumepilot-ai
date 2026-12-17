import { Injectable, PayloadTooLargeException, ServiceUnavailableException } from "@nestjs/common";
import type { CallHandler, ExecutionContext, NestInterceptor } from "@nestjs/common";
import { catchError, defer, finalize } from "rxjs";

@Injectable()
export class UploadLimitInterceptor implements NestInterceptor {
  private active = 0;

  intercept(_context: ExecutionContext, next: CallHandler) {
    if (this.active >= 2) {
      throw new ServiceUnavailableException("Resume uploads are busy. Try again shortly.");
    }
    this.active++;
    return defer(() => next.handle()).pipe(
      catchError((error: unknown) => {
        if (error instanceof PayloadTooLargeException) {
          throw new PayloadTooLargeException({
            code: "resume_too_large",
            message: "Choose a PDF or DOCX no larger than 5 MiB.",
          });
        }
        throw error;
      }),
      finalize(() => { this.active--; }),
    );
  }
}
