import { NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { TenantStatus } from '../../constants/index.js';
import { Tenant } from '../../entities/tenant.entity.js';

// Hold the tenant active between the authorization check and transaction commit.
export async function lockActiveTenant(
  manager: EntityManager,
  tenantId: string,
): Promise<void> {
  const tenant = await manager.getRepository(Tenant).findOne({
    select: { id: true },
    where: { id: tenantId, status: TenantStatus.ACTIVE },
    lock: { mode: 'pessimistic_read' },
  });
  if (!tenant) {
    throw new NotFoundException({
      message: 'Active tenant not found',
      code: 'TENANT_NOT_FOUND',
    });
  }
}
