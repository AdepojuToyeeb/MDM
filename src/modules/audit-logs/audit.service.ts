import { isUUID } from 'class-validator';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, In, type EntityManager } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { User } from '../../entities/user.entity.js';
import { Role } from '../../entities/role.entity.js';
import { DeviceEnrollmentToken } from '../../entities/device-enrollment-token.entity.js';
import { Device } from '../../entities/device.entity.js';
import { Tenant } from '../../entities/tenant.entity.js';
import {
  PermissionKey,
  SystemRole,
  AuditResourceType,
} from '../../constants/index.js';
import { assertPermission } from '../../common/utils/auth.util.js';
import type { ReadScope } from '../../common/types/tenants.type.js';
import type { ListAuditLogsDto } from './dto/list-audit-logs.dto.js';
import type {
  AuditLogResponseDto,
  AuditActorDto,
  AuditResourceDto,
} from './dto/audit-log-response.dto.js';

import { AuditLog } from '../../entities/audit-log.entity.js';
import { AuditActorType } from '../../constants/index.js';
import type { AuditEvent } from '../../common/types/audit.type.js';

@Injectable()
export class AuditService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  private scopedQuery(scope: ReadScope) {
    assertPermission(scope, PermissionKey.AUDIT_LOGS_READ);
    const query = this.dataSource
      .getRepository(AuditLog)
      .createQueryBuilder('audit');
    if (scope.kind === 'tenant') {
      query.where('audit.tenantId = :tenantId', { tenantId: scope.tenantId });
    }
    return query;
  }

  async findAll(scope: ReadScope, filters: ListAuditLogsDto) {
    const query = this.scopedQuery(scope);

    const [from, to] = [filters.from, filters.to].map((timestamp) => {
      if (timestamp === undefined) return undefined;
      const milliseconds = Date.parse(timestamp);
      if (!Number.isFinite(milliseconds)) {
        throw new BadRequestException({
          message: 'Invalid audit timestamp',
          code: 'INVALID_TIMESTAMP',
        });
      }
      const fraction = (timestamp.match(/\.(\d+)/)?.[1] ?? '').padEnd(6, '0');
      return {
        // Normalize timezone offsets while retaining PostgreSQL microseconds.
        iso: new Date(milliseconds)
          .toISOString()
          .replace(/\.\d{3}Z$/, `.${fraction}Z`),
        microseconds: BigInt(milliseconds) * 1000n + BigInt(fraction.slice(3)),
      };
    });
    if (
      from !== undefined &&
      to !== undefined &&
      from.microseconds >= to.microseconds
    ) {
      throw new BadRequestException({
        message: 'from must be earlier than to',
        code: 'INVALID_DATE_RANGE',
      });
    }

    for (const field of [
      'action',
      'actorId',
      'actorType',
      'resourceType',
      'resourceId',
      'requestId',
    ] as const) {
      if (filters[field] !== undefined) {
        query.andWhere(`audit.${field} = :${field}`, {
          [field]: filters[field],
        });
      }
    }
    if (from !== undefined) {
      query.andWhere('audit.createdAt >= :from', { from: from.iso });
    }
    if (to !== undefined) {
      query.andWhere('audit.createdAt < :to', { to: to.iso });
    }
    const { page, limit } = filters;
    const [records, total] = await query
      .orderBy('audit.createdAt', 'DESC')
      .addOrderBy('audit.id', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    return { data: await this.enrich(scope, records), total, page, limit };
  }

  async findOne(scope: ReadScope, id: string): Promise<AuditLogResponseDto> {
    const record = await this.scopedQuery(scope)
      .andWhere('audit.id = :id', { id })
      .getOne();
    if (!record) {
      throw new NotFoundException({
        message: 'Audit log not found',
        code: 'AUDIT_LOG_NOT_FOUND',
      });
    }
    const [result] = await this.enrich(scope, [record]);
    return result;
  }

  private async enrich(
    scope: ReadScope,
    records: AuditLog[],
  ): Promise<AuditLogResponseDto[]> {
    if (records.length === 0) return [];
    const userIds = new Set<string>();
    const tokenIds = new Set<string>();
    const deviceIds = new Set<string>();
    const roleIds = new Set<string>();
    const tenantIds = new Set<string>();
    for (const record of records) {
      if (record.actorId) userIds.add(record.actorId);
      if (!record.resourceId) continue;
      switch (record.resourceType) {
        case AuditResourceType.USER:
        case AuditResourceType.ACCOUNT:
          userIds.add(record.resourceId);
          break;
        case AuditResourceType.DEVICE:
          deviceIds.add(record.resourceId);
          break;
        case AuditResourceType.ROLE:
          roleIds.add(record.resourceId);
          break;
        case AuditResourceType.ENROLLMENT_TOKEN:
          tokenIds.add(record.resourceId);
          break;
        case AuditResourceType.ENROLLMENT_SETTINGS:
        case AuditResourceType.TENANT:
          tenantIds.add(record.resourceId);
          break;
      }
    }

    const usersQuery = this.dataSource
      .getRepository(User)
      .createQueryBuilder('user')
      .select(['user.id', 'user.firstName', 'user.lastName']);
    if (scope.kind === 'tenant') {
      // withDeleted also includes removed memberships; accounts stay excluded below.
      usersQuery
        .withDeleted()
        .innerJoin(
          'user.membership',
          'membership',
          'membership.tenantId = :tenantId',
          { tenantId: scope.tenantId },
        )
        .andWhere('user.deletedAt IS NULL')
        .andWhere('user.systemRole = :ordinaryUser', {
          ordinaryUser: SystemRole.NONE,
        });
    }
    const visibleTenantIds = [...tenantIds].filter(
      (id) => scope.kind === 'global' || id === scope.tenantId,
    );
    const [users, roles, tenants, devices, tokens] = await Promise.all([
      userIds.size
        ? usersQuery
            .andWhere('user.id IN (:...userIds)', { userIds: [...userIds] })
            .getMany()
        : [],
      roleIds.size
        ? this.dataSource.getRepository(Role).find({
            select: { id: true, name: true },
            where: {
              id: In([...roleIds]),
              ...(scope.kind === 'tenant' ? { tenantId: scope.tenantId } : {}),
            },
          })
        : [],
      visibleTenantIds.length
        ? this.dataSource.getRepository(Tenant).find({
            select: { id: true, name: true },
            where: { id: In(visibleTenantIds) },
          })
        : [],
      deviceIds.size
        ? this.dataSource.getRepository(Device).find({
            select: { id: true, name: true },
            where: {
              id: In([...deviceIds]),
              ...(scope.kind === 'tenant' ? { tenantId: scope.tenantId } : {}),
            },
          })
        : [],
      tokenIds.size
        ? this.dataSource.getRepository(DeviceEnrollmentToken).find({
            select: { id: true, name: true },
            where: {
              id: In([...tokenIds]),
              ...(scope.kind === 'tenant' ? { tenantId: scope.tenantId } : {}),
            },
          })
        : [],
    ]);
    const people = new Map<string, AuditActorDto>(
      users.map((user) => [
        user.id,
        { id: user.id, firstName: user.firstName, lastName: user.lastName },
      ]),
    );
    const userNames = new Map<string, AuditResourceDto>(
      users.map((user) => [
        user.id,
        { id: user.id, name: `${user.firstName} ${user.lastName}` },
      ]),
    );
    const roleNames = new Map<string, AuditResourceDto>(
      roles.map((role) => [role.id, { id: role.id, name: role.name }]),
    );
    const tenantNames = new Map<string, AuditResourceDto>(
      tenants.map((tenant) => [
        tenant.id,
        { id: tenant.id, name: tenant.name },
      ]),
    );
    const deviceNames = new Map<string, AuditResourceDto>(
      devices.map((device) => [
        device.id,
        { id: device.id, name: device.name },
      ]),
    );
    const resources = new Map([
      [AuditResourceType.ENROLLMENT_SETTINGS, tenantNames],
      [
        AuditResourceType.ENROLLMENT_TOKEN,
        new Map(tokens.map((t) => [t.id, { id: t.id, name: t.name }])),
      ],
      [AuditResourceType.DEVICE, deviceNames],
      [AuditResourceType.USER, userNames],
      [AuditResourceType.ACCOUNT, userNames],
      [AuditResourceType.ROLE, roleNames],
      [AuditResourceType.TENANT, tenantNames],
    ]);

    return records.map((record) => ({
      id: record.id,
      tenantId: record.tenantId,
      actorId: record.actorId,
      actorType: record.actorType,
      actor: record.actorId ? (people.get(record.actorId) ?? null) : null,
      action: record.action,
      resourceType: record.resourceType,
      resourceId: record.resourceId,
      resource: record.resourceId
        ? (resources.get(record.resourceType)?.get(record.resourceId) ?? null)
        : null,
      metadata: record.metadata,
      requestId: record.requestId,
      createdAt: record.createdAt,
    }));
  }

  async record(manager: EntityManager, event: AuditEvent): Promise<void> {
    if (!manager.queryRunner?.isTransactionActive) {
      throw new Error(
        'Audit events must be recorded within an active transaction',
      );
    }

    if (!Object.values(AuditActorType).includes(event.actorType)) {
      throw new Error('Invalid audit actor type');
    }
    if (
      event.actorType === AuditActorType.USER &&
      (!event.actorId || !isUUID(event.actorId))
    ) {
      throw new Error('User audit events require a valid actor ID');
    }
    if (
      [
        AuditActorType.SYSTEM,
        AuditActorType.ENROLLMENT_ATTEMPT,
        AuditActorType.VERIFIED_INSTALLATION,
      ].includes(event.actorType) &&
      event.actorId !== null
    ) {
      throw new Error('System audit events must not identify a human actor');
    }
    if (
      event.actorType === AuditActorType.SERVICE &&
      event.actorId !== null &&
      !isUUID(event.actorId)
    ) {
      throw new Error('Service audit actor IDs must be UUIDs or null');
    }

    const repository = manager.getRepository(AuditLog);
    const auditLog = repository.create({
      tenantId: event.tenantId,
      actorId: event.actorId,
      actorType: event.actorType,
      action: event.action,
      resourceType: event.resourceType,
      resourceId: event.resourceId,
      metadata: event.metadata ?? {},
      requestId: event.requestId ?? null,
    });
    await repository.save(auditLog);
  }
}
