import { Connectivity } from '../connectivity.js';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsString,
  IsOptional,
  IsEnum,
  Length,
  NotContains,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dtos/pagination-query.dto.js';
import {
  DevicePlatform,
  DeviceStatus,
  DeviceManagementProvider,
  SortOrder,
} from '../../../constants/index.js';
import { trimText } from './create-device.dto.js';

export enum DeviceSortField {
  NAME = 'name',
  SERIAL_NUMBER = 'serialNumber',
  ASSET_TAG = 'assetTag',
  MANUFACTURER = 'manufacturer',
  MODEL = 'model',
  STATUS = 'status',
  CREATED_AT = 'createdAt',
  UPDATED_AT = 'updatedAt',
  LAST_SEEN_AT = 'lastSeenAt',
}
export class ListDevicesDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: Connectivity,
    description:
      'Heartbeat age at database time. Independent of lifecycle status.',
  })
  @IsOptional()
  @IsEnum(Connectivity)
  connectivityStatus?: Connectivity;
  @ApiPropertyOptional({
    minLength: 1,
    maxLength: 150,
    description: 'Literal substring in name, serial number or asset tag',
  })
  @IsOptional()
  @Transform(({ value }) => trimText(value))
  @IsString()
  @Length(1, 150)
  @NotContains('\0')
  search?: string;
  @ApiPropertyOptional({
    minLength: 1,
    maxLength: 100,
    description: 'Case-insensitive exact match',
  })
  @IsOptional()
  @Transform(({ value }) => trimText(value))
  @IsString()
  @Length(1, 100)
  @NotContains('\0')
  manufacturer?: string;
  @ApiPropertyOptional({ enum: DeviceStatus })
  @IsOptional()
  @IsEnum(DeviceStatus)
  status?: DeviceStatus;
  @ApiPropertyOptional({ enum: DevicePlatform })
  @IsOptional()
  @IsEnum(DevicePlatform)
  platform?: DevicePlatform;
  @ApiPropertyOptional({ enum: DeviceManagementProvider })
  @IsOptional()
  @IsEnum(DeviceManagementProvider)
  managementProvider?: DeviceManagementProvider;
  @ApiPropertyOptional({
    enum: DeviceSortField,
    default: DeviceSortField.CREATED_AT,
  })
  @IsOptional()
  @IsEnum(DeviceSortField)
  sortBy: DeviceSortField = DeviceSortField.CREATED_AT;
  @ApiPropertyOptional({ enum: SortOrder, default: SortOrder.DESC })
  @IsOptional()
  @IsEnum(SortOrder)
  sortOrder: SortOrder = SortOrder.DESC;
}
