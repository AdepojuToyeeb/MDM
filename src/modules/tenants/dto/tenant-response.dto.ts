import { ApiProperty, PickType } from '@nestjs/swagger';
import { TenantStatus } from '../../../constants/index.js';

export class TenantResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'ABC Technologies' })
  name!: string;

  @ApiProperty({ example: 'abc-technologies' })
  slug!: string;

  @ApiProperty({
    enum: TenantStatus,
    example: TenantStatus.ACTIVE,
  })
  status!: TenantStatus;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}

export class TenantSummaryDto extends PickType(TenantResponseDto, [
  'id',
  'name',
] as const) {}
