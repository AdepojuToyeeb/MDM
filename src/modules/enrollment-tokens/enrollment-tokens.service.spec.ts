import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { EnrollmentTokensService } from './enrollment-tokens.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import {
  PermissionKey,
  SystemRole,
  EnrollmentMode,
  EnrollmentApprovalMode,
} from '../../constants/index.js';
import { DeviceEnrollmentToken } from '../../entities/device-enrollment-token.entity.js';
import { hashEnrollmentToken } from './token-secret.js';

const context = {
  userId: 'actor',
  requestId: 'request',
  tenantId: 'tenant',
  systemRole: SystemRole.NONE,
  permissions: Object.values(PermissionKey),
};
const settings = {
  enabled: true,
  defaultTokenUses: 1,
  maxTokenUses: 5,
  defaultTokenTtlMinutes: 60,
  maxTokenTtlMinutes: 120,
  enrollmentMode: EnrollmentMode.HYBRID,
  approvalMode: EnrollmentApprovalMode.MANUAL,
  requireIndependentApproval: false,
  requireSerialNumber: false,
};
async function fixture() {
  const query = {
    update: vi.fn().mockReturnThis(),
    set: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    execute: vi.fn(),
  };
  const manager = {
    query: vi.fn(async () => [{ instant: new Date() }]),
    getRepository: () => ({
      findOne: vi.fn().mockResolvedValue({ id: context.tenantId }),
    }),
    findOne: vi.fn().mockResolvedValueOnce(settings),
    create: vi.fn((_target: unknown, data: object) => data),
    save: vi.fn(async (_target: unknown, data: object) => ({
      ...data,
      id: 'record',
    })),
    update: vi.fn(),
    createQueryBuilder: () => query,
  };
  const transaction = vi.fn((work: (m: typeof manager) => Promise<unknown>) =>
    work(manager),
  );
  const record = vi.fn();
  const module = await Test.createTestingModule({
    providers: [
      EnrollmentTokensService,
      { provide: DataSource, useValue: { transaction } },
      { provide: AuditService, useValue: { record } },
    ],
  }).compile();
  return {
    service: module.get(EnrollmentTokensService),
    transaction,
    record,
    manager,
    query,
  };
}
it('enforces base permissions before touching data', async () => {
  const { service, transaction } = await fixture();
  const denied = {
    ...context,
    permissions: [PermissionKey.ENROLLMENT_TOKENS_CREATE_BULK],
  };
  expect(() => service.create(denied, { name: 'test' })).toThrow();
  expect(() => service.revoke(denied, 'record')).toThrow();
  expect(() => service.revokeAll(denied, true)).toThrow();
  expect(transaction).not.toHaveBeenCalled();
});
it('passes only the digest to persistence and shares the audit manager', async () => {
  const { service, manager, record } = await fixture();
  const result = await service.create(context, { name: 'test' });
  const input = manager.save.mock.calls[0][1];
  expect('token' in input).toBe(false);
  expect(
    'tokenHash' in input &&
      input.tokenHash === hashEnrollmentToken(result.token),
  ).toBe(true);
  expect(record).toHaveBeenCalledWith(
    manager,
    expect.objectContaining({
      tenantId: 'tenant',
      actorId: 'actor',
      resourceId: 'record',
    }),
  );
  record.mockRejectedValue(new Error('audit failure'));
  manager.findOne.mockResolvedValueOnce(settings);
  await expect(service.create(context, { name: 'test' })).rejects.toThrow(
    'audit failure',
  );
});
it('locks only the scoped token and preserves repeated revocations', async () => {
  const { service, manager, record } = await fixture();
  const row = {
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + 60000),
    expiryCeiling: new Date(Date.now() + 60000),
    maxUses: 1,
    usedCount: 0,
    exhaustedAt: null,
    enrollmentMode: EnrollmentMode.HYBRID,
  };
  manager.findOne
    .mockResolvedValueOnce(row)
    .mockResolvedValueOnce(settings)
    .mockResolvedValueOnce({ ...row, revokedAt: new Date() });
  await service.revoke(context, 'record');
  await service.revoke(context, 'record');
  expect(manager.findOne).toHaveBeenCalledWith(DeviceEnrollmentToken, {
    where: { tenantId: 'tenant', id: 'record' },
    lock: { mode: 'pessimistic_write' },
  });
  expect(manager.update).toHaveBeenCalledTimes(1);
  expect(record).toHaveBeenCalledTimes(1);
});
it.each([0, 3])(
  'audits bulk changes with affected count %i',
  async (affected) => {
    const { service, query, record } = await fixture();
    query.execute.mockResolvedValue({ affected });
    expect(await service.revokeAll(context, true)).toEqual({
      revokedCount: affected,
    });
    expect(record).toHaveBeenCalledTimes(affected ? 1 : 0);
  },
);
