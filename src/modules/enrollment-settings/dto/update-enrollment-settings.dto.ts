import {
  IsBoolean,
  IsInt,
  IsEnum,
  Min,
  Max,
  ValidateIf,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  EnrollmentMode,
  EnrollmentApprovalMode,
  MIN_TOKEN_TTL_MINUTES,
  MAX_TOKEN_TTL_MINUTES,
  MIN_TOKEN_USES,
  MAX_TOKEN_USES,
} from '../../../constants/index.js';
export class UpdateEnrollmentSettingsDto {
  @ApiPropertyOptional({ type: Boolean, example: false })
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({ enum: EnrollmentMode, example: 'PRE_REGISTERED_ONLY' })
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(EnrollmentMode)
  enrollmentMode?: EnrollmentMode;

  @ApiPropertyOptional({ enum: EnrollmentApprovalMode, example: 'MANUAL' })
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(EnrollmentApprovalMode)
  approvalMode?: EnrollmentApprovalMode;

  @ApiPropertyOptional({ type: Boolean, example: false })
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  requireSerialNumber?: boolean;

  @ApiPropertyOptional({
    type: Boolean,
    description:
      'Requires MANUAL approval by someone other than the token creator, including for system administrators.',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  requireIndependentApproval?: boolean;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: MIN_TOKEN_TTL_MINUTES,
    maximum: MAX_TOKEN_TTL_MINUTES,
    example: 1440,
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(MIN_TOKEN_TTL_MINUTES)
  @Max(MAX_TOKEN_TTL_MINUTES)
  defaultTokenTtlMinutes?: number;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: MIN_TOKEN_TTL_MINUTES,
    maximum: MAX_TOKEN_TTL_MINUTES,
    example: 10080,
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(MIN_TOKEN_TTL_MINUTES)
  @Max(MAX_TOKEN_TTL_MINUTES)
  maxTokenTtlMinutes?: number;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: MIN_TOKEN_USES,
    maximum: MAX_TOKEN_USES,
    example: 1,
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(MIN_TOKEN_USES)
  @Max(MAX_TOKEN_USES)
  defaultTokenUses?: number;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: MIN_TOKEN_USES,
    maximum: MAX_TOKEN_USES,
    example: 100,
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(MIN_TOKEN_USES)
  @Max(MAX_TOKEN_USES)
  maxTokenUses?: number;
}
