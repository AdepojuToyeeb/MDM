import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { AuditService } from '../audit-logs/audit.service.js';
import {
  PermissionKey,
  AuditAction,
  AuditActorType,
  AuditResourceType,
  DeviceStatus,
  EnrollmentRequestStatus,
  EnrollmentTokenStatus,
} from '../../constants/index.js';
import type { TenantAccessContext as Context } from '../../common/types/tenants.type.js';
import { assertPermission } from '../../common/utils/auth.util.js';
import { DeviceEnrollmentRequest } from '../../entities/device-enrollment-request.entity.js';
import { DeviceEnrollmentToken as Token } from '../../entities/device-enrollment-token.entity.js';
import { getSettings } from '../enrollment-settings/enrollment-policy.js';
import { Device } from '../../entities/device.entity.js';
import type { CreateEnrollmentTokenDto } from './dto/create-enrollment-token.dto.js';
import {
  ListEnrollmentTokensDto,
  TokenSortField,
} from './dto/list-enrollment-tokens.dto.js';
import {
  resolveIssuance,
  assertIssuancePermissions,
  evaluateToken,
  statusSql,
  policyParameters,
} from './token-policy.js';
import { generateEnrollmentToken } from './token-secret.js';
import { tokenResponse } from './token-response.js';

@Injectable()
export class EnrollmentTokensService {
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
  private async lookup(
    manager: EntityManager,
    context: Context,
    id: string,
    lock = false,
  ) {
    const row = await manager.findOne(Token, {
      where: { id, tenantId: context.tenantId },
      lock: lock ? { mode: 'pessimistic_write' } : undefined,
    });
    if (!row)
      throw new NotFoundException({
        code: 'ENROLLMENT_TOKEN_NOT_FOUND',
        message: 'Enrollment token not found',
      });
    return row;
  }
  create(context: Context, dto: CreateEnrollmentTokenDto) {
    assertPermission(context, PermissionKey.ENROLLMENT_TOKENS_CREATE);
    return this.db.transaction(async (manager) => {
      const settings = await getSettings(manager, context.tenantId, true);
      if (!settings.enabled)
        throw new ConflictException({
          code: 'ENROLLMENT_DISABLED',
          message: 'Enrollment is disabled',
        });
      const config = resolveIssuance(settings, dto);
      assertIssuancePermissions(context, config, dto.deviceId);
      if (dto.deviceId) {
        const device = await manager.findOne(Device, {
          where: { id: dto.deviceId, tenantId: context.tenantId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!device)
          throw new NotFoundException({
            code: 'DEVICE_NOT_FOUND',
            message: 'Device not found',
          });
        if (device.status !== DeviceStatus.PENDING_ENROLLMENT)
          throw new ConflictException({
            code: 'ENROLLMENT_TOKEN_DEVICE_NOT_ELIGIBLE',
            message: 'Device must be pending enrollment',
          });
        if (settings.requireSerialNumber && !device.serialNumber)
          throw new ConflictException({
            code: 'DEVICE_SERIAL_NUMBER_REQUIRED',
            message: 'Device requires a registered serial number',
          });
        if (
          await manager
            .createQueryBuilder(Token, 't')
            .where('tenant_id=:id AND device_id=:device', {
              id: context.tenantId,
              device: dto.deviceId,
            })
            .andWhere(
              '(' + statusSql + ")='ACTIVE'",
              policyParameters(settings, new Date()),
            )
            .getExists()
        )
          throw new ConflictException({
            code: 'ENROLLMENT_TOKEN_ALREADY_EXISTS',
            message: 'An outstanding authorization exists for this device',
          });
      }
      const now = new Date(),
        expiresAt = new Date(now.getTime() + 60000 * config.ttl);
      const { token, tokenHash } = generateEnrollmentToken();
      const { ttl: _ttl, ...snapshot } = config;
      const row = await manager.save(
        Token,
        manager.create(Token, {
          ...snapshot,
          name: dto.name,
          description: dto.description ?? null,
          deviceId: dto.deviceId ?? null,
          tenantId: context.tenantId,
          createdBy: context.userId,
          usedCount: 0,
          exhaustedAt: null,
          revokedAt: null,
          revokedBy: null,
          createdAt: now,
          expiresAt,
          expiryCeiling: expiresAt,
          tokenHash,
        }),
      );
      await this.record(
        manager,
        context,
        AuditAction.ENROLLMENT_TOKEN_CREATED,
        AuditResourceType.ENROLLMENT_TOKEN,
        row.id,
        {
          ...snapshot,
          expiresAt: expiresAt.toISOString(),
          deviceBound: !!dto.deviceId,
        },
      );
      return { ...tokenResponse(row, settings, now), token };
    });
  }
  // CHECK constraints enforce verification and the 24 hour cap. The response
  // evaluator discards all reservations when the token itself is terminal.
  private async reservations(
    manager: EntityManager,
    tenantId: string,
    rows: Token[],
    now: Date,
  ) {
    const counts = new Map<string, number>();
    if (!rows.length) return counts;
    const groups = await manager
      .createQueryBuilder(DeviceEnrollmentRequest, 'request')
      .select('request.enrollmentTokenId', 'id')
      .addSelect('COUNT(*)', 'count')
      .where('request.tenantId = :tenantId', { tenantId })
      .andWhere('request.enrollmentTokenId IN (:...ids)', {
        ids: rows.map((row) => row.id),
      })
      .andWhere('request.status = :state', {
        state: EnrollmentRequestStatus.PENDING_APPROVAL,
      })
      .andWhere(
        'request.reservedAt <= :now AND request.reservationExpiresAt > :now',
        { now },
      )
      .groupBy('request.enrollmentTokenId')
      .getRawMany<{ id: string; count: string }>();
    for (const group of groups) counts.set(group.id, Number(group.count));
    return counts;
  }
  read(context: Context, id: string) {
    assertPermission(context, PermissionKey.ENROLLMENT_TOKENS_READ);
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const row = await this.lookup(manager, context, id);
      const settings = await getSettings(manager, context.tenantId);
      const now = new Date();
      const counts = await this.reservations(
        manager,
        context.tenantId,
        [row],
        now,
      );
      return tokenResponse(row, settings, now, counts.get(row.id));
    });
  }
  list(context: Context, dto: ListEnrollmentTokensDto) {
    assertPermission(context, PermissionKey.ENROLLMENT_TOKENS_READ);
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const settings = await getSettings(manager, context.tenantId),
        now = new Date();
      const query = manager
        .createQueryBuilder(Token, 't')
        .where('t.tenantId=:tenantId', { tenantId: context.tenantId });
      for (const key of [
        'deviceId',
        'createdBy',
        'tokenType',
        'approvalMode',
      ] as const)
        if (dto[key])
          query.andWhere('t.' + key + ' = :' + key, { [key]: dto[key] });
      if (dto.search)
        query.andWhere("t.name ILIKE :search ESCAPE '!'", {
          search: '%' + dto.search.replace(/[!_%]/g, '!$&') + '%',
        });
      if (dto.status)
        query.andWhere('(' + statusSql + ')=:status', {
          ...policyParameters(settings, now),
          status: dto.status,
        });
      const sort = Object.values(TokenSortField).includes(dto.sortBy)
        ? dto.sortBy
        : TokenSortField.CREATED_AT;
      const order = dto.sortOrder === 'ASC' ? 'ASC' : 'DESC';
      const [rows, total] = await query
        .orderBy('t.' + sort, order)
        .addOrderBy('t.id', order)
        .skip((dto.page - 1) * dto.limit)
        .take(dto.limit)
        .getManyAndCount();
      const counts = await this.reservations(
        manager,
        context.tenantId,
        rows,
        now,
      );
      return {
        data: rows.map((row) =>
          tokenResponse(row, settings, now, counts.get(row.id)),
        ),
        total,
        page: dto.page,
        limit: dto.limit,
      };
    });
  }
  revoke(context: Context, id: string) {
    assertPermission(context, PermissionKey.ENROLLMENT_TOKENS_REVOKE);
    return this.db.transaction(async (manager) => {
      const settings = await getSettings(manager, context.tenantId, true),
        row = await this.lookup(manager, context, id, true),
        now = new Date();
      if (
        evaluateToken(row, settings, now).status !==
        EnrollmentTokenStatus.ACTIVE
      )
        return;
      await manager.update(
        Token,
        { tenantId: context.tenantId, id },
        { revokedAt: now, revokedBy: context.userId },
      );
      await this.record(
        manager,
        context,
        AuditAction.ENROLLMENT_TOKEN_REVOKED,
        AuditResourceType.ENROLLMENT_TOKEN,
        id,
        { tokenType: row.tokenType },
      );
    });
  }
  revokeAll(context: Context, confirm: boolean) {
    assertPermission(context, PermissionKey.ENROLLMENT_TOKENS_REVOKE_ALL);
    if (confirm !== true)
      throw new BadRequestException({
        code: 'ENROLLMENT_TOKEN_BULK_CONFIRMATION_REQUIRED',
        message: 'Explicit confirmation is required',
      });
    return this.db.transaction(async (manager) => {
      const settings = await getSettings(manager, context.tenantId, true),
        now = new Date();
      const { affected } = await manager
        .createQueryBuilder()
        .update(Token)
        .set({ revokedAt: now, revokedBy: context.userId })
        .where('tenant_id=:id', { id: context.tenantId })
        .andWhere(
          '(' + statusSql + ")='ACTIVE'",
          policyParameters(settings, now),
        )
        .execute();
      const revokedCount = affected ?? 0;
      if (revokedCount)
        await this.record(
          manager,
          context,
          AuditAction.ENROLLMENT_TOKENS_REVOKED_ALL,
          AuditResourceType.ENROLLMENT_SETTINGS,
          context.tenantId,
          { revokedCount },
        );
      return { revokedCount };
    });
  }
}
