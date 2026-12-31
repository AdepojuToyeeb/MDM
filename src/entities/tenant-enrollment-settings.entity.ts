import {
  Entity,
  Column,
  PrimaryColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Check,
  ForeignKey,
} from 'typeorm';
import {
  EnrollmentMode,
  EnrollmentApprovalMode,
} from '../constants/enrollment.js';
import { Tenant } from './tenant.entity.js';

@Check(
  'chk_tenant_enrollment_settings_independent',
  "NOT require_independent_approval OR approval_mode='MANUAL'",
)
@Entity('tenant_enrollment_settings')
@Check(
  'chk_tenant_enrollment_settings_ttl',
  'default_token_ttl_minutes >= 1 AND default_token_ttl_minutes <= max_token_ttl_minutes AND max_token_ttl_minutes <= 43200',
)
@Check(
  'chk_tenant_enrollment_settings_uses',
  'default_token_uses >= 1 AND default_token_uses <= max_token_uses AND max_token_uses <= 10000',
)
@ForeignKey(() => Tenant, ['tenantId'], ['id'], {
  name: 'fk_tenant_enrollment_settings_tenant_id',
  onDelete: 'RESTRICT',
  onUpdate: 'NO ACTION',
})
export class TenantEnrollmentSettings {
  @PrimaryColumn({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'enabled', type: 'boolean', default: false })
  enabled!: boolean;

  @Column({
    name: 'enrollment_mode',
    type: 'enum',
    enum: EnrollmentMode,
    enumName: 'enrollment_mode',
    default: EnrollmentMode.PRE_REGISTERED_ONLY,
  })
  enrollmentMode!: EnrollmentMode;

  @Column({
    name: 'approval_mode',
    type: 'enum',
    enum: EnrollmentApprovalMode,
    enumName: 'enrollment_approval_mode',
    default: EnrollmentApprovalMode.MANUAL,
  })
  approvalMode!: EnrollmentApprovalMode;

  @Column({ name: 'require_serial_number', type: 'boolean', default: false })
  requireSerialNumber!: boolean;

  @Column({
    name: 'require_independent_approval',
    type: 'boolean',
    default: false,
  })
  requireIndependentApproval!: boolean;

  @Column({ name: 'default_token_ttl_minutes', type: 'integer', default: 1440 })
  defaultTokenTtlMinutes!: number;

  @Column({ name: 'max_token_ttl_minutes', type: 'integer', default: 10080 })
  maxTokenTtlMinutes!: number;

  @Column({ name: 'default_token_uses', type: 'integer', default: 1 })
  defaultTokenUses!: number;

  @Column({ name: 'max_token_uses', type: 'integer', default: 100 })
  maxTokenUses!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
