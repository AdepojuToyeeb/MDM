export const ErrorCode = {
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  TENANT_SLUG_ALREADY_EXISTS: 'TENANT_SLUG_ALREADY_EXISTS',
  TENANT_NOT_FOUND: 'TENANT_NOT_FOUND',
  NO_FIELDS_TO_UPDATE: 'NO_FIELDS_TO_UPDATE',
} as const;

export type ErrorCode =
  (typeof ErrorCode)[keyof typeof ErrorCode];