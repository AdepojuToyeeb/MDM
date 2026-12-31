import {
  Column,
  Entity,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  Check,
  Index,
  ForeignKey,
  UpdateDateColumn,
  Unique,
} from 'typeorm';
import {
  DeviceKeyAlgorithm,
  EnrollmentRequestStatus,
  EnrollmentApprovalMode,
  EnrollmentRejectionReason,
} from '../constants/index.js';
import { Tenant } from './tenant.entity.js';
import { Device } from './device.entity.js';
import { DeviceEnrollmentToken } from './device-enrollment-token.entity.js';
import { User } from './user.entity.js';

@Entity('device_enrollment_requests')
@ForeignKey(() => Tenant, ['tenantId'], ['id'], {
  name: 'fk_request_tenant_id',
  onDelete: 'RESTRICT',
  onUpdate: 'NO ACTION',
})
@ForeignKey(() => Device, ['deviceId', 'tenantId'], ['id', 'tenantId'], {
  name: 'fk_request_device_id',
  onDelete: 'RESTRICT',
  onUpdate: 'NO ACTION',
})
@ForeignKey(
  () => DeviceEnrollmentToken,
  ['enrollmentTokenId', 'tenantId'],
  ['id', 'tenantId'],
  {
    name: 'fk_request_enrollment_token_id',
    onDelete: 'RESTRICT',
    onUpdate: 'NO ACTION',
  },
)
@ForeignKey(() => User, ['reviewedBy'], ['id'], {
  name: 'fk_request_reviewed_by',
  onDelete: 'RESTRICT',
  onUpdate: 'NO ACTION',
})
@Check('chk_request_public_key', "public_key ~ '[^[:space:]]'")
@Check(
  'chk_request_fingerprint',
  'public_key_fingerprint COLLATE "C" ~ \'^[0-9a-f]{64}$\'',
)
@Check(
  'chk_request_request_digest',
  'request_fingerprint COLLATE "C" ~ \'^[0-9a-f]{64}$\'',
)
@Check('chk_request_sdk', 'sdk_version IS NULL OR sdk_version > 0')
@Check(
  'chk_request_serial',
  'serial_number IS NULL OR (serial_number = btrim(serial_number) AND serial_number COLLATE "C" ~ \'^[ -~]+$\' AND serial_number COLLATE "C" !~ \'[a-z]\')',
)
@Check(
  'chk_request_verification',
  'verification_expires_at > created_at AND (verified_at IS NULL OR (verified_at >= created_at AND verified_at < verification_expires_at))',
)
@Check(
  'chk_request_reservation',
  "(reserved_at IS NULL AND reservation_expires_at IS NULL) OR (reserved_at IS NOT NULL AND reservation_expires_at IS NOT NULL AND verified_at IS NOT NULL AND reserved_at >= verified_at AND reservation_expires_at > reserved_at AND reservation_expires_at <= reserved_at + interval '24 hours')",
)
@Check(
  'chk_request_pending',
  "(status <> 'PENDING_VERIFICATION' OR verified_at IS NULL) AND (status <> 'PENDING_APPROVAL' OR (verified_at IS NOT NULL AND reserved_at IS NOT NULL AND approval_mode='MANUAL'))",
)
@Check(
  'chk_request_review',
  "(reviewed_by IS NULL AND reviewed_at IS NULL) OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND verified_at IS NOT NULL AND reviewed_at >= verified_at AND status IN ('COMPLETED','REJECTED'))",
)
@Check(
  'chk_request_completion',
  "(status <> 'COMPLETED' AND completed_at IS NULL) OR (status='COMPLETED' AND device_id IS NOT NULL AND verified_at IS NOT NULL AND completed_at IS NOT NULL AND completed_at >= verified_at AND (approval_mode='AUTOMATIC' OR reviewed_by IS NOT NULL) AND (reviewed_at IS NULL OR reviewed_at <= completed_at))",
)
@Check(
  'chk_request_rejection',
  "(status <> 'REJECTED' AND rejection_reason IS NULL AND rejection_notes IS NULL) OR (status='REJECTED' AND reviewed_by IS NOT NULL AND rejection_reason IS NOT NULL AND (rejection_reason <> 'OTHER' OR (rejection_notes IS NOT NULL AND rejection_notes ~ '[^[:space:]]')))",
)
@Check(
  'chk_request_cancel',
  "cancellation_reason IS NULL OR status='CANCELLED'",
)
@Check(
  'chk_request_approval',
  "NOT require_independent_approval OR approval_mode='MANUAL'",
)
@Unique('uq_request_tenant', ['id', 'tenantId'])
@Unique('uq_request_identity', ['id', 'tenantId', 'deviceId', 'installationId'])
@Unique('uq_request_idempotency', ['enrollmentTokenId', 'idempotencyKey'])
@Index('uq_request_pending_installation', ['tenantId', 'installationId'], {
  where: "status IN ('PENDING_VERIFICATION','PENDING_APPROVAL')",
  unique: true,
})
@Index('idx_request_history', ['tenantId', 'createdAt', 'id'])
@Index('idx_request_state', ['tenantId', 'status', 'createdAt', 'id'])
@Index('idx_request_device', ['tenantId', 'deviceId', 'createdAt', 'id'])
@Index(
  'idx_request_capacity',
  ['tenantId', 'enrollmentTokenId', 'reservationExpiresAt'],
  { where: "status='PENDING_APPROVAL'", unique: false },
)
@Index('idx_request_verification', ['tenantId', 'verificationExpiresAt'], {
  where: "status='PENDING_VERIFICATION'",
  unique: false,
})
@Index('idx_request_approval', ['tenantId', 'reservationExpiresAt'], {
  where: "status='PENDING_APPROVAL'",
  unique: false,
})
@Index('idx_request_key', ['tenantId', 'publicKeyFingerprint'])
export class DeviceEnrollmentRequest {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'enrollment_token_id', type: 'uuid' })
  enrollmentTokenId!: string;

  @Column({ name: 'device_id', type: 'uuid', nullable: true })
  deviceId!: string | null;

  @Column({ name: 'installation_id', type: 'uuid' })
  installationId!: string;

  @Column({ name: 'idempotency_key', type: 'uuid' })
  idempotencyKey!: string;

  @Column({ name: 'request_fingerprint', type: 'varchar', length: 64 })
  requestFingerprint!: string;

  @Column({ name: 'public_key', type: 'text', select: false })
  publicKey!: string;

  @Column({ name: 'public_key_fingerprint', type: 'varchar', length: 64 })
  publicKeyFingerprint!: string;

  @Column({
    name: 'key_algorithm',
    type: 'enum',
    enum: DeviceKeyAlgorithm,
    enumName: 'device_key_algorithm',
  })
  keyAlgorithm!: DeviceKeyAlgorithm;

  @Column({
    name: 'manufacturer',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  manufacturer!: string | null;

  @Column({ name: 'model', type: 'varchar', length: 150, nullable: true })
  model!: string | null;

  @Column({
    name: 'serial_number',
    type: 'varchar',
    length: 150,
    nullable: true,
  })
  serialNumber!: string | null;

  @Column({
    name: 'android_version',
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  androidVersion!: string | null;

  @Column({ name: 'sdk_version', type: 'integer', nullable: true })
  sdkVersion!: number | null;

  @Column({
    name: 'agent_version',
    type: 'varchar',
    length: 50,
    nullable: true,
  })
  agentVersion!: string | null;

  @Column({
    name: 'status',
    type: 'enum',
    enum: EnrollmentRequestStatus,
    enumName: 'enrollment_request_status',
    default: EnrollmentRequestStatus.PENDING_VERIFICATION,
  })
  status!: EnrollmentRequestStatus;

  @Column({
    name: 'approval_mode',
    type: 'enum',
    enum: EnrollmentApprovalMode,
    enumName: 'enrollment_approval_mode',
  })
  approvalMode!: EnrollmentApprovalMode;

  @Column({
    name: 'require_independent_approval',
    type: 'boolean',
    default: false,
  })
  requireIndependentApproval!: boolean;

  @Column({ name: 'verified_at', type: 'timestamptz', nullable: true })
  verifiedAt!: Date | null;

  @Column({ name: 'verification_expires_at', type: 'timestamptz' })
  verificationExpiresAt!: Date;

  @Column({ name: 'reserved_at', type: 'timestamptz', nullable: true })
  reservedAt!: Date | null;

  @Column({
    name: 'reservation_expires_at',
    type: 'timestamptz',
    nullable: true,
  })
  reservationExpiresAt!: Date | null;

  @Column({ name: 'reviewed_by', type: 'uuid', nullable: true })
  reviewedBy!: string | null;

  @Column({ name: 'reviewed_at', type: 'timestamptz', nullable: true })
  reviewedAt!: Date | null;

  @Column({
    name: 'rejection_reason',
    type: 'enum',
    enum: EnrollmentRejectionReason,
    enumName: 'enrollment_rejection_reason',
    nullable: true,
  })
  rejectionReason!: EnrollmentRejectionReason | null;

  @Column({ name: 'rejection_notes', type: 'text', nullable: true })
  rejectionNotes!: string | null;

  @Column({
    name: 'cancellation_reason',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  cancellationReason!: string | null;

  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
