import {
  Column,
  Entity,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  Check,
  Index,
  ForeignKey,
  Unique,
} from 'typeorm';
import { EnrollmentChallengePurpose } from '../constants/index.js';
import { Tenant } from './tenant.entity.js';
import { DeviceEnrollmentRequest } from './device-enrollment-request.entity.js';

@Entity('device_enrollment_challenges')
@ForeignKey(() => Tenant, ['tenantId'], ['id'], {
  name: 'fk_challenge_tenant_id',
  onDelete: 'RESTRICT',
  onUpdate: 'NO ACTION',
})
@ForeignKey(
  () => DeviceEnrollmentRequest,
  ['enrollmentRequestId', 'tenantId'],
  ['id', 'tenantId'],
  {
    name: 'fk_challenge_enrollment_request_id',
    onDelete: 'RESTRICT',
    onUpdate: 'NO ACTION',
  },
)
@Check(
  'chk_challenge_digest',
  'challenge_hash COLLATE "C" ~ \'^[0-9a-f]{64}$\'',
)
@Check(
  'chk_challenge_expiry',
  'expires_at > created_at AND (consumed_at IS NULL OR (consumed_at >= created_at AND consumed_at < expires_at))',
)
@Unique('uq_challenge_digest', ['challengeHash'])
@Index('idx_challenge_request', [
  'tenantId',
  'enrollmentRequestId',
  'createdAt',
  'id',
])
@Index('idx_challenge_expiry', ['expiresAt'])
export class DeviceEnrollmentChallenge {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'enrollment_request_id', type: 'uuid' })
  enrollmentRequestId!: string;

  @Column({
    name: 'challenge_hash',
    type: 'varchar',
    length: 64,
    select: false,
  })
  challengeHash!: string;

  @Column({
    name: 'purpose',
    type: 'enum',
    enum: EnrollmentChallengePurpose,
    enumName: 'enrollment_challenge_purpose',
  })
  purpose!: EnrollmentChallengePurpose;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt!: Date;

  @Column({ name: 'consumed_at', type: 'timestamptz', nullable: true })
  consumedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
