import { ForbiddenException } from '@nestjs/common';

import { PlatformRole } from '../../constants/platform-role.enum.js';

import type { AuthenticatedIdentity } from '../types/auth.type.js';

export function assertCanDelegatePermissions(
  identity: AuthenticatedIdentity,
  permissionKeys: readonly string[],
): void {
  if (identity.platformRole === PlatformRole.PLATFORM_ADMIN) {
    return;
  }

  const grantedPermissions = new Set<string>(identity.permissions);

  const canDelegate = permissionKeys.every((permission) =>
    grantedPermissions.has(permission),
  );

  if (!canDelegate) {
    throw new ForbiddenException({
      message: 'You cannot manage permissions that you do not possess',
      code: 'PERMISSION_DELEGATION_DENIED',
    });
  }
}
