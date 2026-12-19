import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  MaxLength,
  IsArray,
  IsEnum,
  ArrayUnique,
  ArrayMinSize,
} from 'class-validator';

import { Transform } from 'class-transformer';
import { PermissionKey } from '../../../constants/index.js';

export class CreateRoleDto {
  @ApiProperty({
    example: 'Infrastructure Manager',
    maxLength: 100,
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @ApiPropertyOptional({
    example: 'Manages organizational infrastructure',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({
    enum: PermissionKey,
    isArray: true,
    example: [PermissionKey.ROLES_READ, PermissionKey.USERS_READ],
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsEnum(PermissionKey, { each: true })
  permissions!: PermissionKey[];
}
