import {
  EnrollmentRequestStatus as S,
  EnrollmentTokenStatus as T,
} from '../../constants/index.js';
import {
  canTransition,
  reservationDeadline,
  holdsReservation,
  isRequestExpired,
  reservationCapacity,
} from './request-lifecycle.js';

const start = new Date(0),
  deadline = new Date(100),
  later = new Date(200);
const approval = {
  status: S.PENDING_APPROVAL,
  verifiedAt: start,
  verificationExpiresAt: new Date(10),
  reservedAt: start,
  reservationExpiresAt: deadline,
};
const pending = {
  ...approval,
  status: S.PENDING_VERIFICATION,
  verifiedAt: null,
  reservedAt: null,
  reservationExpiresAt: null,
  verificationExpiresAt: deadline,
};

for (const from of Object.values(S)) {
  it('limits transitions from ' + from, () => {
    const targets = Object.values(S).filter((to) => canTransition(from, to));
    const common = [S.COMPLETED, S.EXPIRED, S.CANCELLED];
    expect(new Set(targets)).toEqual(
      new Set(
        from === S.PENDING_VERIFICATION
          ? [...common, S.PENDING_APPROVAL]
          : from === S.PENDING_APPROVAL
            ? [...common, S.REJECTED]
            : [],
      ),
    );
    if (!targets.length)
      expect(
        isRequestExpired({ ...approval, status: from }, deadline, later),
      ).toBe(from === S.EXPIRED);
  });
}
it.each([99, 100, 101])('expires exactly at either deadline (%i)', (ms) => {
  const now = new Date(ms);
  for (const row of [pending, approval])
    expect(isRequestExpired(row, later, now)).toBe(ms >= 100);
  expect(holdsReservation(approval, T.ACTIVE, later, now)).toBe(ms < 100);
  expect(holdsReservation(pending, T.ACTIVE, later, now)).toBe(false);
});
it('caps reservations at the earlier policy expiry or 24 hours', () => {
  expect(reservationDeadline(start, new Date(1e9))).toEqual(new Date(86400000));
  expect(reservationDeadline(start, deadline)).toEqual(deadline);
  expect(isRequestExpired(approval, new Date(50), new Date(50))).toBe(true);
});
const active = { status: T.ACTIVE, remainingUses: 1, unavailableReason: null };
it('counts only live holders and restores capacity without mutating history', () => {
  const rows = Object.values(S).map((status) => ({ ...approval, status }));
  const count = (now: Date) =>
    rows.filter((r) => holdsReservation(r, T.ACTIVE, later, now)).length;
  expect(reservationCapacity(active, count(start))).toMatchObject({
    reservedCount: 1,
    availableUses: 0,
    isUsable: false,
    unavailableReason: 'CAPACITY_RESERVED',
  });
  expect(reservationCapacity(active, count(deadline))).toMatchObject({
    reservedCount: 0,
    availableUses: 1,
    isUsable: true,
  });
  expect(reservationCapacity(active, 2).availableUses).toBe(0);
  expect(
    reservationCapacity(
      { ...active, remainingUses: 3, unavailableReason: 'ENROLLMENT_DISABLED' },
      1,
    ),
  ).toMatchObject({ reservedCount: 1, availableUses: 2, isUsable: false });
});
it.each([T.REVOKED, T.EXPIRED, T.EXHAUSTED])(
  'disallows reservations for %s',
  (status) => {
    expect(holdsReservation(approval, status, later, start)).toBe(false);
    expect(
      reservationCapacity({ ...active, status, unavailableReason: status }, 1),
    ).toMatchObject({ reservedCount: 0, availableUses: 0, isUsable: false });
  },
);
