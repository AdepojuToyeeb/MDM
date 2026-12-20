import {
  createParamDecorator,
  InternalServerErrorException,
  type ExecutionContext,
} from '@nestjs/common';

import type { AuthenticatedRequest } from '../types/auth.type.js';
import type { ReadScope, TenantAccessContext } from '../types/tenants.type.js';

export const CurrentTenantId = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string => {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    if (!request.tenantContextId) {
      throw new InternalServerErrorException(
        'Tenant context has not been resolved',
      );
    }

    return request.tenantContextId;
  },
);

export const CurrentTenantContext = createParamDecorator(
  (_data: unknown, context: ExecutionContext): TenantAccessContext => {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    const identity = request.auth;
    const tenantId = request.tenantContextId;

    if (!identity || !tenantId) {
      throw new InternalServerErrorException(
        'Tenant access context has not been resolved',
      );
    }

    return {
      userId: identity.userId,
      tenantId,
      systemRole: identity.systemRole,
      permissions: identity.permissions,
      requestId: request.id == null ? null : String(request.id),
    };
  },
);

export const CurrentReadScope = createParamDecorator(
  (_data: unknown, context: ExecutionContext): ReadScope => {
    const { readScope } = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest>();
    if (!readScope) {
      throw new InternalServerErrorException(
        'Read scope has not been resolved',
      );
    }
    return readScope;
  },
);
