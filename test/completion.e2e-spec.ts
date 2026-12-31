import { Permission } from '../src/entities/permission.entity.js';
import { PermissionKey as P } from '../src/constants/index.js';
import {
  randomUUID,
  randomBytes,
  generateKeyPairSync,
  sign,
} from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import {
  ValidationPipe,
  VersioningType,
  type INestApplication,
} from '@nestjs/common';

import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { createIsolatedDatabase, isTestDatabase } from './isolated-database.js';
import { setupSwagger } from '../src/swagger.js';
import { limitEnrollmentBody } from '../src/modules/agent-enrollment/body-limit.js';
import { EnrollmentGuard } from '../src/modules/agent-enrollment/enrollment.guard.js';

import { AuthService } from '../src/modules/auth/auth.service.js';
import { PasswordService } from '../src/modules/auth/services/password.service.js';
import { EmailService } from '../src/modules/email/email.service.js';
import { Device } from '../src/entities/device.entity.js';
import { User } from '../src/entities/user.entity.js';
import { DeviceEnrollmentRequest as Attempt } from '../src/entities/device-enrollment-request.entity.js';
import { DeviceEnrollmentChallenge as Challenge } from '../src/entities/device-enrollment-challenge.entity.js';
import { AuditLog } from '../src/entities/audit-log.entity.js';
import { AuditResourceType, SystemRole } from '../src/constants/index.js';

