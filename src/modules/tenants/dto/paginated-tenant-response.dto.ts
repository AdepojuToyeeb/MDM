import { ApiProperty } from '@nestjs/swagger';

import { TenantResponseDto } from './tenant-response.dto.js';
import { PaginatedResponse } from '../../../common/types/paginated-response.type.js';
import { PaginationMetaDto } from '../../../common/dtos/pagination-meta.dto.js';

export class PaginatedTenantResponseDto implements PaginatedResponse<TenantResponseDto> {
  @ApiProperty({ type: [TenantResponseDto] })
  data!: TenantResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta!: PaginationMetaDto;
}
