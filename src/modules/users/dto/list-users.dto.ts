import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';

import { MembershipState } from '../../../constants/index.js';
import { PaginationQueryDto } from '../../../common/dtos/pagination-query.dto.js';

export class ListUsersDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: MembershipState,
    default: MembershipState.CURRENT,
    description: 'Filter users by membership lifecycle',
  })
  @IsOptional()
  @IsEnum(MembershipState)
  membershipState: MembershipState = MembershipState.CURRENT;


}
