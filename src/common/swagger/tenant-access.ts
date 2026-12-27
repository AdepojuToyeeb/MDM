import { applyDecorators, type Type } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiExtraModels,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiUnauthorizedResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import {
  badRequestResponse,
  forbiddenResponse,
  errrorResponse,
  tenantNotFoundResponse,
  unauthorizedResponse,
} from './response.js';

export const ApiAccessErrors = (systemOnly = false) =>
  applyDecorators(
    ApiUnauthorizedResponse(unauthorizedResponse),
    ApiForbiddenResponse(
      systemOnly
        ? errrorResponse({
            status: 403,
            detail: 'System administrator access required',
            code: 'SYSTEM_ACCESS_REQUIRED',
          })
        : forbiddenResponse,
    ),
  );

export const ApiTenantSelection = (mode: 'list' | 'scoped') =>
  applyDecorators(
    ApiHeader({
      name: 'X-Tenant-ID',
      required: false,
      schema: { type: 'string', format: 'uuid' },
      description:
        mode === 'list'
          ? 'System administrators may omit this header to list across active and suspended tenants, or select one tenant. Tenant users can only select their own tenant.'
          : 'Required for system administrators. Tenant users may omit this header or select their own active tenant.',
    }),
    ApiBadRequestResponse({
      ...badRequestResponse,
      description:
        mode === 'list'
          ? 'Invalid pagination or tenant ID.'
          : 'Invalid request or tenant ID. System administrators must supply X-Tenant-ID.',
    }),
    ApiNotFoundResponse({
      ...tenantNotFoundResponse,
      description: 'Selected tenant or requested resource does not exist.',
    }),
  );

export const ApiListResponse = (item: Type) =>
  applyDecorators(
    ApiExtraModels(item),
    ApiOkResponse({
      schema: {
        type: 'object',
        required: ['data', 'total', 'page', 'limit'],
        properties: {
          data: { type: 'array', items: { $ref: getSchemaPath(item) } },
          total: { type: 'integer' },
          page: { type: 'integer' },
          limit: { type: 'integer' },
        },
      },
    }),
  );
