import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  Unique,
} from 'typeorm';

import type { Relation } from 'typeorm';
import { BaseModel } from './base.entity.js';
import { Tenant } from './tenant.entity.js';
import { TenantMembership } from './tenant-membership.entity.js';
import { RolePermission } from './role-permission.entity.js';

@Entity('roles')
@Unique('uq_roles_tenant_id_name', ['tenantId', 'name'])
@Unique('uq_roles_tenant_id_id', ['tenantId', 'id'])
export class Role extends BaseModel {
  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 100 })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @ManyToOne(() => Tenant, (tenant) => tenant.roles, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({
    name: 'tenant_id',
    foreignKeyConstraintName: 'fk_roles_tenant_id',
  })
  tenant?: Relation<Tenant>;

  @OneToMany(
    () => RolePermission,
    (rolePermission) => rolePermission.role,
  )
  rolePermissions?: Relation<RolePermission[]>;

  @OneToMany(
    () => TenantMembership,
    (membership) => membership.role,
  )
  memberships?: Relation<TenantMembership[]>;
}