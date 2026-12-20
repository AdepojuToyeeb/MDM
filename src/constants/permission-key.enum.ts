export enum PermissionKey {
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
