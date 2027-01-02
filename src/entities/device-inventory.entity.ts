import {
  Entity,
  ForeignKey,
  Index,
  Check,
  Column,
  PrimaryColumn,
} from 'typeorm';
import { DeviceEnrollment } from './device-enrollment.entity.js';
@Entity('device_inventory')
@ForeignKey(
  () => DeviceEnrollment,
  ['enrollmentId', 'tenantId', 'deviceId', 'installationId'],
  ['id', 'tenantId', 'deviceId', 'installationId'],
  { name: 'fk_inv_binding', onDelete: 'RESTRICT', onUpdate: 'NO ACTION' },
)
@Index('idx_inventory_tenant_sdk', ['tenantId', 'sdkVersion'])
@Check('chk_inv_storage', 'available_storage_bytes <= total_storage_bytes')
@Check('chk_inv_abis', 'cardinality(supported_abis) BETWEEN 1 AND 16')
@Check('chk_inv_cpu_core_count', 'cpu_core_count BETWEEN 1 AND 1024')
@Check(
  'chk_inv_total_ram_bytes',
  'total_ram_bytes BETWEEN 0 AND 9007199254740991',
)
@Check(
  'chk_inv_total_storage_bytes',
  'total_storage_bytes BETWEEN 0 AND 9007199254740991',
)
@Check(
  'chk_inv_available_storage_bytes',
  'available_storage_bytes BETWEEN 0 AND 9007199254740991',
)
@Check('chk_inv_screen_width_pixels', 'screen_width_pixels BETWEEN 1 AND 65535')
@Check(
  'chk_inv_screen_height_pixels',
  'screen_height_pixels BETWEEN 1 AND 65535',
)
@Check('chk_inv_screen_density_dpi', 'screen_density_dpi BETWEEN 1 AND 10000')
@Check('chk_inv_os_name', "os_name IN ('Android')")
@Check('chk_inv_sdk_version', 'sdk_version BETWEEN 1 AND 1000')
@Check(
  'chk_inv_encryption_status',
  "encryption_status IN ('UNKNOWN','UNSUPPORTED','INACTIVE','ACTIVATING','ACTIVE','ACTIVE_DEFAULT_KEY','ACTIVE_PER_USER')",
)
@Check(
  'chk_inv_lock_task_mode',
  "lock_task_mode IN ('UNKNOWN','NONE','PINNED','LOCKED')",
)
@Check(
  'chk_inv_signing_key_security_level',
  "signing_key_security_level IN ('UNKNOWN','SOFTWARE','TRUSTED_HARDWARE','STRONGBOX')",
)
export class DeviceInventory {
  @PrimaryColumn({
    name: 'device_id',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_inv',
  })
  deviceId!: string;
  @Column({ name: 'tenant_id', type: 'uuid' }) tenantId!: string;
  @Column({ name: 'enrollment_id', type: 'uuid' }) enrollmentId!: string;
  @Column({ name: 'installation_id', type: 'uuid' }) installationId!: string;
  @Column({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
  @Column({ name: 'updated_at', type: 'timestamptz' }) updatedAt!: Date;
  @Column({ name: 'hardware_observed_at', type: 'timestamptz', nullable: true })
  hardwareObservedAt!: Date | null;
  @Column({ name: 'hardware_received_at', type: 'timestamptz', nullable: true })
  hardwareReceivedAt!: Date | null;
  @Column({ name: 'os_observed_at', type: 'timestamptz', nullable: true })
  osObservedAt!: Date | null;
  @Column({ name: 'os_received_at', type: 'timestamptz', nullable: true })
  osReceivedAt!: Date | null;
  @Column({ name: 'security_observed_at', type: 'timestamptz', nullable: true })
  securityObservedAt!: Date | null;
  @Column({ name: 'security_received_at', type: 'timestamptz', nullable: true })
  securityReceivedAt!: Date | null;
  @Column({
    name: 'manufacturer',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  manufacturer!: string | null;
  @Column({ name: 'brand', type: 'varchar', length: 100, nullable: true })
  brand!: string | null;
  @Column({ name: 'model', type: 'varchar', length: 150, nullable: true })
  model!: string | null;
  @Column({ name: 'product', type: 'varchar', length: 150, nullable: true })
  product!: string | null;
  @Column({
    name: 'device_codename',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  deviceCodename!: string | null;
  @Column({ name: 'supported_abis', type: 'text', array: true, nullable: true })
  supportedAbis!: string[] | null;
  @Column({ name: 'cpu_core_count', type: 'integer', nullable: true })
  cpuCoreCount!: number | null;
  @Column({
    name: 'total_ram_bytes',
    type: 'bigint',
    transformer: {
      to: (v: number | null) => v,
      from: (v: string | null) => (v === null ? null : Number(v)),
    },
    nullable: true,
  })
  totalRamBytes!: number | null;
  @Column({
    name: 'total_storage_bytes',
    type: 'bigint',
    transformer: {
      to: (v: number | null) => v,
      from: (v: string | null) => (v === null ? null : Number(v)),
    },
    nullable: true,
  })
  totalStorageBytes!: number | null;
  @Column({
    name: 'available_storage_bytes',
    type: 'bigint',
    transformer: {
      to: (v: number | null) => v,
      from: (v: string | null) => (v === null ? null : Number(v)),
    },
    nullable: true,
  })
  availableStorageBytes!: number | null;
  @Column({ name: 'screen_width_pixels', type: 'integer', nullable: true })
  screenWidthPixels!: number | null;
  @Column({ name: 'screen_height_pixels', type: 'integer', nullable: true })
  screenHeightPixels!: number | null;
  @Column({ name: 'screen_density_dpi', type: 'integer', nullable: true })
  screenDensityDpi!: number | null;
  @Column({ name: 'nfc_supported', type: 'boolean', nullable: true })
  nfcSupported!: boolean | null;
  @Column({ name: 'bluetooth_supported', type: 'boolean', nullable: true })
  bluetoothSupported!: boolean | null;
  @Column({ name: 'camera_supported', type: 'boolean', nullable: true })
  cameraSupported!: boolean | null;
  @Column({ name: 'fingerprint_supported', type: 'boolean', nullable: true })
  fingerprintSupported!: boolean | null;
  @Column({ name: 'gps_supported', type: 'boolean', nullable: true })
  gpsSupported!: boolean | null;
  @Column({ name: 'telephony_supported', type: 'boolean', nullable: true })
  telephonySupported!: boolean | null;
  @Column({ name: 'os_name', type: 'varchar', length: 24, nullable: true })
  osName!: string | null;
  @Column({
    name: 'android_version',
    type: 'varchar',
    length: 40,
    nullable: true,
  })
  androidVersion!: string | null;
  @Column({ name: 'sdk_version', type: 'integer', nullable: true })
  sdkVersion!: number | null;
  @Column({ name: 'security_patch_date', type: 'date', nullable: true })
  securityPatchDate!: string | null;
  @Column({ name: 'build_id', type: 'varchar', length: 128, nullable: true })
  buildId!: string | null;
  @Column({
    name: 'build_fingerprint',
    type: 'varchar',
    length: 512,
    nullable: true,
  })
  buildFingerprint!: string | null;
  @Column({
    name: 'kernel_version',
    type: 'varchar',
    length: 256,
    nullable: true,
  })
  kernelVersion!: string | null;
  @Column({
    name: 'current_locale',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  currentLocale!: string | null;
  @Column({ name: 'time_zone', type: 'varchar', length: 100, nullable: true })
  timeZone!: string | null;
  @Column({ name: 'device_admin_active', type: 'boolean', nullable: true })
  deviceAdminActive!: boolean | null;
  @Column({ name: 'device_owner', type: 'boolean', nullable: true })
  deviceOwner!: boolean | null;
  @Column({ name: 'profile_owner', type: 'boolean', nullable: true })
  profileOwner!: boolean | null;
  @Column({ name: 'device_secure', type: 'boolean', nullable: true })
  deviceSecure!: boolean | null;
  @Column({
    name: 'encryption_status',
    type: 'varchar',
    length: 24,
    nullable: true,
  })
  encryptionStatus!: string | null;
  @Column({ name: 'camera_disabled', type: 'boolean', nullable: true })
  cameraDisabled!: boolean | null;
  @Column({ name: 'screen_capture_disabled', type: 'boolean', nullable: true })
  screenCaptureDisabled!: boolean | null;
  @Column({
    name: 'usb_file_transfer_restricted',
    type: 'boolean',
    nullable: true,
  })
  usbFileTransferRestricted!: boolean | null;
  @Column({
    name: 'lock_task_mode',
    type: 'varchar',
    length: 24,
    nullable: true,
  })
  lockTaskMode!: string | null;
  @Column({
    name: 'signing_key_security_level',
    type: 'varchar',
    length: 24,
    nullable: true,
  })
  signingKeySecurityLevel!: string | null;
}

@Entity('device_inventory_sync_states')
@ForeignKey(
  () => DeviceEnrollment,
  ['enrollmentId', 'tenantId', 'deviceId', 'installationId'],
  ['id', 'tenantId', 'deviceId', 'installationId'],
  { name: 'fk_inv_sync_binding', onDelete: 'RESTRICT', onUpdate: 'NO ACTION' },
)
@Check(
  'chk_inv_sync_section',
  "section IN ('HARDWARE','OPERATING_SYSTEM','SECURITY')",
)
@Check(
  'chk_inv_sync_revision',
  'accepted_revision BETWEEN 1 AND 2147483647 AND schema_version=1',
)
@Check('chk_inv_sync_digest', "accepted_payload_digest ~ '^[0-9a-f]{64}$'")
@Check(
  'chk_inv_sync_status',
  "collection_status IN ('COMPLETE','PARTIAL','UNAVAILABLE','FAILED')",
)
@Check(
  'chk_inv_sync_limits',
  "limitations <@ ARRAY['API_UNAVAILABLE','CAPABILITY_UNAVAILABLE','PERMISSION_UNAVAILABLE','COLLECTION_ERROR','KEY_INFORMATION_UNAVAILABLE']::text[] AND cardinality(limitations)<=5",
)
@Check(
  'chk_inv_sync_coverage',
  "(collection_status IN ('COMPLETE','PARTIAL'))=(cardinality(observed_fields)>0) AND (collection_status='COMPLETE')=(cardinality(limitations)=0)",
)
@Check(
  'chk_inv_sync_fields',
  "(section='HARDWARE' AND observed_fields <@ ARRAY['manufacturer','brand','model','product','deviceCodename','supportedAbis','cpuCoreCount','totalRamBytes','totalStorageBytes','availableStorageBytes','screenWidthPixels','screenHeightPixels','screenDensityDpi','nfcSupported','bluetoothSupported','cameraSupported','fingerprintSupported','gpsSupported','telephonySupported']::text[]) OR (section='OPERATING_SYSTEM' AND observed_fields <@ ARRAY['osName','androidVersion','sdkVersion','securityPatchDate','buildId','buildFingerprint','kernelVersion','currentLocale','timeZone']::text[]) OR (section='SECURITY' AND observed_fields <@ ARRAY['deviceAdminActive','deviceOwner','profileOwner','deviceSecure','encryptionStatus','cameraDisabled','screenCaptureDisabled','usbFileTransferRestricted','lockTaskMode','signingKeySecurityLevel']::text[])",
)
export class InventorySyncState {
  @Column({ name: 'device_id', type: 'uuid' }) deviceId!: string;
  @Column({ name: 'tenant_id', type: 'uuid' }) tenantId!: string;
  @PrimaryColumn({
    name: 'enrollment_id',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_inv_sync',
  })
  enrollmentId!: string;
  @Column({ name: 'installation_id', type: 'uuid' }) installationId!: string;
  @Column({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
  @Column({ name: 'updated_at', type: 'timestamptz' }) updatedAt!: Date;
  @PrimaryColumn({
    name: 'section',
    type: 'varchar',
    length: 20,
    primaryKeyConstraintName: 'pk_inv_sync',
  })
  section!: string;
  @Column({ name: 'schema_version', type: 'integer' }) schemaVersion!: number;
  @Column({ name: 'accepted_revision', type: 'integer' })
  acceptedRevision!: number;
  @Column({ name: 'accepted_payload_digest', type: 'varchar', length: 64 })
  acceptedPayloadDigest!: string;
  @Column({ name: 'collection_status', type: 'varchar', length: 16 })
  collectionStatus!: string;
  @Column({ name: 'limitations', type: 'text', array: true })
  limitations!: string[];
  @Column({ name: 'observed_fields', type: 'text', array: true })
  observedFields!: string[];
  @Column({ name: 'observed_at', type: 'timestamptz' }) observedAt!: Date;
  @Column({ name: 'received_at', type: 'timestamptz' }) receivedAt!: Date;
  @Column({
    name: 'last_successful_collection_at',
    type: 'timestamptz',
    nullable: true,
  })
  lastSuccessfulCollectionAt!: Date | null;
  @Column({
    name: 'last_complete_collection_at',
    type: 'timestamptz',
    nullable: true,
  })
  lastCompleteCollectionAt!: Date | null;
}
