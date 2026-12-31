import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsUUID,
  IsString,
  Length,
  NotContains,
  IsEnum,
  IsInt,
  Min,
  Max,
  ValidateIf,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  EnrollmentTokenType,
  EnrollmentApprovalMode,
  MIN_TOKEN_TTL_MINUTES,
  MAX_TOKEN_TTL_MINUTES,
  MIN_TOKEN_USES,
  MAX_TOKEN_USES,
} from '../../../constants/index.js';
export function trimEnrollmentText({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.trim() : value;
}
export class CreateEnrollmentTokenDto {
  @ApiProperty({ minLength: 1, maxLength: 150, example: 'Field deployment' })
  @Transform(trimEnrollmentText)
  @IsString()
  @Length(1, 150)
  @NotContains('\0')
  name!: string;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    minLength: 1,
    maxLength: 2000,
  })
  @IsOptional()
  @Transform(trimEnrollmentText)
  @IsString()
  @Length(1, 2000)
  @NotContains('\0')
  description?: string | null;
  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Requires devices:read. Forces a single use.',
  })
  @IsOptional()
  @IsUUID()
  deviceId?: string | null;
  @ApiPropertyOptional({
    enum: EnrollmentTokenType,
    description: 'Inferred from resolved uses when omitted.',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(EnrollmentTokenType)
  tokenType?: EnrollmentTokenType;
  @ApiPropertyOptional({
    enum: EnrollmentApprovalMode,
    description: 'May strengthen the tenant requirement.',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(EnrollmentApprovalMode)
  approvalMode?: EnrollmentApprovalMode;
  @ApiPropertyOptional({
    type: 'integer',
    minimum: MIN_TOKEN_TTL_MINUTES,
    maximum: MAX_TOKEN_TTL_MINUTES,
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(MIN_TOKEN_TTL_MINUTES)
  @Max(MAX_TOKEN_TTL_MINUTES)
  expiresInMinutes?: number;
  @ApiPropertyOptional({
    type: 'integer',
    minimum: MIN_TOKEN_USES,
    maximum: MAX_TOKEN_USES,
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(MIN_TOKEN_USES)
  @Max(MAX_TOKEN_USES)
  maxUses?: number;
}
