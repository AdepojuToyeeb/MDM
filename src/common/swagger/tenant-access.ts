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
  tenantNotFoundResponse,
  unauthorizedResponse,
} from './response.js';

export const ApiAccessErrors = () =>
  applyDecorators(
    ApiUnauthorizedResponse(unauthorizedResponse),
    ApiForbiddenResponse(forbiddenResponse),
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

export const ApiListResponse = (
  item: Type,
  field: 'items' | 'data' = 'items',
) =>
  applyDecorators(
    ApiExtraModels(item),
    ApiOkResponse({
      schema: {
        type: 'object',
        required: [field, 'total', 'page', 'limit'],
        properties: {
          [field]: { type: 'array', items: { $ref: getSchemaPath(item) } },
          total: { type: 'integer' },
          page: { type: 'integer' },
          limit: { type: 'integer' },
        },
      },
    }),
  );
