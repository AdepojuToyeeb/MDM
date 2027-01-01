import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  Unique,
  Index,
  Check,
  type Relation,
} from 'typeorm';
import { BaseModel } from './base.entity.js';
import { Tenant } from './tenant.entity.js';
import { User } from './user.entity.js';
import {
  DevicePlatform,
  DeviceManagementProvider,
  DeviceStatus,
  DeviceDecommissionReason,
} from '../constants/device.enum.js';

@Entity('devices')
// Match the whitespace removed by JavaScript trim(), including NBSP and BOM.
@Check(
  'chk_devices_name',
  "name <> '' AND name = btrim(name, U&'\\0020\\0009\\000A\\000B\\000C\\000D\\00A0\\1680\\2000\\2001\\2002\\2003\\2004\\2005\\2006\\2007\\2008\\2009\\200A\\2028\\2029\\202F\\205F\\3000\\FEFF')",
)
@Check(
  'chk_devices_decommission',
  "(status = 'DECOMMISSIONED' AND decommissioned_at IS NOT NULL AND decommission_reason IS NOT NULL) OR (status <> 'DECOMMISSIONED' AND decommissioned_at IS NULL AND decommissioned_by IS NULL AND decommission_reason IS NULL AND decommission_notes IS NULL)",
)
@Check(
  'chk_devices_serial_number',
  'serial_number = btrim(serial_number) AND serial_number COLLATE "C" ~ \'^[ -~]+$\' AND serial_number COLLATE "C" !~ \'[a-z]\'',
)
@Check(
  'chk_devices_asset_tag',
  'asset_tag = btrim(asset_tag) AND asset_tag COLLATE "C" ~ \'^[ -~]+$\' AND asset_tag COLLATE "C" !~ \'[a-z]\'',
)
@Unique('uq_devices_tenant_serial_number', ['tenantId', 'serialNumber'])
@Unique('uq_devices_tenant_asset_tag', ['tenantId', 'assetTag'])
@Unique('uq_devices_id_tenant_id', ['id', 'tenantId'])
@Index('idx_devices_tenant_status', ['tenantId', 'status'])
@Index('idx_devices_tenant_created_at_id', ['tenantId', 'createdAt', 'id'])
@Index('idx_devices_created_at_id', ['createdAt', 'id'])
@Index('idx_devices_tenant_seen_id', ['tenantId', 'lastSeenAt', 'id'], {
  where: 'deleted_at IS NULL',
})
export class Device extends BaseModel {
  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'name', type: 'varchar', length: 150 })
  name!: string;

  @Column({
    name: 'serial_number',
    type: 'varchar',
    length: 150,
    nullable: true,
  })
  serialNumber!: string | null;

  @Column({ name: 'asset_tag', type: 'varchar', length: 100, nullable: true })
  assetTag!: string | null;

  @Column({
    name: 'manufacturer',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  manufacturer!: string | null;

  @Column({ name: 'model', type: 'varchar', length: 150, nullable: true })
  model!: string | null;

  @Column({ name: 'description', type: 'text', nullable: true })
  description!: string | null;

  @Column({
    name: 'platform',
    type: 'enum',
    enum: DevicePlatform,
    enumName: 'device_platform_enum',
    default: DevicePlatform.ANDROID,
  })
  platform!: DevicePlatform;

  @Column({
    name: 'management_provider',
    type: 'enum',
    enum: DeviceManagementProvider,
    enumName: 'device_management_provider_enum',
    default: DeviceManagementProvider.CUSTOM_AGENT,
  })
  managementProvider!: DeviceManagementProvider;

  @Column({
    name: 'status',
    type: 'enum',
    enum: DeviceStatus,
    enumName: 'device_status_enum',
    default: DeviceStatus.PENDING_ENROLLMENT,
  })
  status!: DeviceStatus;

  @Column({ name: 'first_enrolled_at', type: 'timestamptz', nullable: true })
  firstEnrolledAt!: Date | null;

  @Column({ name: 'last_seen_at', type: 'timestamptz', nullable: true })
  lastSeenAt!: Date | null;

  @Column({ name: 'decommissioned_at', type: 'timestamptz', nullable: true })
  decommissionedAt!: Date | null;

  @Column({ name: 'decommissioned_by', type: 'uuid', nullable: true })
  decommissionedBy!: string | null;

  @Column({
    name: 'decommission_reason',
    type: 'enum',
    enum: DeviceDecommissionReason,
    enumName: 'device_decommission_reason_enum',
    nullable: true,
  })
  decommissionReason!: DeviceDecommissionReason | null;

  @Column({ name: 'decommission_notes', type: 'text', nullable: true })
  decommissionNotes!: string | null;

  @ManyToOne(() => Tenant, {
    nullable: false,
    onDelete: 'RESTRICT',
    onUpdate: 'NO ACTION',
  })
  @JoinColumn({
    name: 'tenant_id',
    foreignKeyConstraintName: 'fk_devices_tenant_id',
  })
  tenant?: Relation<Tenant>;

  @ManyToOne(() => User, {
    nullable: true,
    onDelete: 'RESTRICT',
    onUpdate: 'NO ACTION',
  })
  @JoinColumn({
    name: 'decommissioned_by',
    foreignKeyConstraintName: 'fk_devices_decommissioned_by',
  })
  decommissioner?: Relation<User> | null;
}
