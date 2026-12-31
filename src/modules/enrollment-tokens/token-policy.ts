import { BadRequestException } from '@nestjs/common';
import {
  EnrollmentApprovalMode as Approval,
  EnrollmentMode as Mode,
  EnrollmentPath as Path,
  EnrollmentTokenStatus as Status,
  EnrollmentTokenType as Type,
  MAX_TOKEN_TTL_MINUTES,
  MIN_TOKEN_TTL_MINUTES,
  MAX_TOKEN_USES,
  MIN_TOKEN_USES,
  PermissionKey,
} from '../../constants/index.js';
import type { DeviceEnrollmentToken } from '../../entities/device-enrollment-token.entity.js';
import type { TenantEnrollmentSettings } from '../../entities/tenant-enrollment-settings.entity.js';
import type { TenantAccessContext } from '../../common/types/tenants.type.js';
import { assertPermission } from '../../common/utils/auth.util.js';
import type { CreateEnrollmentTokenDto } from './dto/create-enrollment-token.dto.js';

const paths: Record<Mode, ReadonlySet<Path>> = {
  [Mode.PRE_REGISTERED_ONLY]: new Set([Path.EXISTING_ASSET]),
  [Mode.TOKEN_ONLY]: new Set([Path.NEW_ASSET]),
  [Mode.HYBRID]: new Set([Path.EXISTING_ASSET, Path.NEW_ASSET]),
};
function invalid(code: string, message: string): never {
  throw new BadRequestException({ code, message });
}

export function resolveIssuance(
  settings: TenantEnrollmentSettings,
  dto: CreateEnrollmentTokenDto,
) {
  const bound = dto.deviceId != null;
  const maxUses =
    dto.maxUses ??
    (bound || dto.tokenType === Type.SINGLE_USE
      ? 1
      : settings.defaultTokenUses);
  const tokenType =
    dto.tokenType ?? (maxUses === 1 ? Type.SINGLE_USE : Type.MULTI_USE);
  const ttl = dto.expiresInMinutes ?? settings.defaultTokenTtlMinutes;
  const approvalMode = dto.approvalMode ?? settings.approvalMode;
  if (
    !Number.isInteger(maxUses) ||
    maxUses < MIN_TOKEN_USES ||
    maxUses > Math.min(MAX_TOKEN_USES, settings.maxTokenUses)
  )
    invalid('ENROLLMENT_TOKEN_LIMIT_EXCEEDED', 'Invalid token use limit');
  if (
    !Number.isInteger(ttl) ||
    ttl < MIN_TOKEN_TTL_MINUTES ||
    ttl > Math.min(MAX_TOKEN_TTL_MINUTES, settings.maxTokenTtlMinutes)
  )
    invalid('ENROLLMENT_TOKEN_TTL_EXCEEDED', 'Invalid token lifetime');
  if ((tokenType === Type.SINGLE_USE) !== (maxUses === 1))
    invalid(
      'ENROLLMENT_TOKEN_INVALID_CONFIGURATION',
      'Token type and maximum uses disagree',
    );
  if (
    bound &&
    (tokenType !== Type.SINGLE_USE ||
      !paths[settings.enrollmentMode].has(Path.EXISTING_ASSET))
  )
    invalid(
      'ENROLLMENT_TOKEN_DEVICE_BINDING_NOT_ALLOWED',
      'Device binding requires single use and an existing asset path',
    );
  if (
    settings.approvalMode === Approval.MANUAL &&
    approvalMode !== Approval.MANUAL
  )
    invalid(
      'ENROLLMENT_TOKEN_APPROVAL_NOT_ALLOWED',
      'Manual approval is required',
    );
  return {
    tokenType,
    maxUses,
    ttl,
    approvalMode,
    enrollmentMode: settings.enrollmentMode,
    requireIndependentApproval: settings.requireIndependentApproval,
    requireSerialNumber: settings.requireSerialNumber,
  };
}
export function assertIssuancePermissions(
  context: TenantAccessContext,
  issuance: ReturnType<typeof resolveIssuance>,
  deviceId?: string | null,
) {
  if (issuance.tokenType === Type.MULTI_USE || issuance.maxUses > 1)
    assertPermission(context, PermissionKey.ENROLLMENT_TOKENS_CREATE_BULK);
  if (deviceId) assertPermission(context, PermissionKey.DEVICES_READ);
}

export function evaluateToken(
  row: DeviceEnrollmentToken,
  settings: TenantEnrollmentSettings,
  now: Date,
) {
  const effectivePaths = [...paths[row.enrollmentMode]].filter(
    (path) =>
      paths[settings.enrollmentMode].has(path) &&
      (!row.deviceId || path === Path.EXISTING_ASSET),
  );
  const effectiveRequireIndependentApproval =
    row.requireIndependentApproval || settings.requireIndependentApproval;
  const effectiveApprovalMode =
    effectiveRequireIndependentApproval || row.approvalMode === Approval.MANUAL
      ? Approval.MANUAL
      : settings.approvalMode;
  const effectiveRequireSerialNumber =
    row.requireSerialNumber || settings.requireSerialNumber;
  const effectiveMaxUses = Math.min(row.maxUses, settings.maxTokenUses);
  const effectiveExpiresAt = new Date(
    Math.min(
      row.expiresAt.getTime(),
      row.expiryCeiling.getTime(),
      row.createdAt.getTime() + settings.maxTokenTtlMinutes * 60000,
    ),
  );
  const exhausted =
    row.exhaustedAt !== null || row.usedCount >= effectiveMaxUses;
  const status = row.revokedAt
    ? Status.REVOKED
    : effectiveExpiresAt <= now
      ? Status.EXPIRED
      : exhausted
        ? Status.EXHAUSTED
        : Status.ACTIVE;
  const unavailableReason =
    status !== Status.ACTIVE
      ? status
      : !settings.enabled
        ? 'ENROLLMENT_DISABLED'
        : !effectivePaths.length
          ? 'INCOMPATIBLE_ENROLLMENT_MODE'
          : null;
  return {
    status,
    maxUses: row.maxUses,
    expiresAt: row.expiresAt,
    effectiveMaxUses,
    effectiveExpiresAt,
    effectiveApprovalMode,
    effectiveRequireIndependentApproval,
    effectiveRequireSerialNumber,
    effectivePaths,
    remainingUses: exhausted
      ? 0
      : Math.max(0, effectiveMaxUses - row.usedCount),
    isUsable: unavailableReason === null,
    unavailableReason,
  };
}

// Mirrors evaluateToken. Used before pagination and for outstanding authorizations.
// The ceiling can only decrease and is always <= the original expiry.
export const statusSql = `CASE WHEN revoked_at IS NOT NULL THEN 'REVOKED'
WHEN expiry_ceiling <= :at OR created_at + :ttl * interval '1 minute' <= :at THEN 'EXPIRED'
WHEN exhausted_at IS NOT NULL OR used_count >= LEAST(max_uses, :cap) THEN 'EXHAUSTED'
ELSE 'ACTIVE' END`;
export function policyParameters(settings: TenantEnrollmentSettings, at: Date) {
  return { at, ttl: settings.maxTokenTtlMinutes, cap: settings.maxTokenUses };
}
