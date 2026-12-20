import type { PermissionKey, SystemRole } from '../../constants/index.js';

export interface TenantAccessContext {
  userId: string;
  tenantId: string;
  systemRole: SystemRole;
  permissions: readonly PermissionKey[];
  requestId: string | null;
}

export type ReadScope =
  | ({ kind: 'tenant' } & Pick<
      TenantAccessContext,
      'tenantId' | 'systemRole' | 'permissions'
    >)
  | {
      kind: 'global';
      systemRole: SystemRole.SYSTEM_ADMIN;
      permissions: readonly PermissionKey[];

    };
