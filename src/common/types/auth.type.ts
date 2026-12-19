import type { PermissionKey, PlatformRole } from '../../constants/index.js';
import type { ReadScope } from './tenants.type.js';
import type { Request } from 'express';

export interface AuthenticatedIdentity {
  userId: string;
  sessionId: string;
  platformRole: PlatformRole;
  tenantId: string | null;
  permissions: readonly PermissionKey[];
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthenticatedIdentity;
  readScope?: ReadScope;
  tenantContextId?: string;
}
