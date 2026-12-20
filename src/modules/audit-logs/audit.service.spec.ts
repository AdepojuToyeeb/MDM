import { randomUUID } from 'node:crypto';
import type { DataSource, EntityManager } from 'typeorm';
import {
  AuditAction,
  AuditActorType,
  AuditResourceType,
} from '../../constants/index.js';
import { AuditService } from './audit.service.js';
import type { AuditEvent } from '../../common/types/audit.type.js';

describe('AuditService', () => {
  const service = new AuditService({} as DataSource);
  const event: AuditEvent = {
    actorId: randomUUID(),
    tenantId: null,
    actorType: AuditActorType.USER,
    action: AuditAction.PASSWORD_CHANGED,
    resourceType: AuditResourceType.ACCOUNT,
    resourceId: randomUUID(),
  };
  const create = vi.fn((value) => value);
  const save = vi.fn();
  const getRepository = vi.fn(() => ({ create, save }));
  const manager = {
    queryRunner: { isTransactionActive: true },
    getRepository,
  } as unknown as EntityManager;

  beforeEach(() => {
    vi.clearAllMocks();
    save.mockReset();
  });

  it('requires an active transaction', async () => {
    await expect(service.record({} as EntityManager, event)).rejects.toThrow(
      'active transaction',
    );
    expect(save).not.toHaveBeenCalled();
  });
  it('uses the provided manager and defaults optional fields', async () => {
    await service.record(manager, event);
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ metadata: {}, requestId: null }),
    );
  });
  it.each([null, '', 'invalid'])(
    'rejects a USER actor with identifier %s',
    async (actorId) => {
      await expect(
        service.record(manager, { ...event, actorId }),
      ).rejects.toThrow('valid actor ID');
      expect(save).not.toHaveBeenCalled();
    },
  );
  it('requires SYSTEM actors to have no human identifier', async () => {
    await expect(
      service.record(manager, { ...event, actorType: AuditActorType.SYSTEM }),
    ).rejects.toThrow('human actor');
    await service.record(manager, {
      ...event,
      actorType: AuditActorType.SYSTEM,
      actorId: null,
    });
  });
  it('allows SERVICE actors with no identifier or a UUID', async () => {
    await service.record(manager, {
      ...event,
      actorType: AuditActorType.SERVICE,
      actorId: null,
    });
    await service.record(manager, {
      ...event,
      actorType: AuditActorType.SERVICE,
    });
  });
  it('propagates insertion failures', async () => {
    save.mockRejectedValueOnce(new Error('audit insert failed'));
    await expect(service.record(manager, event)).rejects.toThrow(
      'audit insert failed',
    );
  });
});
