import { Tenant } from '../../../entities/tenant.entity.js';
import type { TenantResponseDto } from '../dto/tenant-response.dto.js';

export function toTenantResponse(tenant: Tenant): TenantResponseDto {
  return {
    id: tenant.id,
    name: tenant.name,
    slug: tenant.slug,
    status: tenant.status,
    createdAt: tenant.createdAt,
    updatedAt: tenant.updatedAt,
  };
}
