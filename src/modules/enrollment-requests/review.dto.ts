import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsUUID,
  IsEnum,
  IsISO8601,
  IsString,
  Length,
  Matches,
  IsOptional,
  IsIn,
  NotContains,
  ArrayUnique,
  ArrayMaxSize,
  ArrayMinSize,
  Equals,
  IsArray,
  ValidateIf,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/dtos/pagination-query.dto.js';
import { trimText } from '../devices/dto/create-device.dto.js';
import {
  EnrollmentRequestStatus as State,
  EnrollmentApprovalMode as Approval,
  EnrollmentRejectionReason as Rejection,
  DeviceEnrollmentStatus,
  DeviceCredentialStatus,
  DeviceStatus,
  DeviceKeyAlgorithm,
  DeviceEnrollmentRevocationReason,
} from '../../constants/index.js';
const datePattern =
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/;
class DatesDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  deviceId?: string;
  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Inclusive from timestamp with timezone',
  })
  @IsOptional()
  @Matches(datePattern)
  @IsISO8601({ strict: true })
  from?: string;
  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Inclusive to timestamp with timezone',
  })
  @IsOptional()
  @Matches(datePattern)
  @IsISO8601({ strict: true })
  to?: string;
  @ApiPropertyOptional({ enum: ['ASC', 'DESC'], default: 'DESC' })
  @IsIn(['ASC', 'DESC'])
  sortOrder: 'ASC' | 'DESC' = 'DESC';
}
export class RequestQueryDto extends DatesDto {
  @ApiPropertyOptional({ enum: State })
  @IsOptional()
  @IsEnum(State)
  status?: State;
  @ApiPropertyOptional({ enum: Approval })
  @IsOptional()
  @IsEnum(Approval)
  approvalMode?: Approval;
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  enrollmentTokenId?: string;
  @ApiPropertyOptional({ maxLength: 150 })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => trimText(value))
  @Length(1, 150)
  @NotContains('\0')
  search?: string;
  @ApiPropertyOptional({
    enum: [
      'createdAt',
      'verifiedAt',
      'reservationExpiresAt',
      'completedAt',
      'status',
    ],
    default: 'createdAt',
  })
  @IsIn([
    'createdAt',
    'verifiedAt',
    'reservationExpiresAt',
    'completedAt',
    'status',
  ])
  sortBy:
    | 'createdAt'
    | 'verifiedAt'
    | 'reservationExpiresAt'
    | 'completedAt'
    | 'status' = 'createdAt';
}
export class HistoryQueryDto extends DatesDto {
  @ApiPropertyOptional({ enum: DeviceEnrollmentStatus })
  @IsOptional()
  @IsEnum(DeviceEnrollmentStatus)
  status?: DeviceEnrollmentStatus;
  @ApiPropertyOptional({
    enum: ['enrolledAt', 'revokedAt', 'status'],
    default: 'enrolledAt',
  })
  @IsIn(['enrolledAt', 'revokedAt', 'status'])
  sortBy: 'enrolledAt' | 'revokedAt' | 'status' = 'enrolledAt';
}
export class RejectDto {
  @ApiProperty({ enum: Rejection }) @IsEnum(Rejection) reason!: Rejection;
  @ApiPropertyOptional({
    maxLength: 2000,
    description: 'Internal only. Required for OTHER.',
  })
  @Transform(({ value }) => trimText(value))
  @ValidateIf(
    (dto: RejectDto, v) => dto.reason === Rejection.OTHER || v !== undefined,
  )
  @IsString()
  @Length(1, 2000)
  @NotContains('\0')
  notes?: string;
}
const reasons = [
  'ADMINISTRATIVE',
  'DEPLOYMENT_CANCELLED',
  'DEVICE_REPLACED',
  'AUTHORIZATION_WITHDRAWN',
  'OTHER',
];
export class CancelDto {
  @ApiProperty({ enum: reasons }) @IsIn(reasons) reason!: string;
}
export class BulkDto {
  @ApiProperty({
    type: 'array',
    items: { type: 'string', format: 'uuid' },
    minItems: 1,
    maxItems: 50,
    uniqueItems: true,
  })
  @Transform(({ value }) =>
    Array.isArray(value)
      ? value.map((v) => (typeof v === 'string' ? v.toLowerCase() : v))
      : value,
  )
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  requestIds!: string[];
  @ApiProperty({ example: true }) @Equals(true) confirm!: boolean;
}
export class DeviceSummaryDto {
  @ApiProperty({ type: String, format: 'uuid' }) id!: string;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: String, nullable: true }) assetTag!: string | null;
  @ApiProperty({ type: String, nullable: true }) manufacturer!: string | null;
  @ApiProperty({ type: String, nullable: true }) model!: string | null;
  @ApiProperty({ enum: DeviceStatus }) status!: DeviceStatus;
}
export class ComparisonDto {
  @ApiProperty({
    enum: ['MATCH', 'MISMATCH', 'NOT_PROVIDED', 'NOT_REGISTERED'],
  })
  manufacturer!: string;
  @ApiProperty({
    enum: ['MATCH', 'MISMATCH', 'NOT_PROVIDED', 'NOT_REGISTERED'],
  })
  model!: string;
  @ApiProperty({
    enum: ['MATCH', 'MISMATCH', 'NOT_PROVIDED', 'NOT_REGISTERED'],
  })
  serialNumber!: string;
}
export class RequestDto {
  @ApiProperty({ type: String, format: 'uuid' }) id!: string;
  @ApiProperty({ type: String, format: 'uuid' }) tenantId!: string;
  @ApiProperty({ type: DeviceSummaryDto, nullable: true })
  device!: DeviceSummaryDto | null;
  @ApiProperty({ type: String, nullable: true }) manufacturer!: string | null;
  @ApiProperty({ type: String, nullable: true }) model!: string | null;
  @ApiProperty({ type: String, nullable: true }) agentVersion!: string | null;
  @ApiProperty({ type: String, nullable: true }) androidVersion!: string | null;
  @ApiProperty({ enum: State }) status!: State;
  @ApiProperty({ enum: Approval }) approvalMode!: Approval;
  @ApiProperty({ type: Boolean }) requireIndependentApproval!: boolean;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  verifiedAt!: Date | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  reservationExpiresAt!: Date | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  reviewedAt!: Date | null;
  @ApiProperty({ type: ComparisonDto }) discrepancies!: ComparisonDto;
}
export class AuthorizationDto {
  @ApiProperty({ type: String, format: 'uuid' }) id!: string;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) deviceId!:
    string | null;
}
export class RequestDetailDto extends RequestDto {
  @ApiProperty({ type: String, format: 'uuid' }) installationId!: string;
  @ApiProperty({ type: Boolean }) verified!: boolean;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  reservedAt!: Date | null;
  @ApiProperty({ type: AuthorizationDto }) token!: AuthorizationDto;
  @ApiProperty({ type: String, nullable: true }) reportedSerialNumber!:
    string | null;
  @ApiProperty({ type: String, nullable: true }) registeredSerialNumber!:
    string | null;
  @ApiProperty({ type: 'integer', nullable: true }) sdkVersion!: number | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) reviewedBy!:
    string | null;
  @ApiProperty({ enum: Rejection, nullable: true })
  rejectionReason!: Rejection | null;
  @ApiProperty({ type: String, nullable: true }) rejectionNotes!: string | null;
  @ApiProperty({ type: String, nullable: true }) cancellationReason!:
    string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  completedAt!: Date | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) enrollmentId!:
    string | null;
  @ApiProperty({ type: Boolean }) requiresOwnershipReview!: boolean;
}
export class ApprovalDto {
  @ApiProperty({ type: String, format: 'uuid' }) requestId!: string;
  @ApiProperty({ type: String, format: 'uuid' }) deviceId!: string;
  @ApiProperty({ type: String, format: 'uuid' }) enrollmentId!: string;
  @ApiProperty({ enum: ['COMPLETED'] }) status!: string;
  @ApiProperty({ enum: ['ACTIVE'] }) deviceStatus!: string;
  @ApiProperty({ type: String, format: 'date-time' }) enrolledAt!: Date;
}
export class BulkItemDto {
  @ApiProperty({ type: String, format: 'uuid' }) requestId!: string;
  @ApiProperty({ enum: ['FAILED', 'COMPLETED', 'ALREADY_COMPLETED'] })
  status!: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) deviceId!:
    string | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) enrollmentId!:
    string | null;
  @ApiProperty({ type: String, nullable: true }) code!: string | null;
}
export class BulkResultDto {
  @ApiProperty({ type: 'integer' }) total!: number;
  @ApiProperty({ type: 'integer' }) successful!: number;
  @ApiProperty({ type: 'integer' }) failed!: number;
  @ApiProperty({ type: 'integer' }) alreadyCompleted!: number;
  @ApiProperty({ type: BulkItemDto, isArray: true }) results!: BulkItemDto[];
}
export class CredentialDto {
  @ApiProperty({ type: String, format: 'uuid' }) id!: string;
  @ApiProperty({ enum: DeviceKeyAlgorithm }) algorithm!: DeviceKeyAlgorithm;
  @ApiProperty({ enum: DeviceCredentialStatus })
  status!: DeviceCredentialStatus;
  @ApiProperty({ type: String, format: 'date-time' }) issuedAt!: Date;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  expiresAt!: Date | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  revokedAt!: Date | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  lastUsedAt!: Date | null;
}
export class HistoryDto {
  @ApiProperty({ type: String, format: 'uuid' }) id!: string;
  @ApiProperty({ type: String, format: 'uuid' }) tenantId!: string;
  @ApiProperty({ type: String, format: 'uuid' }) deviceId!: string;
  @ApiProperty({ type: DeviceSummaryDto }) device!: DeviceSummaryDto;
  @ApiProperty({ type: String, format: 'uuid' }) enrollmentRequestId!: string;
  @ApiProperty({ enum: DeviceEnrollmentStatus })
  status!: DeviceEnrollmentStatus;
  @ApiProperty({ type: String, format: 'date-time' }) enrolledAt!: Date;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  revokedAt!: Date | null;
  @ApiProperty({ enum: Approval }) approvalMode!: Approval;
  @ApiProperty({ type: CredentialDto, isArray: true })
  credentials!: CredentialDto[];
}
export class HistoryDetailDto extends HistoryDto {
  @ApiProperty({ type: String, format: 'uuid' }) installationId!: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) revokedBy!:
    string | null;
  @ApiProperty({ enum: DeviceEnrollmentRevocationReason, nullable: true })
  revocationReason!: DeviceEnrollmentRevocationReason | null;
}
