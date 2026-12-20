import { IsIn } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

import { UserStatus } from '../../../constants/index.js';

export class UpdateAccountStatusDto {
  @ApiProperty({
    enum: [UserStatus.ACTIVE, UserStatus.SUSPENDED],
    example: UserStatus.SUSPENDED,
  })
  @IsIn([UserStatus.ACTIVE, UserStatus.SUSPENDED])
  status!: UserStatus.ACTIVE | UserStatus.SUSPENDED;
}
