import type { PermissionKey, SystemRole } from '../../constants/index.js';
import type { ReadScope } from './tenants.type.js';
import type { Request } from 'express';

export interface AuthenticatedIdentity {
  userId: string;
  sessionId: string;
  requestId: string | null;
  systemRole: SystemRole;
  tenantId: string | null;
  permissions: readonly PermissionKey[];
}

export interface AuthenticatedRequest extends Request {
  id: string | number;
  auth?: AuthenticatedIdentity;
  readScope?: ReadScope;
  tenantContextId?: string;
}
