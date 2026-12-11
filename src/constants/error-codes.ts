export const ErrorCode = {
  TENANT_SLUG_ALREADY_EXISTS: 'TENANT_SLUG_ALREADY_EXISTS',
  TENANT_NOT_FOUND: 'TENANT_NOT_FOUND',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];
