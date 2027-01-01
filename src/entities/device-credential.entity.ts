import {
  Unique,
  Column,
  Entity,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  Check,
  Index,
  ForeignKey,
  UpdateDateColumn,
} from 'typeorm';
import {
  DeviceKeyAlgorithm,
  DeviceCredentialStatus,
  DeviceCredentialRevocationReason,
} from '../constants/index.js';
import { Tenant } from './tenant.entity.js';
import { DeviceEnrollment } from './device-enrollment.entity.js';
import { User } from './user.entity.js';

@Entity('device_credentials')
@Unique('uq_credential_auth_binding', ['id', 'tenantId', 'enrollmentId'])
@ForeignKey(() => Tenant, ['tenantId'], ['id'], {
  name: 'fk_credential_tenant_id',
  onDelete: 'RESTRICT',
  onUpdate: 'NO ACTION',
})
@ForeignKey(
  () => DeviceEnrollment,
  ['enrollmentId', 'tenantId'],
  ['id', 'tenantId'],
  {
    name: 'fk_credential_enrollment_id',
    onDelete: 'RESTRICT',
    onUpdate: 'NO ACTION',
  },
)
@ForeignKey(() => User, ['revokedBy'], ['id'], {
  name: 'fk_credential_revoked_by',
  onDelete: 'RESTRICT',
  onUpdate: 'NO ACTION',
})
@Check('chk_credential_public_key', "public_key ~ '[^[:space:]]'")
@Check(
  'chk_credential_fingerprint',
  'public_key_fingerprint COLLATE "C" ~ \'^[0-9a-f]{64}$\'',
)
@Check(
  'chk_credential_state',
  "(status='ACTIVE' AND revoked_at IS NULL AND revoked_by IS NULL AND revocation_reason IS NULL) OR (status='REVOKED' AND revoked_at IS NOT NULL AND revoked_at >= issued_at AND revocation_reason IS NOT NULL)",
)
@Check(
  'chk_credential_time',
  '(expires_at IS NULL OR expires_at > issued_at) AND (last_used_at IS NULL OR last_used_at >= issued_at)',
)
@Index('uq_credential_active', ['enrollmentId'], {
  where: "status='ACTIVE'",
  unique: true,
})
@Index('uq_credential_active_key', ['publicKeyFingerprint'], {
  where: "status='ACTIVE'",
  unique: true,
})
@Index('idx_credential_history', ['tenantId', 'enrollmentId', 'issuedAt', 'id'])
export class DeviceCredential {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'enrollment_id', type: 'uuid' })
  enrollmentId!: string;

  @Column({ name: 'public_key', type: 'text', select: false })
  publicKey!: string;

  @Column({ name: 'public_key_fingerprint', type: 'varchar', length: 64 })
  publicKeyFingerprint!: string;

  @Column({
    name: 'algorithm',
    type: 'enum',
    enum: DeviceKeyAlgorithm,
    enumName: 'device_key_algorithm',
  })
  algorithm!: DeviceKeyAlgorithm;

  @Column({
    name: 'status',
    type: 'enum',
    enum: DeviceCredentialStatus,
    enumName: 'device_credential_status',
    default: DeviceCredentialStatus.ACTIVE,
  })
  status!: DeviceCredentialStatus;

  @Column({ name: 'issued_at', type: 'timestamptz', default: () => 'now()' })
  issuedAt!: Date;

  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true })
  expiresAt!: Date | null;

  @Column({ name: 'revoked_at', type: 'timestamptz', nullable: true })
  revokedAt!: Date | null;

  @Column({ name: 'revoked_by', type: 'uuid', nullable: true })
  revokedBy!: string | null;

  @Column({
    name: 'revocation_reason',
    type: 'enum',
    enum: DeviceCredentialRevocationReason,
    enumName: 'device_credential_revocation_reason',
    nullable: true,
  })
  revocationReason!: DeviceCredentialRevocationReason | null;

  @Column({ name: 'last_used_at', type: 'timestamptz', nullable: true })
  lastUsedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
