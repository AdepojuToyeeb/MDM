import { IsString, Length } from 'class-validator';

import { ApiProperty } from '@nestjs/swagger';

export class ChangePasswordDto {
  @ApiProperty({
    writeOnly: true,
    format: 'password',
    minLength: 1,
    maxLength: 128,
  })
  @IsString()
  @Length(1, 128)
  currentPassword!: string;

  @ApiProperty({
    writeOnly: true,
    format: 'password',
    minLength: 12,
    maxLength: 128,
  })
  @IsString()
  @Length(12, 128)
  newPassword!: string;
}
