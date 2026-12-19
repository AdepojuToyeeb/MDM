import {
  IsString,
  IsNotEmpty,
  Length,
  MaxLength,
  Matches,
  ValidateIf,
} from 'class-validator';

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { Transform } from 'class-transformer';

export class AcceptInvitationDto {
  @ApiProperty({
    description: 'Invitation token',
    writeOnly: true,
  })
  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  token!: string;

  @ApiPropertyOptional({
    example: 'John',
    description: 'Required for new accounts',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  firstName?: string;

  @ApiPropertyOptional({
    example: 'Doe',
    description: 'Required for new accounts',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  lastName?: string;

  @ApiProperty({
    minLength: 1,
    maxLength: 128,
    writeOnly: true,
    format: 'password',
    description:
      'Existing password or a new password of at least 12 characters',
  })
  @IsString()
  @Length(1, 128)
  password!: string;
}
