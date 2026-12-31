import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { AuditService } from '../audit-logs/audit.service.js';
import {
  PermissionKey,
  AuditAction,
  AuditActorType,
  AuditResourceType,
} from '../../constants/index.js';
import type { TenantAccessContext as Context } from '../../common/types/tenants.type.js';
import { assertPermission } from '../../common/utils/auth.util.js';
import { DeviceEnrollmentToken as Token } from '../../entities/device-enrollment-token.entity.js';
import { TenantEnrollmentSettings as Settings } from '../../entities/tenant-enrollment-settings.entity.js';
import { getSettings, proposeSettings } from './enrollment-policy.js';
import { settingsResponse } from './dto/enrollment-settings-response.dto.js';
import type { UpdateEnrollmentSettingsDto } from './dto/update-enrollment-settings.dto.js';
@Injectable()
export class EnrollmentSettingsService {
  constructor(
    private readonly db: DataSource,
    private readonly audit: AuditService,
  ) {}
  private record(
    manager: EntityManager,
    context: Context,
    action: AuditAction,
    resourceType: AuditResourceType,
    resourceId: string,
    metadata: Record<string, unknown>,
  ) {
    return this.audit.record(manager, {
      tenantId: context.tenantId,
      actorId: context.userId,
      actorType: AuditActorType.USER,
      requestId: context.requestId,
      action,
      resourceType,
      resourceId,
      metadata,
    });
  }
  async read(context: Context) {
    assertPermission(context, PermissionKey.ENROLLMENT_SETTINGS_READ);
    return settingsResponse(
      await getSettings(this.db.manager, context.tenantId),
    );
  }
  async update(context: Context, dto: UpdateEnrollmentSettingsDto) {
    assertPermission(context, PermissionKey.ENROLLMENT_SETTINGS_UPDATE);
    return this.db.transaction(async (manager) => {
      const current = await getSettings(manager, context.tenantId, true);
      const { next, changed } = proposeSettings(current, dto);
      if (!changed.length) return settingsResponse(current);
      let shortened = 0,
        exhausted = 0;
      if (next.maxTokenTtlMinutes < current.maxTokenTtlMinutes) {
        const ceiling = "created_at + :ttl * interval '1 minute'";
        shortened =
          (
            await manager
              .createQueryBuilder()
              .update(Token)
              .set({ expiryCeiling: () => ceiling })
              .where(
                'tenant_id=:id AND revoked_at IS NULL AND expiry_ceiling > ' +
                  ceiling,
                { id: context.tenantId, ttl: next.maxTokenTtlMinutes },
              )
              .execute()
          ).affected ?? 0;
      }
      if (next.maxTokenUses < current.maxTokenUses) {
        exhausted =
          (
            await manager
              .createQueryBuilder()
              .update(Token)
              .set({ exhaustedAt: () => 'clock_timestamp()' })
              .where(
                'tenant_id=:id AND revoked_at IS NULL AND exhausted_at IS NULL AND used_count >= :cap',
                { id: context.tenantId, cap: next.maxTokenUses },
              )
              .execute()
          ).affected ?? 0;
      }
      await manager.save(Settings, next);
      if (changed.includes('enabled'))
        await this.record(
          manager,
          context,
          next.enabled
            ? AuditAction.ENROLLMENT_ENABLED
            : AuditAction.ENROLLMENT_DISABLED,
          AuditResourceType.ENROLLMENT_SETTINGS,
          context.tenantId,
          {},
        );
      const fields = changed.filter((k) => k !== 'enabled');
      if (fields.length)
        await this.record(
          manager,
          context,
          AuditAction.ENROLLMENT_SETTINGS_UPDATED,
          AuditResourceType.ENROLLMENT_SETTINGS,
          context.tenantId,
          {
            changedFields: fields,
            before: Object.fromEntries(fields.map((k) => [k, current[k]])),
            after: Object.fromEntries(fields.map((k) => [k, next[k]])),
            shortened,
            exhausted,
          },
        );
      return settingsResponse(await getSettings(manager, context.tenantId));
    });
  }
}
