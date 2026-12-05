import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';

export interface SafeErrorDiagnostics {
  missingVariables?: string[];
  driverCode?: string;
  sqlErrorNumber?: number;
}

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly diagnostics?: SafeErrorDiagnostics,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }

  let status = 500;
  let code = 'INTERNAL_SERVER_ERROR';
  let message = 'Đã xảy ra lỗi. Vui lòng thử lại sau.';

  if (error instanceof AppError) {
    status = error.statusCode;
    code = error.code;
    message = error.message;
  } else if (error instanceof ZodError) {
    status = 400;
    code = 'VALIDATION_ERROR';
    message = 'Dữ liệu chưa hợp lệ.';
  } else if (typeof error === 'object' && error !== null && 'type' in error) {
    if (error.type === 'entity.parse.failed') {
      status = 400;
      code = 'INVALID_JSON';
      message = 'Nội dung JSON chưa hợp lệ.';
    } else if (error.type === 'entity.too.large') {
      status = 413;
      code = 'PAYLOAD_TOO_LARGE';
      message = 'Nội dung yêu cầu vượt quá giới hạn cho phép.';
    }
  }

  response.status(status).json({
    error: { code, message, ...(error instanceof AppError ? error.diagnostics : {}) },
    meta: { requestId: response.locals.requestId as string },
  });
};
