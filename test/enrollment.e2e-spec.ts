import { randomUUID, createHash } from 'node:crypto';
import {
  ValidationPipe,
  VersioningType,
  type INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { Tenant } from '../src/entities/tenant.entity.js';
import { TenantEnrollmentSettings as Settings } from '../src/entities/tenant-enrollment-settings.entity.js';
import { DeviceEnrollmentToken as Token } from '../src/entities/device-enrollment-token.entity.js';
import { Device } from '../src/entities/device.entity.js';
import { User } from '../src/entities/user.entity.js';
import { Permission } from '../src/entities/permission.entity.js';
import { Role } from '../src/entities/role.entity.js';
import { RolePermission } from '../src/entities/role-permission.entity.js';
import { TenantMembership } from '../src/entities/tenant-membership.entity.js';
import { AuditLog } from '../src/entities/audit-log.entity.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { PasswordService } from '../src/modules/auth/services/password.service.js';
import { EmailService } from '../src/modules/email/email.service.js';
import {
  AuditAction,
  PermissionKey as P,
  SystemRole,
  TenantStatus,
  DeviceStatus,
} from '../src/constants/index.js';
import { setupSwagger } from '../src/swagger.js';
import { createIsolatedDatabase, isTestDatabase } from './isolated-database.js';

describe.skipIf(!isTestDatabase)('enrollment administration', () => {
  let fixture: Awaited<ReturnType<typeof createIsolatedDatabase>>,
    db: DataSource,
    app: INestApplication<App>,
    admin: string,
    hash: string;
  const password = randomUUID();
  const config = '/api/enrollment-settings',
    tokens = '/api/enrollment-tokens',
    all = tokens + '/revoke-all';
  let tenantId: string;
  const api = (
    method: 'get' | 'post' | 'patch',
    path: string,
    tenant = tenantId,
    auth = admin,
  ) => {
    const req = request(app.getHttpServer())
      [method](path)
      .set('X-API-Version', '1');
    if (auth) req.set('Authorization', 'Bearer ' + auth);
    if (tenant) req.set('X-Tenant-ID', tenant);
    return req;
  };
  const patch = (data: object) => api('patch', config).send(data);
  const issue = (data: object = {}) =>
    api('post', tokens).send({ name: 'Field', ...data });
  const revoke = (id: string) => api('post', tokens + '/' + id + '/revoke');
  const bulk = () => api('post', all).send({ confirm: true });
  const detail = (id: string) => api('get', tokens + '/' + id);
  const events = () => db.getRepository(AuditLog).findBy({ tenantId });
  const settings = () =>
    db.getRepository(Settings).findOneByOrFail({ tenantId });
  const saved = (id: string) =>
    db.getRepository(Token).findOneByOrFail({ tenantId, id });
  const device = (extra: Partial<Device> = {}) =>
    db.getRepository(Device).save({ tenantId, name: 'Tablet', ...extra });
  async function login(keys?: P[]) {
    const email = randomUUID() + '@example.com';
    const user = await db.getRepository(User).save({
      firstName: 'Test',
      lastName: 'Operator',
      email,
      passwordHash: hash,
      systemRole: keys ? SystemRole.NONE : SystemRole.SYSTEM_ADMIN,
    });
    if (keys) {
      const role = await db
        .getRepository(Role)
        .save({ tenantId, name: randomUUID() });
      for (const key of keys) {
        const p = await db.getRepository(Permission).findOneByOrFail({ key });
        await db
          .getRepository(RolePermission)
          .insert({ roleId: role.id, permissionId: p.id });
      }
      await db
        .getRepository(TenantMembership)
        .save({ userId: user.id, tenantId, roleId: role.id });
    }
    return (await app.get(AuthService).login({ email, password })).accessToken;
  }
  async function tenant() {
    const result = await api('post', '/api/tenants', '')
      .send({ name: 'Fixture', slug: randomUUID() })
      .expect(201);
    expect(result.body).not.toHaveProperty('enabled');
    return String(result.body.id);
  }
  beforeAll(async () => {
    fixture = await createIsolatedDatabase();
    const name = fixture.source.options.database;
    if (typeof name !== 'string' || !/^mdm_[a-f0-9]+_test$/.test(name))
      throw Error('Expected fixture');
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
    for (const table of [
      'device_enrollment_requests',
      'device_enrollment_challenges',
      'device_enrollments',
      'device_credentials',
      'device_ownership_claims',
    ])
      expect(db.hasMetadata(table), table).toBe(true);
    expect(db.options.database).toBe(name);
    await db
      .getRepository(Permission)
      .insert(Object.values(P).map((key) => ({ key })));
    hash = await app.get(PasswordService).hash(password);
    admin = await login();
  });
  afterAll(async () => {
    await app?.close();
    await fixture?.close();
    vi.unstubAllEnvs();
  });
  beforeEach(async () => {
    tenantId = await tenant();
  });

  it('backfills all historical tenants and preserves devices and accounts through reversal', async () => {
    const legacy = await createIsolatedDatabase();
    try {
      const source = legacy.source;
      await source.undoLastMigration(); // Inventory
      await source.undoLastMigration();
      await source.undoLastMigration();
      await source.undoLastMigration();
      await source.undoLastMigration();
      const tenants = await source.getRepository(Tenant).save(
        ['active', 'suspended', 'removed'].map((name) => ({
          name,
          slug: name,
          status:
            name === 'suspended' ? TenantStatus.SUSPENDED : TenantStatus.ACTIVE,
          deletedAt: name === 'removed' ? new Date() : null,
        })),
      );
      const asset = await source
        .getRepository(Device)
        .save({ name: 'Old', tenantId: tenants[0].id });
      const user = await source.getRepository(User).save({
        firstName: 'Old',
        lastName: 'User',
        email: 'old@example.com',
        passwordHash: hash,
      });
      const before = await source
        .getRepository(Tenant)
        .find({ withDeleted: true, order: { id: 'ASC' } });
      for (let i = 0; i < 2; i++) {
        await source.runMigrations();
        expect(
          await source
            .getRepository(Tenant)
            .find({ withDeleted: true, order: { id: 'ASC' } }),
        ).toEqual(before);
        expect(
          await source.getRepository(Settings).countBy({ enabled: false }),
        ).toBe(3);
        expect(await source.getRepository(Token).count()).toBe(0);
        expect(
          await source.getRepository(Device).existsBy({ id: asset.id }),
        ).toBe(true);
        expect(await source.getRepository(User).existsBy({ id: user.id })).toBe(
          true,
        );
        if (!i) {
          await source.undoLastMigration(); // Inventory
          await source.undoLastMigration();
          await source.undoLastMigration();
          await source.undoLastMigration();
          await source.undoLastMigration();
        }
      }
    } finally {
      await legacy.close();
    }
  });

  it('validates merged settings, preserves no-ops and emits distinct events', async () => {
    const current = (await api('get', config).expect(200)).body;
    expect(current).toMatchObject({
      tenantId,
      enabled: false,
      defaultTokenTtlMinutes: 1440,
      maxTokenTtlMinutes: 10080,
      defaultTokenUses: 1,
      maxTokenUses: 100,
      approvalMode: 'MANUAL',
      enrollmentMode: 'PRE_REGISTERED_ONLY',
      requireSerialNumber: false,
      requireIndependentApproval: false,
    });
    await issue().expect(409);
    await patch({ enabled: false }).expect(200, current);
    for (const invalid of [
      {},
      { enabled: null },
      { requireIndependentApproval: null },
      { enabled: 'true' },
      { defaultTokenUses: 1.5 },
      { defaultTokenUses: '2' },
      { maxTokenTtlMinutes: 10 },
      { maxTokenUses: 10001 },
      { tenantId },
      { updatedAt: null },
      { enrollmentMode: 'bad' },
    ])
      await patch(invalid).expect(400);
    expect(await events()).toHaveLength(1);
    const result = await patch({
      enabled: true,
      maxTokenTtlMinutes: 60,
      defaultTokenTtlMinutes: 30,
    }).expect(200);
    expect(
      (await events())
        .filter((e) => e.requestId === result.headers['x-request-id'])
        .map((e) => e.action)
        .sort(),
    ).toEqual(['ENROLLMENT_ENABLED', 'ENROLLMENT_SETTINGS_UPDATED']);
    await issue({ expiresInMinutes: 61 }).expect(400);
    await issue({ approvalMode: 'AUTOMATIC' }).expect(400);
    for (const invalid of [
      { tenantId },
      { createdBy: randomUUID() },
      { usedCount: 1 },
      { maxUses: '1' },
      { expiresInMinutes: null },
      { tokenHash: 'abc' },
    ])
      await issue(invalid).expect(400);
  });

  it('scopes all seven routes and checks permissions after resolving defaults', async () => {
    const other = await tenant(),
      denied = await login([]),
      single = await login([P.ENROLLMENT_TOKENS_CREATE]),
      read = await login([
        P.ENROLLMENT_TOKENS_READ,
        P.ENROLLMENT_SETTINGS_READ,
      ]),
      bulkOnly = await login([P.ENROLLMENT_TOKENS_CREATE_BULK]);
    const id = randomUUID();
    await db
      .getRepository(Tenant)
      .update(other, { status: TenantStatus.SUSPENDED });
    for (const [verb, url] of [
      ['get', config],
      ['patch', config],
      ['post', tokens],
      ['get', tokens],
      ['get', tokens + '/' + id],
      ['post', tokens + '/' + id + '/revoke'],
      ['post', all],
    ] as const) {
      await api(verb, url, '', '').expect(401);
      await api(verb, url, '').expect(400);
      await api(verb, url, other).expect(403);
      await api(verb, url, '', denied).expect(403);
      await api(verb, url, other, read).expect(403);
    }
    await patch({ enabled: true, defaultTokenUses: 5 }).expect(200);
    await api('get', tokens, '', read).expect(200, {
      data: [],
      page: 1,
      total: 0,
      limit: 20,
    });
    await api('post', tokens, '', read).send({ name: 'bad' }).expect(403);
    await api('post', tokens, '', bulkOnly).send({ name: 'bad' }).expect(403);
    for (const body of [{}, { maxUses: 2 }, { deviceId: (await device()).id }])
      await api('post', tokens, '', single)
        .send({ name: 'bad', ...body })
        .expect(403);
    await api('post', tokens, '', single)
      .send({ name: 'allowed', tokenType: 'SINGLE_USE' })
      .expect(201);
  });

  it('limits secrets to the creation response and compares live responses with OpenAPI', async () => {
    const asset = await device();
    const enabled = await patch({ enabled: true }).expect(200);
    const created = await issue({
      deviceId: asset.id,
      name: '  Field%_!  ',
      description: 'private',
    }).expect(201);
    const { id, token, createdBy } = created.body;
    expect(created.headers['cache-control']).toBe('no-store');
    expect(/^[a-f0-9]{64}$/.test(token)).toBe(true);
    const digest = createHash('sha256').update(token).digest('hex');
    expect((await saved(id)).tokenHash).toBeUndefined();
    const raw = await db.query(
      'SELECT * FROM device_enrollment_tokens WHERE tenant_id=$1 AND id=$2',
      [tenantId, id],
    );
    expect(raw[0].token_hash === digest).toBe(true);
    expect(JSON.stringify(raw).includes(token)).toBe(false);
    const audit = await events();
    expect(
      audit.find((e) => e.action === AuditAction.ENROLLMENT_TOKEN_CREATED),
    ).toMatchObject({
      actorId: createdBy,
      resourceId: id,
      tenantId,
      requestId: created.headers['x-request-id'],
    });
    for (const secret of [token, digest, 'private'])
      expect(JSON.stringify(audit).includes(secret)).toBe(false);
    expect(
      (await db.getRepository(Device).findOneByOrFail({ id: asset.id })).status,
    ).toBe('PENDING_ENROLLMENT');
    await issue({ deviceId: asset.id }).expect(409);
    await issue().expect(201);
    const listed = await api('get', tokens)
      .query({
        search: '%_!',
        tokenType: 'SINGLE_USE',
        deviceId: asset.id,
        approvalMode: 'MANUAL',
        createdBy,
        status: 'ACTIVE',
        limit: 1,
      })
      .expect(200);
    expect(listed.body.total).toBe(1);
    const found = await detail(id).expect(200);
    expect(listed.body.data).toEqual([found.body]);
    const spec = (await request(app.getHttpServer()).get('/swagger/json')).body;
    const schemas = spec.components.schemas;
    expect(
      schemas.UpdateEnrollmentSettingsDto.properties.requireIndependentApproval
        .type,
    ).toBe('boolean');
    expect(
      Object.keys(spec.paths)
        .filter((path) => path.includes('enrollment'))
        .sort(),
    ).toEqual(
      [
        config,
        tokens,
        all,
        tokens + '/{id}',
        tokens + '/{id}/revoke',
        '/api/enrollment-requests',
        '/api/enrollment-requests/{id}',
        '/api/enrollment-requests/{id}/approve',
        '/api/enrollment-requests/{id}/cancel',
        '/api/enrollment-requests/{id}/reject',
        '/api/enrollment-requests/bulk-approve',
        '/api/device-enrollments',
        '/api/device-enrollments/{id}',
      ].sort(),
    );
    for (const [url, method, response] of [
      [config, 'get', await api('get', config)],
      [config, 'patch', enabled],
      [tokens, 'post', created],
      [tokens, 'get', listed],
      [tokens + '/{id}', 'get', found],
      [tokens + '/{id}/revoke', 'post', await revoke(id).expect(204)],
      [all, 'post', await bulk().expect(200)],
    ] as const) {
      const op = spec.paths[url][method];
      expect(op.security).toContainEqual({ bearer: [] });
      for (const name of ['X-Tenant-ID', 'X-API-Version'])
        expect(op.parameters).toContainEqual(expect.objectContaining({ name }));
      const definition = op.responses[response.status];
      expect(definition).toBeDefined();
      if (response.status === 204) continue;
      const schema = definition.content['application/json'].schema;
      const ref =
        response === listed ? schema.properties.data.items.$ref : schema.$ref;
      const model = schemas[ref.split('/').pop()];
      const body = response === listed ? response.body.data[0] : response.body;
      expect(new Set(model.required)).toEqual(new Set(Object.keys(body)));
      expect(model.properties).not.toHaveProperty('tokenHash');
      expect('token' in model.properties).toBe(response === created);
    }
    await issue({ deviceId: asset.id }).expect(201);
  });
  it('audits coordinated independent approval and preserves stricter snapshots', async () => {
    const relaxed = {
      enabled: true,
      approvalMode: 'AUTOMATIC',
      requireIndependentApproval: false,
    };
    await patch(relaxed).expect(200);
    const original = (await issue().expect(201)).body;
    await patch({ requireIndependentApproval: true }).expect(400);
    const strict = { requireIndependentApproval: true, approvalMode: 'MANUAL' };
    const updated = await patch(strict).expect(200);
    await patch(strict).expect(200, updated.body);
    await patch({ approvalMode: 'AUTOMATIC' }).expect(400);
    await issue({ requireIndependentApproval: false }).expect(400);
    expect((await detail(original.id)).body).toMatchObject({
      requireIndependentApproval: false,
      effectiveRequireIndependentApproval: true,
      effectiveApprovalMode: 'MANUAL',
    });
    const locked = (await issue().expect(201)).body;
    expect(locked.requireIndependentApproval).toBe(true);
    const audit = await events();
    expect(
      audit.filter(
        (e) =>
          e.metadata.after &&
          Object.hasOwn(e.metadata.after, 'requireIndependentApproval'),
      ),
    ).toMatchObject([
      {
        metadata: {
          before: { requireIndependentApproval: false },
          after: { requireIndependentApproval: true },
        },
      },
    ]);
    expect(
      audit.find((e) => e.resourceId === locked.id)?.metadata,
    ).toMatchObject({ requireIndependentApproval: true });
    await patch(relaxed).expect(200);
    expect((await detail(locked.id)).body).toMatchObject({
      requireIndependentApproval: true,
      effectiveRequireIndependentApproval: true,
      effectiveApprovalMode: 'MANUAL',
    });
  });

  it('aggregates current reservations once per page and preserves historical requests', async () => {
    await patch({ enabled: true }).expect(200);
    await issue({ name: 'Third' }).expect(201);
    const single = (await issue().expect(201)).body;
    const multi = (await issue({ maxUses: 5 }).expect(201)).body;
    const other = await tenant();
    await api('patch', config, other).send({ enabled: true }).expect(200);
    const outside = (
      await api('post', tokens, other).send({ name: 'Other' }).expect(201)
    ).body;
    for (const row of [single, multi, multi, outside]) {
      await db.query(
        `INSERT INTO device_enrollment_requests
    (tenant_id,enrollment_token_id,installation_id,idempotency_key,request_fingerprint,public_key,public_key_fingerprint,key_algorithm,approval_mode,created_at,verification_expires_at,status,verified_at,reserved_at,reservation_expires_at)
    SELECT $1,$2,uuid_generate_v4(),uuid_generate_v4(),repeat('a',64),'fixture-key',repeat('b',64),'ECDSA_P256','MANUAL',now()-interval '5 minutes',now()+interval '5 minutes',state::enrollment_request_status,now()-interval '3 minutes',now()-interval '2 minutes',now()+duration
    FROM (VALUES ('PENDING_APPROVAL',interval '5 minutes'),('PENDING_APPROVAL',interval '-1 minute'),('CANCELLED',interval '5 minutes'),('EXPIRED',interval '-1 minute')) r(state,duration)`,
        [row.tenantId, row.id],
      );
    }
    const full = (await detail(single.id).expect(200)).body;
    expect(full).toMatchObject({
      remainingUses: 1,
      reservedCount: 1,
      availableUses: 0,
      status: 'ACTIVE',
      isUsable: false,
      unavailableReason: 'CAPACITY_RESERVED',
    });
    const sizes: number[] = [];
    for (const limit of [1, 2]) {
      const spy = vi.spyOn(db.logger, 'logQuery');
      try {
        const page = (
          await api('get', tokens)
            .query({ limit, status: 'ACTIVE' })
            .expect(200)
        ).body;
        const queries = spy.mock.calls.map(([sql]) => sql);
        expect(
          queries.filter((q) => q.includes('device_enrollment_requests')),
        ).toHaveLength(1);
        sizes.push(queries.length);
        expect(page).toMatchObject({ total: 3, page: 1, limit });
        expect(page.data).toHaveLength(Math.min(2, limit));
        if (limit === 2) expect(page.data).toContainEqual(full);
        expect(page.data[0]).toMatchObject({
          id: multi.id,
          reservedCount: 2,
          availableUses: 3,
        });
        expect(JSON.stringify(page)).not.toMatch(
          /fixture-key|publicKey|tokenHash|identifierDigest|requestFingerprint/,
        );
        expect(JSON.stringify(page).includes(multi.token)).toBe(false);
      } finally {
        spy.mockRestore();
      }
    }
    expect(sizes[0]).toBe(sizes[1]);
    await patch({ enabled: false }).expect(200);
    expect((await detail(multi.id)).body).toMatchObject({
      reservedCount: 2,
      availableUses: 3,
      isUsable: false,
    });
    await revoke(single.id).expect(204);
    expect((await detail(single.id)).body).toMatchObject({
      reservedCount: 0,
      availableUses: 0,
      status: 'REVOKED',
    });
    expect(
      await db.query(
        'SELECT status FROM device_enrollment_requests WHERE enrollment_token_id=$1 AND status=$2',
        [single.id, 'PENDING_APPROVAL'],
      ),
    ).toHaveLength(2);
  });
  it('keeps exhaustion and expiry permanent and releases expired bindings', async () => {
    await patch({ enabled: true, approvalMode: 'AUTOMATIC' }).expect(200);
    const asset = await device();
    const old = (await issue({ deviceId: asset.id }).expect(201)).body;
    const used = (await issue({ maxUses: 5 }).expect(201)).body;
    const active = (await issue({ approvalMode: 'MANUAL' }).expect(201)).body;
    await db.manager.update(Token, old.id, {
      createdAt: new Date(Date.now() - 120000),
    });
    await db.manager.update(Token, used.id, { usedCount: 2 });
    await patch({
      maxTokenTtlMinutes: 1,
      defaultTokenTtlMinutes: 1,
      maxTokenUses: 2,
      requireSerialNumber: true,
      approvalMode: 'MANUAL',
      enrollmentMode: 'TOKEN_ONLY',
    }).expect(200);
    expect((await detail(active.id)).body).toMatchObject({
      status: 'ACTIVE',
      isUsable: false,
      effectivePaths: [],
      effectiveRequireSerialNumber: true,
    });
    await patch({
      maxTokenTtlMinutes: 10080,
      maxTokenUses: 100,
      approvalMode: 'AUTOMATIC',
      enrollmentMode: 'HYBRID',
      requireSerialNumber: false,
    }).expect(200);
    expect((await detail(active.id)).body).toMatchObject({
      isUsable: true,
      effectiveApprovalMode: 'MANUAL',
    });
    for (const [id, status] of [
      [old.id, 'EXPIRED'],
      [used.id, 'EXHAUSTED'],
    ]) {
      expect((await detail(id)).body.status).toBe(status);
      expect(
        (await api('get', tokens).query({ status })).body.data.map(
          (t: Token) => t.id,
        ),
      ).toEqual([id]);
      await revoke(id).expect(204);
      expect((await saved(id)).revokedAt).toBeNull();
    }
    await issue({ deviceId: asset.id }).expect(201);
    await bulk().expect(200, { revokedCount: 2 });
  });
  it('preserves tenant boundaries, original actors and terminal history during pause', async () => {
    const foreign = await tenant();
    await api('patch', config, foreign).send({ enabled: true }).expect(200);
    const foreignId = (
      await api('post', tokens, foreign).send({ name: 'Foreign' }).expect(201)
    ).body.id;
    await patch({ enabled: true, requireSerialNumber: true }).expect(200);
    await issue({ deviceId: (await device({ tenantId: foreign })).id }).expect(
      404,
    );
    await issue({ deviceId: (await device()).id }).expect(409);
    await issue({
      deviceId: (
        await device({ status: DeviceStatus.ACTIVE, serialNumber: 'SN' })
      ).id,
    }).expect(409);
    await detail(foreignId).expect(404);
    await revoke(foreignId).expect(404);
    const first = (await issue()).body.id,
      second = (await issue()).body.id;
    await patch({ enabled: false }).expect(200);
    await issue().expect(409);
    expect((await detail(first)).body).toMatchObject({
      status: 'ACTIVE',
      isUsable: false,
      unavailableReason: 'ENROLLMENT_DISABLED',
    });
    await revoke(first).send({ revokedBy: randomUUID() }).expect(400);
    await revoke(first).expect(204);
    const original = await saved(first);
    const member = await login([P.ENROLLMENT_TOKENS_REVOKE]);
    await api('post', tokens + '/' + first + '/revoke', '', member).expect(204);
    for (const data of [
      {},
      { confirm: false },
      { confirm: 'true' },
      { confirm: true, tenantId },
    ])
      await api('post', all).send(data).expect(400);
    await bulk().expect(200, { revokedCount: 1 });
    const count = (await events()).length;
    await bulk().expect(200, { revokedCount: 0 });
    expect(await events()).toHaveLength(count);
    expect(await saved(first)).toEqual(original);
    expect((await settings()).enabled).toBe(false);
    await patch({ enabled: true }).expect(200);
    expect((await detail(second)).body.status).toBe('REVOKED');
    expect(
      (await api('get', tokens + '/' + foreignId, foreign)).body.status,
    ).toBe('ACTIVE');
  });

  it('rejects invalid settings, digests, counts, types and cross-tenant device links in PostgreSQL', async () => {
    await patch({ enabled: true }).expect(200);
    const foreign = await device({ tenantId: await tenant() });
    const id = (await issue()).body.id;
    const second = (await issue()).body.id;
    await expect(
      db.manager.insert(Settings, { tenantId }),
    ).rejects.toMatchObject({ driverError: { code: '23505' } });
    await expect(
      db.manager.insert(Settings, { tenantId: randomUUID() }),
    ).rejects.toMatchObject({ driverError: { code: '23503' } });
    for (const patch of [
      { maxTokenUses: 10001 },
      { defaultTokenTtlMinutes: 0 },
      { maxTokenTtlMinutes: 30 },
      { defaultTokenUses: 101 },
    ])
      await expect(
        db.manager.update(Settings, { tenantId }, patch),
      ).rejects.toMatchObject({ driverError: { code: '23514' } });
    await expect(
      db.manager.update(Token, id, { deviceId: foreign.id }),
    ).rejects.toMatchObject({ driverError: { code: '23503' } });
    await expect(
      db.query(
        'UPDATE device_enrollment_tokens SET token_hash=(SELECT token_hash FROM device_enrollment_tokens WHERE id=$1) WHERE id=$2',
        [id, second],
      ),
    ).rejects.toMatchObject({ driverError: { code: '23505' } });
    for (const expr of [
      "token_hash='bad'",
      "name=' '",
      'used_count=-1',
      'used_count=2',
      'max_uses=2',
      "token_type='MULTI_USE'",
      'revoked_at=now()',
      'expiry_ceiling=created_at',
      "exhausted_at=created_at-interval '1 second'",
    ]) {
      await expect(
        db.query(
          'UPDATE device_enrollment_tokens SET ' + expr + ' WHERE id=$1',
          [id],
        ),
      ).rejects.toMatchObject({ driverError: { code: '23514' } });
    }
  });

  it('rolls back tenant initialization and every audited mutation on forced failures', async () => {
    await patch({ enabled: true }).expect(200);
    const id = (await issue({ maxUses: 5 })).body.id;
    await db.manager.update(Token, id, { usedCount: 3 });
    const before = await saved(id),
      policy = await settings(),
      count = (await events()).length;
    await db.query(
      "CREATE FUNCTION fail_write() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture failure'; END $$",
    );
    for (const table of ['tenant_enrollment_settings', 'audit_logs']) {
      await db.query(
        'CREATE TRIGGER reject BEFORE INSERT ON ' +
          table +
          ' FOR EACH ROW EXECUTE FUNCTION fail_write()',
      );
      try {
        const slug = randomUUID();
        await api('post', '/api/tenants', '')
          .send({ name: 'Rollback', slug })
          .expect(500);
        expect(await db.getRepository(Tenant).existsBy({ slug })).toBe(false);
        if (table === 'audit_logs') {
          await issue().expect(500);
          await revoke(id).expect(500);
          await bulk().expect(500);
          await patch({
            maxTokenUses: 2,
            maxTokenTtlMinutes: 5,
            defaultTokenTtlMinutes: 5,
          }).expect(500);
          expect(await saved(id)).toEqual(before);
          expect(await settings()).toEqual(policy);
          expect(await db.getRepository(Token).countBy({ tenantId })).toBe(1);
          expect(await events()).toHaveLength(count);
        }
      } finally {
        await db.query('DROP TRIGGER reject ON ' + table);
      }
    }
  });

  it('fails closed for a tenant missing mandatory settings', async () => {
    const missing = await db
      .getRepository(Tenant)
      .save({ name: 'Legacy', slug: randomUUID() });
    const response = await api('get', config, missing.id).expect(500);
    expect(response.body.detail).toBe('An unexpected server error occurred');
    await api('post', tokens, missing.id).send({ name: 'blocked' }).expect(500);
    expect(
      await db.getRepository(Settings).countBy({ tenantId: missing.id }),
    ).toBe(0);
  });
  it('publishes bounded metadata pages and tenant-scoped audit names', async () => {
    await patch({ enabled: true }).expect(200);
    const created = await issue({ name: 'Shared' }).expect(201);
    const second = await issue({ name: 'Shared' }).expect(201);
    const ids = [String(created.body.id), String(second.body.id)].sort();
    for (const page of [1, 2]) {
      const response = await api('get', tokens)
        .query({ sortBy: 'name', sortOrder: 'ASC', limit: 1, page })
        .expect(200);
      expect(response.body.total).toBe(2);
      expect(response.body.data[0].id).toBe(ids[page - 1]);
    }
    for (const query of [
      { sortBy: 'tokenHash' },
      { status: 'unknown' },
      { limit: 101 },
      { token: 'hidden' },
    ])
      await api('get', tokens).query(query).expect(400);
    const spy = vi.spyOn(db.getRepository(Token), 'find');
    try {
      const audit = await api('get', '/api/audit-logs')
        .query({ resourceType: 'ENROLLMENT_TOKEN' })
        .expect(200);
      expect(audit.body.total).toBe(2);
      expect(audit.body.data[0].resource.name).toBe('Shared');
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });
  // Hold the same row until both HTTP transactions are waiting on PostgreSQL locks.
  async function compete(left: request.Test, right: request.Test) {
    const runner = db.createQueryRunner();
    await runner.startTransaction();
    await runner.manager.findOneOrFail(Settings, {
      where: { tenantId },
      lock: { mode: 'pessimistic_write' },
    });
    const results = Promise.all([left, right]);
    try {
      await vi.waitFor(
        async () => {
          const rows = await db.query(
            "SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND cardinality(pg_blocking_pids(pid)) > 0",
          );
          expect(rows.length).toBeGreaterThanOrEqual(2);
        },
        { timeout: 3000, interval: 20 },
      );
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
    return results;
  }
  it.each(['bound', 'pause', 'bulk', 'repeat', 'limits', 'revokes', 'reduce'])(
    'serializes overlapping %s requests',
    async (scenario) => {
      await patch({ enabled: true }).expect(200);
      const id = (await issue()).body.id;
      const asset = await device();
      const before = (await events()).length;
      const pair =
        scenario === 'bound'
          ? [issue({ deviceId: asset.id }), issue({ deviceId: asset.id })]
          : scenario === 'pause'
            ? [issue(), patch({ enabled: false })]
            : scenario === 'bulk'
              ? [issue(), bulk()]
              : scenario === 'repeat'
                ? [revoke(id), revoke(id)]
                : scenario === 'limits'
                  ? [
                      patch({ defaultTokenTtlMinutes: 2000 }),
                      patch({ maxTokenTtlMinutes: 1500 }),
                    ]
                  : scenario === 'revokes'
                    ? [bulk(), revoke(id)]
                    : [issue({ maxUses: 4 }), patch({ maxTokenUses: 2 })];
      const [left, right] = await compete(pair[0], pair[1]);
      const delta = (await events()).length - before;
      const rows = await db.getRepository(Token).findBy({ tenantId });
      if (scenario === 'bound') {
        expect([left.status, right.status].sort((a, b) => a - b)).toEqual([
          201, 409,
        ]);
        expect(rows.filter((r) => r.deviceId === asset.id)).toHaveLength(1);
        expect(delta).toBe(1);
      } else if (scenario === 'limits') {
        expect([left.status, right.status].sort((a, b) => a - b)).toEqual([
          200, 400,
        ]);
        const s = await settings();
        expect(s.defaultTokenTtlMinutes).toBeLessThanOrEqual(
          s.maxTokenTtlMinutes,
        );
        expect(delta).toBe(1);
      } else if (scenario === 'repeat' || scenario === 'revokes') {
        expect(right.status).toBe(204);
        expect(left.status).toBe(scenario === 'repeat' ? 204 : 200);
        expect((await saved(id)).revokedAt).toBeTruthy();
        expect(delta).toBe(1);
      } else if (scenario === 'bulk') {
        expect(left.status).toBe(201);
        expect(right.status).toBe(200);
        expect(rows.filter((r) => r.revokedAt)).toHaveLength(
          right.body.revokedCount,
        );
        expect((await saved(id)).revokedAt).toBeTruthy();
        expect(delta).toBe(2);
      } else {
        expect(right.status).toBe(200);
        expect([201, scenario === 'pause' ? 409 : 400]).toContain(left.status);
        expect(rows.length).toBe(left.status === 201 ? 2 : 1);
        expect(delta).toBe(rows.length);
        if (scenario === 'pause')
          expect((await settings()).enabled).toBe(false);
        else expect((await settings()).maxTokenUses).toBe(2);
      }
    },
  );
});
