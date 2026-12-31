import { AuditService } from '../audit-logs/audit.service.js';
import {
  AuditAction,
  AuditActorType,
  AuditResourceType,
  TenantStatus,
} from '../../constants/index.js';
import type { AuthenticatedIdentity } from '../../common/types/auth.type.js';
import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, IsNull, Repository } from 'typeorm';
import { CreateTenantDto } from './dto/create-tenant.dto.js';
import { TenantEnrollmentSettings } from '../../entities/tenant-enrollment-settings.entity.js';
import { Tenant } from '../../entities/tenant.entity.js';
import { isUniqueViolation } from '../../database/utils/database-error.utils.js';
import { ErrorCode } from '../../constants/error-codes.js';
import { ListTenantsQueryDto } from './dto/get-tenants.dto.js';
import { PaginatedResponse } from '../../common/types/paginated-response.type.js';
import { UpdateTenantDto } from './dto/update-tenant.dto.js';
import { UpdateTenantStatusDto } from './dto/update-tenant-status.dto.js';

@Injectable()
export class TenantsService {
  constructor(
    @InjectRepository(Tenant)
    private readonly tenantRepository: Repository<Tenant>,
    private readonly auditService: AuditService,
  ) {}

  async create(
    dto: CreateTenantDto,
    identity: AuthenticatedIdentity,
  ): Promise<Tenant> {
    try {
      return await this.tenantRepository.manager.transaction(
        async (manager) => {
          const repository = manager.getRepository(Tenant);
          const tenant = await repository.save(
            repository.create({ name: dto.name, slug: dto.slug }),
          );
          await manager.insert(TenantEnrollmentSettings, { tenantId: tenant.id });
          await this.auditService.record(manager, {
            tenantId: tenant.id,
            actorId: identity.userId,
            actorType: AuditActorType.USER,
            action: AuditAction.TENANT_CREATED,
            resourceType: AuditResourceType.TENANT,
            resourceId: tenant.id,
            requestId: identity.requestId,
            metadata: { name: tenant.name, slug: tenant.slug },
          });
          return tenant;
        },
      );
    } catch (error) {
      if (isUniqueViolation(error, 'uq_tenants_slug')) {
        throw new ConflictException({
          code: ErrorCode.TENANT_SLUG_ALREADY_EXISTS,
          message: 'Tenant slug already exists',
        });
      }
      throw error;
    }
  }

  async findOne(id: string): Promise<Tenant> {
    const tenant = await this.tenantRepository.findOneBy({
      id,
    });

    if (!tenant) {
      throw new NotFoundException({
        code: ErrorCode.TENANT_NOT_FOUND,
        message: 'Tenant not found',
      });
    }

    return tenant;
  }

  async findAll(
    query: ListTenantsQueryDto,
  ): Promise<PaginatedResponse<Tenant>> {
    const { page, limit, status, search, sortOrder, sortBy } = query;

    const qb = this.tenantRepository.createQueryBuilder('tenant');

    if (status !== undefined) {
      qb.andWhere('tenant.status = :status', {
        status,
      });
    }

    if (search?.trim()) {
      qb.andWhere(
        new Brackets((subQuery) => {
          subQuery
            .where('tenant.name ILIKE :search')
            .orWhere('tenant.slug ILIKE :search');
        }),
        {
          search: `%${search.trim()}%`,
        },
      );
    }

    const [tenants, total] = await qb
      .addOrderBy(`tenant.${sortBy}`, sortOrder)
      .addOrderBy('tenant.id', sortOrder)
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data: tenants,
      total,
      page,
      limit,
    };
  }

  async update(
    id: string,
    dto: UpdateTenantDto,
    identity: AuthenticatedIdentity,
  ): Promise<Tenant> {
    const changes: Partial<Tenant> = {};

    if (dto.name !== undefined) {
      changes.name = dto.name;
    }

    if (dto.slug !== undefined) {
      changes.slug = dto.slug;
    }

    if (Object.keys(changes).length === 0) {
      throw new BadRequestException({
        code: ErrorCode.NO_FIELDS_TO_UPDATE,
        message: 'At least one field must be provided',
      });
    }

    try {
      return await this.tenantRepository.manager.transaction(
        async (manager) => {
          const repository = manager.getRepository(Tenant);
          const tenant = await repository.findOne({
            where: { id },
            lock: { mode: 'pessimistic_write' },
          });
          if (!tenant) {
            throw new NotFoundException({
              code: ErrorCode.TENANT_NOT_FOUND,
              message: 'Tenant not found',
            });
          }
          const previous = { name: tenant.name, slug: tenant.slug };
          const current = {
            name: dto.name ?? tenant.name,
            slug: dto.slug ?? tenant.slug,
          };
          if (current.name === previous.name && current.slug === previous.slug)
            return tenant;
          await repository.update({ id, deletedAt: IsNull() }, changes);
          await this.auditService.record(manager, {
            tenantId: id,
            actorId: identity.userId,
            actorType: AuditActorType.USER,
            action: AuditAction.TENANT_UPDATED,
            resourceType: AuditResourceType.TENANT,
            resourceId: id,
            requestId: identity.requestId,
            metadata: { previous, current },
          });
          return repository.findOneByOrFail({ id });
        },
      );
    } catch (error) {
      if (isUniqueViolation(error, 'uq_tenants_slug')) {
        throw new ConflictException({
          code: ErrorCode.TENANT_SLUG_ALREADY_EXISTS,
          message: 'Tenant slug already exists',
        });
      }
      throw error;
    }
  }

  async updateStatus(
    id: string,
    dto: UpdateTenantStatusDto,
    identity: AuthenticatedIdentity,
  ): Promise<Tenant> {
    return this.tenantRepository.manager.transaction(async (manager) => {
      const repository = manager.getRepository(Tenant);
      const tenant = await repository.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!tenant) {
        throw new NotFoundException({
          code: ErrorCode.TENANT_NOT_FOUND,
          message: 'Tenant not found',
        });
      }
      if (tenant.status === dto.status) return tenant;
      await repository.update(
        { id, deletedAt: IsNull() },
        { status: dto.status },
      );
      await this.auditService.record(manager, {
        tenantId: id,
        actorId: identity.userId,
        actorType: AuditActorType.USER,
        action:
          dto.status === TenantStatus.SUSPENDED
            ? AuditAction.TENANT_SUSPENDED
            : AuditAction.TENANT_REACTIVATED,
        resourceType: AuditResourceType.TENANT,
        resourceId: id,
        requestId: identity.requestId,
        metadata: { previousStatus: tenant.status, newStatus: dto.status },
      });
      return repository.findOneByOrFail({ id });
    });
  }

  async remove(id: string, identity: AuthenticatedIdentity): Promise<void> {
    await this.tenantRepository.manager.transaction(async (manager) => {
      const result = await manager
        .getRepository(Tenant)
        .softDelete({ id, deletedAt: IsNull() });
      if (!result.affected) {
        throw new NotFoundException({
          code: ErrorCode.TENANT_NOT_FOUND,
          message: 'Tenant not found',
        });
      }
      await this.auditService.record(manager, {
        tenantId: id,
        actorId: identity.userId,
        actorType: AuditActorType.USER,
        action: AuditAction.TENANT_DELETED,
        resourceType: AuditResourceType.TENANT,
        resourceId: id,
        requestId: identity.requestId,
      });
    });
  }
}
