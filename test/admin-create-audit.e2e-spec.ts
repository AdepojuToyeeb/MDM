import {
  AuditAction,
  AuditActorType,
  AuditResourceType,
} from '../src/constants/index.js';
import { AuditLog } from '../src/entities/audit-log.entity.js';
import { User } from '../src/entities/user.entity.js';
import { createIsolatedDatabase, isTestDatabase } from './isolated-database.js';

const prompts = vi.hoisted(() => ({ input: vi.fn(), password: vi.fn() }));
vi.mock('@inquirer/prompts', () => prompts);

describe.skipIf(!isTestDatabase)('admin:create audit transaction', () => {
  let database: Awaited<ReturnType<typeof createIsolatedDatabase>>;
  const email = 'cli-administrator@example.com';
  beforeEach(async () => {
    database = await createIsolatedDatabase();
    prompts.input
      .mockReset()
      .mockResolvedValueOnce('CLI')
      .mockResolvedValueOnce('Administrator')
      .mockResolvedValueOnce(email);
    prompts.password.mockReset().mockResolvedValue('fixture-cli-password');
    vi.resetModules();
    // Keep entity constructors identical to those registered on the fixture DataSource.
    vi.doMock('../src/entities/user.entity.js', () => ({ User }));
    vi.doMock('../src/entities/audit-log.entity.js', () => ({ AuditLog }));
    vi.doMock('../src/database/data-source.js', () => ({
      default: database.source,
    }));
  });
  afterEach(async () => {
    process.exitCode = 0;
    vi.restoreAllMocks();
    vi.doUnmock('../src/database/data-source.js');
    vi.doUnmock('../src/entities/user.entity.js');
    vi.doUnmock('../src/entities/audit-log.entity.js');
    await database?.close();
  });

  it.each([false, true])(
    'creates the administrator and SYSTEM event atomically with audit failure = %s',
    async (failAudit) => {
      if (failAudit) {
        await database.source
          .query(`CREATE FUNCTION reject_audit() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'fixture audit insertion failure'; END $$`);
        await database.source.query(
          'CREATE TRIGGER reject_audit BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION reject_audit()',
        );
      }
      await database.source.destroy();
      const output = vi.spyOn(console, 'log').mockImplementation(() => {});
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      await import('../src/scripts/create-admin.js');
      await vi.waitFor(() => {
        if (failAudit)
          expect(error).toHaveBeenCalledWith('Administrator creation failed.');
        else {
          expect(error).not.toHaveBeenCalled();
          expect(output).toHaveBeenCalledWith(
            'System administrator created successfully.',
          );
        }
        expect(database.source.isInitialized).toBe(false);
      });
      await database.source.initialize();
      const accounts = await database.source
        .getRepository(User)
        .findBy({ email });
      const events = await database.source.getRepository(AuditLog).find();
      if (failAudit) {
        expect(accounts).toEqual([]);
        expect(events).toEqual([]);
      } else {
        expect(accounts).toHaveLength(1);
        expect(events).toHaveLength(1);
        expect(events[0]).toMatchObject({
          actorId: null,
          actorType: AuditActorType.SYSTEM,
          tenantId: null,
          requestId: null,
          action: AuditAction.SYSTEM_ADMIN_CREATED,
          resourceType: AuditResourceType.ACCOUNT,
          resourceId: accounts[0].id,
          metadata: { source: 'admin:create' },
        });
      }
    },
  );
});
