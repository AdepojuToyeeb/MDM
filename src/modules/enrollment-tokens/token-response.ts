import type { DeviceEnrollmentToken } from '../../entities/device-enrollment-token.entity.js';
import type { TenantEnrollmentSettings } from '../../entities/tenant-enrollment-settings.entity.js';
import { reservationCapacity } from '../enrollment-persistence/request-lifecycle.js';
import { evaluateToken } from './token-policy.js';
import type { EnrollmentTokenResponseDto } from './dto/enrollment-token-response.dto.js';

export function tokenResponse(
  row: DeviceEnrollmentToken,
  settings: TenantEnrollmentSettings,
  now: Date,
  count = 0,
) {
  const policy = evaluateToken(row, settings, now);
  return {
    requireIndependentApproval: row.requireIndependentApproval,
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
    ...policy,
    ...reservationCapacity(policy, count),
  } satisfies EnrollmentTokenResponseDto;
}
