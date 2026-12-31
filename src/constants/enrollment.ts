export enum EnrollmentMode {
  PRE_REGISTERED_ONLY = 'PRE_REGISTERED_ONLY',
  TOKEN_ONLY = 'TOKEN_ONLY',
  HYBRID = 'HYBRID',
}

export enum EnrollmentApprovalMode {
  AUTOMATIC = 'AUTOMATIC',
  MANUAL = 'MANUAL',
}

export enum EnrollmentTokenType {
  SINGLE_USE = 'SINGLE_USE',
  MULTI_USE = 'MULTI_USE',
}

export enum EnrollmentTokenStatus {
  ACTIVE = 'ACTIVE',
  EXPIRED = 'EXPIRED',
  EXHAUSTED = 'EXHAUSTED',
  REVOKED = 'REVOKED',
}

export enum EnrollmentPath {
  EXISTING_ASSET = 'EXISTING_ASSET',
  NEW_ASSET = 'NEW_ASSET',
}
export const MIN_TOKEN_TTL_MINUTES = 1;
export const MAX_TOKEN_TTL_MINUTES = 43200;
export const MIN_TOKEN_USES = 1;
export const MAX_TOKEN_USES = 10000;
