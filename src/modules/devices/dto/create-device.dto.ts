import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsString,
  IsOptional,
  Length,
  NotContains,
  Matches,
} from 'class-validator';

export function trimText(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

// Validate outside ASCII before case conversion so e.g. ß cannot become SS.
export function normalizeIdentifier(value: unknown): unknown {
  const trimmed = trimText(value);
  return typeof trimmed === 'string' && /^[ -~]+$/.test(trimmed)
    ? trimmed.toUpperCase()
    : trimmed;
}

export class CreateDeviceDto {
  @ApiProperty({
    minLength: 1,
    maxLength: 150,
    example: 'Abuja Reception Tablet',
  })
  @Transform(({ value }) => trimText(value))
  @IsString()
  @Length(1, 150)
  @NotContains('\0')
  name!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    minLength: 1,
    maxLength: 150,
    example: 'SAM001',
    description: 'Printable ASCII, trimmed and stored in uppercase.',
  })
  @IsOptional()
  @Transform(({ value }) => normalizeIdentifier(value))
  @IsString()
  @Length(1, 150)
  @Matches(/^[ -~]+$/)
  serialNumber?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    minLength: 1,
    maxLength: 100,
    example: 'ABJ-001',
    description: 'Printable ASCII, trimmed and stored in uppercase.',
  })
  @IsOptional()
  @Transform(({ value }) => normalizeIdentifier(value))
  @IsString()
  @Length(1, 100)
  @Matches(/^[ -~]+$/)
  assetTag?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    minLength: 1,
    maxLength: 100,
    example: 'Samsung',
  })
  @IsOptional()
  @Transform(({ value }) => trimText(value))
  @IsString()
  @Length(1, 100)
  @NotContains('\0')
  manufacturer?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    minLength: 1,
    maxLength: 150,
    example: 'Galaxy Tab A9',
  })
  @IsOptional()
  @Transform(({ value }) => trimText(value))
  @IsString()
  @Length(1, 150)
  @NotContains('\0')
  model?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    minLength: 1,
    maxLength: 2000,
    example: 'Reception desk device',
  })
  @IsOptional()
  @Transform(({ value }) => trimText(value))
  @IsString()
  @Length(1, 2000)
  @NotContains('\0')
  description?: string | null;
}
