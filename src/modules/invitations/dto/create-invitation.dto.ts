import { ApiProperty } from '@nestjs/swagger';

import {
  IsEmail,
  IsUUID,
  MaxLength,
} from 'class-validator';

import { Transform } from 'class-transformer';

export class CreateInvitationDto {
  @ApiProperty({
    example: 'john@example.com',
    maxLength: 254,
  })
  @Transform(({ value }) =>
    typeof value === 'string'
      ? value.trim().toLowerCase()
      : value,
  )
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({
    format: 'uuid',
    description: 'Role to assign when the invitation is accepted',
  })
  @IsUUID()
  roleId!: string;
}