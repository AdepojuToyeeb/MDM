import { IsEnum, IsOptional } from 'class-validator';

import { ApiPropertyOptional } from '@nestjs/swagger';

import { SystemRole } from '../../../constants/index.js';
import { PaginationQueryDto } from '../../../common/dtos/pagination-query.dto.js';

export class ListAccountsDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: SystemRole,
    description: 'Filter accounts by system role',
    example: SystemRole.SYSTEM_ADMIN,
  })
  @IsOptional()
  @IsEnum(SystemRole)
  systemRole?: SystemRole;
}
