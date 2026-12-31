import {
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
  DeviceIdentifierType,
  OwnershipVerificationLevel,
  DeviceOwnershipClaimStatus,
} from '../constants/index.js';
import { Tenant } from './tenant.entity.js';
import { Device } from './device.entity.js';
import { User } from './user.entity.js';

@Entity('device_ownership_claims')
@ForeignKey(() => Tenant, ['tenantId'], ['id'], {
  name: 'fk_claim_tenant_id',
  onDelete: 'RESTRICT',
  onUpdate: 'NO ACTION',
})
@ForeignKey(() => Device, ['deviceId', 'tenantId'], ['id', 'tenantId'], {
  name: 'fk_claim_device_id',
  onDelete: 'RESTRICT',
  onUpdate: 'NO ACTION',
})
@ForeignKey(() => User, ['releasedBy'], ['id'], {
  name: 'fk_claim_released_by',
  onDelete: 'RESTRICT',
  onUpdate: 'NO ACTION',
})
@Check('chk_claim_digest', 'identifier_digest COLLATE "C" ~ \'^[0-9a-f]{64}$\'')
@Check('chk_claim_version', 'digest_key_version > 0')
@Check(
  'chk_claim_state',
  "(status='ACTIVE' AND released_at IS NULL AND released_by IS NULL) OR (status='RELEASED' AND released_at IS NOT NULL AND released_at >= claimed_at)",
)
@Index('idx_claim_lookup', [
  'identifierType',
  'digestKeyVersion',
  'identifierDigest',
])
@Index(
  'uq_claim_active',
  ['deviceId', 'identifierType', 'digestKeyVersion', 'identifierDigest'],
  { where: "status='ACTIVE'", unique: true },
)
@Index('idx_claim_history', ['tenantId', 'claimedAt', 'id'])
@Index('idx_claim_device', ['tenantId', 'deviceId', 'claimedAt', 'id'])
export class DeviceOwnershipClaim {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'device_id', type: 'uuid' })
  deviceId!: string;

  @Column({
    name: 'identifier_type',
    type: 'enum',
    enum: DeviceIdentifierType,
    enumName: 'device_identifier_type',
  })
  identifierType!: DeviceIdentifierType;

  @Column({
    name: 'identifier_digest',
    type: 'varchar',
    length: 64,
    select: false,
  })
  identifierDigest!: string;

  @Column({ name: 'digest_key_version', type: 'integer' })
  digestKeyVersion!: number;

  @Column({
    name: 'verification_level',
    type: 'enum',
    enum: OwnershipVerificationLevel,
    enumName: 'ownership_verification_level',
  })
  verificationLevel!: OwnershipVerificationLevel;

  @Column({
    name: 'status',
    type: 'enum',
    enum: DeviceOwnershipClaimStatus,
    enumName: 'device_ownership_claim_status',
    default: DeviceOwnershipClaimStatus.ACTIVE,
  })
  status!: DeviceOwnershipClaimStatus;

  @Column({ name: 'claimed_at', type: 'timestamptz', default: () => 'now()' })
  claimedAt!: Date;

  @Column({ name: 'released_at', type: 'timestamptz', nullable: true })
  releasedAt!: Date | null;

  @Column({ name: 'released_by', type: 'uuid', nullable: true })
  releasedBy!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
