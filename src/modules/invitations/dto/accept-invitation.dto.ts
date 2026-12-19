import { ApiProperty } from '@nestjs/swagger';

import {
  IsString,
  IsNotEmpty,
  Length,
  MaxLength,
  Matches,
} from 'class-validator';

import { Transform } from 'class-transformer';

export class AcceptInvitationDto {
  @ApiProperty({
    description: 'Invitation token',
    writeOnly: true,
  })
  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  token!: string;

  @ApiProperty({ example: 'John' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  firstName!: string;

  @ApiProperty({ example: 'Doe' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  lastName!: string;

  @ApiProperty({
    minLength: 15,
    maxLength: 128,
    writeOnly: true,
    format: 'password',
  })
  @IsString()
  @Length(15, 128)
  password!: string;
}
