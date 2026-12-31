import {
  EnrollmentRequestStatus as State,
  EnrollmentTokenStatus,
  RESERVATION_TTL_HOURS,
} from '../../constants/index.js';
import type { DeviceEnrollmentRequest } from '../../entities/device-enrollment-request.entity.js';

const transitions: Record<State, readonly State[]> = {
  [State.PENDING_VERIFICATION]: [
    State.PENDING_APPROVAL,
    State.COMPLETED,
    State.EXPIRED,
    State.CANCELLED,
  ],
  [State.PENDING_APPROVAL]: [
    State.COMPLETED,
    State.REJECTED,
    State.EXPIRED,
    State.CANCELLED,
  ],
  [State.COMPLETED]: [],
  [State.REJECTED]: [],
  [State.EXPIRED]: [],
  [State.CANCELLED]: [],
};
export function canTransition(from: State, to: State) {
  return transitions[from].includes(to);
}

export function reservationDeadline(start: Date, tokenExpiry: Date) {
  return new Date(
    Math.min(
      start.getTime() + RESERVATION_TTL_HOURS * 3600000,
      tokenExpiry.getTime(),
    ),
  );
}

type RequestWindow = Pick<
  DeviceEnrollmentRequest,
  | 'status'
  | 'verificationExpiresAt'
  | 'reservedAt'
  | 'reservationExpiresAt'
  | 'verifiedAt'
>;
export function isRequestExpired(
  request: RequestWindow,
  tokenExpiry: Date,
  now: Date,
) {
  if (request.status === State.PENDING_VERIFICATION)
    return now >= request.verificationExpiresAt;
  if (request.status !== State.PENDING_APPROVAL)
    return request.status === State.EXPIRED;
  return (
    !request.reservedAt ||
    !request.reservationExpiresAt ||
    now >= request.reservationExpiresAt ||
    now >= reservationDeadline(request.reservedAt, tokenExpiry)
  );
}
export function holdsReservation(
  request: RequestWindow,
  status: EnrollmentTokenStatus,
  tokenExpiry: Date,
  now: Date,
) {
  return (
    status === EnrollmentTokenStatus.ACTIVE &&
    request.status === State.PENDING_APPROVAL &&
    request.verifiedAt !== null &&
    request.reservedAt !== null &&
    request.reservedAt <= now &&
    !isRequestExpired(request, tokenExpiry, now)
  );
}

export function reservationCapacity(
  policy: {
    status: EnrollmentTokenStatus;
    remainingUses: number;
    unavailableReason: string | null;
  },
  count: number,
) {
  const active = policy.status === EnrollmentTokenStatus.ACTIVE;
  const reservedCount = active ? count : 0;
  const availableUses = active
    ? Math.max(0, policy.remainingUses - reservedCount)
    : 0;
  const unavailableReason =
    policy.unavailableReason ??
    (availableUses === 0 ? 'CAPACITY_RESERVED' : null);
  return {
    reservedCount,
    availableUses,
    isUsable: unavailableReason === null,
    unavailableReason,
  };
}
