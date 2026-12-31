import {
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { TenantEnrollmentSettings } from '../../entities/tenant-enrollment-settings.entity.js';
import { lockActiveTenant } from '../../database/utils/active-tenant.js';
import { ErrorCode } from '../../constants/error-codes.js';
import {
  EnrollmentApprovalMode,
  MAX_TOKEN_TTL_MINUTES,
  MIN_TOKEN_TTL_MINUTES,
  MAX_TOKEN_USES,
  MIN_TOKEN_USES,
} from '../../constants/index.js';
import type { UpdateEnrollmentSettingsDto } from './dto/update-enrollment-settings.dto.js';
import { settingsResponse } from './dto/enrollment-settings-response.dto.js';

export async function getSettings(
  manager: EntityManager,
  tenantId: string,
  forWrite = false,
) {
  if (forWrite) await lockActiveTenant(manager, tenantId);
  const settings = await manager.findOne(TenantEnrollmentSettings, {
    where: { tenantId },
    lock: forWrite ? { mode: 'pessimistic_write' } : undefined,
  });
  if (!settings)
    throw new InternalServerErrorException('Missing enrollment settings');
  return settings;
}

const fields = [
  'enabled',
  'enrollmentMode',
  'approvalMode',
  'requireIndependentApproval',
  'requireSerialNumber',
  'defaultTokenTtlMinutes',
  'maxTokenTtlMinutes',
  'defaultTokenUses',
  'maxTokenUses',
] as const;
export function proposeSettings(
  current: TenantEnrollmentSettings,
  patch: UpdateEnrollmentSettingsDto,
) {
  const next = settingsResponse(current);
  const supplied = fields.filter((k) => patch[k] !== undefined);
  if (!supplied.length)
    throw new BadRequestException({
      code: ErrorCode.NO_FIELDS_TO_UPDATE,
      message: 'No fields to update',
    });
  if (patch.requireIndependentApproval !== undefined)
    next.requireIndependentApproval = patch.requireIndependentApproval;
  if (patch.enabled !== undefined) next.enabled = patch.enabled;
  if (patch.enrollmentMode !== undefined)
    next.enrollmentMode = patch.enrollmentMode;
  if (patch.approvalMode !== undefined) next.approvalMode = patch.approvalMode;
  if (patch.requireSerialNumber !== undefined)
    next.requireSerialNumber = patch.requireSerialNumber;
  if (patch.defaultTokenTtlMinutes !== undefined)
    next.defaultTokenTtlMinutes = patch.defaultTokenTtlMinutes;
  if (patch.maxTokenTtlMinutes !== undefined)
    next.maxTokenTtlMinutes = patch.maxTokenTtlMinutes;
  if (patch.defaultTokenUses !== undefined)
    next.defaultTokenUses = patch.defaultTokenUses;
  if (patch.maxTokenUses !== undefined) next.maxTokenUses = patch.maxTokenUses;
  if (
    next.requireIndependentApproval &&
    next.approvalMode !== EnrollmentApprovalMode.MANUAL
  )
    throw new BadRequestException({
      code: 'ENROLLMENT_SETTINGS_INVALID',
      message: 'Independent approval requires manual approval',
    });
  const valid = (value: number, max: number, min: number, ceiling: number) =>
    Number.isInteger(value) &&
    Number.isInteger(max) &&
    min <= value &&
    value <= max &&
    max <= ceiling;
  if (
    !valid(
      next.defaultTokenUses,
      next.maxTokenUses,
      MIN_TOKEN_USES,
      MAX_TOKEN_USES,
    ) ||
    !valid(
      next.defaultTokenTtlMinutes,
      next.maxTokenTtlMinutes,
      MIN_TOKEN_TTL_MINUTES,
      MAX_TOKEN_TTL_MINUTES,
    )
  ) {
    throw new BadRequestException({
      code: 'ENROLLMENT_SETTINGS_INVALID',
      message:
        'Defaults must be within the corresponding maximum and platform limits',
    });
  }
  return { next, changed: supplied.filter((k) => next[k] !== current[k]) };
}
