import { PermissionKey } from './permission-key.enum.js';

export const PERMISSION_REGISTRY: Record<PermissionKey, string> = {
  [PermissionKey.ENROLLMENT_REQUESTS_READ]: 'Read enrollment attempts',
  [PermissionKey.ENROLLMENT_REQUESTS_APPROVE]: 'Approve verified enrollment requests',
  [PermissionKey.ENROLLMENT_REQUESTS_APPROVE_BULK]: 'Approve selected requests with individual approval authority',
  [PermissionKey.ENROLLMENT_REQUESTS_REJECT]: 'Reject verified requests',
  [PermissionKey.ENROLLMENT_REQUESTS_CANCEL]: 'Cancel pending requests',
  [PermissionKey.DEVICE_ENROLLMENTS_READ]: 'Read device enrollment history',
  [PermissionKey.ENROLLMENT_SETTINGS_READ]: 'Read tenant enrollment settings',
  [PermissionKey.ENROLLMENT_SETTINGS_UPDATE]: 'Configure, enable or pause tenant enrollment',
  [PermissionKey.ENROLLMENT_TOKENS_CREATE]: 'Issue enrollment tokens',
  [PermissionKey.ENROLLMENT_TOKENS_CREATE_BULK]: 'Issue multi-use enrollment tokens with creation permission',
  [PermissionKey.ENROLLMENT_TOKENS_READ]: 'Read enrollment token metadata',
  [PermissionKey.ENROLLMENT_TOKENS_REVOKE]: 'Revoke individual enrollment tokens',
  [PermissionKey.ENROLLMENT_TOKENS_REVOKE_ALL]: 'Revoke all outstanding enrollment tokens',

  [PermissionKey.DEVICES_CREATE]: 'Register tenant devices',
  [PermissionKey.DEVICE_INVENTORY_READ]:
    'View and filter reported device inventory',
  [PermissionKey.DEVICES_READ]: 'View registered tenant devices',
  [PermissionKey.DEVICES_UPDATE]: 'Edit registered device information',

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
