import { ForbiddenException } from '@nestjs/common';

import { PermissionKey, PlatformRole } from '../../constants/index.js';
import type { TenantAccessContext } from '../types/tenants.type.js';


export function assertPermission(
  context: Pick<TenantAccessContext, 'permissions' | 'platformRole'>,
  permission: PermissionKey,
): void {
  if (context.platformRole === PlatformRole.PLATFORM_ADMIN) {
    return;
  }

  if (!context.permissions.includes(permission)) {
    throw new ForbiddenException({
      message: 'You do not have the required permission',
      code: 'INSUFFICIENT_PERMISSIONS',
    });
  }
}

export function assertDelegation(
  context: TenantAccessContext,
  permissions: readonly string[],
): void {
  if (context.platformRole === PlatformRole.PLATFORM_ADMIN) {
    return;
  }

  const grantedPermissions = new Set<string>(context.permissions);

  if (!permissions.every((permission) => grantedPermissions.has(permission))) {
    throw new ForbiddenException({
      message: 'You cannot grant permissions you do not possess',
      code: 'PERMISSION_DELEGATION_DENIED',
    });
  }
}
