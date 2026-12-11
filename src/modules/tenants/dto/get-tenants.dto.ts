import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsEnum, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dtos/pagination-query.dto.js';
import { SortOrder, TenantStatus } from '../../../constants/index.js';
import { TenantSortField } from '../constants/enums.js';

export class ListTenantsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    example: 'abc',
    maxLength: 100,
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    enum: TenantStatus,
  })
  @IsOptional()
  @IsEnum(TenantStatus)
  status?: TenantStatus;

  @ApiPropertyOptional({
    enum: TenantSortField,
    default: TenantSortField.CREATED_AT,
  })
  @IsEnum(TenantSortField)
  sortBy: TenantSortField = TenantSortField.CREATED_AT;

  @ApiPropertyOptional({
    enum: SortOrder,
    default: SortOrder.DESC,
  })
  @IsEnum(SortOrder)
  sortOrder: SortOrder = SortOrder.DESC;
}
