import { randomBytes, randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import type { EntityManager } from 'typeorm';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { validOwnershipKeys } from '../../config/env.validation.js';
import {
  DeviceStatus as D,
  EnrollmentRequestStatus as S,
  EnrollmentApprovalMode as A,
  EnrollmentTokenStatus as T,
  EnrollmentPath,
} from '../../constants/index.js';
import { Device } from '../../entities/device.entity.js';
import { DeviceEnrollmentRequest } from '../../entities/device-enrollment-request.entity.js';
import {
  checkCompletion,
  eligible,
  independent,
  ended,
  manual,
  type Policy,
} from './eligibility.js';
import { OwnershipService } from './ownership.service.js';
import { BulkDto } from './review.dto.js';
const now = new Date(100000);
function fixture() {
  const row = Object.assign(new DeviceEnrollmentRequest(), {
    status: S.PENDING_APPROVAL,
    approvalMode: A.MANUAL,
    verifiedAt: now,
    reservedAt: now,
    reservationExpiresAt: new Date(110000),
    serialNumber: 'ABC',
  });
  const device = Object.assign(new Device(), {
    status: D.PENDING_ENROLLMENT,
    serialNumber: 'ABC',
  });
  const policy: Policy = {
    effectiveApprovalMode: A.AUTOMATIC,
    effectiveRequireIndependentApproval: false,
    effectiveRequireSerialNumber: false,
    effectivePaths: [EnrollmentPath.EXISTING_ASSET, EnrollmentPath.NEW_ASSET],
    isUsable: true,
    status: T.ACTIVE,
    remainingUses: 1,
    unavailableReason: null,
    effectiveExpiresAt: new Date(120000),
    expiresAt: new Date(120000),
    effectiveMaxUses: 1,
    maxUses: 1,
  };
  return { row, device, policy };
}
describe('review policy', () => {
  it('enforces canonical reviewer separation', () => {
    const id = randomUUID();
    expect(() => independent(true, id, id.toUpperCase())).toThrow();
    independent(false, id, id.toUpperCase());
    independent(true, id, randomUUID());
  });
  it.each(Object.values(D).filter((status) => status !== D.PENDING_ENROLLMENT))(
    'blocks %s',
    (status) => {
      const { device, policy } = fixture();
      device.status = status;
      expect(eligible(device, policy, 'ABC')).toBe(false);
    },
  );
  it('requires a fresh asset and enforces mandatory evidence', () => {
    const { device, policy } = fixture();
    expect(eligible(null, policy, null)).toBe(true);
    expect(eligible(device, policy, 'OTHER')).toBe(false);
    policy.effectiveRequireSerialNumber = true;
    expect(eligible(null, policy, null)).toBe(false);
    expect(eligible(device, policy, null)).toBe(false);
    expect(eligible(device, policy, 'ABC')).toBe(true);
    expect(
      eligible(Object.assign(device, { deletedAt: now }), policy, 'ABC'),
    ).toBe(false);
    expect(
      eligible(
        Object.assign(device, { deletedAt: null, firstEnrolledAt: now }),
        policy,
        'ABC',
      ),
    ).toBe(false);
  });
  it('allows human review of model discrepancies only before expiry', () => {
    const { device, policy, row } = fixture();
    device.model = 'Phone';
    row.model = 'New';
    const check = (bulk: boolean) =>
      checkCompletion(row, device, policy, now, false, bulk);
    check(false);
    expect(() => check(true)).toThrow();
    row.reservationExpiresAt = now;
    expect(ended(row, policy, now)).toBe(S.EXPIRED);
    expect(() => check(false)).toThrow();
    row.status = S.COMPLETED;
    expect(ended(row, policy, now)).toBeNull();
    expect(() => check(false)).toThrow();
  });
  it('cannot relax request or policy restrictions', () => {
    const { row, policy } = fixture();
    expect(manual(row, policy)).toBe(true);
    row.approvalMode = A.AUTOMATIC;
    expect(manual(row, policy)).toBe(false);
    row.requireIndependentApproval = true;
    expect(manual(row, policy)).toBe(true);
    row.requireIndependentApproval = false;
    policy.effectiveRequireIndependentApproval = true;
    expect(manual(row, policy)).toBe(true);
  });
  it('validates bulk IDs after canonicalization and requires confirmation', async () => {
    const id = randomUUID();
    for (const body of [
      { requestIds: [id] },
      { requestIds: [id], confirm: 'true' },
      ...[
        [],
        [id, id],
        [id, id.toUpperCase()],
        Array.from({ length: 51 }, () => randomUUID()),
      ].map((requestIds) => ({ requestIds, confirm: true })),
    ]) {
      expect(
        (await validate(plainToInstance(BulkDto, body))).length,
      ).toBeGreaterThan(0);
    }
  });
});
describe('ownership', () => {
  const key = () => randomBytes(32).toString('hex');
  const first = key(),
    second = key(),
    human = key(),
    agent = key();
  const service = (keys: string) =>
    new OwnershipService(new ConfigService({ OWNERSHIP_DIGEST_KEYS: keys }));
  it('rejects reused, missing or malformed secrets', () => {
    const ring = Array.from(
      { length: 17 },
      (_, i) => String(i + 1) + ':' + key(),
    );
    expect(
      validOwnershipKeys(ring.slice(0, 16).join(','), human, agent, true),
    ).toBe(true);
    for (const input of [
      ring.join(','),
      '1:',
      '01:' + first,
      '-1:' + first,
      '1:' + first.slice(1),
      '',
      '1:abc',
      '1:' + human,
      '1:' + agent,
      '0:' + first,
      '1:' + first + ',2:' + first,
      '1:' + first + ',1:' + second,
    ])
      expect(validOwnershipKeys(input, human, agent, true)).toBe(false);
    expect(
      validOwnershipKeys('2:' + second + ',1:' + first, human, agent, true),
    ).toBe(true);
  });
  it('matches previous versions, writes newest and hides conflicting owners', async () => {
    const find = vi.fn().mockResolvedValue([]);
    const query = vi.fn().mockResolvedValue([]);
    const m = {
      query,
      find,
    } as unknown as EntityManager;
    const tenant = randomUUID(),
      device = randomUUID(),
      fingerprint = key();
    const run = (keys: string) =>
      service(keys).coordinate(m, 'ABC', fingerprint, tenant, device);
    const old = await run('1:' + first);
    const keys = '1:' + first + ',2:' + second;
    expect((await run(keys))?.digestKeyVersion).toBe(2);
    expect(
      find.mock.calls[1][1].where.some(
        (w: { identifierDigest: string }) =>
          w.identifierDigest === old?.identifierDigest,
      ),
    ).toBe(true);
    find.mockResolvedValue([{ tenantId: tenant, deviceId: device }]);
    expect(await run(keys)).toBeNull();
    find.mockResolvedValue([
      { tenantId: randomUUID(), deviceId: randomUUID() },
    ]);
    await expect(run(keys)).rejects.toThrow('Enrollment cannot proceed');
    await expect(run('')).rejects.toThrow();
    query.mockResolvedValue([{}]);
    await expect(run(keys)).rejects.toThrow();
  });
});
