import {
  AuditAction,
  AuditActorType,
  AuditResourceType,
} from '../../constants/audit-action.enum.js';

export interface AuditEvent {
  tenantId: string | null;
  actorId: string | null;
  actorType: AuditActorType;
  action: AuditAction;
  resourceType: AuditResourceType;
  resourceId: string | null;
  metadata?: Record<string, unknown>;
  requestId?: string | null;
}
