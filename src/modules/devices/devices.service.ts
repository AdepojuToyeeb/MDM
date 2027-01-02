import { filterInventory } from '../device-inventory/filter.js';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import {
  AuditAction,
  AuditActorType,
  AuditResourceType,
  DevicePlatform,
  DeviceManagementProvider,
  DeviceStatus,
  PermissionKey,
  SortOrder,
} from '../../constants/index.js';
import { ErrorCode } from '../../constants/error-codes.js';
import { Device } from '../../entities/device.entity.js';
import { lockActiveTenant } from '../../database/utils/active-tenant.js';
import { isUniqueViolation } from '../../database/utils/database-error.utils.js';
import { assertPermission } from '../../common/utils/auth.util.js';
import type {
  ReadScope,
  TenantAccessContext,
} from '../../common/types/tenants.type.js';
import type { PaginatedResponse } from '../../common/types/paginated-response.type.js';
import { AuditService } from '../audit-logs/audit.service.js';
import type { CreateDeviceDto } from './dto/create-device.dto.js';
import type { UpdateDeviceDto } from './dto/update-device.dto.js';
import type { ListedDeviceDto } from './dto/device-response.dto.js';
import {
  DeviceSortField,
  type ListDevicesDto,
} from './dto/list-devices.dto.js';
import { decisionTime } from '../enrollment-persistence/decision-time.js';
import { DeviceRuntimeState } from '../../entities/device-runtime-state.entity.js';
import { ranges, boundaries } from './connectivity.js';
import {
  toDeviceDetail,
  toDeviceResponse,
  toListedDevice,
} from './mapper/device.mapper.js';

const sortColumns: Record<DeviceSortField, string> = {
  name: 'device.name',
  serialNumber: 'device.serialNumber',
  assetTag: 'device.assetTag',
  manufacturer: 'device.manufacturer',
  model: 'device.model',
  status: 'device.status',
  createdAt: 'device.createdAt',
  updatedAt: 'device.updatedAt',
  lastSeenAt: 'device.lastSeenAt',
};
const editableFields = [
  'name',
  'serialNumber',
  'assetTag',
  'manufacturer',
  'model',
  'description',
] as const;

