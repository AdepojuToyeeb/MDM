import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, FindOptionsWhere, IsNull, Repository } from 'typeorm';
import { CreateTenantDto } from './dto/create-tenant.dto.js';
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
  ) {}

  async create(dto: CreateTenantDto): Promise<Tenant> {
    const tenant = this.tenantRepository.create({
      name: dto.name,
      slug: dto.slug,
    });

    try {
      return await this.tenantRepository.save(tenant);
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
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async update(id: string, dto: UpdateTenantDto): Promise<Tenant> {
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
      const result = await this.tenantRepository.update(
        {
          id,
          deletedAt: IsNull(),
        },
        changes,
      );

      if (!result.affected) {
        throw new NotFoundException({
          code: ErrorCode.TENANT_NOT_FOUND,
          message: 'Tenant not found',
        });
      }
    } catch (error) {
      if (isUniqueViolation(error, 'uq_tenants_slug')) {
        throw new ConflictException({
          code: ErrorCode.TENANT_SLUG_ALREADY_EXISTS,
          message: 'Tenant slug already exists',
        });
      }

      throw error;
    }

    return this.findOne(id);
  }

  async updateStatus(id: string, dto: UpdateTenantStatusDto): Promise<Tenant> {
    const tenant = await this.findOne(id);

    if (tenant.status === dto.status) {
      return tenant;
    }

    const result = await this.tenantRepository.update(
      {
        id,
        deletedAt: IsNull(),
      },
      {
        status: dto.status,
      },
    );

    if (!result.affected) {
      throw new NotFoundException({
        code: ErrorCode.TENANT_NOT_FOUND,
        message: 'Tenant not found',
      });
    }

    return this.findOne(id);
  }

  async remove(id: string): Promise<void> {
  const result = await this.tenantRepository.softDelete({
    id,
    deletedAt: IsNull(),
  });

  if (!result.affected) {
    throw new NotFoundException({
      code: ErrorCode.TENANT_NOT_FOUND,
      message: 'Tenant not found',
    });
  }
}
}
