import { generateKeyPairSync, randomUUID, randomBytes } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AgentEnrollmentService } from './agent-enrollment.service.js';
import { EnrollmentChallenges } from './enrollment-challenges.js';
import { EnrollmentSessionService } from './enrollment-session.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { hashEnrollmentToken } from '../enrollment-tokens/token-secret.js';
import { DeviceEnrollmentRequest } from '../../entities/device-enrollment-request.entity.js';
import { DeviceEnrollmentToken } from '../../entities/device-enrollment-token.entity.js';

async function fixture() {
  const now = new Date(0),
    tenantId = randomUUID(),
    deviceId = randomUUID();
  const policy = {
    enabled: true,
    approvalMode: 'MANUAL',
    enrollmentMode: 'PRE_REGISTERED_ONLY',
    maxTokenTtlMinutes: 60,
    maxTokenUses: 1,
    requireIndependentApproval: true,
    requireSerialNumber: true,
  };
  const token = {
    ...policy,
    id: randomUUID(),
    tenantId,
    deviceId,
    usedCount: 0,
    maxUses: 1,
    exhaustedAt: null,
    createdAt: now,
    expiryCeiling: new Date(60000),
    expiresAt: new Date(60000),
  };
  const device = {
    id: deviceId,
    status: 'PENDING_ENROLLMENT',
    serialNumber: 'ABC',
    firstEnrolledAt: null,
  };
  const findOneBy = vi.fn().mockResolvedValue(token);
  const query = {
    select: vi.fn().mockReturnThis(),
    addSelect: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    groupBy: vi.fn().mockReturnThis(),
    getRawMany: vi.fn().mockResolvedValue([]),
  };
  const manager = {
    getRepository: () => ({
      findOne: vi.fn().mockResolvedValue({ id: tenantId }),
    }),
    findOne: vi
      .fn()
      .mockResolvedValueOnce(policy)
      .mockResolvedValueOnce(device)
      .mockResolvedValueOnce(token)
      .mockResolvedValue(null),
    query: vi.fn().mockResolvedValue([{ instant: now }]),
    createQueryBuilder: () => query,
    create: vi.fn((_target: unknown, row: object) => row),
    insert: vi.fn(),
  };
  const transaction = vi.fn((work: (m: typeof manager) => Promise<unknown>) =>
    work(manager),
  );
  const record = vi.fn(),
    issue = vi.fn().mockResolvedValue({ status: 'PENDING_VERIFICATION' });
  const module = await Test.createTestingModule({
    providers: [
      AgentEnrollmentService,
      {
        provide: DataSource,
        useValue: { manager: { findOneBy }, transaction },
      },
      { provide: AuditService, useValue: { record } },
      { provide: EnrollmentChallenges, useValue: { issue } },
      { provide: EnrollmentSessionService, useValue: {} },
    ],
  }).compile();
  const dto = {
    installationId: randomUUID(),
    enrollmentToken: randomBytes(32).toString('hex'),
    deviceInfo: { serialNumber: 'ABC' },
    publicKey: generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
      .publicKey.export({ format: 'der', type: 'spki' })
      .toString('base64url'),
  };
  const submit = () =>
    module.get(AgentEnrollmentService).submit(dto, randomUUID(), 'correlation');
  return {
    submit,
    manager,
    transaction,
    findOneBy,
    record,
    issue,
    policy,
    token,
    device,
    dto,
  };
}
it('rechecks the digest under lock and shares a transaction for attempt, challenge and audit', async () => {
  const { submit, manager, findOneBy, record, issue, dto } = await fixture();
  expect((await submit()).created).toBe(true);
  const tokenHash = hashEnrollmentToken(dto.enrollmentToken);
  expect(findOneBy).toHaveBeenCalledWith(DeviceEnrollmentToken, { tokenHash });
  expect(manager.findOne).toHaveBeenCalledWith(
    DeviceEnrollmentToken,
    expect.objectContaining({
      where: expect.objectContaining({ tokenHash }),
      lock: { mode: 'pessimistic_write' },
    }),
  );
  expect(manager.insert).toHaveBeenCalledWith(
    DeviceEnrollmentRequest,
    expect.objectContaining({
      status: 'PENDING_VERIFICATION',
      requireIndependentApproval: true,
      verificationExpiresAt: new Date(600000),
    }),
  );
  expect(issue.mock.calls[0][0]).toBe(manager);
  expect(record.mock.calls[0][0]).toBe(manager);
  expect(record.mock.calls[0][1].requestId).toBe('correlation');
  expect(
    JSON.stringify(manager.insert.mock.calls).includes(dto.enrollmentToken),
  ).toBe(false);
});
it('rejects a missing authorization before starting a transaction', async () => {
  const { submit, findOneBy, transaction } = await fixture();
  findOneBy.mockResolvedValue(null);
  await expect(submit()).rejects.toMatchObject({ status: 401 });
  expect(transaction).not.toHaveBeenCalled();
});
it.each([
  'disabled',
  'missing device',
  'wrong serial',
  'automatic',
  'token only',
  'expired',
  'reserved',
])('blocks %s before writing', async (reason) => {
  const { submit, manager, token, policy, device } = await fixture();
  if (reason === 'disabled') policy.enabled = false;
  if (reason === 'missing device')
    manager.findOne
      .mockReset()
      .mockResolvedValueOnce(policy)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(token);
  if (reason === 'wrong serial') device.serialNumber = 'OTHER';
  if (reason === 'automatic')
    for (const p of [policy, token]) {
      p.approvalMode = 'AUTOMATIC';
      p.requireIndependentApproval = false;
    }
  if (reason === 'token only') policy.enrollmentMode = 'TOKEN_ONLY';
  if (reason === 'expired') token.expiryCeiling = new Date(0);
  if (reason === 'reserved')
    manager
      .createQueryBuilder()
      .getRawMany.mockResolvedValue([{ id: token.id, count: '1' }]);
  await expect(submit()).rejects.toMatchObject({
    status:
      reason === 'reserved'
        ? 409
        : ['expired', 'missing device'].includes(reason)
          ? 401
          : 403,
  });
  expect(manager.insert).not.toHaveBeenCalled();
});
it('propagates audit errors from the transaction callback', async () => {
  const { submit, record } = await fixture();
  const failure = new Error('fixture');
  record.mockRejectedValue(failure);
  await expect(submit()).rejects.toBe(failure);
});
