import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToOne,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { MembershipStatus } from '../constants/index.js';
import { BaseModel } from './base.entity.js';
import { Tenant } from './tenant.entity.js';
import { User } from './user.entity.js';
import { Role } from './role.entity.js';

@Entity('tenant_memberships')
@Index('idx_tenant_memberships_tenant_id', ['tenantId'])
export class TenantMembership extends BaseModel {
  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'role_id', type: 'uuid' })
  roleId!: string;

  @ManyToOne(() => Role, (role) => role.memberships, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn([
    {
      name: 'tenant_id',
      referencedColumnName: 'tenantId',
      foreignKeyConstraintName: 'fk_memberships_tenant_role',
    },
    {
      name: 'role_id',
      referencedColumnName: 'id',
      foreignKeyConstraintName: 'fk_memberships_tenant_role',
    },
  ])
  role?: Relation<Role>;

  @Column({
    type: 'enum',
    enum: MembershipStatus,
    default: MembershipStatus.ACTIVE,
  })
  status!: MembershipStatus;

  // RESTRICT: a user or tenant row cannot be hard-deleted while memberships
  // still reference it. Soft deletes are UPDATEs and are not affected.
  //
  // A user has at most one membership. As the owning side of a one-to-one,
  // TypeORM adds a UNIQUE constraint on user_id. It cannot be given a custom
  // name, so it is REL_7427b391abdef33b40124c1582. Its index also serves
  // lookups by user_id, so there is no separate index on that column.
  @OneToOne(() => User, (user) => user.membership, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({
    name: 'user_id',
    foreignKeyConstraintName: 'fk_tenant_memberships_user_id',
  })
  user?: Relation<User>;

  @ManyToOne(() => Tenant, (tenant) => tenant.memberships, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({
    name: 'tenant_id',
    foreignKeyConstraintName: 'fk_tenant_memberships_tenant_id',
  })
  tenant?: Relation<Tenant>;
}