describe.skipIf(!isTestDatabase)('enrollment completion', () => {
  let fixture: Awaited<ReturnType<typeof createIsolatedDatabase>>,
    db: DataSource,
    app: INestApplication<App>,
    human: string,
    reviewer: string,
    serial: string,
    tenantId: string,
    deviceId: string,
    token: string,
    tokenId: string;
  const base = '/api/agent/enrollments',
    tokens = '/api/enrollment-tokens',
    settings = '/api/enrollment-settings';
  let pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const exportKey = () =>
    pair.publicKey
      .export({ format: 'der', type: 'spki' })
      .toString('base64url');
  const api = (method: 'get' | 'patch' | 'post', path: string) =>
    request(app.getHttpServer())[method](path).set('X-API-Version', '1');
  const admin = (method: 'get' | 'patch' | 'post', path: string) =>
    api(method, path)
      .set('Authorization', 'Bearer ' + human)
      .set('X-Tenant-ID', tenantId);
  const patch = (changes: object) =>
    admin('patch', settings).send(changes).expect(200);
  const issue = (changes: object = {}) =>
    admin('post', tokens)
      .send({ deviceId, name: 'Simulation', ...changes })
      .expect(201);
  const detail = async () =>
    (await admin('get', tokens + '/' + tokenId).expect(200)).body;
  const data = () => ({
    installationId: randomUUID(),
    enrollmentToken: token,
    publicKey: exportKey(),
    deviceInfo: {
      manufacturer: ' Test ',
      model: 'Phone',
      serialNumber: serial,
    },
  });
  const submit = (body: object = data(), key: string = randomUUID()) =>
    api('post', base).set('Idempotency-Key', key).send(body);
  const proof = (c: Record<string, string>, key = pair.privateKey) => ({
    challengeId: c.challengeId,
    challenge: c.challenge,
    signature: sign('sha256', Buffer.from(c.signingPayload, 'base64url'), {
      key,
      dsaEncoding: 'der',
    }).toString('base64url'),
  });
  const verify = (c: Record<string, string>, body: object = proof(c)) =>
    api('post', base + '/' + c.requestId + '/verify').send(body);
  const refresh = (id: string, installationId: string, jwt?: string) => {
    const res = api('post', base + '/' + id + '/challenge').send({
      installationId,
    });
    return jwt ? res.set('Authorization', 'Bearer ' + jwt) : res;
  };
  const poll = (id: string, jwt: string) =>
    api('get', base + '/' + id + '/status').set(
      'Authorization',
      'Bearer ' + jwt,
    );
  const events = () =>
    db
      .getRepository(AuditLog)
      .findBy({ tenantId, resourceType: AuditResourceType.ENROLLMENT_REQUEST });
  const attempts = () => db.getRepository(Attempt).findBy({ tenantId });
  const challenges = () => db.getRepository(Challenge).findBy({ tenantId });
  const start = async (body = data()) => (await submit(body).expect(201)).body;
  beforeAll(async () => {
    fixture = await createIsolatedDatabase();
    const name = fixture.source.options.database;
    if (typeof name !== 'string' || !/^mdm_[a-f0-9]+_test$/.test(name))
      throw Error('Expected disposable database');
    vi.stubEnv('DB_DATABASE', name);
    vi.stubEnv('OWNERSHIP_DIGEST_KEYS', '1:' + randomBytes(32).toString('hex'));
    vi.stubEnv('AGENT_ENROLLMENT_ENABLED', 'true');
    vi.stubEnv('ENROLLMENT_JWT_SECRET', randomBytes(32).toString('hex'));
    vi.stubEnv('JWT_SECRET', randomBytes(32).toString('hex'));
    const { AppModule } = await import('../src/app.module.js');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EmailService)
      .useValue({ send: vi.fn() })
      .compile();
    app = module.createNestApplication();
    limitEnrollmentBody(app);
    setupSwagger(app);
    app.setGlobalPrefix('api');
    app.enableVersioning({
      type: VersioningType.HEADER,
      header: 'X-API-Version',
      defaultVersion: '1',
    });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.listen(0, '127.0.0.1');
    db = app.get(DataSource);
    expect(db.options.database).toBe(name);
    const email = randomUUID() + '@example.com',
      password = randomUUID();
    await db.getRepository(User).insert({
      email,
      firstName: 'Test',
      lastName: 'Operator',
      passwordHash: await app.get(PasswordService).hash(password),
      systemRole: SystemRole.SYSTEM_ADMIN,
    });
    human = (await app.get(AuthService).login({ email, password })).accessToken;
    const second = randomUUID() + '@example.com';
    await db.getRepository(User).insert({
      email: second,
      firstName: 'Second',
      lastName: 'Reviewer',
      passwordHash: await app.get(PasswordService).hash(password),
      systemRole: SystemRole.SYSTEM_ADMIN,
    });
    reviewer = (await app.get(AuthService).login({ email: second, password }))
      .accessToken;
    await db
      .getRepository(Permission)
      .insert(Object.values(P).map((key) => ({ key })));
  });
  afterAll(async () => {
    await app?.close();
    await fixture?.close();
    vi.unstubAllEnvs();
  });
  beforeEach(async () => {
    pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    serial = randomUUID().toUpperCase();
    app.get(EnrollmentGuard)['counts'].clear();
    tenantId = (
      await api('post', '/api/tenants')
        .set('Authorization', 'Bearer ' + human)
        .send({ name: 'Agent', slug: randomUUID() })
        .expect(201)
    ).body.id;
    deviceId = (
      await db
        .getRepository(Device)
        .save({ tenantId, name: 'Emulator', serialNumber: serial })
    ).id;
    await patch({ enabled: true, requireIndependentApproval: true });
    const result = await issue();
    token = result.body.token;
    tokenId = result.body.id;
  });
  // Use the fixture pool to block the application pool and confirm an actual waiter.
  async function blocked(
    startWork: () => request.Test,
    change: string,
    params: string[],
    wait = false,
  ) {
    const runner = fixture.source.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      await runner.query(change, params);
      const result = startWork().then((res) => res);
      await vi.waitFor(
        async () => {
          const locks = await runner.query(
            'SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND pg_backend_pid()=ANY(pg_blocking_pids(pid))',
          );
          expect(locks.length).toBeGreaterThan(0);
        },
        { timeout: 2500, interval: 15 },
      );
      if (wait) await delay(600);
      await runner.commitTransaction();
      return await result;
    } finally {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
    }
  }

  const requests = '/api/enrollment-requests',
    history = '/api/device-enrollments';
  const review = (id: string, action = 'approve', actor = reviewer) =>
    admin('post', requests + '/' + id + '/' + action).set(
      'Authorization',
      'Bearer ' + actor,
    );
  const bulk = (requestIds: string[], actor = reviewer) =>
    admin('post', requests + '/bulk-approve')
      .set('Authorization', 'Bearer ' + actor)
      .send({ requestIds, confirm: true });
  async function pending() {
    const body = data(),
      c = await start(body),
      session = (await verify(c).expect(200)).body;
    return { c, body, session, id: c.requestId as string };
  }
  async function change(
    mode = 'AUTOMATIC',
    enrollmentMode = 'PRE_REGISTERED_ONLY',
    maxUses = 1,
    bound = true,
  ) {
    await admin('post', tokens + '/' + tokenId + '/revoke').expect(204);
    await patch({
      approvalMode: mode,
      enrollmentMode,
      requireIndependentApproval: false,
    });
    const response = await issue({
      deviceId: bound ? deviceId : null,
      maxUses,
    });
    token = response.body.token;
    tokenId = response.body.id;
  }
  async function verifyDatabase(id: string) {
    const [row] = await db.query(
      `SELECT d.status,d.first_enrolled_at,d.last_seen_at,r.verified_at,r.completed_at,r.reviewed_by,
 (c.public_key=r.public_key AND c.public_key_fingerprint=r.public_key_fingerprint) AS same_key,e.id,c.id AS credential
 FROM device_enrollment_requests r JOIN device_enrollments e ON e.enrollment_request_id=r.id
 JOIN device_credentials c ON c.enrollment_id=e.id JOIN devices d ON d.id=e.device_id
 WHERE r.id=$1 AND r.status='COMPLETED' AND c.status='ACTIVE' AND e.status='ACTIVE'`,
      [id],
    );
    expect(row).toMatchObject({
      same_key: true,
      status: 'ACTIVE',
      last_seen_at: null,
    });
    expect(row.first_enrolled_at).toEqual(row.completed_at);
    expect(row.verified_at).toBeInstanceOf(Date);
    expect(
      (await events()).filter(
        (e) =>
          e.action === 'ENROLLMENT_REQUEST_APPROVED' && e.resourceId === id,
      ),
    ).toHaveLength(1);
    return row;
  }
  it('approves under independent review, returns safe history and recovers after exhaustion', async () => {
    const { id, session, body } = await pending();
    await patch({ requireIndependentApproval: false });
    await review(id, 'approve', human).expect(403);
    expect((await bulk([id], human).expect(200)).body.results[0].code).toBe(
      'INDEPENDENT_REVIEWER_REQUIRED',
    );
    expect(await detail()).toMatchObject({ reservedCount: 1, usedCount: 0 });
    const list = await admin('get', requests)
      .query({
        status: 'PENDING_APPROVAL',
        limit: 1,
        sortBy: 'status',
        search: 'Phone',
      })
      .expect(200);
    expect(list.body).toMatchObject({ page: 1, limit: 1, total: 1 });
    const approved = await review(id).expect(200);
    expect((await review(id).expect(200)).body).toEqual(approved.body);
    const row = await verifyDatabase(id);
    expect(row.reviewed_by).toBeTruthy();
    expect(await detail()).toMatchObject({
      reservedCount: 0,
      usedCount: 1,
      status: 'EXHAUSTED',
    });
    const read = await admin('get', requests + '/' + id).expect(200);
    expect(read.body).toMatchObject({
      status: 'COMPLETED',
      enrollmentId: row.id,
    });
    const page = await admin('get', history)
      .query({ deviceId, status: 'ACTIVE' })
      .expect(200);
    expect(page.body.total).toBe(1);
    const item = await admin('get', history + '/' + row.id).expect(200);
    const result = (await poll(id, session.accessToken).expect(200)).body;
    expect(result).toMatchObject({
      status: 'COMPLETED',
      credentialId: row.credential,
    });
    const fresh = (await refresh(id, body.installationId).expect(200)).body;
    await verify(
      fresh,
      proof(
        fresh,
        generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey,
      ),
    ).expect(401);
    const renewed = (await verify(fresh).expect(200)).body;
    expect((await poll(id, renewed.accessToken).expect(200)).body).toEqual(
      result,
    );
    const spec = (await request(app.getHttpServer()).get('/swagger/json')).body;
    for (const [url, method, res, paginated] of [
      [requests, 'get', list, true],
      [requests + '/{id}', 'get', read, false],
      [requests + '/{id}/approve', 'post', approved, false],
      [history, 'get', page, true],
      [history + '/{id}', 'get', item, false],
      [requests + '/bulk-approve', 'post', await bulk([id]), false],
    ] as const) {
      const op = spec.paths[url][method];
      expect(op.security).toContainEqual({ bearer: [] });
      const schema = op.responses[200].content['application/json'].schema;
      const ref = paginated ? schema.properties.data.items.$ref : schema.$ref;
      expect(
        new Set(spec.components.schemas[ref.split('/').pop()].required),
      ).toEqual(new Set(Object.keys(paginated ? res.body.data[0] : res.body)));
      expect(JSON.stringify(res.body)).not.toMatch(
        /publicKey|ingerprint|igest|tokenHash|challengeHash|signature/,
      );
    }
    await db.query(
      "UPDATE device_credentials SET status='REVOKED',revoked_at=now(),revocation_reason='COMPROMISED' WHERE id=$1",
      [row.credential],
    );
    await poll(id, renewed.accessToken).expect(401);
    await refresh(id, body.installationId).expect(401);
  });
  it.each(['PRE_REGISTERED_ONLY', 'TOKEN_ONLY', 'HYBRID'])(
    'automatically completes %s',
    async (mode) => {
      await change('AUTOMATIC', mode, 1, mode === 'PRE_REGISTERED_ONLY');
      const body = data();
      if (mode !== 'PRE_REGISTERED_ONLY')
        body.deviceInfo.serialNumber = randomUUID();
      const c = await start(body);
      const result = (await verify(c).expect(200)).body;
      expect(result.status).toBe('COMPLETED');
      expect((await verifyDatabase(c.requestId)).reviewed_by).toBeNull();
      expect((await attempts())[0].reservedAt).toBeNull();
      await verify(c).expect(401);
      await poll(c.requestId, result.accessToken).expect(200);
      expect(await detail()).toMatchObject({
        usedCount: 1,
        reservedCount: 0,
        status: 'EXHAUSTED',
      });
    },
  );

  it('rejects with private notes and cancels both pending states idempotently', async () => {
    const { id, session } = await pending();
    const reason = { reason: 'OTHER', notes: '  confidential  ' };
    await review(id, 'reject').send({ reason: 'OTHER' }).expect(400);
    await review(id, 'reject').send(reason).expect(204);
    await review(id, 'reject').send(reason).expect(204);
    await review(id, 'reject').send({ reason: 'SECURITY_CONCERN' }).expect(409);
    await review(id).expect(409);
    expect((await attempts())[0]).toMatchObject({
      rejectionNotes: 'confidential',
      reviewedBy: expect.any(String),
      reviewedAt: expect.any(Date),
    });
    expect((await poll(id, session.accessToken)).body).toMatchObject({
      status: 'REJECTED',
    });
    expect(JSON.stringify(await events())).not.toContain('confidential');
    const c = await start();
    await review(c.requestId, 'reject').send(reason).expect(409);
    await review(c.requestId, 'cancel')
      .send({ reason: 'ADMINISTRATIVE' })
      .expect(204);
    await verify(c).expect(401);
    const next = await pending();
    for (let i = 0; i < 2; i++)
      await review(next.id, 'cancel').send({ reason: 'OTHER' }).expect(204);
    await review(next.id).expect(409);
    expect((await poll(next.id, next.session.accessToken)).body.status).toBe(
      'CANCELLED',
    );
    expect(await detail()).toMatchObject({ reservedCount: 0, usedCount: 0 });
    expect(
      (await events()).filter(
        (e) => e.action === 'ENROLLMENT_REQUEST_CANCELLED',
      ),
    ).toHaveLength(2);
    expect(
      (await events()).filter(
        (e) => e.action === 'ENROLLMENT_REQUEST_REJECTED',
      ),
    ).toHaveLength(1);
  });
  it('orders mixed bulk decisions and preserves completed retries', async () => {
    const { id } = await pending();
    const foreign = randomUUID();
    for (const dto of [
      { requestIds: [id, id.toUpperCase()], confirm: true },
      { requestIds: [], confirm: true },
      { requestIds: [id], confirm: 'true' },
      { requestIds: [id] },
      { requestIds: [id], tenantId, confirm: true },
      {
        requestIds: Array.from({ length: 51 }, () => randomUUID()),
        confirm: true,
      },
    ])
      await admin('post', requests + '/bulk-approve')
        .send(dto)
        .expect(400);
    await review(id).send({ status: 'ACTIVE' }).expect(400);
    const res = await bulk([foreign, id]).expect(200);
    expect(res.body).toMatchObject({
      successful: 1,
      failed: 1,
      alreadyCompleted: 0,
      total: 2,
      results: [
        {
          requestId: foreign,
          status: 'FAILED',
          code: 'ENROLLMENT_REQUEST_NOT_FOUND',
        },
        { requestId: id, status: 'COMPLETED' },
      ],
    });
    expect((await bulk([id]).expect(200)).body).toMatchObject({
      successful: 0,
      alreadyCompleted: 1,
      failed: 0,
    });
    await review(id, 'cancel').send({ reason: 'OTHER' }).expect(409);
    await review(id, 'reject')
      .send({ reason: 'OTHER', notes: 'x' })
      .expect(409);
    await verifyDatabase(id);
  });
  async function member(keys: P[]) {
    const email = randomUUID() + '@example.com',
      password = randomUUID(),
      role = randomUUID();
    const account = await db.getRepository(User).save({
      email,
      firstName: 'Operator',
      lastName: 'Test',
      passwordHash: await app.get(PasswordService).hash(password),
      systemRole: SystemRole.NONE,
    });
    await db.query('INSERT INTO roles(id,tenant_id,name) VALUES($1,$2,$3)', [
      role,
      tenantId,
      role,
    ]);
    await db.query(
      'INSERT INTO tenant_memberships(user_id,tenant_id,role_id) VALUES($1,$2,$3)',
      [account.id, tenantId, role],
    );
    await db.query(
      'INSERT INTO role_permissions(role_id,permission_id) SELECT $1,id FROM permissions WHERE key=ANY($2)',
      [role, keys],
    );
    return (await app.get(AuthService).login({ email, password })).accessToken;
  }
  it('requires human access, active tenant and both grants for bulk', async () => {
    const { id, session } = await pending();
    await api('get', requests).expect(401);
    await api('get', requests)
      .set('Authorization', 'Bearer ' + human)
      .expect(400);
    await api('get', requests)
      .set('Authorization', 'Bearer ' + session.accessToken)
      .expect(401);
    const reader = await member([P.ENROLLMENT_REQUESTS_READ]);
    await api('get', requests)
      .set('Authorization', 'Bearer ' + reader)
      .expect(200);
    await api('get', requests)
      .set('Authorization', 'Bearer ' + reader)
      .set('X-Tenant-ID', randomUUID())
      .expect(403);
    await review(id, 'approve', reader).expect(403);
    const onlyBulk = await member([P.ENROLLMENT_REQUESTS_APPROVE_BULK]);
    const approver = await member([P.ENROLLMENT_REQUESTS_APPROVE]);
    await bulk([id], onlyBulk).expect(403);
    await bulk([id], approver).expect(403);
    await review(id, 'approve', approver).expect(200);
  });
  it('filters effective status before counting, escapes search, and isolates tenants', async () => {
    const body = data();
    body.deviceInfo.model = 'literal%_!';
    const first = await start(body);
    await start();
    await db.query(
      "UPDATE device_enrollment_requests SET created_at=now()-interval '11 minutes',verification_expires_at=now()-interval '1 minute' WHERE id=$1",
      [first.requestId],
    );
    const query = {
      status: 'EXPIRED',
      approvalMode: 'MANUAL',
      limit: 1,
      enrollmentTokenId: tokenId,
      search: '%_!',
      deviceId,
      from: '2020-01-01T00:00:00Z',
      sortBy: 'verifiedAt',
    };
    expect(
      (await admin('get', requests).query(query).expect(200)).body,
    ).toMatchObject({
      total: 1,
      data: [{ id: first.requestId, status: 'EXPIRED' }],
    });
    expect(
      (await attempts()).every((a) => a.status === 'PENDING_VERIFICATION'),
    ).toBe(true);
    for (const bad of [
      { sortBy: 'id;foo' },
      { from: '2020-01-01' },
      { tenantId },
      { limit: 101 },
      { status: 'fake' },
    ])
      await admin('get', requests).query(bad).expect(400);
    const other = (
      await api('post', '/api/tenants')
        .set('Authorization', 'Bearer ' + human)
        .send({ name: 'B', slug: randomUUID() })
        .expect(201)
    ).body.id;
    await admin('get', requests + '/' + first.requestId)
      .set('X-Tenant-ID', other)
      .expect(404);
    await review(first.requestId).set('X-Tenant-ID', other).expect(404);
    expect(
      (await admin('get', requests).set('X-Tenant-ID', other).expect(200)).body
        .total,
    ).toBe(0);
  });
  it('requires individual review for an unbound registered match with conflicting observations', async () => {
    await change('AUTOMATIC', 'HYBRID', 1, false);
    await db.query("UPDATE devices SET model='Registered' WHERE id=$1", [
      deviceId,
    ]);
    const { id, session } = await pending();
    expect(session.status).toBe('PENDING_APPROVAL');
    expect((await bulk([id])).body.results[0].code).toBe(
      'ENROLLMENT_REVIEW_REQUIRED',
    );
    expect(
      (await admin('get', requests + '/' + id)).body.discrepancies.model,
    ).toBe('MISMATCH');
    await review(id).expect(200);
    expect(
      (await db.getRepository(Device).findOneByOrFail({ id: deviceId })).model,
    ).toBe('Registered');
  });
  it('blocks conflicts and tightens automatic policy between submission and proof', async () => {
    await change();
    const first = await start();
    await db.query("UPDATE devices SET model='Registered' WHERE id=$1", [
      deviceId,
    ]);
    await verify(first).expect(409);
    expect((await challenges())[0].consumedAt).toBeNull();
    await patch({ approvalMode: 'MANUAL', requireIndependentApproval: true });
    expect((await verify(first).expect(200)).body.status).toBe(
      'PENDING_APPROVAL',
    );
    await review(first.requestId, 'approve', human).expect(403);
    await review(first.requestId).expect(200);
  });
  it('prioritizes the oldest reservation and never revives permanent exhaustion', async () => {
    await change('MANUAL', 'TOKEN_ONLY', 2, false);
    const reserve = async () => {
      pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
      const body = data();
      body.deviceInfo.serialNumber = randomUUID();
      const c = await start(body);
      await verify(c).expect(200);
      return c.requestId;
    };
    const a = await reserve(),
      b = await reserve();
    const blockedApproval = await blocked(
      () => review(b),
      'UPDATE tenant_enrollment_settings SET max_token_uses=1 WHERE tenant_id=$1',
      [tenantId],
    );
    expect(blockedApproval.status).toBe(409);
    await review(a).expect(200);
    await patch({ maxTokenUses: 2 });
    await review(b).expect(409);
    expect(await detail()).toMatchObject({
      status: 'EXHAUSTED',
      usedCount: 1,
      availableUses: 0,
    });
  });
  it.each(['approve', 'reject', 'cancel', 'bulk'])(
    'races approval with %s',
    async (op) => {
      await change('MANUAL');
      const { id } = await pending();
      const other =
        op === 'bulk'
          ? bulk([id])
          : review(id, op, human).send(
              op === 'approve'
                ? {}
                : {
                    reason:
                      op === 'cancel' ? 'ADMINISTRATIVE' : 'SECURITY_CONCERN',
                  },
            );
      const results = await Promise.all([review(id), other]);
      const [row] = await attempts();
      const complete = row.status === 'COMPLETED';
      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual(
        op === 'bulk' || op === 'approve'
          ? [200, 200]
          : [complete ? 200 : 204, 409],
      );
      expect((await detail()).usedCount).toBe(Number(complete));
      expect(
        (await events()).filter((e) =>
          [
            'ENROLLMENT_REQUEST_APPROVED',
            'ENROLLMENT_REQUEST_REJECTED',
            'ENROLLMENT_REQUEST_CANCELLED',
          ].includes(e.action),
        ),
      ).toHaveLength(1);
      if (complete) await verifyDatabase(id);
    },
  );
  it.each([
    'revoke',
    'disable',
    'suspend',
    'reservation',
    'expiration',
    'quota',
  ])('rechecks approval after waiting for %s', async (change) => {
    const { id } = await pending();
    const sql = {
      revoke:
        'UPDATE device_enrollment_tokens SET revoked_at=now(),revoked_by=created_by WHERE tenant_id=$1',
      disable:
        'UPDATE tenant_enrollment_settings SET enabled=false WHERE tenant_id=$1',
      suspend: "UPDATE tenants SET status='SUSPENDED' WHERE id=$1",
      reservation:
        "UPDATE device_enrollment_requests SET reservation_expires_at=clock_timestamp()+interval '500 milliseconds' WHERE tenant_id=$1",
      expiration:
        "UPDATE device_enrollment_tokens SET expiry_ceiling=clock_timestamp()+interval '500 milliseconds' WHERE tenant_id=$1",
      quota:
        'UPDATE tenant_enrollment_settings SET max_token_uses=1 WHERE tenant_id=$1',
    }[change];
    if (!sql) throw Error('Unknown lock fixture');
    const result = await blocked(
      () => review(id),
      sql,
      [tenantId],
      ['reservation', 'expiration'].includes(change),
    );
    expect(result.status).toBe(
      change === 'quota' ? 200 : change === 'suspend' ? 404 : 409,
    );
    expect((await attempts())[0].status).toBe(
      change === 'quota' ? 'COMPLETED' : 'PENDING_APPROVAL',
    );
    expect(
      await db.query('SELECT 1 FROM device_credentials WHERE tenant_id=$1', [
        tenantId,
      ]),
    ).toHaveLength(change === 'quota' ? 1 : 0);
  });

  const tables = [
    'devices',
    'device_enrollments',
    'device_credentials',
    'device_ownership_claims',
    'device_enrollment_tokens',
    'device_enrollment_requests',
    'audit_logs',
    'device_enrollment_challenges',
  ];
  async function snapshot() {
    return JSON.stringify(
      await Promise.all(
        tables.map((table) =>
          db.query(
            'SELECT to_jsonb(t) FROM ' +
              table +
              ' t WHERE tenant_id=$1 ORDER BY id',
            [tenantId],
          ),
        ),
      ),
    );
  }
  it.each([
    ['devices', 'INSERT', 'true'],
    ['device_enrollments', 'INSERT', 'true'],
    ['device_credentials', 'INSERT', 'true'],
    ['devices', 'UPDATE', "NEW.status='ACTIVE'"],
    ['device_ownership_claims', 'INSERT', 'true'],
    ['device_enrollment_tokens', 'UPDATE', 'NEW.used_count>0'],
    ['device_enrollment_requests', 'UPDATE', "NEW.status='COMPLETED'"],
    ...[
      'DEVICE_REGISTERED',
      'DEVICE_OWNERSHIP_CLAIM_CREATED',
      'ENROLLMENT_REQUEST_APPROVED',
      'DEVICE_ENROLLED',
      'DEVICE_CREDENTIAL_REGISTERED',
    ].map((action) => ['audit_logs', 'INSERT', "NEW.action='" + action + "'"]),
  ])('rolls back %s %s %s', async (table, event, predicate) => {
    await change('MANUAL', 'TOKEN_ONLY', 1, false);
    serial = randomUUID().toUpperCase();
    const { id } = await pending();
    const original = await snapshot();
    await db.query(`CREATE SEQUENCE failure_witness;
 CREATE FUNCTION inject_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 PERFORM nextval('failure_witness'); RAISE EXCEPTION 'fixture'; END; $$;
 CREATE TRIGGER fixture_failure BEFORE ${event} ON ${table} FOR EACH ROW WHEN (${predicate}) EXECUTE FUNCTION inject_failure()`);
    try {
      await review(id).expect(500);
      expect(await db.query('SELECT is_called FROM failure_witness')).toEqual([
        { is_called: true },
      ]);
      expect((await snapshot()) === original).toBe(true);
      expect(await detail()).toMatchObject({ reservedCount: 1, usedCount: 0 });
    } finally {
      await db.query(
        'DROP TRIGGER fixture_failure ON ' +
          table +
          '; DROP FUNCTION inject_failure(); DROP SEQUENCE failure_witness',
      );
    }
    await review(id).expect(200);
    await verifyDatabase(id);
  });
  it('restores consumed proof on automatic audit failure', async () => {
    await change();
    const c = await start(),
      before = await snapshot();
    await db.query(
      "ALTER TABLE audit_logs ADD CONSTRAINT fixture_failure CHECK(action <> 'DEVICE_CREDENTIAL_REGISTERED') NOT VALID",
    );
    try {
      await verify(c).expect(500);
      expect((await snapshot()) === before).toBe(true);
    } finally {
      await db.query('ALTER TABLE audit_logs DROP CONSTRAINT fixture_failure');
    }
    await verify(c).expect(200);
  });
  it.each(['manual', 'automatic'])(
    'runs the real %s simulator',
    async (mode) => {
      const dir = await mkdtemp(join(tmpdir(), 'mdm-sim-'));
      const passphrase = randomUUID();
      async function run(flag: string) {
        const child = spawn(
          process.execPath,
          ['scripts/dev/test-device-enrollment.mjs', flag],
          {
            env: {
              ENROLLMENT_TEST_URL: await app.getUrl(),
              ENROLLMENT_TEST_SERIAL: serial,
              ENROLLMENT_TEST_DIR: dir,
              ENROLLMENT_TEST_PASSPHRASE_FD: '3',
            },
            stdio: ['pipe', 'pipe', 'pipe', 'pipe'],
          },
        );
        let output = '';
        child.stdout.on('data', (chunk) => {
          output += chunk;
        });
        child.stderr.on('data', (chunk) => {
          output += chunk;
        });
        const closed = once(child, 'close');
        const stream = child.stdio[3];
        if (stream && 'end' in stream)
          stream.end(flag === '--automatic' ? '' : passphrase);
        child.stdin.end(flag === '--resume' ? '' : token);
        const [code] = await closed;
        expect(
          output.includes(token) ||
            output.includes(passphrase) ||
            output.includes('PRIVATE KEY'),
        ).toBe(false);
        expect(code, output).toBe(0);
        return output;
      }
      try {
        if (mode === 'manual') {
          expect(await run('--persist')).toContain('PENDING_APPROVAL');
          expect((await stat(join(dir, 'identity.enc'))).mode & 0o777).toBe(
            0o600,
          );
          await review((await attempts())[0].id).expect(200);
          expect(await run('--resume')).toContain('COMPLETED');
        } else {
          await change();
          expect(await run('--automatic')).toContain('COMPLETED');
        }
        expect(await detail()).toMatchObject({ usedCount: 1 });
        const [row] = await attempts();
        expect(row.status).toBe('COMPLETED');
        expect(
          (await events()).filter(
            (e) => e.action === 'ENROLLMENT_REQUEST_APPROVED',
          ),
        ).toHaveLength(1);
        expect(
          await db.query(
            "SELECT 1 FROM devices d JOIN device_enrollments e ON e.device_id=d.id JOIN device_credentials c ON c.enrollment_id=e.id WHERE d.id=$1 AND d.status='ACTIVE' AND c.status='ACTIVE'",
            [deviceId],
          ),
        ).toHaveLength(1);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
  );

  it.each(['capacity', 'credential', 'ownership', 'device'])(
    'serializes competing automatic claims for %s',
    async (kind) => {
      const bound = kind === 'device';
      await change(
        'AUTOMATIC',
        bound ? 'PRE_REGISTERED_ONLY' : 'TOKEN_ONLY',
        1,
        bound,
      );
      const firstTenant = tenantId;
      if (!bound) serial = randomUUID().toUpperCase();
      const a = await start(),
        signed = proof(a);
      if (kind !== 'credential')
        pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
      if (['credential', 'ownership'].includes(kind)) {
        tenantId = (
          await api('post', '/api/tenants')
            .set('Authorization', 'Bearer ' + human)
            .send({ name: 'Competitor', slug: randomUUID() })
            .expect(201)
        ).body.id;
        await patch({
          enabled: true,
          approvalMode: 'AUTOMATIC',
          enrollmentMode: 'TOKEN_ONLY',
          requireIndependentApproval: false,
        });
        token = (await issue({ deviceId: null })).body.token;
      }
      if (!bound && kind !== 'ownership') serial = randomUUID().toUpperCase();
      const b = await start();
      const responses = await Promise.all([verify(a, signed), verify(b)]);
      expect(responses.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        200,
        expect.any(Number),
      ]);
      expect([401, 403, 409]).toContain(
        responses.find((r) => r.status !== 200)?.status,
      );
      const ids = [firstTenant, tenantId];
      for (const table of [
        'device_enrollments',
        'device_credentials',
        'device_ownership_claims',
      ]) {
        expect(
          await db.query(
            'SELECT 1 FROM ' + table + ' WHERE tenant_id=ANY($1)',
            [ids],
          ),
        ).toHaveLength(1);
      }
      expect(
        await db.query(
          'SELECT sum(used_count)::int AS used FROM device_enrollment_tokens WHERE tenant_id=ANY($1)',
          [ids],
        ),
      ).toEqual([{ used: 1 }]);
      expect(
        await db.query(
          "SELECT 1 FROM audit_logs WHERE tenant_id=ANY($1) AND action='ENROLLMENT_REQUEST_APPROVED'",
          [ids],
        ),
      ).toHaveLength(1);
    },
  );
  it('gives the final slot to a live hybrid review ahead of automatic completion', async () => {
    await change('AUTOMATIC', 'HYBRID', 1, false);
    const a = await start(),
      signed = proof(a);
    pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    serial = randomUUID().toUpperCase();
    const b = await start();
    expect((await verify(a, signed).expect(200)).body.status).toBe(
      'PENDING_APPROVAL',
    );
    await verify(b).expect(409);
    expect(await detail()).toMatchObject({ reservedCount: 1, usedCount: 0 });
    await review(a.requestId).expect(200);
    expect(await detail()).toMatchObject({ availableUses: 0, usedCount: 1 });
  });
  it('serializes approval with revoking all tokens', async () => {
    const { id } = await pending();
    const [result, revocation] = await Promise.all([
      review(id),
      admin('post', tokens + '/revoke-all').send({ confirm: true }),
    ]);
    expect(revocation.status).toBe(200);
    expect([200, 409]).toContain(result.status);
    const count = Number(result.status === 200);
    expect((await detail()).usedCount).toBe(count);
    expect(
      await db.query('SELECT 1 FROM device_credentials WHERE tenant_id=$1', [
        tenantId,
      ]),
    ).toHaveLength(count);
  });
  it('recovers a session across an approval commit', async () => {
    const { id, body } = await pending();
    const [challenge] = await Promise.all([
      refresh(id, body.installationId).expect(200),
      review(id).expect(200),
    ]);
    const session = (await verify(challenge.body).expect(200)).body;
    expect((await poll(id, session.accessToken).expect(200)).body.status).toBe(
      'COMPLETED',
    );
    await verifyDatabase(id);
  });

  it('expires recovery after 24 hours even with a current bearer', async () => {
    await change();
    const { id, session, body } = await pending();
    await db.query(
      "UPDATE device_enrollment_requests SET completed_at=completed_at-interval '25 hours',verified_at=verified_at-interval '25 hours',created_at=created_at-interval '25 hours',verification_expires_at=verification_expires_at-interval '25 hours' WHERE id=$1",
      [id],
    );
    await poll(id, session.accessToken).expect(401);
    await refresh(id, body.installationId).expect(401);
  });
  it('checks permissions again after waiting on an uncommitted grant removal', async () => {
    const actor = await member([P.ENROLLMENT_REQUESTS_APPROVE]);
    const { id } = await pending();
    const result = await blocked(
      () => review(id, 'approve', actor),
      'WITH removed AS (DELETE FROM role_permissions WHERE role_id IN (SELECT id FROM roles WHERE tenant_id=$1)) UPDATE tenant_enrollment_settings SET enabled=enabled WHERE tenant_id=$1',
      [tenantId],
    );
    expect(result.status).toBe(403);
    expect((await attempts())[0].status).toBe('PENDING_APPROVAL');
  });

  it('compares unbound and completed contracts, bounds history queries, and hides foreign records', async () => {
    await change('AUTOMATIC', 'TOKEN_ONLY', 2, false);
    const spec = (await request(app.getHttpServer()).get('/swagger/json')).body;
    const schemas = spec.components.schemas;
    expect(schemas.AuthorizationDto.properties.deviceId.nullable).toBe(true);
    const ids = [];
    for (let i = 0; i < 2; i++) {
      pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
      serial = randomUUID().toUpperCase();
      const c = await start();
      const unbound = (
        await admin('get', requests + '/' + c.requestId).expect(200)
      ).body;
      expect(unbound.token.deviceId).toBeNull();
      expect(unbound.device).toBeNull();
      const session = (await verify(c).expect(200)).body;
      const outcome = (await poll(c.requestId, session.accessToken).expect(200))
        .body;
      ids.push(outcome.enrollmentId);
      for (const [path, method, body, name] of [
        ['verify', 'post', session, 'CompletedSessionDto'],
        ['status', 'get', outcome, 'CompletedOutcomeDto'],
      ] as const) {
        const op = spec.paths[base + '/{id}/' + path][method];
        expect(
          op.responses[200].content['application/json'].schema.oneOf,
        ).toContainEqual({ $ref: '#/components/schemas/' + name });
        expect(new Set(Object.keys(body))).toEqual(
          new Set(schemas[name].required),
        );
      }
    }
    await patch({ approvalMode: 'MANUAL' });
    expect(
      (
        await admin('get', requests)
          .query({ approvalMode: 'AUTOMATIC' })
          .expect(200)
      ).body.total,
    ).toBe(2);
    const spy = vi.spyOn(db.logger, 'logQuery');
    try {
      const counts = [];
      for (const limit of [1, 2]) {
        spy.mockClear();
        const page = (await admin('get', history).query({ limit }).expect(200))
          .body;
        expect(page.total).toBe(2);
        expect(page.data).toHaveLength(limit);
        expect(page.data[0].credentials).toHaveLength(1);
        counts.push(spy.mock.calls.length);
      }
      expect(counts[0]).toBeGreaterThan(0);
      expect(counts[1]).toBe(counts[0]);
    } finally {
      spy.mockRestore();
    }
    const other = (
      await api('post', '/api/tenants')
        .set('Authorization', 'Bearer ' + human)
        .send({ name: 'Other', slug: randomUUID() })
        .expect(201)
    ).body.id;
    await admin('get', history + '/' + ids[0])
      .set('X-Tenant-ID', other)
      .expect(404);
    expect(
      (await admin('get', history).set('X-Tenant-ID', other).expect(200)).body
        .total,
    ).toBe(0);
  });
  it('permits optional missing evidence without manufacturing a claim', async () => {
    await change('AUTOMATIC', 'TOKEN_ONLY', 1, false);
    const body = data();
    const c = (
      await submit({ ...body, deviceInfo: { model: 'Phone' } }).expect(201)
    ).body;
    await verify(c).expect(200);
    await verifyDatabase(c.requestId);
    expect(
      await db.query(
        'SELECT 1 FROM device_ownership_claims WHERE tenant_id=$1',
        [tenantId],
      ),
    ).toHaveLength(0);
  });
  it('serializes an automatic proof and a verified hybrid reservation racing for the last slot', async () => {
    await change('AUTOMATIC', 'HYBRID', 1, false);
    const a = await start(),
      signed = proof(a);
    pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    serial = randomUUID().toUpperCase();
    const b = await start();
    const results = await Promise.all([verify(a, signed), verify(b)]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    const manual = results[0].status === 200;
    expect(await detail()).toMatchObject({
      availableUses: 0,
      reservedCount: Number(manual),
      usedCount: Number(!manual),
    });
    if (manual) await review(a.requestId).expect(200);
    expect(
      await db.query('SELECT 1 FROM device_credentials WHERE tenant_id=$1', [
        tenantId,
      ]),
    ).toHaveLength(1);
  });
}); // suite
