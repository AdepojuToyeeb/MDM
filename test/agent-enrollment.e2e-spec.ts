import {
  randomUUID,
  randomBytes,
  generateKeyPairSync,
  sign,
  createHash,
} from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import {
  ValidationPipe,
  VersioningType,
  type INestApplication,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { createIsolatedDatabase, isTestDatabase } from './isolated-database.js';
import { setupSwagger } from '../src/swagger.js';
import { limitEnrollmentBody } from '../src/modules/agent-enrollment/body-limit.js';
import { EnrollmentGuard } from '../src/modules/agent-enrollment/enrollment.guard.js';
import { EnrollmentSessionService } from '../src/modules/agent-enrollment/enrollment-session.service.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { PasswordService } from '../src/modules/auth/services/password.service.js';
import { EmailService } from '../src/modules/email/email.service.js';
import { Device } from '../src/entities/device.entity.js';
import { User } from '../src/entities/user.entity.js';
import { DeviceEnrollmentRequest as Attempt } from '../src/entities/device-enrollment-request.entity.js';
import { DeviceEnrollmentChallenge as Challenge } from '../src/entities/device-enrollment-challenge.entity.js';
import { AuditLog } from '../src/entities/audit-log.entity.js';
import { AuditResourceType, SystemRole } from '../src/constants/index.js';

describe.skipIf(!isTestDatabase)('agent enrollment', () => {
  let fixture: Awaited<ReturnType<typeof createIsolatedDatabase>>,
    db: DataSource,
    app: INestApplication<App>,
    human: string,
    tenantId: string,
    deviceId: string,
    token: string,
    tokenId: string;
  const base = '/api/agent/enrollments',
    tokens = '/api/enrollment-tokens',
    settings = '/api/enrollment-settings';
  const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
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
      serialNumber: ' abc ',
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
  });
  afterAll(async () => {
    await app?.close();
    await fixture?.close();
    vi.unstubAllEnvs();
  });
  beforeEach(async () => {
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
        .save({ tenantId, name: 'Emulator', serialNumber: 'ABC' })
    ).id;
    await patch({ enabled: true, requireIndependentApproval: true });
    const result = await issue();
    token = result.body.token;
    tokenId = result.body.id;
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    if (!db || !deviceId) return;
    expect(
      await db.getRepository(Device).findOneByOrFail({ id: deviceId }),
    ).toMatchObject({
      firstEnrolledAt: null,
      lastSeenAt: null,
      manufacturer: null,
    });
    for (const table of [
      'device_enrollments',
      'device_credentials',
      'device_ownership_claims',
    ])
      expect(await db.query('SELECT 1 FROM ' + table)).toHaveLength(0);
    expect(
      await db.query(
        'SELECT 1 FROM device_enrollment_tokens WHERE used_count<>0',
      ),
    ).toHaveLength(0);
  });
  it('submits, proves, polls and renews with scoped JWTs and matching OpenAPI', async () => {
    const body = data(),
      key = randomUUID();
    const response = await submit(body, key)
      .set('X-Request-ID', 'caller')
      .expect(201);
    const c = response.body;
    const [row] = await attempts();
    expect(row).toMatchObject({
      deviceId,
      tenantId,
      status: 'PENDING_VERIFICATION',
      serialNumber: 'ABC',
      manufacturer: 'Test',
      reservedAt: null,
      requireIndependentApproval: true,
    });
    const [{ challenge_hash }] = await db.query(
      'SELECT challenge_hash FROM device_enrollment_challenges WHERE id=$1',
      [c.challengeId],
    );
    expect(
      challenge_hash ===
        createHash('sha256')
          .update(Buffer.from(c.challenge, 'base64url'))
          .digest('hex'),
    ).toBe(true);
    expect(await detail()).toMatchObject({
      usedCount: 0,
      reservedCount: 0,
      availableUses: 1,
    });
    const challenge = await refresh(c.requestId, body.installationId).expect(
      200,
    );
    const signed = proof(c);
    const result = await verify(c, signed).expect(200);
    const jwt = result.body.accessToken;
    const status = await poll(c.requestId, jwt).expect(200);
    expect(status.body).toMatchObject({
      status: 'PENDING_APPROVAL',
      paused: false,
    });
    expect(await detail()).toMatchObject({
      status: 'ACTIVE',
      reservedCount: 1,
      availableUses: 0,
      usedCount: 0,
      unavailableReason: 'CAPACITY_RESERVED',
    });
    await verify(c).expect(401);
    await poll(randomUUID(), jwt).expect(401);
    await poll(c.requestId, human).expect(401);
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 901000);
    try {
      await poll(c.requestId, jwt).expect(401);
    } finally {
      clock.mockRestore();
    }
    await refresh(c.requestId, body.installationId, human).expect(401);
    await api('get', base + '/' + c.requestId + '/status').expect(401);
    await api('get', tokens)
      .set('Authorization', 'Bearer ' + jwt)
      .expect(401);
    const spec = (await request(app.getHttpServer()).get('/swagger/json')).body;
    const paths = Object.keys(spec.paths).filter((path) =>
      path.startsWith(base),
    );
    expect(paths).toHaveLength(4);
    for (const [path, method, res] of [
      ['', 'post', response],
      ['/{id}/challenge', 'post', challenge],
      ['/{id}/verify', 'post', result],
      ['/{id}/status', 'get', status],
    ] as const) {
      const op = spec.paths[base + path][method];
      expect(op.parameters).toContainEqual(
        expect.objectContaining({ name: 'X-API-Version' }),
      );
      expect(op.security ?? []).not.toContainEqual({ bearer: [] });
      if (!path)
        expect(op.parameters).toContainEqual(
          expect.objectContaining({ name: 'Idempotency-Key', required: true }),
        );
      if (method === 'get')
        expect(op.security).toContainEqual({ enrollment: [] });
      const schema =
        op.responses[res.status].content['application/json'].schema;
      const ref = schema.$ref ?? schema.oneOf[0].$ref;
      expect(
        new Set(spec.components.schemas[ref.split('/').pop()].required),
      ).toEqual(new Set(Object.keys(res.body)));
      expect(res.headers['cache-control']).toBe('no-store');
      expect(JSON.stringify(res.body)).not.toMatch(
        /tenantId|publicKey|tokenHash|rejectionNotes|deviceId/,
      );
    }
    const renewal = (
      await refresh(c.requestId, body.installationId, jwt).expect(200)
    ).body;
    expect(renewal.purpose).toBe('SESSION_RENEWAL');
    const renewed = await verify(renewal).expect(200);
    expect(renewed.body.reservationExpiresAt).toBe(
      result.body.reservationExpiresAt,
    );
    const retry = await submit(body, key).expect(200);
    expect(retry.body.purpose).toBe('ENROLLMENT_RECOVERY');
    await verify(retry.body).expect(200);
    const audit = await events();
    expect(audit).toHaveLength(2);
    for (const [action, actorType, res] of [
      ['SUBMITTED', 'ENROLLMENT_ATTEMPT', response],
      ['VERIFIED', 'VERIFIED_INSTALLATION', result],
    ] as const) {
      expect(
        audit.find((e) => e.action === 'ENROLLMENT_REQUEST_' + action),
      ).toMatchObject({
        actorId: null,
        actorType,
        resourceId: c.requestId,
        requestId: res.headers['x-request-id'],
      });
    }
    expect(response.headers['x-request-id']).not.toBe('caller');
    for (const sensitive of [
      token,
      jwt,
      c.challenge,
      c.signingPayload,
      signed.signature,
      body.publicKey,
      challenge_hash,
    ])
      expect(JSON.stringify(audit).includes(sensitive)).toBe(false);
  });
  it('runs the Node simulator over isolated loopback', async () => {
    const child = spawn(
      process.execPath,
      ['scripts/dev/test-device-enrollment.mjs'],
      {
        env: {
          ENROLLMENT_TEST_URL: await app.getUrl(),
          ENROLLMENT_TEST_SERIAL: 'abc',
        },
        stdio: ['pipe', 'pipe', 'pipe'],
      },
    );
    let output = '';
    child.stdout.on('data', (part) => {
      output += part;
    });
    child.stdin.end(token);
    const [code] = await once(child, 'close');
    expect(code).toBe(0);
    expect(output.includes(token)).toBe(false);
    expect(output).toContain('Reservation unchanged');
    expect(await attempts()).toHaveLength(1);
  });

  it('is disabled by the feature switch', async () => {
    const config = app.get(ConfigService);
    const original = config.get.bind(config);
    vi.spyOn(config, 'get').mockImplementation((key: string) =>
      key === 'AGENT_ENROLLMENT_ENABLED' ? false : original(key),
    );
    await submit().expect(404);
    await refresh(randomUUID(), randomUUID()).expect(404);
    await api('post', base + '/' + randomUUID() + '/verify')
      .send({})
      .expect(404);
    await poll(randomUUID(), human).expect(404);
  });
  it('rejects malformed, oversized and client-owned authority fields', async () => {
    const body = data();
    await api('post', base).send(body).expect(400);
    await submit().set('X-Tenant-ID', tenantId).expect(400);
    for (const extra of [
      { tenantId },
      { deviceId },
      { verifiedAt: null },
      { deviceInfo: { status: 'ACTIVE' } },
      { deviceInfo: { sdkVersion: 0 } },
      { deviceInfo: [] },
      { publicKey: 'A'.repeat(122) },
      { enrollmentToken: 'ABC' },
    ])
      await submit({ ...body, ...extra }).expect(400);
    await submit({ ...body, publicKey: 'x'.repeat(9000) }).expect(413);
    await submit({
      ...body,
      enrollmentToken: randomBytes(32).toString('hex'),
    }).expect(401);
    expect(await events()).toHaveLength(0);
    expect(await attempts()).toHaveLength(0);
  });
  it('checks disabled policy, serial evidence, suspension and prior enrollment', async () => {
    await patch({ enabled: false });
    await submit().expect(403);
    await patch({ enabled: true, requireSerialNumber: true });
    await submit({ ...data(), deviceInfo: {} }).expect(403);
    await submit({
      ...data(),
      deviceInfo: { serialNumber: 'different' },
    }).expect(403);
    await db.query('UPDATE devices SET first_enrolled_at=now() WHERE id=$1', [
      deviceId,
    ]);
    try {
      await submit().expect(403);
    } finally {
      await db.query('UPDATE devices SET first_enrolled_at=NULL WHERE id=$1', [
        deviceId,
      ]);
    }
    await db.query("UPDATE tenants SET status='SUSPENDED' WHERE id=$1", [
      tenantId,
    ]);
    await submit().expect(401);
    expect(await attempts()).toHaveLength(0);
  });
  it('blocks unresolved pre-registered and exhausted paths', async () => {
    const unbound = await issue({ deviceId: null });
    await submit({
      ...data(),
      deviceInfo: {},
      enrollmentToken: unbound.body.token,
    }).expect(403);
    await admin('post', tokens + '/' + tokenId + '/revoke').expect(204);
    await submit().expect(401);
    await patch({
      approvalMode: 'AUTOMATIC',
      requireIndependentApproval: false,
    });
    const auto = await issue();

    await db.query(
      'UPDATE device_enrollment_tokens SET exhausted_at=clock_timestamp() WHERE id=$1',
      [auto.body.id],
    );
    await submit({ ...data(), enrollmentToken: auto.body.token }).expect(401);
    expect(await attempts()).toHaveLength(0);
  });
  it('serializes identical submissions and rejects changed semantics', async () => {
    const body = data(),
      key = randomUUID();
    const results = await Promise.all([
      submit(body, key),
      submit(
        {
          ...body,
          installationId: body.installationId.toUpperCase(),
          deviceInfo: {
            serialNumber: 'ABC',
            model: 'Phone',
            manufacturer: 'Test',
          },
        },
        key.toUpperCase(),
      ),
    ]);
    expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
      200, 201,
    ]);
    expect(results[0].body.requestId).toBe(results[1].body.requestId);
    await submit({ ...body, deviceInfo: {} }, key).expect(409);
    const other = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
      .publicKey.export({ type: 'spki', format: 'der' })
      .toString('base64url');
    await submit({ ...body, publicKey: other }, key).expect(409);
    await submit(
      { ...body, enrollmentToken: randomBytes(32).toString('hex') },
      key,
    ).expect(401);
    expect(await attempts()).toHaveLength(1);
    expect(await challenges()).toHaveLength(2);
    expect(await events()).toHaveLength(1);
  });
  it('serializes installation conflicts and replaces stale verification attempts', async () => {
    const body = data();
    expect(
      (await Promise.all([submit(body), submit(body)]))
        .map((r) => r.status)
        .sort((a, b) => a - b),
    ).toEqual([201, 409]);
    expect(await attempts()).toHaveLength(1);
    await db.query(
      "UPDATE device_enrollment_requests SET created_at=now()-interval '11 minutes',verification_expires_at=now()-interval '1 minute' WHERE tenant_id=$1",
      [tenantId],
    );
    await submit(body).expect(201);
    expect((await attempts()).map((a) => a.status).sort()).toEqual([
      'EXPIRED',
      'PENDING_VERIFICATION',
    ]);
    expect(await events()).toHaveLength(3);
  });
  it('materializes revoked authorization under a fresh token', async () => {
    const body = data();
    await start(body);
    await admin('post', tokens + '/' + tokenId + '/revoke').expect(204);
    const fresh = await issue();
    await submit({ ...body, enrollmentToken: fresh.body.token }).expect(201);
    expect(await events()).toContainEqual(
      expect.objectContaining({
        action: 'ENROLLMENT_REQUEST_CANCELLED',
        actorType: 'SYSTEM',
      }),
    );
  });
  it('rejects invalid signatures, swapped requests, malformed proof and wrong purpose', async () => {
    const a = await start(),
      b = await start();
    await verify(
      a,
      proof(
        a,
        generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey,
      ),
    ).expect(401);
    await verify(a, proof(b)).expect(401);
    await verify(a, { ...proof(a), signature: 'A'.repeat(97) }).expect(400);
    await verify(a, { ...proof(a), verifiedAt: new Date() }).expect(400);
    await db.query(
      "UPDATE device_enrollment_challenges SET purpose='SESSION_RENEWAL' WHERE id=$1",
      [a.challengeId],
    );
    await verify(a).expect(401);
    expect((await challenges()).every((c) => !c.consumedAt)).toBe(true);
    expect(await events()).toHaveLength(2);
    expect((await detail()).reservedCount).toBe(0);
  });
  it('consumes a challenge once during simultaneous verification', async () => {
    const c = await start(),
      signed = proof(c);
    const results = await Promise.all([verify(c, signed), verify(c, signed)]);
    expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
      200, 401,
    ]);
    expect((await challenges()).filter((c) => c.consumedAt)).toHaveLength(1);
    expect(await events()).toHaveLength(2);
    expect(await detail()).toMatchObject({
      availableUses: 0,
      reservedCount: 1,
    });
  });
  it('serializes competing installations for the final use', async () => {
    const a = await start(),
      b = await start();
    const results = await Promise.all([verify(a), verify(b)]);
    expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
      200, 409,
    ]);
    expect((await attempts()).filter((a) => a.reservedAt)).toHaveLength(1);
    expect((await challenges()).filter((c) => c.consumedAt)).toHaveLength(1);
    expect(await events()).toHaveLength(3);
    expect(await detail()).toMatchObject({
      availableUses: 0,
      reservedCount: 1,
      usedCount: 0,
    });
    await submit().expect(409);
  });
  it('preserves reservations during pause and safely reports revocation', async () => {
    const body = data(),
      c = await start(body),
      session = (await verify(c).expect(200)).body;
    await patch({ enabled: false });
    expect(
      (await poll(c.requestId, session.accessToken).expect(200)).body.paused,
    ).toBe(true);
    const recovery = (
      await refresh(c.requestId, body.installationId).expect(200)
    ).body;
    expect(recovery.purpose).toBe('ENROLLMENT_RECOVERY');
    await verify(
      recovery,
      proof(
        recovery,
        generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey,
      ),
    ).expect(401);
    expect((await verify(recovery).expect(200)).body.reservationExpiresAt).toBe(
      session.reservationExpiresAt,
    );
    await admin('post', tokens + '/' + tokenId + '/revoke').expect(204);
    expect(
      (await poll(c.requestId, session.accessToken).expect(200)).body.status,
    ).toBe('CANCELLED');
    await refresh(c.requestId, body.installationId).expect(401);
    expect((await attempts())[0].status).toBe('PENDING_APPROVAL');
    expect(await events()).toHaveLength(2);
  });
  it('recovers after committed proof and a lost JWT without extending capacity', async () => {
    const body = data(),
      c = await start(body);
    vi.spyOn(app.get(EnrollmentSessionService), 'issue').mockImplementationOnce(
      () => {
        throw Error('fixture');
      },
    );
    await verify(c).expect(500);
    const [row] = await attempts();
    const recovery = (
      await refresh(c.requestId, body.installationId).expect(200)
    ).body;
    const result = await verify(recovery).expect(200);
    expect(result.body.reservationExpiresAt).toBe(
      row.reservationExpiresAt?.toISOString(),
    );
    expect(await events()).toHaveLength(2);
  });
  it('bounds concurrent renewal challenges without invalidating previous ones', async () => {
    const body = data(),
      c = await start(body),
      jwt = (await verify(c).expect(200)).body.accessToken;
    await refresh(c.requestId, randomUUID()).expect(401);
    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        refresh(c.requestId, body.installationId, jwt),
      ),
    );
    expect(responses.map((r) => r.status).sort((a, b) => a - b)).toEqual([
      200, 200, 200, 429, 429,
    ]);
    expect((await challenges()).filter((c) => !c.consumedAt)).toHaveLength(3);
    await verify(responses.find((r) => r.status === 200)!.body).expect(200);
    expect(await events()).toHaveLength(2);
  });
  it('rolls back all related writes if PostgreSQL rejects the audit', async () => {
    await db.query(
      "ALTER TABLE audit_logs ADD CONSTRAINT block_attempt CHECK(resource_type <> 'ENROLLMENT_REQUEST') NOT VALID",
    );
    try {
      await submit().expect(500);
    } finally {
      await db.query('ALTER TABLE audit_logs DROP CONSTRAINT block_attempt');
    }
    expect(await attempts()).toHaveLength(0);
    expect(await challenges()).toHaveLength(0);
    const c = await start();
    await db.query(
      "ALTER TABLE audit_logs ADD CONSTRAINT block_attempt CHECK(resource_type <> 'ENROLLMENT_REQUEST') NOT VALID",
    );
    try {
      await verify(c).expect(500);
    } finally {
      await db.query('ALTER TABLE audit_logs DROP CONSTRAINT block_attempt');
    }
    expect((await attempts())[0].reservedAt).toBeNull();
    expect((await challenges())[0].consumedAt).toBeNull();
    await verify(c).expect(200);
  });
  it('enforces per-peer limits even with rotating forwarded headers', async () => {
    const body = data(),
      c = await start(body);
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now);
    const wrong = proof(
      c,
      generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey,
    );
    for (const [count, call] of [
      [12, () => submit({ ...body, enrollmentToken: 'a'.repeat(64) })],
      [20, () => refresh(randomUUID(), body.installationId)],
      [24, () => verify(c, wrong)],
      [30, () => poll(c.requestId, 'bad')],
    ] as const) {
      for (let i = 0; i < count; i++)
        await call().set('X-Forwarded-For', '192.0.2.' + i);
      await call().expect(429).expect('Retry-After', /\d+/);
    }
    expect(await events()).toHaveLength(1);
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
  it.each(['disable', 'revoke', 'limit'])(
    'revalidates after waiting behind %s',
    async (change) => {
      const c = await start();
      const res = await blocked(
        () => verify(c),
        change === 'revoke'
          ? 'UPDATE device_enrollment_tokens SET revoked_by=created_by,revoked_at=clock_timestamp() WHERE tenant_id=$1'
          : change === 'limit'
            ? 'UPDATE tenant_enrollment_settings SET max_token_uses=1 WHERE tenant_id=$1'
            : 'UPDATE tenant_enrollment_settings SET enabled=false WHERE tenant_id=$1',
        [tenantId],
      );
      const ok = change === 'limit';
      expect(res.status).toBe(ok ? 200 : change === 'revoke' ? 401 : 403);
      expect((await challenges()).filter((c) => c.consumedAt)).toHaveLength(
        ok ? 1 : 0,
      );
      expect((await attempts()).filter((a) => a.reservedAt)).toHaveLength(
        ok ? 1 : 0,
      );
      expect(await events()).toHaveLength(ok ? 2 : 1);
    },
  );
  it('checks expiry after a blocked challenge lock', async () => {
    const c = await start();
    const result = await blocked(
      () => verify(c),
      "UPDATE device_enrollment_challenges SET expires_at=clock_timestamp()+interval '500 milliseconds' WHERE id=$1",
      [c.challengeId],
      true,
    );
    expect(result.status).toBe(401);
    expect((await challenges())[0].consumedAt).toBeNull();
    expect((await attempts())[0].reservedAt).toBeNull();
    expect(await events()).toHaveLength(1);
  });
  it('checks expiry after a blocked token lock', async () => {
    const result = await blocked(
      () => submit(),
      "UPDATE device_enrollment_tokens SET expiry_ceiling=clock_timestamp()+interval '500 milliseconds' WHERE id=$1",
      [tokenId],
      true,
    );
    expect(result.status).toBe(401);
    expect(await attempts()).toHaveLength(0);
    expect(await events()).toHaveLength(0);
  });
  it('races recovery with proof and enforces the resulting purpose', async () => {
    const body = data(),
      c = await start(body);
    const [verified, challenge] = await Promise.all([
      verify(c),
      refresh(c.requestId, body.installationId),
    ]);
    expect(verified.status).toBe(200);
    expect(challenge.status).toBe(200);
    if (challenge.body.purpose === 'INITIAL_VERIFICATION')
      await verify(challenge.body).expect(401);
    else await verify(challenge.body).expect(200);
    expect(await events()).toHaveLength(2);
    expect(await attempts()).toHaveLength(1);
    expect((await detail()).reservedCount).toBe(1);
  });
  it.each([30, 2880])(
    'caps reservations by token lifetime and 24 hours (%i minutes)',
    async (ttl) => {
      await admin('post', tokens + '/' + tokenId + '/revoke').expect(204);
      const fresh = (await issue({ expiresInMinutes: ttl })).body;
      token = fresh.token;
      const c = await start();
      await verify(c).expect(200);
      const [row] = await attempts();
      expect(row.reservationExpiresAt?.getTime()).toBe(
        Math.min(
          Date.parse(fresh.effectiveExpiresAt),
          row.verifiedAt!.getTime() + 86400000,
        ),
      );
    },
  );
  it('reports effective expiry without mutation, then replaces the expired reservation', async () => {
    const body = data(),
      c = await start(body),
      jwt = (await verify(c).expect(200)).body.accessToken;
    await db.query(
      "UPDATE device_enrollment_requests SET created_at=now()-interval '6 minutes',verified_at=now()-interval '4 minutes',reserved_at=now()-interval '4 minutes',reservation_expires_at=now()-interval '1 minute' WHERE id=$1",
      [c.requestId],
    );
    expect((await poll(c.requestId, jwt).expect(200)).body.status).toBe(
      'EXPIRED',
    );
    expect((await attempts())[0].status).toBe('PENDING_APPROVAL');
    expect((await detail()).availableUses).toBe(1);
    await refresh(c.requestId, body.installationId).expect(401);
    await start(body);
    expect((await attempts()).map((r) => r.status).sort()).toEqual([
      'EXPIRED',
      'PENDING_VERIFICATION',
    ]);
  });
  it('allows a narrowly scoped terminal response without review notes or renewal', async () => {
    const body = data(),
      c = await start(body),
      jwt = (await verify(c).expect(200)).body.accessToken;
    await db.query(
      "UPDATE device_enrollment_requests SET status='REJECTED',reviewed_by=(SELECT created_by FROM device_enrollment_tokens WHERE id=$1),reviewed_at=now(),rejection_reason='OTHER',rejection_notes='private' WHERE id=$2",
      [tokenId, c.requestId],
    );
    const status = await poll(c.requestId, jwt).expect(200);
    expect(status.body).toEqual({
      requestId: c.requestId,
      status: 'REJECTED',
      reservationExpiresAt: null,
      paused: false,
      pollAfterSeconds: 5,
    });
    await refresh(c.requestId, body.installationId, jwt).expect(401);
  });

  it('isolates two active tenants even when installations and retry keys coincide', async () => {
    const body = data(),
      key = randomUUID();
    const first = (await submit(body, key).expect(201)).body;
    const other = (
      await api('post', '/api/tenants')
        .set('Authorization', 'Bearer ' + human)
        .send({ name: 'Other', slug: randomUUID() })
        .expect(201)
    ).body.id;
    const asset = await db
      .getRepository(Device)
      .save({ tenantId: other, name: 'Second' });
    await admin('patch', settings)
      .set('X-Tenant-ID', other)
      .send({ enabled: true })
      .expect(200);
    const issued = await admin('post', tokens)
      .set('X-Tenant-ID', other)
      .send({ name: 'Other', deviceId: asset.id })
      .expect(201);
    const second = (
      await submit({ ...body, enrollmentToken: issued.body.token }, key).expect(
        201,
      )
    ).body;
    await verify(second, proof(first)).expect(401);
    const session = (await verify(first).expect(200)).body;
    await poll(second.requestId, session.accessToken).expect(401);
    await poll(first.requestId, session.accessToken)
      .set('X-Tenant-ID', other)
      .expect(400);
    expect(
      await db.getRepository(Attempt).findOneByOrFail({ id: second.requestId }),
    ).toMatchObject({ tenantId: other, reservedAt: null });
  });
  it('keeps stricter request policy and rejects changed serial evidence before consuming', async () => {
    const c = await start();
    await patch({
      requireIndependentApproval: false,
      approvalMode: 'AUTOMATIC',
    });
    await db.query("UPDATE devices SET serial_number='CHANGED' WHERE id=$1", [
      deviceId,
    ]);
    await verify(c).expect(401);
    expect((await challenges())[0].consumedAt).toBeNull();
    await db.query("UPDATE devices SET serial_number='ABC' WHERE id=$1", [
      deviceId,
    ]);
    await verify(c).expect(200);
    expect((await attempts())[0]).toMatchObject({
      requireIndependentApproval: true,
      approvalMode: 'MANUAL',
    });
  });
  it('replaces an expired verification challenge and requires a new signature', async () => {
    const body = data(),
      c = await start(body);
    await db.query(
      "UPDATE device_enrollment_challenges SET created_at=now()-interval '2 minutes', expires_at=now()-interval '1 minute' WHERE id=$1",
      [c.challengeId],
    );
    await verify(c).expect(401);
    const next = (await refresh(c.requestId, body.installationId).expect(200))
      .body;
    await verify(next, {
      ...proof(next),
      signature: proof(c).signature,
    }).expect(401);
    await verify(next).expect(200);
    expect(await attempts()).toHaveLength(1);
    expect(await events()).toHaveLength(2);
  });
});
