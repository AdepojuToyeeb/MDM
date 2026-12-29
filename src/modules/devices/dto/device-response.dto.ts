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
export class ListedDeviceDto extends DeviceResponseDto {
  @ApiProperty({ type: TenantSummaryDto }) tenant!: TenantSummaryDto;
}
