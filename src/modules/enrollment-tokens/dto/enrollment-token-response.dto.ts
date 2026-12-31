import { ApiProperty } from '@nestjs/swagger';
import {
  EnrollmentMode,
  EnrollmentApprovalMode,
  EnrollmentTokenType,
  EnrollmentTokenStatus,
  EnrollmentPath,
} from '../../../constants/index.js';
export class EnrollmentTokenResponseDto {
  @ApiProperty({ description: 'Independent review requirement at issuance.' })
  requireIndependentApproval!: boolean;
  @ApiProperty({
    description: 'Issued or current tenant requirement. Forces manual review.',
  })
  effectiveRequireIndependentApproval!: boolean;
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description: 'Valid pending approval reservations.',
  })
  reservedCount!: number;
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description:
      'Unreserved capacity. Check isUsable separately during pauses.',
  })
  availableUses!: number;
  @ApiProperty({ type: String, format: 'uuid' }) id!: string;
  @ApiProperty({ type: String, format: 'uuid' }) tenantId!: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) deviceId!:
    string | null;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ enum: EnrollmentTokenType }) tokenType!: EnrollmentTokenType;
  @ApiProperty({
    enum: EnrollmentApprovalMode,
    description: 'Approval mode at issuance.',
  })
  approvalMode!: EnrollmentApprovalMode;
  @ApiProperty({
    enum: EnrollmentMode,
    description: 'Enrollment mode at issuance.',
  })
  enrollmentMode!: EnrollmentMode;
  @ApiProperty({
    type: Boolean,
    description: 'Serial requirement at issuance.',
  })
  requireSerialNumber!: boolean;
  @ApiProperty({ type: 'integer', description: 'Originally authorized uses.' })
  maxUses!: number;
  @ApiProperty({ type: 'integer' }) usedCount!: number;
  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'Original issuance deadline.',
  })
  expiresAt!: Date;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  exhaustedAt!: Date | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  revokedAt!: Date | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) revokedBy!:
    string | null;
  @ApiProperty({ type: String, format: 'uuid' }) createdBy!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
  @ApiProperty({
    enum: EnrollmentTokenStatus,
    description:
      'Derived lifecycle, independent of enrollment pause and path availability.',
  })
  status!: EnrollmentTokenStatus;
  @ApiProperty({ enum: EnrollmentApprovalMode })
  effectiveApprovalMode!: EnrollmentApprovalMode;
  @ApiProperty({ type: Boolean }) effectiveRequireSerialNumber!: boolean;
  @ApiProperty({ type: 'integer' }) effectiveMaxUses!: number;
  @ApiProperty({
    type: 'integer',
    description:
      'Unused effective capacity, zero after exhaustion. Check isUsable separately.',
  })
  remainingUses!: number;
  @ApiProperty({
    type: String,
    format: 'date-time',
    description:
      'Earlier of issued expiry, permanent ceiling and current lifetime from issuance.',
  })
  effectiveExpiresAt!: Date;
  @ApiProperty({
    enum: EnrollmentPath,
    isArray: true,
    description:
      'Intersection of issued and current paths, restricted to existing assets for bound tokens.',
  })
  effectivePaths!: EnrollmentPath[];
  @ApiProperty({
    type: Boolean,
    description:
      'Lifecycle and tenant policy permit use. Device verification still applies.',
  })
  isUsable!: boolean;
  @ApiProperty({ type: String, nullable: true }) unavailableReason!:
    string | null;
}
export class CreatedEnrollmentTokenResponseDto extends EnrollmentTokenResponseDto {
  @ApiProperty({
    example: '<one-time-visible-enrollment-secret>',
    description: 'Copy securely now. Cannot be retrieved again.',
  })
  token!: string;
}
