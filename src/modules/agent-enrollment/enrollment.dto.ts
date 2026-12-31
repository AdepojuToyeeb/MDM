import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  NotContains,
  ValidateNested,
} from 'class-validator';
import {
  normalizeIdentifier,
  trimText,
} from '../devices/dto/create-device.dto.js';
import {
  EnrollmentChallengePurpose,
  EnrollmentRequestStatus,
} from '../../constants/index.js';

export class EnrollmentDeviceInfoDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    minLength: 1,
    maxLength: 100,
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
    maxLength: 150,
  })
  @IsOptional()
  @Transform(({ value }) => normalizeIdentifier(value))
  @IsString()
  @Length(1, 150)
  @NotContains('\0')
  @Matches(/^[ -~]+$/)
  serialNumber?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    minLength: 1,
    maxLength: 30,
  })
  @IsOptional()
  @Transform(({ value }) => trimText(value))
  @IsString()
  @Length(1, 30)
  @NotContains('\0')
  androidVersion?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    minLength: 1,
    maxLength: 50,
  })
  @IsOptional()
  @Transform(({ value }) => trimText(value))
  @IsString()
  @Length(1, 50)
  @NotContains('\0')
  agentVersion?: string | null;
  @ApiPropertyOptional({
    type: 'integer',
    nullable: true,
    minimum: 1,
    maximum: 2147483647,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2147483647)
  sdkVersion?: number | null;
}
export class ChallengeDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() installationId!: string;
}
export class SubmitEnrollmentDto extends ChallengeDto {
  @ApiProperty({ pattern: '^[a-f0-9]{64}$', writeOnly: true })
  @Matches(/^[a-f0-9]{64}$/)
  enrollmentToken!: string;
  @ApiProperty({
    description: 'Unpadded base64url DER X.509 SPKI P-256',
    minLength: 122,
    maxLength: 122,
  })
  @IsString()
  @Length(122, 122)
  publicKey!: string;
  @ApiProperty({ type: EnrollmentDeviceInfoDto })
  @Type(() => EnrollmentDeviceInfoDto)
  @IsObject()
  @ValidateNested()
  deviceInfo!: EnrollmentDeviceInfoDto;
}
export class VerifyEnrollmentDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() challengeId!: string;
  @ApiProperty({ minLength: 43, maxLength: 43 })
  @IsString()
  @Length(43, 43)
  challenge!: string;
  @ApiProperty({
    description: 'SHA256withECDSA, ASN.1 DER in unpadded base64url',
    maxLength: 96,
  })
  @IsString()
  @Length(11, 96)
  signature!: string;
}
export class ChallengeResponseDto {
  @ApiProperty({ format: 'uuid' }) requestId!: string;
  @ApiProperty({
    enum: ['PENDING_VERIFICATION', 'PENDING_APPROVAL', 'COMPLETED'],
  })
  status!: EnrollmentRequestStatus;
  @ApiProperty({ format: 'uuid' }) challengeId!: string;
  @ApiProperty() challenge!: string;
  @ApiProperty({ description: 'Decode base64url and sign the exact bytes' })
  signingPayload!: string;
  @ApiProperty({ enum: EnrollmentChallengePurpose })
  purpose!: EnrollmentChallengePurpose;
  @ApiProperty({ type: 'integer', maximum: 60 }) expiresIn!: number;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  verificationExpiresAt!: Date | null;
}
export class SessionResponseDto {
  @ApiProperty({ format: 'uuid' }) requestId!: string;
  @ApiProperty({ enum: ['PENDING_APPROVAL'] }) status!: EnrollmentRequestStatus;
  @ApiProperty() accessToken!: string;
  @ApiProperty({ enum: ['Bearer'] }) tokenType!: string;
  @ApiProperty({ type: 'integer', maximum: 900 }) expiresIn!: number;
  @ApiProperty({ type: String, format: 'date-time' })
  reservationExpiresAt!: Date;
  @ApiProperty({ example: 5 }) pollAfterSeconds!: number;
}
export class StatusResponseDto {
  @ApiProperty({ format: 'uuid' }) requestId!: string;
  @ApiProperty({
    enum: ['PENDING_APPROVAL', 'CANCELLED', 'REJECTED', 'EXPIRED'],
  })
  status!: EnrollmentRequestStatus;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  reservationExpiresAt!: Date | null;
  @ApiProperty() paused!: boolean;
  @ApiProperty({ example: 5 }) pollAfterSeconds!: number;
}

export class CompletedSessionDto {
  @ApiProperty({ format: 'uuid' }) requestId!: string;
  @ApiProperty({ enum: ['COMPLETED'] }) status!: string;
  @ApiProperty() accessToken!: string;
  @ApiProperty({ enum: ['Bearer'] }) tokenType!: string;
  @ApiProperty({ type: 'integer', maximum: 900 }) expiresIn!: number;
  @ApiProperty({ type: String, format: 'date-time' }) recoveryExpiresAt!: Date;
}
export class CompletedOutcomeDto {
  @ApiProperty({ format: 'uuid' }) requestId!: string;
  @ApiProperty({ enum: ['COMPLETED'] }) status!: string;
  @ApiProperty({ format: 'uuid' }) deviceId!: string;
  @ApiProperty({ format: 'uuid' }) enrollmentId!: string;
  @ApiProperty({ format: 'uuid' }) credentialId!: string;
  @ApiProperty({ type: String, format: 'date-time' }) enrolledAt!: Date;
}
