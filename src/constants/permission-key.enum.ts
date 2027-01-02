export enum PermissionKey {
  ENROLLMENT_REQUESTS_READ = 'enrollment-requests:read',
  ENROLLMENT_REQUESTS_APPROVE = 'enrollment-requests:approve',
  ENROLLMENT_REQUESTS_APPROVE_BULK = 'enrollment-requests:approve-bulk',
  ENROLLMENT_REQUESTS_REJECT = 'enrollment-requests:reject',
  ENROLLMENT_REQUESTS_CANCEL = 'enrollment-requests:cancel',
  DEVICE_ENROLLMENTS_READ = 'device-enrollments:read',
  ENROLLMENT_SETTINGS_READ = 'enrollment-settings:read',
  ENROLLMENT_SETTINGS_UPDATE = 'enrollment-settings:update',
  ENROLLMENT_TOKENS_CREATE = 'enrollment-tokens:create',
  ENROLLMENT_TOKENS_CREATE_BULK = 'enrollment-tokens:create-bulk',
  ENROLLMENT_TOKENS_READ = 'enrollment-tokens:read',
  ENROLLMENT_TOKENS_REVOKE = 'enrollment-tokens:revoke',
  ENROLLMENT_TOKENS_REVOKE_ALL = 'enrollment-tokens:revoke-all',

  DEVICES_CREATE = 'devices:create',
  DEVICE_INVENTORY_READ = 'device-inventory:read',
  DEVICES_READ = 'devices:read',
  DEVICES_UPDATE = 'devices:update',

  PERMISSIONS_READ = 'permissions:read',

  ROLES_READ = 'roles:read',
  ROLES_CREATE = 'roles:create',
  ROLES_UPDATE = 'roles:update',
  ROLES_DELETE = 'roles:delete',

  USERS_READ = 'users:read',
  USERS_CREATE = 'users:create',
  USERS_UPDATE = 'users:update',
  USERS_SUSPEND = 'users:suspend',
  USERS_DELETE = 'users:delete',
  USERS_RESTORE = 'users:restore',

  AUDIT_LOGS_READ = 'audit-logs:read',
}
