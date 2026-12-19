import type { PermissionKey, PlatformRole } from '../../constants/index.js';

export interface TenantAccessContext {
  userId: string;
  tenantId: string;
  platformRole: PlatformRole;
  permissions: readonly PermissionKey[];
}

export type ReadScope =
  | ({ kind: 'tenant' } & Pick<
      TenantAccessContext,
      'tenantId' | 'platformRole' | 'permissions'
    >)
  | {
      kind: 'global';
      platformRole: PlatformRole.PLATFORM_ADMIN;
      permissions: readonly PermissionKey[];
    };
