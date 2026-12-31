import { ApiProperty } from '@nestjs/swagger';
import {
  EnrollmentMode,
  EnrollmentApprovalMode,
} from '../../../constants/index.js';
import type { TenantEnrollmentSettings } from '../../../entities/tenant-enrollment-settings.entity.js';
export class EnrollmentSettingsResponseDto {
  @ApiProperty({ type: String, format: 'uuid' }) tenantId!: string;
  @ApiProperty({ type: Boolean, default: false }) enabled!: boolean;
  @ApiProperty({ enum: EnrollmentMode, default: 'PRE_REGISTERED_ONLY' })
  enrollmentMode!: EnrollmentMode;
  @ApiProperty({ enum: EnrollmentApprovalMode, default: 'MANUAL' })
  approvalMode!: EnrollmentApprovalMode;
  @ApiProperty({ type: Boolean, default: false })
  requireIndependentApproval!: boolean;
  @ApiProperty({ type: Boolean, default: false }) requireSerialNumber!: boolean;
  @ApiProperty({ type: 'integer', default: 1440 })
  defaultTokenTtlMinutes!: number;
  @ApiProperty({ type: 'integer', default: 10080 }) maxTokenTtlMinutes!: number;
  @ApiProperty({ type: 'integer', default: 1 }) defaultTokenUses!: number;
  @ApiProperty({ type: 'integer', default: 100 }) maxTokenUses!: number;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
}
export function settingsResponse(
  row: TenantEnrollmentSettings,
): EnrollmentSettingsResponseDto {
  return {
    tenantId: row.tenantId,
    enabled: row.enabled,
    enrollmentMode: row.enrollmentMode,
    approvalMode: row.approvalMode,
    requireIndependentApproval: row.requireIndependentApproval,
    requireSerialNumber: row.requireSerialNumber,
    defaultTokenTtlMinutes: row.defaultTokenTtlMinutes,
    maxTokenTtlMinutes: row.maxTokenTtlMinutes,
    defaultTokenUses: row.defaultTokenUses,
    maxTokenUses: row.maxTokenUses,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
