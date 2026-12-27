import { HttpStatus } from '@nestjs/common';
import { getSchemaPath, type ApiResponseOptions } from '@nestjs/swagger';
import { STATUS_CODES } from 'node:http';
import { ErrorCode } from '../../constants/error-codes.js';
import { ErrorDetailDto } from '../dtos/error-detail-dto.js';

interface errrorResponseOptions {
  status: HttpStatus;
  detail: string;
  description?: string;
  code?: string;
  errors?: string[];
}

export function errrorResponse(
  options: errrorResponseOptions,
): ApiResponseOptions {
  return {
    description: options.description ?? options.detail,
    content: {
      'application/problem+json': {
        schema: {
          $ref: getSchemaPath(ErrorDetailDto),
        },
        example: {
          title: STATUS_CODES[options.status] ?? 'Error',
          status: options.status,
          detail: options.detail,
          ...(options.code !== undefined && {
            code: options.code,
          }),
          ...(options.errors !== undefined && {
            errors: options.errors,
          }),
        },
      },
    },
  };
}

export const badRequestResponse = errrorResponse({
  status: HttpStatus.BAD_REQUEST,
  detail: 'Request validation failed',
  code: ErrorCode.VALIDATION_FAILED,
  errors: ['One or more request fields are invalid'],
});

export const internalErrorResponse = errrorResponse({
  status: HttpStatus.INTERNAL_SERVER_ERROR,
  detail: 'An unexpected server error occurred',
});

export const unauthorizedResponse = errrorResponse({
  status: HttpStatus.UNAUTHORIZED,
  detail: 'Authentication required or session invalid',
  code: 'UNAUTHENTICATED',
});

export const forbiddenResponse = errrorResponse({
  status: HttpStatus.FORBIDDEN,
  detail: 'Insufficient permissions',
  code: 'INSUFFICIENT_PERMISSIONS',
});

export const invalidUuidResponse = errrorResponse({
  status: HttpStatus.BAD_REQUEST,
  description: 'Invalid UUID',
  detail: 'Validation failed (uuid is expected)',
});

export const tenantNotFoundResponse = errrorResponse({
  status: HttpStatus.NOT_FOUND,
  code: ErrorCode.TENANT_NOT_FOUND,
  detail: 'Tenant not found',
});

export const tenantSlugConflictResponse = errrorResponse({
  status: HttpStatus.CONFLICT,
  code: ErrorCode.TENANT_SLUG_ALREADY_EXISTS,
  detail: 'Tenant slug already exists',
});