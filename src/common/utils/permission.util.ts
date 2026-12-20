import { ForbiddenException } from '@nestjs/common';

import { SystemRole } from '../../constants/index.js';

import type { AuthenticatedIdentity } from '../types/auth.type.js';

export function assertCanDelegatePermissions(
  identity: AuthenticatedIdentity,
  permissionKeys: readonly string[],
): void {
  if (identity.systemRole === SystemRole.SYSTEM_ADMIN) {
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
