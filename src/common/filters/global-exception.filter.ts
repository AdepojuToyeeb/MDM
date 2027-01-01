import {
  Catch,
  Injectable,
  HttpException,
  HttpStatus,
  Logger,
  type ExceptionFilter,
  type ArgumentsHost,
} from '@nestjs/common';

import { HttpAdapterHost } from '@nestjs/core';
import { STATUS_CODES } from 'node:http';

@Injectable()
@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const { httpAdapter } = this.adapterHost;
    const context = host.switchToHttp();

    const request = context.getRequest();
    const response = context.getResponse();
    const requestId = request.id;

    if (httpAdapter.isHeadersSent(response)) {
      httpAdapter.end(response);
      return;
    }

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const title = STATUS_CODES[status] ?? 'Error';

    let detail = title;
    let code: string | undefined;
    let errors: string[] | undefined;

    if (status < 500 && exception instanceof HttpException) {
      const body = exception.getResponse();

      if (typeof body === 'string') {
        detail = body;
      } else {
        const payload = body as {
          message?: string | string[];
          code?: string;
        };

        if (Array.isArray(payload.message)) {
          detail = 'Request validation failed';
          errors = payload.message;
          code = 'VALIDATION_FAILED';
        } else if (typeof payload.message === 'string') {
          detail = payload.message;
        }

        if (typeof payload.code === 'string') {
          code = payload.code;
        }
      }
    }

    if (status >= 500) {
      detail =
        status === HttpStatus.SERVICE_UNAVAILABLE
          ? 'Service temporarily unavailable'
          : 'An unexpected server error occurred';

      // Only report known contention categories, never SQL, parameters or driver details.
      const state =
        exception instanceof Error && 'code' in exception
          ? exception.code
          : undefined;
      this.logger.error({
        ...(state === '40P01' || state === '40001' ? { sqlState: state } : {}),
        requestId,
        method: request.method,
        status,
        error: exception instanceof Error ? exception.name : 'UnknownError',
      });
    }

    if (status === 429 && !response.hasHeader('Retry-After')) {
      httpAdapter.setHeader(response, 'Retry-After', '60');
    }

    const problem = {
      title,
      status,
      detail,
      ...(code !== undefined && { code }),
      ...(errors !== undefined && { errors }),
      // ...(requestId !== undefined && { requestId }),
    };

    httpAdapter.setHeader(response, 'Content-Type', 'application/problem+json');

    httpAdapter.reply(response, problem, status);
  }
}
