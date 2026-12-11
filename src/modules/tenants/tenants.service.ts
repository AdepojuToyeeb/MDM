import { Injectable, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreateTenantDto } from './dto/create-tenant.dto.js';
import { Tenant } from '../../entities/tenant.entity.js';
import { isUniqueViolation } from '../../database/utils/database-error.utils.js';
import { ErrorCode } from '../../constants/error-codes.js';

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
}
