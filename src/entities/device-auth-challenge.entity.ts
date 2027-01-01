import {
  Column,
  Entity,
  PrimaryGeneratedColumn,
  Check,
  ForeignKey,
  Index,
} from 'typeorm';
import { DeviceEnrollment } from './device-enrollment.entity.js';
import { DeviceCredential } from './device-credential.entity.js';

@Entity('device_auth_challenges')
@ForeignKey(
  () => DeviceEnrollment,
  ['enrollmentId', 'tenantId', 'deviceId', 'installationId'],
  ['id', 'tenantId', 'deviceId', 'installationId'],
  {
    name: 'fk_auth_challenge_enrollment',
    onDelete: 'RESTRICT',
    onUpdate: 'NO ACTION',
  },
)
@ForeignKey(
  () => DeviceCredential,
  ['credentialId', 'tenantId', 'enrollmentId'],
  ['id', 'tenantId', 'enrollmentId'],
  {
    name: 'fk_auth_challenge_credential',
    onDelete: 'RESTRICT',
    onUpdate: 'NO ACTION',
  },
)
@Check(
  'chk_auth_challenge_hash',
  `challenge_hash COLLATE "C" ~ '^[0-9a-f]{64}$'`,
)
@Check(
  'chk_auth_challenge_time',
  "expires_at > created_at AND expires_at <= created_at + interval '60 seconds' AND (consumed_at IS NULL OR (consumed_at >= created_at AND consumed_at < expires_at))",
)
@Index('idx_auth_challenge_expiry', ['expiresAt', 'id'])
@Index('idx_auth_challenge_consumed', ['consumedAt', 'id'], {
  where: 'consumed_at IS NOT NULL',
})
@Index('idx_auth_challenge_credential', ['credentialId', 'expiresAt'])
export class DeviceAuthChallenge {
  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'pk_device_auth_challenges',
  })
  id!: string;
  @Column({ name: 'tenant_id', type: 'uuid' }) tenantId!: string;
  @Column({ name: 'device_id', type: 'uuid' }) deviceId!: string;
  @Column({ name: 'enrollment_id', type: 'uuid' }) enrollmentId!: string;
  @Column({ name: 'credential_id', type: 'uuid' }) credentialId!: string;
  @Column({ name: 'installation_id', type: 'uuid' }) installationId!: string;
  @Column({
    name: 'challenge_hash',
    type: 'varchar',
    length: 64,
    select: false,
  })
  challengeHash!: string;
  @Column({ name: 'expires_at', type: 'timestamptz' }) expiresAt!: Date;
  @Column({ name: 'consumed_at', type: 'timestamptz', nullable: true })
  consumedAt!: Date | null;
  @Column({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
}
