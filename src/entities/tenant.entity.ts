import { Entity, Column, Unique } from 'typeorm';
import { TenantStatus } from '../constants/index.js';
import { BaseModel } from './base.entity.js';

@Entity('tenants')
@Unique('uq_tenants_slug', ['slug'])
export class Tenant extends BaseModel {
  @Column({ type: 'varchar', length: 255 })
  name!: string;

  @Column({
    type: 'varchar',
    length: 100,
  })
  slug!: string;

  @Column({
    type: 'enum',
    enum: TenantStatus,
    default: TenantStatus.ACTIVE,
  })
  status!: TenantStatus;
}
