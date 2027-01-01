import { Connectivity } from '../connectivity.js';
import { NetworkType } from '../../../entities/device-runtime-state.entity.js';
import { ApiProperty } from '@nestjs/swagger';
import { TenantSummaryDto } from '../../tenants/dto/tenant-response.dto.js';
import {
  DevicePlatform,
  DeviceManagementProvider,
  DeviceStatus,
  DeviceDecommissionReason,
} from '../../../constants/index.js';
export class DeviceResponseDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;
  @ApiProperty({ type: String, format: 'uuid' })
  tenantId!: string;
  @ApiProperty({ type: String, example: 'Abuja Reception Tablet' })
  name!: string;
  @ApiProperty({ type: String, nullable: true })
  serialNumber!: string | null;
  @ApiProperty({ type: String, nullable: true })
  assetTag!: string | null;
  @ApiProperty({ type: String, nullable: true })
  manufacturer!: string | null;
  @ApiProperty({ type: String, nullable: true })
  model!: string | null;
  @ApiProperty({ type: String, nullable: true })
  description!: string | null;
  @ApiProperty({ enum: DevicePlatform, example: DevicePlatform.ANDROID })
  platform!: DevicePlatform;
  @ApiProperty({
    enum: DeviceManagementProvider,
    example: DeviceManagementProvider.CUSTOM_AGENT,
  })
  managementProvider!: DeviceManagementProvider;
  @ApiProperty({ enum: DeviceStatus, example: DeviceStatus.PENDING_ENROLLMENT })
  status!: DeviceStatus;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  firstEnrolledAt!: Date | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  lastSeenAt!: Date | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  decommissionedAt!: Date | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  decommissionedBy!: string | null;
  @ApiProperty({ enum: DeviceDecommissionReason, nullable: true })
  decommissionReason!: DeviceDecommissionReason | null;
  @ApiProperty({ type: String, nullable: true })
  decommissionNotes!: string | null;
  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}
export class RuntimeDto {
  @ApiProperty({ type: 'integer', minimum: 0, maximum: 100, nullable: true })
  batteryLevel!: number | null;
  @ApiProperty({ type: Boolean, nullable: true }) charging!: boolean | null;
  @ApiProperty({ type: String, maxLength: 64, nullable: true }) agentVersion!:
    string | null;
  @ApiProperty({ enum: NetworkType, nullable: true })
  networkType!: NetworkType | null;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
}
export class DeviceDetailDto extends DeviceResponseDto {
  @ApiProperty({
    enum: Connectivity,
    description:
      'At noon UTC, a null lastSeenAt is NEVER_SEEN, 11:50 is RECENT, 11:20 is DELAYED and 10:50 is OFFLINE.',
  })
  connectivityStatus!: Connectivity;
  @ApiProperty({ type: RuntimeDto, nullable: true })
  runtimeState!: RuntimeDto | null;
}
export class ListedDeviceDto extends DeviceDetailDto {
  @ApiProperty({ type: TenantSummaryDto }) tenant!: TenantSummaryDto;
}
