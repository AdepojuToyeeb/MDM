import { Entity, Column, OneToMany, Unique } from 'typeorm';
import type { Relation } from 'typeorm';
import { TenantStatus } from '../constants/index.js';
import { BaseModel } from './base.entity.js';
import { TenantMembership } from './tenant-membership.entity.js';
import { Role } from './role.entity.js';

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

  @OneToMany(() => TenantMembership, (membership) => membership.tenant)
  memberships?: Relation<TenantMembership[]>;

  @OneToMany(() => Role, (role) => role.tenant)
  roles?: Relation<Role[]>;
}
