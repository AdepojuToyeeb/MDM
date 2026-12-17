import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TenantMembership } from '../../entities/tenant-membership.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([TenantMembership])],
})
export class TenantMembershipsModule {}
