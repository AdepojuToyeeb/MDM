import type { DeviceEnrollmentToken } from '../../entities/device-enrollment-token.entity.js';
import type { TenantEnrollmentSettings } from '../../entities/tenant-enrollment-settings.entity.js';
import { evaluateToken } from './token-policy.js';
import type { EnrollmentTokenResponseDto } from './dto/enrollment-token-response.dto.js';

export function tokenResponse(
  row: DeviceEnrollmentToken,
  settings: TenantEnrollmentSettings,
  now: Date,
) {
  return {
    id: row.id,
    tenantId: row.tenantId,
    deviceId: row.deviceId,
    name: row.name,
    description: row.description,
    tokenType: row.tokenType,
    approvalMode: row.approvalMode,
    enrollmentMode: row.enrollmentMode,
    requireSerialNumber: row.requireSerialNumber,
    usedCount: row.usedCount,
    exhaustedAt: row.exhaustedAt,
    revokedAt: row.revokedAt,
    revokedBy: row.revokedBy,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    ...evaluateToken(row, settings, now),
  } satisfies EnrollmentTokenResponseDto;
}
