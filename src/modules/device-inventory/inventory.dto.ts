import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsObject,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export const sections = ['HARDWARE', 'OPERATING_SYSTEM', 'SECURITY'] as const;
export type Section = (typeof sections)[number];
export const fields = {
  HARDWARE: [
    'availableStorageBytes',
    'bluetoothSupported',
    'brand',
    'cameraSupported',
    'cpuCoreCount',
    'deviceCodename',
    'fingerprintSupported',
    'gpsSupported',
    'manufacturer',
    'model',
    'nfcSupported',
    'product',
    'screenDensityDpi',
    'screenHeightPixels',
    'screenWidthPixels',
    'supportedAbis',
    'telephonySupported',
    'totalRamBytes',
    'totalStorageBytes',
  ],
  OPERATING_SYSTEM: [
    'androidVersion',
    'buildFingerprint',
    'buildId',
    'currentLocale',
    'kernelVersion',
    'osName',
    'sdkVersion',
    'securityPatchDate',
    'timeZone',
  ],
  SECURITY: [
    'cameraDisabled',
    'deviceAdminActive',
    'deviceOwner',
    'deviceSecure',
    'encryptionStatus',
    'lockTaskMode',
    'profileOwner',
    'screenCaptureDisabled',
    'signingKeySecurityLevel',
    'usbFileTransferRestricted',
  ],
} as const;
const statuses = ['COMPLETE', 'PARTIAL', 'UNAVAILABLE', 'FAILED'];
const limitations = [
  'API_UNAVAILABLE',
  'CAPABILITY_UNAVAILABLE',
  'PERMISSION_UNAVAILABLE',
  'COLLECTION_ERROR',
  'KEY_INFORMATION_UNAVAILABLE',
];
export const maxRevision = 2147483647;
const supplied = () => ValidateIf((_: unknown, v: unknown) => v !== undefined);
export class InventoryEnvelope {
  @ApiProperty({ enum: [1], type: 'integer' }) @IsInt() schemaVersion!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: maxRevision })
  @IsInt()
  @Min(1)
  @Max(maxRevision)
  revision!: number;
  @ApiProperty({
    format: 'date-time',
    description: 'Device clock with explicit offset, millisecond precision',
  })
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/)
  observedAt!: string;
  @ApiProperty({ enum: statuses }) @IsIn(statuses) collectionStatus!: string;
  @ApiProperty({ enum: limitations, isArray: true, maxItems: 5 })
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(5)
  @IsIn(limitations, { each: true })
  limitations!: string[];
}
export class InventoryAck {
  @ApiProperty({ enum: [...sections] }) section!: string;
  @ApiProperty({ type: 'integer' }) acceptedRevision!: number;
  @ApiProperty({
    description: 'Original database receipt',
    format: 'date-time',
  })
  receivedAt!: Date;
  @ApiProperty({ enum: ['ACCEPTED', 'ALREADY_ACCEPTED'] }) result!: string;
}
export class SectionState {
  @ApiProperty({ enum: [...sections] }) section!: string;
  @ApiProperty({ enum: [1], type: 'integer' }) schemaVersion!: number;
  @ApiProperty({ type: 'integer' }) acceptedRevision!: number;
  @ApiProperty({ enum: statuses }) collectionStatus!: string;
  @ApiProperty() receivedAt!: Date;
  @ApiProperty({ type: Date, nullable: true })
  lastCompleteCollectionAt!: Date | null;
}
export class SyncResponse {
  @ApiProperty({
    type: [SectionState],
    description: 'Never submitted sections omitted',
  })
  sections!: SectionState[];
}
class Observation {
  @ApiProperty({ enum: [...sections] }) section!: string;
  @ApiProperty({ enum: ['NEVER_REPORTED', ...statuses] })
  collectionStatus!: string;
  @ApiProperty({ type: Number, nullable: true }) acceptedRevision!:
    number | null;
  @ApiProperty({ type: Date, nullable: true }) observedAt!: Date | null;
  @ApiProperty({ type: Date, nullable: true }) receivedAt!: Date | null;
  @ApiProperty({ type: Date, nullable: true })
  lastSuccessfulCollectionAt!: Date | null;
  @ApiProperty({ type: Date, nullable: true })
  lastCompleteCollectionAt!: Date | null;
  @ApiProperty({ type: Date, nullable: true })
  lastSuccessfulObservedAt!: Date | null;
  @ApiProperty({ enum: limitations, isArray: true }) limitations!: string[];
  @ApiProperty({
    type: [String],
    description:
      'Only these data fields were measured in the latest attempt. Others are retained.',
  })
  observedFields!: string[];
}
export class HardwareData {
  @ApiPropertyOptional({ maxLength: 100, minLength: 1 })
  @supplied()
  @IsString()
  @MaxLength(100)
  @Matches(/^[^\p{Cc}\p{Cs}]+$/u)
  manufacturer?: string;
  @ApiPropertyOptional({ maxLength: 100, minLength: 1 })
  @supplied()
  @IsString()
  @MaxLength(100)
  @Matches(/^[^\p{Cc}\p{Cs}]+$/u)
  brand?: string;
  @ApiPropertyOptional({ maxLength: 150, minLength: 1 })
  @supplied()
  @IsString()
  @MaxLength(150)
  @Matches(/^[^\p{Cc}\p{Cs}]+$/u)
  model?: string;
  @ApiPropertyOptional({ maxLength: 150, minLength: 1 })
  @supplied()
  @IsString()
  @MaxLength(150)
  @Matches(/^[^\p{Cc}\p{Cs}]+$/u)
  product?: string;
  @ApiPropertyOptional({ maxLength: 100, minLength: 1 })
  @supplied()
  @IsString()
  @MaxLength(100)
  @Matches(/^[^\p{Cc}\p{Cs}]+$/u)
  deviceCodename?: string;
  @ApiPropertyOptional({ type: [String], minItems: 1, maxItems: 16 })
  @supplied()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(16)
  @IsString({ each: true })
  @Matches(/^[a-zA-Z0-9_.-]{1,64}$/, { each: true })
  supportedAbis?: string[];
  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 1024 })
  @supplied()
  @IsInt()
  @Min(1)
  @Max(1024)
  cpuCoreCount?: number;
  @ApiPropertyOptional({
    type: 'integer',
    minimum: 0,
    maximum: 9007199254740991,
    description: 'Exact bytes',
  })
  @supplied()
  @IsInt()
  @Min(0)
  @Max(9007199254740991)
  totalRamBytes?: number;
  @ApiPropertyOptional({
    type: 'integer',
    minimum: 0,
    maximum: 9007199254740991,
    description: 'Exact bytes',
  })
  @supplied()
  @IsInt()
  @Min(0)
  @Max(9007199254740991)
  totalStorageBytes?: number;
  @ApiPropertyOptional({
    type: 'integer',
    minimum: 0,
    maximum: 9007199254740991,
    description: 'Exact bytes',
  })
  @supplied()
  @IsInt()
  @Min(0)
  @Max(9007199254740991)
  availableStorageBytes?: number;
  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 65535 })
  @supplied()
  @IsInt()
  @Min(1)
  @Max(65535)
  screenWidthPixels?: number;
  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 65535 })
  @supplied()
  @IsInt()
  @Min(1)
  @Max(65535)
  screenHeightPixels?: number;
  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 10000 })
  @supplied()
  @IsInt()
  @Min(1)
  @Max(10000)
  screenDensityDpi?: number;
  @ApiPropertyOptional({ type: Boolean })
  @supplied()
  @IsBoolean()
  nfcSupported?: boolean;
  @ApiPropertyOptional({ type: Boolean })
  @supplied()
  @IsBoolean()
  bluetoothSupported?: boolean;
  @ApiPropertyOptional({ type: Boolean })
  @supplied()
  @IsBoolean()
  cameraSupported?: boolean;
  @ApiPropertyOptional({ type: Boolean })
  @supplied()
  @IsBoolean()
  fingerprintSupported?: boolean;
  @ApiPropertyOptional({ type: Boolean })
  @supplied()
  @IsBoolean()
  gpsSupported?: boolean;
  @ApiPropertyOptional({ type: Boolean })
  @supplied()
  @IsBoolean()
  telephonySupported?: boolean;
}
export class HardwareReport extends InventoryEnvelope {
  @ApiProperty({ type: HardwareData })
  @IsObject()
  @ValidateNested()
  @Type(() => HardwareData)
  data!: HardwareData;
}
export class HardwareObservation extends Observation {
  @ApiProperty({ type: HardwareData }) data!: HardwareData;
}
export class OsData {
  @ApiPropertyOptional({ enum: ['Android'] })
  @supplied()
  @IsIn(['Android'])
  osName?: string;
  @ApiPropertyOptional({ maxLength: 40, minLength: 1 })
  @supplied()
  @IsString()
  @MaxLength(40)
  @Matches(/^[^\p{Cc}\p{Cs}]+$/u)
  androidVersion?: string;
  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 1000 })
  @supplied()
  @IsInt()
  @Min(1)
  @Max(1000)
  sdkVersion?: number;
  @ApiPropertyOptional({ format: 'date' })
  @supplied()
  @IsISO8601({ strict: true })
  @Matches(/^[1-9]\d{3}-\d\d-\d\d$/)
  securityPatchDate?: string;
  @ApiPropertyOptional({ maxLength: 128, minLength: 1 })
  @supplied()
  @IsString()
  @MaxLength(128)
  @Matches(/^[^\p{Cc}\p{Cs}]+$/u)
  buildId?: string;
  @ApiPropertyOptional({ maxLength: 512, minLength: 1 })
  @supplied()
  @IsString()
  @MaxLength(512)
  @Matches(/^[^\p{Cc}\p{Cs}]+$/u)
  buildFingerprint?: string;
  @ApiPropertyOptional({ maxLength: 256, minLength: 1 })
  @supplied()
  @IsString()
  @MaxLength(256)
  @Matches(/^[^\p{Cc}\p{Cs}]+$/u)
  kernelVersion?: string;
  @ApiPropertyOptional({ maxLength: 100, minLength: 1 })
  @supplied()
  @IsString()
  @MaxLength(100)
  @Matches(/^[^\p{Cc}\p{Cs}]+$/u)
  currentLocale?: string;
  @ApiPropertyOptional({ maxLength: 100, minLength: 1 })
  @supplied()
  @IsString()
  @MaxLength(100)
  @Matches(/^[^\p{Cc}\p{Cs}]+$/u)
  timeZone?: string;
}
export class OsReport extends InventoryEnvelope {
  @ApiProperty({ type: OsData })
  @IsObject()
  @ValidateNested()
  @Type(() => OsData)
  data!: OsData;
}
export class OsObservation extends Observation {
  @ApiProperty({ type: OsData }) data!: OsData;
}
export class SecurityData {
  @ApiPropertyOptional({ type: Boolean })
  @supplied()
  @IsBoolean()
  deviceAdminActive?: boolean;
  @ApiPropertyOptional({ type: Boolean })
  @supplied()
  @IsBoolean()
  deviceOwner?: boolean;
  @ApiPropertyOptional({ type: Boolean })
  @supplied()
  @IsBoolean()
  profileOwner?: boolean;
  @ApiPropertyOptional({ type: Boolean })
  @supplied()
  @IsBoolean()
  deviceSecure?: boolean;
  @ApiPropertyOptional({
    enum: [
      'UNKNOWN',
      'UNSUPPORTED',
      'INACTIVE',
      'ACTIVATING',
      'ACTIVE',
      'ACTIVE_DEFAULT_KEY',
      'ACTIVE_PER_USER',
    ],
  })
  @supplied()
  @IsIn([
    'UNKNOWN',
    'UNSUPPORTED',
    'INACTIVE',
    'ACTIVATING',
    'ACTIVE',
    'ACTIVE_DEFAULT_KEY',
    'ACTIVE_PER_USER',
  ])
  encryptionStatus?: string;
  @ApiPropertyOptional({ type: Boolean })
  @supplied()
  @IsBoolean()
  cameraDisabled?: boolean;
  @ApiPropertyOptional({ type: Boolean })
  @supplied()
  @IsBoolean()
  screenCaptureDisabled?: boolean;
  @ApiPropertyOptional({ type: Boolean })
  @supplied()
  @IsBoolean()
  usbFileTransferRestricted?: boolean;
  @ApiPropertyOptional({ enum: ['UNKNOWN', 'NONE', 'PINNED', 'LOCKED'] })
  @supplied()
  @IsIn(['UNKNOWN', 'NONE', 'PINNED', 'LOCKED'])
  lockTaskMode?: string;
  @ApiPropertyOptional({
    enum: ['UNKNOWN', 'SOFTWARE', 'TRUSTED_HARDWARE', 'STRONGBOX'],
  })
  @supplied()
  @IsIn(['UNKNOWN', 'SOFTWARE', 'TRUSTED_HARDWARE', 'STRONGBOX'])
  signingKeySecurityLevel?: string;
}
export class SecurityReport extends InventoryEnvelope {
  @ApiProperty({ type: SecurityData })
  @IsObject()
  @ValidateNested()
  @Type(() => SecurityData)
  data!: SecurityData;
}
export class SecurityObservation extends Observation {
  @ApiProperty({ type: SecurityData }) data!: SecurityData;
}
export type Report = HardwareReport | OsReport | SecurityReport;
export class InventoryOverview {
  @ApiProperty({ format: 'uuid' }) deviceId!: string;
  @ApiProperty({ type: HardwareObservation }) hardware!: HardwareObservation;
  @ApiProperty({ type: OsObservation }) os!: OsObservation;
  @ApiProperty({ type: SecurityObservation }) security!: SecurityObservation;
}
