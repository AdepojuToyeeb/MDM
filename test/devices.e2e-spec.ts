import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import {
  ValidationPipe,
  VersioningType,
  type INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { Device } from '../src/entities/device.entity.js';
import { Tenant } from '../src/entities/tenant.entity.js';
import { User } from '../src/entities/user.entity.js';
import { AuditLog } from '../src/entities/audit-log.entity.js';
import { Role } from '../src/entities/role.entity.js';
import { RolePermission } from '../src/entities/role-permission.entity.js';
import { Permission } from '../src/entities/permission.entity.js';
import { TenantMembership } from '../src/entities/tenant-membership.entity.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { PasswordService } from '../src/modules/auth/services/password.service.js';
import { EmailService } from '../src/modules/email/email.service.js';
import { DevicesService } from '../src/modules/devices/devices.service.js';
import {
  AuditAction,
  AuditActorType,
  AuditResourceType,
  DeviceDecommissionReason,
  DeviceStatus,
  PermissionKey,
  SystemRole,
  TenantStatus,
} from '../src/constants/index.js';
import { setupSwagger } from '../src/swagger.js';
import { createIsolatedDatabase, isTestDatabase } from './isolated-database.js';

describe.skipIf(!isTestDatabase)('device registry', () => {
  let fixture: Awaited<ReturnType<typeof createIsolatedDatabase>>,
    app: INestApplication<App>,
    db: DataSource;
  let a: Tenant,
    b: Tenant,
    c: Tenant,
    admin: string,
    member: string,
    other: string,
    denied: string,
    actorId: string;
  const devices = () => db.getRepository(Device);
  const logs = () => db.getRepository(AuditLog);
  const path = '/api/devices';
  const call = (
    method: 'get' | 'post' | 'patch',
    token: string,
    id = '',
    tenantId = '',
  ) => {
    const req = request(app.getHttpServer())
      [method](path + (id ? '/' + id : ''))
      .set('X-API-Version', '1');
    if (token) req.set('Authorization', 'Bearer ' + token);
    if (tenantId) req.set('X-Tenant-ID', tenantId);
    return req;
  };
  const create = (body: object) => call('post', member).send(body);
  const update = (id: string, body: object) =>
    call('patch', member, id).send(body);
  const list = (query: object) => call('get', member).query(query);
  const seed = (tenant: Tenant, name: string, extra: Partial<Device> = {}) =>
    devices().save({ tenantId: tenant.id, name, ...extra });
  beforeAll(async () => {
    fixture = await createIsolatedDatabase();
    const name = fixture.source.options.database;
    if (typeof name !== 'string' || !/^mdm_[a-f0-9]+_test$/.test(name))
      throw Error('Expected disposable database');
    vi.stubEnv('DB_DATABASE', name);
    const { AppModule } = await import('../src/app.module.js');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EmailService)
      .useValue({ send: vi.fn() })
      .compile();
    app = module.createNestApplication();
    setupSwagger(app);
    app.setGlobalPrefix('api');
    app.enableVersioning({
      type: VersioningType.HEADER,
      header: 'X-API-Version',
      defaultVersion: '1',
    });
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
    db = app.get(DataSource);
    expect(db.options.database).toBe(name);
    expect(db.hasMetadata(Device)).toBe(true);
    const tenants = db.getRepository(Tenant);
    [a, b, c] = await tenants.save(
      ['A', 'B', 'C'].map((name) => ({
        name,
        slug: randomUUID(),
        status: name === 'C' ? TenantStatus.SUSPENDED : TenantStatus.ACTIVE,
      })),
    );
    const permissions = await db
      .getRepository(Permission)
      .save(
        [
          PermissionKey.DEVICES_READ,
          PermissionKey.DEVICES_UPDATE,
          PermissionKey.DEVICES_CREATE,
          PermissionKey.AUDIT_LOGS_READ,
        ].map((key) => ({ key })),
      );
    const password = 'device-fixture-password';
    const passwordHash = await app.get(PasswordService).hash(password);
    async function login(tenant?: Tenant, grant = true) {
      const email = randomUUID() + '@example.com';
      const user = await db.getRepository(User).save({
        firstName: 'Device',
        lastName: 'Fixture',
        email,
        passwordHash,
        systemRole: tenant ? SystemRole.NONE : SystemRole.SYSTEM_ADMIN,
      });
      if (tenant) {
        const tenantId = tenant.id;
        const role = await db
          .getRepository(Role)
          .save({ name: randomUUID(), tenantId });
        if (grant)
          await db
            .getRepository(RolePermission)
            .insert(
              permissions.map((p) => ({ permissionId: p.id, roleId: role.id })),
            );
        await db
          .getRepository(TenantMembership)
          .save({ userId: user.id, tenantId, roleId: role.id });
        if (tenant === a && grant) actorId = user.id;
      }
      return (await app.get(AuthService).login({ email, password }))
        .accessToken;
    }
    admin = await login();
    member = await login(a);
    other = await login(b);
    denied = await login(a, false);
  });
  afterAll(async () => {
    await app?.close();
    vi.unstubAllEnvs();
    await fixture?.close();
  });

  it('round trips the empty migration and matches runtime, fixture and CLI metadata', async () => {
    const migrationFixture = await createIsolatedDatabase();
    try {
      const source = migrationFixture.source;
      await source.undoLastMigration(); // Inventory
      await source.undoLastMigration(); // Runtime snapshots depend on devices.
      await source.undoLastMigration(); // Operational challenges depend on enrollment history.
      await source.undoLastMigration(); // Enrollment history depends on tokens.
      await source.undoLastMigration(); // Phase 5C depends on devices.
      await source.undoLastMigration();
      expect(
        await source.query("select to_regclass('devices') as table_name"),
      ).toEqual([{ table_name: null }]);
      expect((await source.runMigrations()).map((m) => m.name)).toEqual([
        'CreateDevices1798506691000',
        'CreateEnrollmentSettingsAndTokens1798509766000',
        'CreateDeviceEnrollmentFoundation1798729452000',
        'CreateDeviceAuthChallenges1798800000000',
        'CreateDeviceRuntimeStates1798900000000',
        'CreateDeviceInventoryFoundation1799000000000',
      ]);
      for (const connection of [source, db]) {
        expect(connection.hasMetadata(Device)).toBe(true);
        expect(
          (await connection.driver.createSchemaBuilder().log()).upQueries,
        ).toEqual([]);
      }
      // TypeORM loads globbed files with native import, outside Vitest's transformer.
      await promisify(execFile)(
        process.execPath,
        [
          '--loader',
          'ts-node/esm',
          '--input-type=module',
          '-e',
          `
import db from './src/database/data-source.ts';
import {Device} from './src/entities/device.entity.ts';
if(db.options.database !== process.env.FIXTURE_NAME)throw Error('Unexpected CLI target');
await db.initialize();
try{
for(const table of ['device_enrollment_requests','device_enrollment_challenges','device_enrollments','device_credentials','device_ownership_claims']){
 if(!db.hasMetadata(table))throw Error('Missing CLI entity '+table);
}
if(!db.hasMetadata(Device)||await db.showMigrations()||(await db.driver.createSchemaBuilder().log()).upQueries.length)throw Error('CLI schema mismatch');
}finally{await db.destroy()}
`,
        ],
        {
          env: {
            ...process.env,
            FIXTURE_NAME: String(source.options.database),
            DB_DATABASE: String(source.options.database),
          },
        },
      );
      const runner = source.createQueryRunner();
      try {
        const table = await runner.getTable('devices');
        expect(table?.indices.map((i) => i.name)).toEqual(
          expect.arrayContaining([
            'idx_devices_tenant_status',
            'idx_devices_tenant_created_at_id',
            'idx_devices_created_at_id',
          ]),
        );
        expect(table?.uniques.map((i) => i.name)).toEqual(
          expect.arrayContaining([
            'uq_devices_tenant_serial_number',
            'uq_devices_tenant_asset_tag',
            'uq_devices_id_tenant_id',
          ]),
        );
        expect(table?.foreignKeys.map((i) => i.name)).toEqual(
          expect.arrayContaining([
            'fk_devices_tenant_id',
            'fk_devices_decommissioned_by',
          ]),
        );
        expect(table?.checks.map((i) => i.name)).toEqual(
          expect.arrayContaining([
            'chk_devices_name',
            'chk_devices_decommission',
            'chk_devices_serial_number',
            'chk_devices_asset_tag',
          ]),
        );
      } finally {
        await runner.release();
      }
      expect(
        await source.query(
          "SELECT typname FROM pg_type WHERE typname LIKE 'device%enum' AND typtype='e' ORDER BY typname",
        ),
      ).toEqual(
        [
          'decommission_reason',
          'management_provider',
          'platform',
          'status',
        ].map((key) => ({ typname: 'device_' + key + '_enum' })),
      );
    } finally {
      await migrationFixture.close();
    }
  }, 20000);

  it('enforces defaults, tenant FKs, normalization, nullable and reserved identifiers', async () => {
    const first = await seed(a, 'Storage', {
      serialNumber: 'DB-1',
      assetTag: 'DB-2',
    });
    expect(first).toMatchObject({
      platform: 'ANDROID',
      managementProvider: 'CUSTOM_AGENT',
      status: 'PENDING_ENROLLMENT',
    });
    await seed(a, 'No IDs');
    await seed(a, 'No IDs');
    await seed(b, 'Storage', { serialNumber: 'DB-1', assetTag: 'DB-2' });
    await expect(
      seed(a, 'Missing', { tenantId: randomUUID() }),
    ).rejects.toMatchObject({ driverError: { code: '23503' } });
    for (const extra of [
      { serialNumber: 'abc' },
      { serialNumber: ' ' },
      { assetTag: ' ABC' },
      { assetTag: 'ä' },
      { name: '\t' },
      { name: ' name' },
      { decommissionedAt: new Date() },
      { status: DeviceStatus.DECOMMISSIONED },
    ]) {
      await expect(seed(a, 'Invalid', extra)).rejects.toMatchObject({
        driverError: { code: '23514' },
      });
    }
    await devices().softDelete(first.id);
    for (const extra of [{ serialNumber: 'DB-1' }, { assetTag: 'DB-2' }])
      await expect(seed(a, 'Duplicate', extra)).rejects.toMatchObject({
        driverError: { code: '23505' },
      });
    await call('get', member, first.id).expect(404);
    await list({ search: 'DB-1' }).expect(200, {
      data: [],
      total: 0,
      page: 1,
      limit: 20,
    });
    const isolated = await db
      .getRepository(Tenant)
      .save({ name: 'FK', slug: randomUUID() });
    await seed(isolated, 'FK');
    await expect(
      db.getRepository(Tenant).delete(isolated.id),
    ).rejects.toMatchObject({
      driverError: { constraint: 'fk_devices_tenant_id' },
    });
  });

  it.each(['get', 'detail', 'post', 'patch'] as const)(
    'guards %s',
    async (verb) => {
      const id = verb === 'detail' || verb === 'patch' ? randomUUID() : '';
      const method = verb === 'detail' ? 'get' : verb;
      await call(method, '', id).expect(401);
      await call(method, denied, id).expect(403);
      await call(method, member, id, b.id).expect(403);
      if (verb !== 'get') {
        await call(method, admin, id).expect(400);
        await call(method, admin, id, c.id).expect(403);
      }
    },
  );

  it('scopes reads and mutations and rechecks tenant status inside transactions', async () => {
    const foreign = await seed(b, 'Scoped');
    await call('get', member, foreign.id + '/inventory').expect(403);
    await call('get', admin, foreign.id + '/inventory', a.id).expect(404);
    await list({ deviceSecure: false }).expect(403);
    await seed(c, 'Scoped');
    await call('post', admin, '', a.id).send({ name: 'Scoped' }).expect(201);
    await call('get', member, '', a.id)
      .query({ search: 'Scoped' })
      .expect(200)
      .expect((r) => {
        expect(r.body.total).toBe(1);
      });
    await call('get', admin)
      .query({ search: 'Scoped' })
      .expect(200)
      .expect((r) => {
        expect(r.body.total).toBe(3);
      });
    await call('get', admin, '', c.id)
      .query({ search: 'Scoped' })
      .expect(200)
      .expect((r) => {
        expect(r.body.total).toBe(1);
      });
    await call('get', other, foreign.id).expect(200);
    await call('get', member, 'bad').expect(400);
    const missing = await call('get', member, randomUUID()).expect(404);
    expect(missing.body.code).toBe('DEVICE_NOT_FOUND');
    expect((await call('get', member, foreign.id).expect(404)).body).toEqual(
      missing.body,
    );
    expect((await update(foreign.id, { name: 'no' }).expect(404)).body).toEqual(
      missing.body,
    );
    await expect(
      app.get(DevicesService).create(
        {
          tenantId: c.id,
          userId: actorId,
          permissions: [PermissionKey.DEVICES_CREATE],
          systemRole: SystemRole.NONE,
          requestId: null,
        },
        { name: 'blocked' },
      ),
    ).rejects.toMatchObject({ response: { code: 'TENANT_NOT_FOUND' } });
    expect(await devices().countBy({ tenantId: c.id, name: 'blocked' })).toBe(
      0,
    );
  });
  it('rejects invalid or server-owned fields without a successful event', async () => {
    const count = await logs().count();
    for (const body of [
      {},
      { name: null },
      { name: '' },
      { name: ' ' },
      { name: 22 },
      { name: 'x'.repeat(151) },
      ...[
        { serialNumber: 1 },
        { assetTag: [] },
        { serialNumber: 'ß' },
        { model: false },
        { manufacturer: ' ' },
        { description: 'x'.repeat(2001) },
        { unexpected: true },
        { tenantId: b.id },
        { status: 'ACTIVE' },
        { platform: 'ANDROID' },
        { firstEnrolledAt: new Date() },
      ].map((fields) => ({ name: 'Invalid', ...fields })),
    ]) {
      await create(body).expect(400);
    }
    expect(await logs().count()).toBe(count);
  });

  it('compares OpenAPI with authenticated responses and audits effective changes only', async () => {
    const { body: spec } = await request(app.getHttpServer())
      .get('/swagger/json')
      .expect(200);
    const detail = path + '/{id}';
    expect(
      Object.keys(spec.paths)
        .filter((key) => key.startsWith(path))
        .sort(),
    ).toEqual([
      path,
      detail,
      detail + '/inventory',
      detail + '/inventory/hardware',
      detail + '/inventory/os',
      detail + '/inventory/security',
    ]);
    const fields = [
      'name',
      'serialNumber',
      'assetTag',
      'model',
      'manufacturer',
      'description',
    ];
    expect(Object.keys(spec.paths[path]).sort()).toEqual(['get', 'post']);
    expect(Object.keys(spec.paths[detail]).sort()).toEqual(['get', 'patch']);
    const catalogue = await request(app.getHttpServer())
      .get('/api/permissions')
      .set('X-API-Version', '1')
      .set('Authorization', 'Bearer ' + admin)
      .expect(200);
    expect(
      catalogue.body.map((permission: Permission) => permission.key),
    ).toEqual(
      expect.arrayContaining([
        'devices:create',
        'devices:read',
        'devices:update',
      ]),
    );
    const initial = await logs().count();
    const registered = await create({
      name: '  Lobby ',
      assetTag: ' ab-123 ',
      serialNumber: ' dev.001 ',
      manufacturer: ' Samsung ',
      model: ' A9 ',
      description: ' Secret ',
    }).expect(201);
    const device = registered.body;
    expect(device).toMatchObject({
      tenantId: a.id,
      name: 'Lobby',
      serialNumber: 'DEV.001',
      assetTag: 'AB-123',
      manufacturer: 'Samsung',
      model: 'A9',
      description: 'Secret',
      status: 'PENDING_ENROLLMENT',
      firstEnrolledAt: null,
      decommissionedBy: null,
    });
    const found = await call('get', member, device.id).expect(200);
    const read = {
      ...device,
      connectivityStatus: 'NEVER_SEEN',
      runtimeState: null,
    };
    expect(found.body).toEqual(read);
    const listed = await list({ search: 'Lobby' }).expect(200);
    expect(listed.body).toEqual({
      data: [{ ...read, tenant: { id: a.id, name: a.name } }],
      page: 1,
      limit: 20,
      total: 1,
    });
    await update(device.id, {
      serialNumber: ' dev.001 ',
      name: 'Lobby',
    }).expect(200, device);
    expect(await logs().count()).toBe(initial + 1);
    const patched = await update(device.id, {
      name: 'Back',
      description: null,
      assetTag: 'tag-2',
      serialNumber: 'second',
    }).expect(200);
    expect(patched.body).toMatchObject({
      name: 'Back',
      description: null,
      assetTag: 'TAG-2',
      serialNumber: 'SECOND',
      manufacturer: 'Samsung',
    });
    expect(await logs().count()).toBe(initial + 2);
    for (const [action, response] of [
      [AuditAction.DEVICE_REGISTERED, registered],
      [AuditAction.DEVICE_UPDATED, patched],
    ] as const) {
      const events = await logs().findBy({ resourceId: device.id, action });
      expect(events).toHaveLength(1);
      expect(response.headers['x-request-id']).toBeTruthy();
      expect(events[0]).toMatchObject({
        actorId,
        actorType: 'USER',
        resourceType: 'DEVICE',
        tenantId: a.id,
        requestId: response.headers['x-request-id'],
      });
      expect(events[0].metadata).toEqual(
        action === AuditAction.DEVICE_REGISTERED
          ? {
              status: 'PENDING_ENROLLMENT',
              platform: 'ANDROID',
              managementProvider: 'CUSTOM_AGENT',
            }
          : {
              changedFields: [
                'name',
                'serialNumber',
                'assetTag',
                'description',
              ],
            },
      );
    }
    for (const [url, method, response] of [
      [path, 'post', registered],
      [path, 'get', listed],
      [detail, 'get', found],
      [detail, 'patch', patched],
    ] as const) {
      const op = spec.paths[url][method];
      expect(op.security).toContainEqual({ bearer: [] });
      expect(op.parameters).toContainEqual(
        expect.objectContaining({ name: 'X-Tenant-ID', in: 'header' }),
      );
      expect(
        op.parameters.filter(
          (p: { name: string }) => p.name === 'X-API-Version',
        ),
      ).toEqual([expect.objectContaining({ required: true })]);
      if (method !== 'get') {
        const ref = op.requestBody.content['application/json'].schema.$ref;
        const dto = spec.components.schemas[ref.split('/').pop()];
        expect(Object.keys(dto.properties).sort()).toEqual([...fields].sort());
        expect(dto.required ?? []).toEqual(method === 'post' ? ['name'] : []);
      }
      const schema =
        op.responses[response.status].content['application/json'].schema;
      const collection = response === listed;
      if (collection)
        expect(new Set(schema.required)).toEqual(
          new Set(Object.keys(response.body)),
        );
      const ref = collection ? schema.properties.data.items.$ref : schema.$ref;
      const model = spec.components.schemas[ref.split('/').pop()];
      const actual = collection ? response.body.data[0] : response.body;
      expect(new Set(model.required)).toEqual(new Set(Object.keys(actual)));
      expect(Object.keys(model.properties).sort()).toEqual(
        Object.keys(actual).sort(),
      );
      for (const key of [
        'deletedAt',
        'decommissioner',
        ...(collection ? [] : ['tenant']),
      ])
        expect(actual).not.toHaveProperty(key);
      for (const [key, value] of Object.entries(actual))
        if (value === null) expect(model.properties[key].nullable).toBe(true);
      expect(model.properties.platform.enum).toEqual(['ANDROID']);
      expect(model.properties.managementProvider.enum).toEqual([
        'CUSTOM_AGENT',
      ]);
      expect(model.properties.status.enum).toEqual(Object.values(DeviceStatus));
    }
  });

  it('keeps literal search and all filters inside tenant scope, with stable pagination', async () => {
    const stamp = new Date('2026-02-01');
    const rows = await Promise.all(
      ['A', 'B'].map((s) =>
        seed(a, 'Match%_!' + s, {
          manufacturer: 'Brand',
          serialNumber: 'LOOK-' + s,
          assetTag: 'SCOPE-' + s,
          createdAt: stamp,
        }),
      ),
    );
    await seed(b, 'Match%_!', {
      manufacturer: 'Brand',
      serialNumber: 'LOOK-A',
      assetTag: 'SCOPE-A',
    });
    await seed(a, 'MatchXX!', { manufacturer: 'Other' });
    await seed(a, 'MatchXX!', {
      manufacturer: 'Brand',
      status: DeviceStatus.ACTIVE,
    });
    for (const search of ['%', '_', '%_!', 'look-', 'scope-', 'mAtCh%'])
      expect((await list({ search }).expect(200)).body.total).toBe(2);
    const filters = {
      manufacturer: ' brand ',
      status: 'PENDING_ENROLLMENT',
      platform: 'ANDROID',
      managementProvider: 'CUSTOM_AGENT',
      search: 'match',
      limit: 1,
    };
    const ids = rows
      .map((r) => r.id)
      .sort()
      .reverse();
    for (const page of [1, 2, 3]) {
      const { body } = await list({ ...filters, page }).expect(200);
      expect(body.total).toBe(2);
      expect(body.data.map((d: Device) => d.id)).toEqual(
        ids.slice(page - 1, page),
      );
    }
    for (const sortOrder of ['ASC', 'DESC']) {
      const sorted = await list({
        search: 'Match',
        sortBy: 'serialNumber',
        sortOrder,
      }).expect(200);
      expect(sorted.body.data.map((row: Device) => row.serialNumber)).toEqual(
        sortOrder === 'ASC'
          ? ['LOOK-A', 'LOOK-B', null, null]
          : ['LOOK-B', 'LOOK-A', null, null],
      );
    }
    for (const sortBy of [
      'name',
      'serialNumber',
      'assetTag',
      'manufacturer',
      'status',
      'createdAt',
      'updatedAt',
      'model',
      'lastSeenAt',
    ])
      await list({ sortBy, sortOrder: 'ASC' }).expect(200);
    for (const invalid of [
      { limit: 101 },
      { page: 0 },
      { sortBy: 'id' },
      { sortOrder: 'bad' },
      { manufacturer: ' ' },
      { platform: 'APPLE' },
      { status: 'bad' },
      { managementProvider: 'bad' },
    ])
      await list(invalid).expect(400);
  });

  it('restricts lifecycle edits and preserves unchanged enrolled serials', async () => {
    const first = await seed(a, 'Enrolled', {
      firstEnrolledAt: new Date(),
      serialNumber: 'LOCKED',
    });
    const before = await logs().count();
    for (const invalid of [
      {},
      { name: null },
      { name: ' ' },
      { assetTag: ' ' },
      { tenantId: b.id },
      { status: 'ACTIVE' },
      { lastSeenAt: null },
    ])
      await update(first.id, invalid).expect(400);
    expect(
      (await update(first.id, { serialNumber: null }).expect(409)).body.code,
    ).toBe('DEVICE_SERIAL_NUMBER_IMMUTABLE');
    await devices().update(first.id, { status: DeviceStatus.ACTIVE });
    await update(first.id, { serialNumber: ' locked ' }).expect(200);
    expect(await logs().count()).toBe(before);
    await update(first.id, { assetTag: 'Allowed' }).expect(200);
    await devices().update(first.id, { status: DeviceStatus.SUSPENDED });
    await update(first.id, { assetTag: null }).expect(200);
    for (const status of [
      DeviceStatus.DECOMMISSIONING,
      DeviceStatus.DECOMMISSIONED,
    ]) {
      await devices().update(
        first.id,
        status === DeviceStatus.DECOMMISSIONED
          ? {
              status,
              decommissionedAt: new Date(),
              decommissionReason: DeviceDecommissionReason.RETIRED,
            }
          : { status },
      );
      expect(
        (await update(first.id, { name: 'Denied' }).expect(409)).body.code,
      ).toBe('DEVICE_NOT_EDITABLE');
    }
    expect(await logs().count()).toBe(before + 2);
  });
  it.each(['serialNumber', 'assetTag'] as const)(
    'resolves competing %s writes with one success and one event',
    async (field) => {
      const code =
        field === 'serialNumber'
          ? 'DEVICE_SERIAL_NUMBER_ALREADY_EXISTS'
          : 'DEVICE_ASSET_TAG_ALREADY_EXISTS';
      const value = field.toUpperCase();
      const initial = await logs().count();
      const results = await Promise.all([
        create({ name: 'Race', [field]: value }),
        create({ name: 'Race', [field]: ' ' + field + ' ' }),
      ]);
      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        201, 409,
      ]);
      expect(results.find((r) => r.status === 409)?.body.code).toBe(code);
      expect(await devices().countBy({ tenantId: a.id, [field]: value })).toBe(
        1,
      );
      expect(await logs().count()).toBe(initial + 1);
      const winner = results.find((response) => response.status === 201)!.body;
      expect(
        await logs().countBy({
          resourceId: winner.id,
          action: AuditAction.DEVICE_REGISTERED,
        }),
      ).toBe(1);
      const first = await seed(a, 'First'),
        second = await seed(a, 'Second');
      const writes = await Promise.all(
        [first, second].map((row) => update(row.id, { [field]: value + '2' })),
      );
      expect(writes.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        200, 409,
      ]);
      expect(writes.find((r) => r.status === 409)?.body.code).toBe(code);
      const updated = writes.find((response) => response.status === 200)!.body;
      expect(
        await logs().countBy({
          resourceId: updated.id,
          action: AuditAction.DEVICE_UPDATED,
        }),
      ).toBe(1);
      expect(
        await devices().countBy({ tenantId: a.id, [field]: value + '2' }),
      ).toBe(1);
      expect(await logs().count()).toBe(initial + 2);
    },
  );

  it('rolls back both kinds of writes on an audit insert failure', async () => {
    const row = await seed(a, 'Before');
    const before = await logs().count();
    await db.query(`CREATE FUNCTION reject_device_audit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'fixture failure'; END $$`);
    await db.query(
      'CREATE TRIGGER reject_device_audit BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION reject_device_audit()',
    );
    try {
      await create({ name: 'Rolled back' }).expect(500);
      await update(row.id, { name: 'Rolled back' }).expect(500);
      expect(await devices().countBy({ name: 'Rolled back' })).toBe(0);
      expect((await devices().findOneByOrFail({ id: row.id })).name).toBe(
        'Before',
      );
      expect(await logs().count()).toBe(before);
    } finally {
      await db.query('DROP TRIGGER reject_device_audit ON audit_logs');
    }
  });

  it('batches visible device summaries without disclosing a foreign name', async () => {
    const foreign = await seed(b, 'Hidden');
    const local = await seed(a, 'Visible');
    await logs().insert(
      [foreign, local, local].map((d) => ({
        tenantId: a.id,
        resourceId: d.id,
        resourceType: AuditResourceType.DEVICE,
        action: AuditAction.DEVICE_REGISTERED,
        actorType: AuditActorType.USER,
        actorId,
        requestId: 'batch-test',
      })),
    );
    const spy = vi.spyOn(devices(), 'find');
    try {
      const { body } = await request(app.getHttpServer())
        .get('/api/audit-logs')
        .set('X-API-Version', '1')
        .set('Authorization', 'Bearer ' + member)
        .query({ resourceType: 'DEVICE', requestId: 'batch-test' })
        .expect(200);
      expect(body.total).toBe(3);
      for (const event of body.data)
        expect(event.resource).toEqual(
          event.resourceId === local.id
            ? { id: local.id, name: 'Visible' }
            : null,
        );
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });
});
