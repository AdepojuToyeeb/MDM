import { ApiProperty } from '@nestjs/swagger';
import { IsUUID, IsString, Length } from 'class-validator';
export class DeviceChallengeDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() installationId!: string;
  @ApiProperty({ format: 'uuid' }) @IsUUID() credentialId!: string;
}
export class DeviceProofDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() challengeId!: string;
  @ApiProperty({ minLength: 43, maxLength: 43 })
  @IsString()
  @Length(43, 43)
  challenge!: string;
  @ApiProperty({
    minLength: 11,
    maxLength: 96,
    description: 'SHA256withECDSA ASN.1 DER, unpadded base64url',
  })
  @IsString()
  @Length(11, 96)
  signature!: string;
}
export class DeviceIdentity extends DeviceChallengeDto {
  @ApiProperty({ format: 'uuid' }) deviceId!: string;
  @ApiProperty({ format: 'uuid' }) tenantId!: string;
  @ApiProperty({ format: 'uuid' }) enrollmentId!: string;
}
export class DeviceChallengeResponse {
  @ApiProperty({ format: 'uuid' }) challengeId!: string;
  @ApiProperty({ minLength: 43, maxLength: 43 }) challenge!: string;
  @ApiProperty({ description: 'Sign the decoded bytes exactly' })
  signingPayload!: string;
  @ApiProperty({ enum: [60] }) expiresIn!: number;
}
export class DeviceTokenResponse {
  @ApiProperty() accessToken!: string;
  @ApiProperty({ enum: ['Bearer'] }) tokenType!: string;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 900 })
  expiresIn!: number;
}
