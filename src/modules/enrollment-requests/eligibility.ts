import { ConflictException, ForbiddenException } from '@nestjs/common';
import {
  DeviceStatus,
  EnrollmentApprovalMode as Mode,
  EnrollmentPath as Path,
  EnrollmentRequestStatus as State,
  EnrollmentTokenStatus as Life,
} from '../../constants/index.js';
import { sameUuid } from '../../common/utils/uuid.util.js';
import type { Device } from '../../entities/device.entity.js';
import type { DeviceEnrollmentRequest as Attempt } from '../../entities/device-enrollment-request.entity.js';
import type { evaluateToken } from '../enrollment-tokens/token-policy.js';
import {
  holdsReservation,
  isRequestExpired,
} from '../enrollment-persistence/request-lifecycle.js';
export type Policy = ReturnType<typeof evaluateToken>;
export function conflict(code = 'ENROLLMENT_REVIEW_REQUIRED'): never {
  throw new ConflictException({ code, message: 'Enrollment cannot proceed' });
}
export function independent(required: boolean, creator: string, actor: string) {
  if (required && sameUuid(creator, actor))
    throw new ForbiddenException({
      code: 'INDEPENDENT_REVIEWER_REQUIRED',
      message: 'An independent reviewer is required',
    });
}
export function compare(registered?: string | null, reported?: string | null) {
  if (!reported) return 'NOT_PROVIDED';
  if (!registered) return 'NOT_REGISTERED';
  return registered.trim().toLowerCase() === reported.trim().toLowerCase()
    ? 'MATCH'
    : 'MISMATCH';
}
export function discrepancies(device: Device | null, row: Attempt) {
  return {
    manufacturer: compare(device?.manufacturer, row.manufacturer),
    model: compare(device?.model, row.model),
    serialNumber: compare(device?.serialNumber, row.serialNumber),
  };
}
export function eligible(
  device: Device | null,
  policy: Policy,
  serial: string | null,
) {
  if (policy.effectiveRequireSerialNumber && !serial) return false;
  if (!device) return policy.effectivePaths.includes(Path.NEW_ASSET);
  return (
    !device.deletedAt &&
    device.status === DeviceStatus.PENDING_ENROLLMENT &&
    !device.firstEnrolledAt &&
    policy.effectivePaths.includes(Path.EXISTING_ASSET) &&
    (!policy.effectiveRequireSerialNumber || !!device.serialNumber) &&
    (!serial || !device.serialNumber || device.serialNumber === serial)
  );
}
export function manual(row: Attempt, policy: Policy) {
  return (
    row.approvalMode === Mode.MANUAL ||
    row.requireIndependentApproval ||
    policy.effectiveApprovalMode === Mode.MANUAL ||
    policy.effectiveRequireIndependentApproval
  );
}
export function ended(row: Attempt, policy: Policy, now: Date) {
  if (
    row.status !== State.PENDING_APPROVAL &&
    row.status !== State.PENDING_VERIFICATION
  )
    return null;
  if (policy.status === Life.REVOKED || policy.status === Life.EXHAUSTED)
    return State.CANCELLED;
  if (
    policy.status === Life.EXPIRED ||
    isRequestExpired(row, policy.effectiveExpiresAt, now)
  )
    return State.EXPIRED;
  return null;
}
export function checkCompletion(
  row: Attempt,
  device: Device | null,
  policy: Policy,
  now: Date,
  automatic: boolean,
  bulk: boolean,
) {
  if (
    !row.verifiedAt ||
    row.verifiedAt > now ||
    row.status !==
      (automatic ? State.PENDING_VERIFICATION : State.PENDING_APPROVAL)
  )
    conflict('ENROLLMENT_REQUEST_NOT_APPROVABLE');
  if (policy.status !== Life.ACTIVE)
    conflict('ENROLLMENT_TOKEN_' + policy.status);
  if (!policy.isUsable || isRequestExpired(row, policy.effectiveExpiresAt, now))
    conflict('ENROLLMENT_REQUEST_NOT_APPROVABLE');
  if (automatic && manual(row, policy)) conflict();
  if (
    !automatic &&
    !holdsReservation(row, policy.status, policy.effectiveExpiresAt, now)
  )
    conflict('ENROLLMENT_RESERVATION_INVALID');
  if (!eligible(device, policy, row.serialNumber))
    conflict('DEVICE_NOT_ELIGIBLE');
  if (
    (automatic || bulk) &&
    Object.values(discrepancies(device, row)).includes('MISMATCH')
  )
    conflict();
}
