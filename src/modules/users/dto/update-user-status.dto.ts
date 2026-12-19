import { IsIn } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

import { MembershipStatus } from '../../../constants/index.js';

export class UpdateUserStatusDto {
  @ApiProperty({
    enum: [MembershipStatus.ACTIVE, MembershipStatus.SUSPENDED],
    example: MembershipStatus.SUSPENDED,
  })
  @IsIn([MembershipStatus.ACTIVE, MembershipStatus.SUSPENDED])
  status!: MembershipStatus.ACTIVE | MembershipStatus.SUSPENDED;
}
