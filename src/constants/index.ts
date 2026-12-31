export enum TenantStatus {
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
}

export enum SortOrder {
  ASC = 'ASC',
  DESC = 'DESC',
}

export enum UserStatus {
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
}

export enum MembershipStatus {
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
}

export enum MembershipState {
  CURRENT = 'CURRENT',
  REMOVED = 'REMOVED',
  ALL = 'ALL',
}

export enum SystemRole {
  NONE = 'NONE',
  SYSTEM_ADMIN = 'SYSTEM_ADMIN',
}

export enum InvitationStatus {
  PENDING = 'PENDING',
  ACCEPTED = 'ACCEPTED',
  EXPIRED = 'EXPIRED',
  REVOKED = 'REVOKED',
}

export * from './enrollment.js';
export * from './enrollment-foundation.js';
export * from './device.enum.js';
export * from './permission-key.enum.js';
export * from './audit-action.enum.js';
export * from './permission-registry.js';
