import { User } from '../src/entities/user.entity.js';
import { SystemRole } from '../src/constants/index.js';
import {
  createIsolatedDatabase,
  isTestDatabase,
  auditMigrations,
} from './isolated-database.js';

describe.skipIf(!isTestDatabase)('system role rename migration', () => {
  let database: Awaited<ReturnType<typeof createIsolatedDatabase>>;
  beforeAll(async () => {
    database = await createIsolatedDatabase(
      auditMigrations.filter(
        (migration) => migration.name !== 'CreateAuditLogs1797729630856',
      ),
    );
  });
  afterAll(async () => {
    await database?.close();
  });

  it('preserves administrator and ordinary account data through upgrade, rollback and upgrade', async () => {
    const db = database.source;
    await db.undoLastMigration();
    // Legacy literals here are intentional fixtures of the pre-migration schema.
    const before = await db.query(`INSERT INTO users
      (first_name, last_name, email, password_hash, platform_role)
      VALUES ('Admin', 'Existing', 'legacy-admin@example.com', 'fixture', 'PLATFORM_ADMIN'),
             ('User', 'Existing', 'legacy-user@example.com', 'fixture', 'NONE')
      RETURNING id, email, password_hash, platform_role`);
    await db.runMigrations();
    const upgraded = await db
      .getRepository(User)
      .find({ order: { email: 'ASC' } });
    expect(upgraded.map((user) => user.systemRole)).toEqual([
      SystemRole.SYSTEM_ADMIN,
      SystemRole.NONE,
    ]);
    const rows = await db.query(
      'SELECT id, email, password_hash, system_role FROM users ORDER BY email',
    );
    expect(rows).toEqual(
      before.map((row: Record<string, unknown>) => ({
        id: row.id,
        email: row.email,
        password_hash: row.password_hash,
        system_role:
          row.platform_role === 'PLATFORM_ADMIN' ? 'SYSTEM_ADMIN' : 'NONE',
      })),
    );
    const runner = db.createQueryRunner();
    try {
      const table = await runner.getTable('users');
      const column = table!.findColumnByName('system_role')!;
      const metadata = db
        .getMetadata(User)
        .findColumnWithPropertyName('systemRole')!;
      const [actual] = await db.query(
        "SELECT udt_schema, udt_name FROM information_schema.columns WHERE table_schema='public' AND table_name='users' AND column_name='system_role'",
      );
      expect(actual).toEqual({
        udt_schema: 'public',
        udt_name: metadata.enumName ?? `users_${metadata.databaseName}_enum`,
      });
      expect(column.enum).toEqual(metadata.enum);
      expect(column.isNullable).toBe(metadata.isNullable);
      expect(table!.findColumnByName('platform_role')).toBeUndefined();
    } finally {
      await runner.release();
    }
    const schema = await db.driver.createSchemaBuilder().log();
    expect(
      schema.upQueries.filter((query) => /system_role/.test(query.query)),
    ).toEqual([]);
    await db.undoLastMigration();
    expect(
      await db.query(
        'SELECT id, email, password_hash, platform_role FROM users ORDER BY email',
      ),
    ).toEqual(before);
    await db.runMigrations();
    expect(
      (
        await db
          .getRepository(User)
          .findOneByOrFail({ email: 'legacy-admin@example.com' })
      ).systemRole,
    ).toBe(SystemRole.SYSTEM_ADMIN);
  });
});
