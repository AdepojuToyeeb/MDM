import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

import {
  AuditAction,
  AuditActorType,
  AuditResourceType,
} from '../constants/audit-action.enum.js';

@Entity('audit_logs')
@Index('idx_audit_logs_tenant_created_at_id', ['tenantId', 'createdAt', 'id'])
@Index('idx_audit_logs_created_at_id', ['createdAt', 'id'])
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({
    name: 'tenant_id',
    type: 'uuid',
    nullable: true,
  })
  tenantId!: string | null;

  @Column({
    name: 'actor_id',
    type: 'uuid',
    nullable: true,
  })
  actorId!: string | null;

  @Column({
    name: 'actor_type',
    type: 'varchar',
    length: 30,
  })
  actorType!: AuditActorType;

  @Column({
    type: 'varchar',
    length: 100,
  })
  action!: AuditAction;

  @Column({
    name: 'resource_type',
    type: 'varchar',
    length: 50,
  })
  resourceType!: AuditResourceType;

  @Column({
    name: 'resource_id',
    type: 'uuid',
    nullable: true,
  })
  resourceId!: string | null;

  @Column({
    type: 'jsonb',
    default: () => "'{}'::jsonb",
  })
  metadata!: Record<string, unknown>;

  @Column({
    name: 'request_id',
    type: 'varchar',
    length: 128,
    nullable: true,
  })
  requestId!: string | null;

  @CreateDateColumn({
    name: 'created_at',
    type: 'timestamptz',
  })
  createdAt!: Date;
}
