import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  Unique,
  Index,
  CreateDateColumn,
  UpdateDateColumn,
  Check,
  ForeignKey,
} from 'typeorm';
import {
  EnrollmentMode,
  EnrollmentApprovalMode,
  EnrollmentTokenType,
} from '../constants/enrollment.js';
import { Tenant } from './tenant.entity.js';
import { Device } from './device.entity.js';
import { User } from './user.entity.js';

@Check(
  'chk_device_enrollment_tokens_independent',
  "NOT require_independent_approval OR approval_mode='MANUAL'",
)
@Unique('uq_device_enrollment_tokens_id_tenant', ['id', 'tenantId'])
@Entity('device_enrollment_tokens')
@Check(
  'chk_device_enrollment_tokens_name',
  "name <> '' AND name = btrim(name, U&'\\0020\\0009\\000A\\000B\\000C\\000D\\00A0\\1680\\2000\\2001\\2002\\2003\\2004\\2005\\2006\\2007\\2008\\2009\\200A\\2028\\2029\\202F\\205F\\3000\\FEFF')",
)
@Check(
  'chk_device_enrollment_tokens_digest',
  'token_hash COLLATE "C" ~ \'^[0-9a-f]{64}$\'',
)
@Check(
  'chk_device_enrollment_tokens_uses',
  'max_uses BETWEEN 1 AND 10000 AND used_count BETWEEN 0 AND max_uses',
)
@Check(
  'chk_device_enrollment_tokens_type',
  "(token_type = 'SINGLE_USE' AND max_uses = 1) OR (token_type = 'MULTI_USE' AND max_uses >= 2 AND device_id IS NULL)",
)
@Check(
  'chk_device_enrollment_tokens_expiry',
  "expiry_ceiling > created_at AND expiry_ceiling <= expires_at AND expires_at <= created_at + interval '43200 minutes'",
)
@Check(
  'chk_device_enrollment_tokens_revocation',
  '(revoked_at IS NULL) = (revoked_by IS NULL) AND revoked_at >= created_at',
)
@Check('chk_device_enrollment_tokens_exhaustion', 'exhausted_at >= created_at')
@ForeignKey(() => Tenant, ['tenantId'], ['id'], {
  name: 'fk_device_enrollment_tokens_tenant_id',
  onDelete: 'RESTRICT',
  onUpdate: 'NO ACTION',
})
@ForeignKey(() => Device, ['deviceId', 'tenantId'], ['id', 'tenantId'], {
  name: 'fk_device_enrollment_tokens_device_tenant',
  onDelete: 'RESTRICT',
  onUpdate: 'NO ACTION',
})
@ForeignKey(() => User, ['createdBy'], ['id'], {
  name: 'fk_device_enrollment_tokens_created_by',
  onDelete: 'RESTRICT',
  onUpdate: 'NO ACTION',
})
@ForeignKey(() => User, ['revokedBy'], ['id'], {
  name: 'fk_device_enrollment_tokens_revoked_by',
  onDelete: 'RESTRICT',
  onUpdate: 'NO ACTION',
})
@Unique('uq_device_enrollment_tokens_token_hash', ['tokenHash'])
@Index('idx_device_enrollment_tokens_tenant_created_at_id', [
  'tenantId',
  'createdAt',
  'id',
])
@Index('idx_device_enrollment_tokens_tenant_device', ['tenantId', 'deviceId'])
@Index('idx_device_enrollment_tokens_tenant_expiry', [
  'tenantId',
  'expiryCeiling',
])
export class DeviceEnrollmentToken {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'device_id', type: 'uuid', nullable: true })
  deviceId!: string | null;

  @Column({ name: 'name', type: 'varchar', length: 150 })
  name!: string;

  @Column({ name: 'description', type: 'text', nullable: true })
  description!: string | null;

  @Column({ name: 'token_hash', type: 'varchar', length: 64, select: false })
  tokenHash!: string;

  @Column({
    name: 'token_type',
    type: 'enum',
    enum: EnrollmentTokenType,
    enumName: 'enrollment_token_type',
  })
  tokenType!: EnrollmentTokenType;

  @Column({
    name: 'approval_mode',
    type: 'enum',
    enum: EnrollmentApprovalMode,
    enumName: 'enrollment_approval_mode',
  })
  approvalMode!: EnrollmentApprovalMode;

  @Column({
    name: 'enrollment_mode',
    type: 'enum',
    enum: EnrollmentMode,
    enumName: 'enrollment_mode',
  })
  enrollmentMode!: EnrollmentMode;

  @Column({ name: 'require_serial_number', type: 'boolean' })
  requireSerialNumber!: boolean;

  @Column({
    name: 'require_independent_approval',
    type: 'boolean',
    default: false,
  })
  requireIndependentApproval!: boolean;

  @Column({ name: 'max_uses', type: 'integer' })
  maxUses!: number;

  @Column({ name: 'used_count', type: 'integer', default: 0 })
  usedCount!: number;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt!: Date;

  @Column({ name: 'expiry_ceiling', type: 'timestamptz' })
  expiryCeiling!: Date;

  @Column({ name: 'exhausted_at', type: 'timestamptz', nullable: true })
  exhaustedAt!: Date | null;

  @Column({ name: 'revoked_at', type: 'timestamptz', nullable: true })
  revokedAt!: Date | null;

  @Column({ name: 'revoked_by', type: 'uuid', nullable: true })
  revokedBy!: string | null;

  @Column({ name: 'created_by', type: 'uuid' })
  createdBy!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
