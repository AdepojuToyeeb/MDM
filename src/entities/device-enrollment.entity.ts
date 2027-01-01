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
  DeviceEnrollmentStatus,
  DeviceEnrollmentRevocationReason,
} from '../constants/index.js';
import { Tenant } from './tenant.entity.js';
import { Device } from './device.entity.js';
import { DeviceEnrollmentRequest } from './device-enrollment-request.entity.js';
import { User } from './user.entity.js';

@Entity('device_enrollments')
@Unique('uq_enrollment_auth_binding', [
  'id',
  'tenantId',
  'deviceId',
  'installationId',
])
@ForeignKey(() => Tenant, ['tenantId'], ['id'], {
  name: 'fk_enrollment_tenant_id',
  onDelete: 'RESTRICT',
  onUpdate: 'NO ACTION',
})
@ForeignKey(() => Device, ['deviceId', 'tenantId'], ['id', 'tenantId'], {
  name: 'fk_enrollment_device_id',
  onDelete: 'RESTRICT',
  onUpdate: 'NO ACTION',
})
@ForeignKey(
  () => DeviceEnrollmentRequest,
  ['enrollmentRequestId', 'tenantId', 'deviceId', 'installationId'],
  ['id', 'tenantId', 'deviceId', 'installationId'],
  {
    name: 'fk_enrollment_enrollment_request_id',
    onDelete: 'RESTRICT',
    onUpdate: 'NO ACTION',
  },
)
@ForeignKey(() => User, ['revokedBy'], ['id'], {
  name: 'fk_enrollment_revoked_by',
  onDelete: 'RESTRICT',
  onUpdate: 'NO ACTION',
})
@Check(
  'chk_enrollment_state',
  "(status='ACTIVE' AND revoked_at IS NULL AND revoked_by IS NULL AND revocation_reason IS NULL) OR (status='REVOKED' AND revoked_at IS NOT NULL AND revoked_at >= enrolled_at AND revocation_reason IS NOT NULL)",
)
@Unique('uq_enrollment_tenant', ['id', 'tenantId'])
@Unique('uq_enrollment_request', ['enrollmentRequestId'])
@Index('uq_enrollment_active_device', ['deviceId'], {
  where: "status='ACTIVE'",
  unique: true,
})
@Index('uq_enrollment_active_installation', ['tenantId', 'installationId'], {
  where: "status='ACTIVE'",
  unique: true,
})
@Index('idx_enrollment_device', ['tenantId', 'deviceId', 'enrolledAt', 'id'])
@Index('idx_enrollment_history', ['tenantId', 'enrolledAt', 'id'])
export class DeviceEnrollment {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'device_id', type: 'uuid' })
  deviceId!: string;

  @Column({ name: 'enrollment_request_id', type: 'uuid' })
  enrollmentRequestId!: string;

  @Column({ name: 'installation_id', type: 'uuid' })
  installationId!: string;

  @Column({
    name: 'status',
    type: 'enum',
    enum: DeviceEnrollmentStatus,
    enumName: 'device_enrollment_status',
    default: DeviceEnrollmentStatus.ACTIVE,
  })
  status!: DeviceEnrollmentStatus;

  @Column({ name: 'enrolled_at', type: 'timestamptz', default: () => 'now()' })
  enrolledAt!: Date;

  @Column({ name: 'revoked_at', type: 'timestamptz', nullable: true })
  revokedAt!: Date | null;

  @Column({ name: 'revoked_by', type: 'uuid', nullable: true })
  revokedBy!: string | null;

  @Column({
    name: 'revocation_reason',
    type: 'enum',
    enum: DeviceEnrollmentRevocationReason,
    enumName: 'device_enrollment_revocation_reason',
    nullable: true,
  })
  revocationReason!: DeviceEnrollmentRevocationReason | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
