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
import { AppModule } from '../src/app.module.js';
import { AuditService } from '../src/modules/audit-logs/audit.service.js';
import { ListAuditLogsDto } from '../src/modules/audit-logs/dto/list-audit-logs.dto.js';
import { PasswordService } from '../src/modules/auth/services/password.service.js';
import { AuditLog } from '../src/entities/audit-log.entity.js';
import { User } from '../src/entities/user.entity.js';
import { Role } from '../src/entities/role.entity.js';
import { Tenant } from '../src/entities/tenant.entity.js';
import { TenantMembership } from '../src/entities/tenant-membership.entity.js';
import { Permission } from '../src/entities/permission.entity.js';
import { RolePermission } from '../src/entities/role-permission.entity.js';
import {
  AuditAction,
  AuditActorType,
  AuditResourceType,
  PermissionKey,
  SystemRole,
  TenantStatus,
} from '../src/constants/index.js';
import { setupSwagger } from '../src/swagger.js';
import { createIsolatedDatabase, isTestDatabase } from './isolated-database.js';

describe.skipIf(!isTestDatabase)('read-only Audit Logs API', () => {
  let database: Awaited<ReturnType<typeof createIsolatedDatabase>>;
  let db: DataSource, app: INestApplication<App>, service: AuditService;
  let tenantA: Tenant, tenantB: Tenant, deletedTenant: Tenant;
  let roleA: Role, roleB: Role, deletedRole: Role;
  let reader: User, removed: User, deleted: User, foreign: User, admin: User;
  let adminToken: string, readerToken: string, deniedToken: string;
  const password = 'audit-read-fixture-password';
  const records: AuditLog[] = [];
  const globalScope = {
    kind: 'global' as const,
    systemRole: SystemRole.SYSTEM_ADMIN as const,
    permissions: [],
  };
  const baseTime = Date.parse('2026-12-01T00:00:00Z');

  function get(path = '', token = adminToken, tenantId?: string) {
    const call = request(app.getHttpServer())
      .get('/api/audit-logs' + path)
      .set('X-API-Version', '1');
    if (token) call.set('Authorization', 'Bearer ' + token);
    if (tenantId !== undefined) call.set('X-Tenant-ID', tenantId);
    return call;
  }
  async function log(values: Partial<AuditLog>) {
    const row = await db.getRepository(AuditLog).save({
      id:
        '00000000-0000-4000-8000-' +
        String(records.length + 1).padStart(12, '0'),
      tenantId: tenantA.id,
      actorId: reader.id,
      actorType: AuditActorType.USER,
      action: AuditAction.USER_UPDATED,
      resourceType: AuditResourceType.USER,
      resourceId: reader.id,
      metadata: { changedFields: ['firstName'] },
      requestId: 'repeated-request',
      createdAt: new Date(baseTime + Math.floor(records.length / 2) * 1000),
      ...values,
    });
    records.push(row);
    return row;
  }
  const detail = async (
    row: AuditLog,
    token = readerToken,
    tenantId?: string,
  ) => (await get('/' + row.id, token, tenantId).expect(200)).body;
  const byResource = (type: AuditResourceType, id: string) =>
    records.find((row) => row.resourceType === type && row.resourceId === id)!;

  beforeAll(async () => {
    database = await createIsolatedDatabase();
    db = database.source;
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(DataSource)
      .useValue(db)
      .compile();
    app = module.createNestApplication();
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
    setupSwagger(app);
    await app.init();
    service = app.get(AuditService);
    const hash = await app.get(PasswordService).hash(password);
    async function user(firstName: string, systemRole = SystemRole.NONE) {
      return db.getRepository(User).save({
        firstName,
        lastName: 'Example',
        email: randomUUID() + '@example.com',
        passwordHash: hash,
        systemRole,
      });
    }
    tenantA = await db
      .getRepository(Tenant)
      .save({ name: 'Tenant A', slug: randomUUID() });
    tenantB = await db
      .getRepository(Tenant)
      .save({ name: 'Tenant B', slug: randomUUID() });
    deletedTenant = await db
      .getRepository(Tenant)
      .save({ name: 'Deleted tenant', slug: randomUUID() });
    roleA = await db
      .getRepository(Role)
      .save({ tenantId: tenantA.id, name: 'Audit reader' });
    roleB = await db
      .getRepository(Role)
      .save({ tenantId: tenantB.id, name: 'Foreign role' });
    deletedRole = await db
      .getRepository(Role)
      .save({ tenantId: tenantA.id, name: 'Deleted role' });
    const permission = await db
      .getRepository(Permission)
      .save({ key: PermissionKey.AUDIT_LOGS_READ });
    await db
      .getRepository(RolePermission)
      .insert({ roleId: roleA.id, permissionId: permission.id });
    reader = await user('Reader');
    removed = await user('Removed');
    deleted = await user('Deleted');
    foreign = await user('Foreign');
    admin = await user('Administrator', SystemRole.SYSTEM_ADMIN);
    const denied = await user('Denied');
    for (const account of [reader, removed, deleted]) {
      await db
        .getRepository(TenantMembership)
        .save({ userId: account.id, tenantId: tenantA.id, roleId: roleA.id });
    }
    await db
      .getRepository(TenantMembership)
      .save({ userId: foreign.id, tenantId: tenantB.id, roleId: roleB.id });
    const deniedRole = await db
      .getRepository(Role)
      .save({ tenantId: tenantA.id, name: 'No audit permission' });
    await db
      .getRepository(TenantMembership)
      .save({ userId: denied.id, tenantId: tenantA.id, roleId: deniedRole.id });
    await db.getRepository(TenantMembership).softDelete({ userId: removed.id });
    await db.getRepository(User).softDelete(deleted.id);
    await db.getRepository(Role).softDelete(deletedRole.id);
    await db.getRepository(Tenant).softDelete(deletedTenant.id);
    async function login(account: User): Promise<string> {
      const res = await request(app.getHttpServer())
        .post('/api/auth/login')
        .set('X-API-Version', '1')
        .send({ email: account.email, password })
        .expect(200);
      return res.body.accessToken;
    }
    [adminToken, readerToken, deniedToken] = await Promise.all([
      login(admin),
      login(reader),
      login(denied),
    ]);

    await log({
      actorId: admin.id,
      resourceType: AuditResourceType.ROLE,
      resourceId: roleA.id,
      action: AuditAction.ROLE_UPDATED,
    });
    await log({ actorId: removed.id, resourceId: removed.id });
    // Deliberately mismatched references prove that audit ownership cannot authorize enrichment.
    await log({ actorId: foreign.id, resourceId: foreign.id });
    await log({ resourceType: AuditResourceType.ROLE, resourceId: roleB.id });
    await log({
      resourceType: AuditResourceType.TENANT,
      resourceId: tenantB.id,
    });
    await log({ actorId: randomUUID(), resourceId: randomUUID() });
    await log({ actorId: deleted.id, resourceId: deleted.id });
    await log({ resourceType: AuditResourceType.ACCOUNT });
    await log({
      resourceType: AuditResourceType.INVITATION,
      resourceId: randomUUID(),
    });
    await log({
      resourceType: AuditResourceType.AUTH_SESSION,
      resourceId: randomUUID(),
    });
    await log({
      resourceType: AuditResourceType.ROLE,
      resourceId: deletedRole.id,
    });
    await log({
      resourceType: AuditResourceType.TENANT,
      resourceId: tenantA.id,
    });
    await log({
      tenantId: null,
      actorId: admin.id,
      resourceType: AuditResourceType.ACCOUNT,
      resourceId: admin.id,
      action: AuditAction.ACCOUNT_REACTIVATED,
    });
    await log({
      tenantId: tenantB.id,
      actorId: foreign.id,
      resourceType: AuditResourceType.ROLE,
      resourceId: roleB.id,
      requestId: 'foreign-request',
    });
    await log({
      tenantId: randomUUID(),
      actorId: null,
      actorType: AuditActorType.SERVICE,
      resourceType: 'FUTURE_RESOURCE' as AuditResourceType,
      resourceId: randomUUID(),
    });
    await log({
      tenantId: null,
      actorId: null,
      actorType: AuditActorType.SYSTEM,
      resourceId: null,
      action: AuditAction.SYSTEM_ADMIN_CREATED,
    });
    await log({
      tenantId: deletedTenant.id,
      resourceType: AuditResourceType.TENANT,
      resourceId: deletedTenant.id,
    });
    await log({ resourceType: AuditResourceType.ROLE, resourceId: roleA.id });
  });
  afterAll(async () => {
    await app?.close();
    await database?.close();
  });

  it('rejects unauthenticated requests and users missing the permission on both routes', async () => {
    for (const path of ['', '/' + records[0].id]) {
      await get(path, '').expect(401);
      await get(path, deniedToken).expect(403);
    }
  });
  it('allows global system access and restricts selected administrators and tenant readers', async () => {
    const global = await get().query({ limit: 100 }).expect(200);
    expect(global.body.total).toBe(records.length);
    expect(
      global.body.items.some((row: AuditLog) => row.tenantId === null),
    ).toBe(true);
    for (const [token, header] of [
      [adminToken, tenantA.id],
      [readerToken, undefined],
      [readerToken, tenantA.id],
    ] as const) {
      const { body } = await get('', token, header)
        .query({ limit: 100 })
        .expect(200);
      expect(body.total).toBe(
        records.filter((row) => row.tenantId === tenantA.id).length,
      );
      expect(
        body.items.every((row: AuditLog) => row.tenantId === tenantA.id),
      ).toBe(true);
    }
    await get('', readerToken, tenantB.id).expect(403);
    await get('', adminToken, 'bad').expect(400);
    await get('', adminToken, randomUUID()).expect(404);
    await get('', adminToken, deletedTenant.id).expect(404);
    await db
      .getRepository(Tenant)
      .update(tenantB.id, { status: TenantStatus.SUSPENDED });
    try {
      await get('', adminToken, tenantB.id).expect(200);
    } finally {
      await db
        .getRepository(Tenant)
        .update(tenantB.id, { status: TenantStatus.ACTIVE });
    }
  });
  it('scopes individual record queries and returns 404 across tenants and for system events', async () => {
    const foreignRow = records.find((row) => row.tenantId === tenantB.id)!;
    const systemRow = records.find((row) => row.tenantId === null)!;
    for (const row of [foreignRow, systemRow]) {
      await get('/' + row.id, readerToken).expect(404);
      await get('/' + row.id, adminToken, tenantA.id).expect(404);
      await get('/' + row.id, adminToken).expect(200);
    }
    await get('/' + randomUUID(), readerToken).expect(404);
    await get('/bad', readerToken).expect(400);
  });
  it.each([
    'action',
    'actorId',
    'actorType',
    'resourceType',
    'resourceId',
    'requestId',
  ] as const)('filters by %s with scoped counts', async (field) => {
    const selected =
      field === 'actorType'
        ? records.find((row) => row.actorType === AuditActorType.SERVICE)!
        : records[0];
    const filter = selected[field];
    const { body } = await get()
      .query({ [field]: filter, limit: 100 })
      .expect(200);
    expect(body.total).toBe(
      records.filter((row) => row[field] === filter).length,
    );
    expect(body.items.every((row: AuditLog) => row[field] === filter)).toBe(
      true,
    );
  });
  it('combines filters and applies inclusive from and exclusive to boundaries', async () => {
    const from = new Date(baseTime + 1000).toISOString(),
      to = new Date(baseTime + 5000).toISOString();
    const { body } = await get('', readerToken)
      .query({ from, to, actorType: AuditActorType.USER, limit: 100 })
      .expect(200);
    const expected = records.filter(
      (row) =>
        row.tenantId === tenantA.id &&
        row.createdAt.getTime() >= baseTime + 1000 &&
        row.createdAt.getTime() < baseTime + 5000,
    );
    expect(body.items.map((row: AuditLog) => row.id).sort()).toEqual(
      expected.map((row) => row.id).sort(),
    );
    const lowerOnly = await get().query({ from, limit: 100 }).expect(200);
    expect(lowerOnly.body.total).toBe(
      records.filter((row) => row.createdAt >= new Date(from)).length,
    );
    const upperOnly = await get().query({ to, limit: 100 }).expect(200);
    expect(upperOnly.body.total).toBe(
      records.filter((row) => row.createdAt < new Date(to)).length,
    );
    // Equivalent timestamps in different timezones must still be rejected as an empty range.
    await get()
      .query({ from: '2026-12-01T02:00:00+02:00', to: '2026-12-01T00:00:00Z' })
      .expect(400);
    await get()
      .query({ from: '2026-12-01T00:00:01Z', to: '2026-12-01T00:00:00Z' })
      .expect(400);
    const offset = await get()
      .query({ from: '2026-12-01T16:00:00+16:00', limit: 100 })
      .expect(200);
    expect(offset.body.total).toBe(records.length);
    await get().query({ from: '2026-12-01T24:00:59Z' }).expect(400);
    const micros = await get()
      .query({
        from: '2026-12-01T00:00:00.000001Z',
        to: '2026-12-01T00:00:00.000002Z',
      })
      .expect(200);
    expect(micros.body.items).toEqual([]);
  });
  it.each([
    { actorId: 'bad' },
    { resourceId: 'bad' },
    { action: 'bad' },
    { actorType: 'bad' },
    { resourceType: 'bad' },
    { from: '2026-12-01' },
    { to: '2026-12-01T00:00:00' },
    { from: '2026-02-30T00:00:00Z' },
    { from: '2026-12-01T25:00:00Z' },
    { from: '2026-12-01T00:00Z' },
    { from: 'bad' },
    { to: 'bad' },
    { page: 0 },
    { limit: 101 },
    { limit: 'bad' },
    { requestId: 'x'.repeat(129) },
    { tenantId: randomUUID() },
    { sortBy: 'actorId' },
  ])('rejects invalid or unauthorized query fields %j', async (query) => {
    await get().query(query).expect(400);
  });
  it('treats requestId filter text as a parameter', async () => {
    const { body } = await get()
      .query({ requestId: "' OR 1=1 --" })
      .expect(200);
    expect(body).toMatchObject({ items: [], total: 0 });
  });

  it('orders pages deterministically by timestamp and descending ID with complete totals', async () => {
    const sorted = [...records].sort(
      (a, b) =>
        b.createdAt.getTime() - a.createdAt.getTime() ||
        b.id.localeCompare(a.id),
    );
    const ids: string[] = [];
    for (let page = 1; page <= Math.ceil(records.length / 4); page++) {
      const { body } = await get().query({ page, limit: 4 }).expect(200);
      expect(body).toMatchObject({ total: records.length, page, limit: 4 });
      ids.push(...body.items.map((row: AuditLog) => row.id));
    }
    expect(ids).toEqual(sorted.map((row) => row.id));
    const empty = await get().query({ page: 100 }).expect(200);
    expect(empty.body).toMatchObject({
      items: [],
      total: records.length,
      page: 100,
      limit: 20,
    });
  });
  it('enriches live actor and resource display names with minimal response fields', async () => {
    const removedRow = byResource(AuditResourceType.USER, removed.id);
    expect(await detail(removedRow)).toMatchObject({
      actorId: removed.id,
      resourceId: removed.id,
      actor: {
        id: removed.id,
        firstName: removed.firstName,
        lastName: removed.lastName,
      },
      resource: {
        id: removed.id,
        name: removed.firstName + ' ' + removed.lastName,
      },
    });
    expect(
      (await detail(byResource(AuditResourceType.ROLE, roleA.id))).resource,
    ).toEqual({ id: roleA.id, name: roleA.name });
    expect(
      (await detail(byResource(AuditResourceType.TENANT, tenantA.id))).resource,
    ).toEqual({ id: tenantA.id, name: tenantA.name });
    expect(
      (await detail(byResource(AuditResourceType.ACCOUNT, reader.id))).resource,
    ).toEqual({
      id: reader.id,
      name: reader.firstName + ' ' + reader.lastName,
    });
    await db.getRepository(User).update(removed.id, { firstName: 'Renamed' });
    try {
      expect((await detail(removedRow)).actor.firstName).toBe('Renamed');
    } finally {
      await db
        .getRepository(User)
        .update(removed.id, { firstName: removed.firstName });
    }
    const global = await detail(
      byResource(AuditResourceType.ACCOUNT, admin.id),
      adminToken,
    );
    expect(global.actor).toEqual({
      id: admin.id,
      firstName: admin.firstName,
      lastName: admin.lastName,
    });
    const serialized = JSON.stringify(global);
    for (const field of [
      'email',
      'passwordHash',
      'refreshToken',
      'tokenHash',
      'authorization',
      'cookies',
    ])
      expect(serialized).not.toContain(field);
    expect(serialized).not.toContain(password);
  });
  it('keeps original references while concealing foreign, deleted, missing and administrator details', async () => {
    for (const id of [foreign.id, deleted.id]) {
      const row = byResource(AuditResourceType.USER, id);
      expect(await detail(row)).toMatchObject({
        actorId: id,
        resourceId: id,
        actor: null,
        resource: null,
      });
    }
    const adminActor = await detail(records[0]);
    expect(adminActor.actorId).toBe(admin.id);
    expect(adminActor.actor).toBeNull();
    const missing = records.find(
      (row) =>
        row.actorId &&
        ![reader.id, admin.id, foreign.id, deleted.id, removed.id].includes(
          row.actorId,
        ),
    )!;
    expect(await detail(missing)).toMatchObject({
      actor: null,
      resource: null,
      actorId: missing.actorId,
      resourceId: missing.resourceId,
    });
    for (const [type, id] of [
      [AuditResourceType.ROLE, roleB.id],
      [AuditResourceType.ROLE, deletedRole.id],
      [AuditResourceType.TENANT, tenantB.id],
    ] as const) {
      const row = records.find(
        (row) =>
          row.resourceType === type &&
          row.resourceId === id &&
          row.tenantId === tenantA.id,
      )!;
      expect((await detail(row)).resource).toBeNull();
    }
    expect(
      (await detail(byResource(AuditResourceType.USER, deleted.id), adminToken))
        .actor,
    ).toBeNull();
    expect(
      (await detail(byResource(AuditResourceType.USER, foreign.id), adminToken))
        .actor,
    ).toMatchObject({ id: foreign.id });
    expect(
      (
        await detail(
          byResource(AuditResourceType.TENANT, deletedTenant.id),
          adminToken,
        )
      ).resource,
    ).toBeNull();
    for (const type of [
      AuditResourceType.INVITATION,
      AuditResourceType.AUTH_SESSION,
      'FUTURE_RESOURCE' as AuditResourceType,
    ]) {
      const row = records.find((row) => row.resourceType === type)!;
      expect(await detail(row, adminToken)).toMatchObject({
        resource: null,
        resourceId: row.resourceId,
      });
    }
  });
  it('batches lookups for repeated actor/resource IDs and skips lookups on an empty page', async () => {
    const queries = vi.spyOn(db.logger, 'logQuery');
    try {
      const filters = Object.assign(new ListAuditLogsDto(), { limit: 100 });
      await service.findAll(globalScope, filters);
      const sql = queries.mock.calls.map(([query]) => query);
      expect(sql.length).toBeLessThanOrEqual(5);
      for (const table of ['users', 'roles', 'tenants'])
        expect(
          sql.filter((query) => query.includes('FROM "' + table + '"')),
        ).toHaveLength(1);
      const usersSql = sql.find((query) => query.includes('FROM "users"'))!;
      expect(usersSql).not.toMatch(/password_hash|email|token/);
      queries.mockClear();
      await service.findAll(
        globalScope,
        Object.assign(new ListAuditLogsDto(), { requestId: 'does-not-exist' }),
      );
      expect(
        queries.mock.calls.every(
          ([query]) => !/FROM "(users|roles|tenants)"/.test(query),
        ),
      ).toBe(true);
    } finally {
      queries.mockRestore();
    }
  });
  it('documents both read-only routes, nullable enrichment, filters and security', async () => {
    const { body } = await request(app.getHttpServer())
      .get('/swagger/json')
      .expect(200);
    for (const path of ['/api/audit-logs', '/api/audit-logs/{id}']) {
      const route = body.paths[path];
      expect(Object.keys(route)).toEqual(['get']);
      expect(route.get.security).toContainEqual({ bearer: [] });
      expect(route.get.parameters).toContainEqual(
        expect.objectContaining({ name: 'X-Tenant-ID', required: false }),
      );
      for (const status of ['400', '401', '403', '404'])
        expect(route.get.responses[status]).toBeDefined();
    }
    const names = body.paths['/api/audit-logs'].get.parameters.map(
      (parameter: { name: string }) => parameter.name,
    );
    expect(names).toEqual(
      expect.arrayContaining([
        'page',
        'limit',
        'action',
        'actorId',
        'actorType',
        'resourceType',
        'resourceId',
        'requestId',
        'from',
        'to',
        'X-API-Version',
      ]),
    );
    expect(names).not.toContain('tenantId');
    const properties = body.components.schemas.AuditLogResponseDto.properties;
    expect(properties.actor.nullable).toBe(true);
    expect(properties.resource.nullable).toBe(true);
    expect(properties.metadata.type).toBe('object');
    for (const method of ['post', 'put', 'patch', 'delete'] as const) {
      await request(app.getHttpServer())
        [method]('/api/audit-logs/' + records[0].id)
        .set('X-API-Version', '1')
        .set('Authorization', 'Bearer ' + adminToken)
        .expect(404);
    }
  });
});