@Injectable()
export class DevicesService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly audit: AuditService,
  ) {}

  private async write(
    context: TenantAccessContext,
    permission: PermissionKey,
    operation: (manager: EntityManager) => Promise<Device>,
  ) {
    try {
      const result = await this.db.transaction(async (manager) => {
        assertPermission(context, permission);
        await lockActiveTenant(manager, context.tenantId);
        return operation(manager);
      });
      return toDeviceResponse(result);
    } catch (error) {
      if (isUniqueViolation(error, 'uq_devices_tenant_serial_number'))
        throw new ConflictException({
          code: 'DEVICE_SERIAL_NUMBER_ALREADY_EXISTS',
          message: 'Serial number already registered in this tenant',
        });
      if (isUniqueViolation(error, 'uq_devices_tenant_asset_tag'))
        throw new ConflictException({
          code: 'DEVICE_ASSET_TAG_ALREADY_EXISTS',
          message: 'Asset tag already registered in this tenant',
        });
      throw error;
    }
  }

  private record(
    manager: EntityManager,
    context: TenantAccessContext,
    id: string,
    action: AuditAction,
    metadata: Record<string, unknown>,
  ) {
    return this.audit.record(manager, {
      tenantId: context.tenantId,
      actorId: context.userId,
      actorType: AuditActorType.USER,
      action,
      resourceType: AuditResourceType.DEVICE,
      resourceId: id,
      requestId: context.requestId,
      metadata,
    });
  }

  create(context: TenantAccessContext, dto: CreateDeviceDto) {
    return this.write(
      context,
      PermissionKey.DEVICES_CREATE,
      async (manager) => {
        const repository = manager.getRepository(Device);
        const device = await repository.save(
          repository.create({
            tenantId: context.tenantId,
            name: dto.name,
            serialNumber: dto.serialNumber ?? null,
            assetTag: dto.assetTag ?? null,
            manufacturer: dto.manufacturer ?? null,
            model: dto.model ?? null,
            description: dto.description ?? null,
            platform: DevicePlatform.ANDROID,
            managementProvider: DeviceManagementProvider.CUSTOM_AGENT,
            status: DeviceStatus.PENDING_ENROLLMENT,
            firstEnrolledAt: null,
            lastSeenAt: null,
            decommissionedAt: null,
            decommissionedBy: null,
            decommissionReason: null,
            decommissionNotes: null,
          }),
        );
        await this.record(
          manager,
          context,
          device.id,
          AuditAction.DEVICE_REGISTERED,
          {
            status: device.status,
            platform: device.platform,
            managementProvider: device.managementProvider,
          },
        );
        return device;
      },
    );
  }

  private async lookup(
    manager: EntityManager,
    tenantId: string,
    id: string,
    lock = false,
  ) {
    const device = await manager.getRepository(Device).findOne({
      where: { tenantId, id },
      lock: lock ? { mode: 'pessimistic_write' } : undefined,
    });
    if (!device)
      throw new NotFoundException({
        code: 'DEVICE_NOT_FOUND',
        message: 'Device not found',
      });
    return device;
  }

  async findOne(context: TenantAccessContext, id: string) {
    assertPermission(context, PermissionKey.DEVICES_READ);
    return this.db.transaction('REPEATABLE READ', async (m) => {
      const device = await this.lookup(m, context.tenantId, id);
      const runtime = await m.findOneBy(DeviceRuntimeState, {
        deviceId: device.id,
        tenantId: device.tenantId,
      });
      return toDeviceDetail(
        Object.assign(device, { runtime }),
        await decisionTime(m),
      );
    });
  }

  async findAll(
    scope: ReadScope,
    filters: ListDevicesDto,
  ): Promise<PaginatedResponse<ListedDeviceDto>> {
    assertPermission(scope, PermissionKey.DEVICES_READ);
    const { page, limit, search, manufacturer, sortBy, sortOrder } = filters;
    return this.db.transaction('REPEATABLE READ', async (m) => {
      const asOf = await decisionTime(m);
      const query = m
        .getRepository(Device)
        .createQueryBuilder('device')
        .innerJoin('device.tenant', 'tenant')
        .leftJoinAndMapOne(
          'device.runtime',
          DeviceRuntimeState,
          'runtime',
          'runtime.deviceId=device.id AND runtime.tenantId=device.tenantId',
        )
        .addSelect(['tenant.id', 'tenant.name']);
      filterInventory(query, scope, filters);
      if (filters.connectivityStatus)
        query.andWhere(ranges[filters.connectivityStatus], boundaries(asOf));
      if (scope.kind === 'tenant')
        query.andWhere('device.tenantId = :tenantId', {
          tenantId: scope.tenantId,
        });
      for (const field of [
        'status',
        'platform',
        'managementProvider',
      ] as const) {
        if (filters[field] !== undefined)
          query.andWhere(`device.${field} = :${field}`, {
            [field]: filters[field],
          });
      }
      if (manufacturer)
        query.andWhere('lower(device.manufacturer) = lower(:manufacturer)', {
          manufacturer,
        });
      if (search) {
        const literal = search.replace(/[!%_]/g, '!$&');
        query.andWhere(
          `(device.name ILIKE :pattern ESCAPE '!' OR device.serialNumber ILIKE :pattern ESCAPE '!' OR device.assetTag ILIKE :pattern ESCAPE '!')`,
          { pattern: '%' + literal + '%' },
        );
      }
      const direction = sortOrder === SortOrder.ASC ? 'ASC' : 'DESC';
      const column = sortColumns[sortBy ?? DeviceSortField.CREATED_AT];
      // The tenant join is many-to-one, so each row is a single device.
      const [devices, total] = await query
        .orderBy(column, direction, 'NULLS LAST')
        .addOrderBy('device.id', direction)
        .offset((page - 1) * limit)
        .limit(limit)
        .getManyAndCount();
      return {
        data: devices.map((d) => toListedDevice(d, asOf)),
        total,
        page,
        limit,
      };
    });
  }

  update(context: TenantAccessContext, id: string, dto: UpdateDeviceDto) {
    return this.write(
      context,
      PermissionKey.DEVICES_UPDATE,
      async (manager) => {
        const supplied = editableFields.filter(
          (field) => dto[field] !== undefined,
        );
        if (!supplied.length)
          throw new BadRequestException({
            code: ErrorCode.NO_FIELDS_TO_UPDATE,
            message: 'No fields to update',
          });
        const current = await this.lookup(manager, context.tenantId, id, true);
        if (
          ![
            DeviceStatus.PENDING_ENROLLMENT,
            DeviceStatus.ACTIVE,
            DeviceStatus.SUSPENDED,
          ].includes(current.status)
        ) {
          throw new ConflictException({
            code: 'DEVICE_NOT_EDITABLE',
            message: 'Device cannot be edited in its current state',
          });
        }
        const changedFields = supplied.filter(
          (field) => dto[field] !== current[field],
        );
        if (!changedFields.length) return current;
        if (
          changedFields.includes('serialNumber') &&
          (current.status !== DeviceStatus.PENDING_ENROLLMENT ||
            current.firstEnrolledAt !== null)
        ) {
          throw new ConflictException({
            code: 'DEVICE_SERIAL_NUMBER_IMMUTABLE',
            message: 'Serial number cannot be changed after enrollment',
          });
        }
        const changes: UpdateDeviceDto = {};
        for (const field of changedFields) {
          if (field === 'name') changes.name = dto.name;
          else changes[field] = dto[field];
        }
        await manager
          .getRepository(Device)
          .update({ id, tenantId: context.tenantId }, changes);
        await this.record(
          manager,
          context,
          current.id,
          AuditAction.DEVICE_UPDATED,
          { changedFields },
        );
        return this.lookup(manager, context.tenantId, id);
      },
    );
  }
}
