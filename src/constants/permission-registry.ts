import { PermissionKey } from './permission-key.enum.js';

export const PERMISSION_REGISTRY: Record<PermissionKey, string> = {
  [PermissionKey.AUDIT_LOGS_READ]: 'View audit logs',

  [PermissionKey.PERMISSIONS_READ]: 'View available permissions',

  [PermissionKey.ROLES_READ]: 'View tenant roles',
  [PermissionKey.ROLES_CREATE]: 'Create tenant roles',
  [PermissionKey.ROLES_UPDATE]: 'Update tenant roles',
  [PermissionKey.ROLES_DELETE]: 'Delete tenant roles',

  [PermissionKey.USERS_READ]: 'View tenant users',
  [PermissionKey.USERS_CREATE]: 'Create tenant users',
  [PermissionKey.USERS_UPDATE]: 'Update tenant users',
  [PermissionKey.USERS_SUSPEND]: 'Suspend or reactivate tenant users',
  [PermissionKey.USERS_DELETE]: 'Delete tenant users',
  [PermissionKey.USERS_RESTORE]: 'Restore tenant users',
};
