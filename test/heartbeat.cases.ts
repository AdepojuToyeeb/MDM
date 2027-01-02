import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import type { Context } from './device-auth.cases.js';

export function heartbeatCases(
  get: () => Context,
  login: (x: Awaited<ReturnType<Context['activated']>>) => Promise<string>,
) {
  describe('heartbeat', () => {
    const path = '/api/agent/heartbeat';
    const beat = (token: string, body: object = {}, server = get().app) => {
      const r = request(server.getHttpServer())
        .post(path)
        .set('X-API-Version', '1')
        .send(body);
      return token ? r.set('Authorization', 'Bearer ' + token) : r;
    };
    const read = (tenant: string, id = '', query: object = {}) => {
      const r = request(get().app.getHttpServer())
        .get('/api/devices' + (id ? '/' + id : ''))
        .set('X-API-Version', '1')
        .set('Authorization', 'Bearer ' + get().human)
        .query(query);
      return tenant ? r.set('X-Tenant-ID', tenant) : r;
    };
    const rows = (device: string) =>
      get().db.query(
        'SELECT r.*,d.last_seen_at FROM device_runtime_states r JOIN devices d ON d.id=r.device_id WHERE device_id=$1',
        [device],
      );
    it('preserves populated data through reversal and upgrade', async () => {
      const { activated, source, snapshot } = get(),
        x = await activated();
      await source.undoLastMigration(); // Inventory
      await source.undoLastMigration();
      await source.query(
        "UPDATE devices SET last_seen_at=now()-interval '2 days' WHERE id=$1",
        [x.deviceId],
      );
      const before = await snapshot();
      await source.runMigrations();
      expect((await snapshot()) === before).toBe(true);
      expect(await rows(x.deviceId)).toEqual([]);
      expect(
        (await source.driver.createSchemaBuilder().log()).upQueries,
      ).toEqual([]);
      await expect(
        source.query(
          'INSERT INTO device_runtime_states(device_id,tenant_id,updated_at) VALUES ($1,$2,now())',
          [x.deviceId, randomUUID()],
        ),
      ).rejects.toMatchObject({ code: '23503' });
    });
    it('replaces the snapshot without changing administrative or enrollment state', async () => {
      const { activated, snapshot, app } = get(),
        x = await activated(),
        jwt = await login(x);
      const before = await snapshot();
      const detail = async () =>
        (await read(x.tenantId, x.deviceId).expect(200)).body;
      expect(await detail()).toMatchObject({
        runtimeState: null,
        lastSeenAt: null,
        connectivityStatus: 'NEVER_SEEN',
      });
      const body = {
        batteryLevel: 0,
        charging: false,
        networkType: 'VPN',
        agentVersion: '1.0',
      };
      const res = await beat(jwt, body)
        .expect(200)
        .expect('Cache-Control', 'no-store');
      expect(Object.keys(res.body)).toEqual(['receivedAt']);
      const receivedAt = res.body.receivedAt;
      expect(new Date(receivedAt).toISOString()).toBe(receivedAt);
      const current = await detail();
      expect(current).toMatchObject({
        connectivityStatus: 'RECENT',
        lastSeenAt: receivedAt,
        runtimeState: { ...body, updatedAt: receivedAt },
      });
      const list = await read(x.tenantId, '', {
        status: 'ACTIVE',
        connectivityStatus: 'RECENT',
        sortBy: 'lastSeenAt',
      }).expect(200);
      expect(list.body.data[0]).toMatchObject(current);
      expect(list.body.total).toBe(1);
      await beat(jwt, { charging: null, batteryLevel: 100 }).expect(200);
      expect((await detail()).runtimeState).toMatchObject({
        charging: null,
        batteryLevel: 100,
        networkType: null,
        agentVersion: null,
      });
      await beat(jwt).expect(200);
      expect((await detail()).runtimeState.batteryLevel).toBeNull();
      expect(await rows(x.deviceId)).toHaveLength(1);
      const invariant = (s: string) =>
        JSON.stringify(JSON.parse(s), (key, value) =>
          key === 'last_seen_at' ? undefined : value,
        );
      expect(invariant(await snapshot()) === invariant(before)).toBe(true);
      const spec = (await request(app.getHttpServer()).get('/swagger/json'))
        .body;
      const op = spec.paths[path].post;
      expect(op.security).toEqual([{ device: [] }]);
      expect(op.parameters).toContainEqual(
        expect.objectContaining({ name: 'X-API-Version', required: true }),
      );
      expect(
        op.responses[200].content['application/json'].schema.$ref,
      ).toContain('ReceiptDto');
      expect(spec.components.schemas.ReceiptDto.required).toEqual(
        Object.keys(res.body),
      );
      expect(
        Object.keys(spec.components.schemas.HeartbeatDto.properties).sort(),
      ).toEqual(Object.keys(body).sort());
      expect(spec.paths['/api/devices'].get.parameters).toContainEqual(
        expect.objectContaining({ name: 'connectivityStatus' }),
      );
    });
    it('rejects untrusted identity, context, malformed telemetry and excessive volume', async () => {
      const { activated, human } = get(),
        x = await activated(),
        jwt = await login(x);
      for (const token of ['', human, x.session]) await beat(token).expect(401);
      for (const raw of [
        '',
        'null',
        '{"__proto__":{}}',
        '{"constructor":{}}',
      ]) {
        await request(get().app.getHttpServer())
          .post(path)
          .set('X-API-Version', '1')
          .set('Authorization', 'Bearer ' + jwt)
          .type('json')
          .send(raw)
          .expect(400);
      }
      await beat(jwt).set('X-Tenant-ID', x.tenantId).expect(400);
      for (const key of [
        'deviceId',
        'tenantId',
        'enrollmentId',
        'credentialId',
        'installationId',
        'lastSeenAt',
        'status',
        'connectivityStatus',
      ])
        await beat(jwt, { [key]: x.deviceId }).expect(400);
      for (const bad of [
        [],
        { charging: 'true' },
        { batteryLevel: '50' },
        { networkType: 'GPS' },
      ])
        await beat(jwt, bad).expect(400);
      await beat(jwt, { agentVersion: 'a'.repeat(2100) }).expect(413);
      expect(await rows(x.deviceId)).toHaveLength(0);
      const time = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
      try {
        for (let n = 0; n < 12; n++) await beat(jwt).expect(200);
        await beat(jwt).expect(429).expect('Retry-After', /\d+/);
      } finally {
        time.mockRestore();
      }
      await beat(await login(x), {}, get().peer).expect(200);
    });
    it('filters and counts by age in tenant scope with stable ordering', async () => {
      const { db, activated, app } = get(),
        x = await activated();
      const tenant = x.tenantId;
      const other = (
        await request(app.getHttpServer())
          .post('/api/tenants')
          .set('Authorization', 'Bearer ' + get().human)
          .set('X-API-Version', '1')
          .send({ name: 'Other', slug: randomUUID() })
          .expect(201)
      ).body.id;
      await db.query(
        "INSERT INTO devices(tenant_id,name,last_seen_at) SELECT $1,'Example',now()-interval '30 minutes' FROM generate_series(1,3)",
        [tenant],
      );
      await db.query(
        "INSERT INTO devices(tenant_id,name,last_seen_at,status) VALUES ($1,'Old',now()-interval '61 minutes','SUSPENDED'),($2,'Foreign',now(),'ACTIVE')",
        [tenant, other],
      );
      await read(other, x.deviceId).expect(404);
      expect(
        (await read(tenant, '', { connectivityStatus: 'NEVER_SEEN' })).body
          .total,
      ).toBe(1);
      expect(
        (await read(tenant, '', { connectivityStatus: 'RECENT' })).body.total,
      ).toBe(0);
      expect(
        (await read('', '', { connectivityStatus: 'RECENT' })).body.total,
      ).toBeGreaterThanOrEqual(1);
      expect(
        (
          await read(tenant, '', {
            status: 'SUSPENDED',
            connectivityStatus: 'OFFLINE',
          })
        ).body.total,
      ).toBe(1);
      const pages = [];
      for (let page = 1; page <= 3; page++) {
        const r = await read(tenant, '', {
          connectivityStatus: 'DELAYED',
          limit: 1,
          page,
          sortBy: 'lastSeenAt',
          sortOrder: 'ASC',
        }).expect(200);
        expect(r.body.total).toBe(3);
        pages.push(r.body.data[0].id);
      }
      expect(new Set(pages).size).toBe(3);
      expect(pages).toEqual(
        [...pages].sort((a: string, b: string) => a.localeCompare(b)),
      );
      const logger = vi.spyOn(db.logger, 'logQuery');
      try {
        for (const limit of [1, 20]) {
          logger.mockClear();
          const r = await read(tenant, '', {
            sortBy: 'lastSeenAt',
            limit,
          }).expect(200);
          if (limit === 20) expect(r.body.data.at(-1).id).toBe(x.deviceId);
          expect(
            logger.mock.calls.filter(([sql]) =>
              sql.includes('device_runtime_states'),
            ).length,
          ).toBeLessThanOrEqual(2);
        }
      } finally {
        logger.mockRestore();
      }
    });
    it('serializes concurrent submissions from separate servers and independent devices', async () => {
      const { activated, another, peer } = get(),
        x = await activated(),
        jwt = await login(x),
        y = await another(),
        second = await login(y);
      const results = await Promise.all([
        beat(jwt, { batteryLevel: 20 }).expect(200),
        beat(jwt, { batteryLevel: 80 }, peer).expect(200),
        beat(second, {}, peer).expect(200),
      ]);
      const state = await rows(x.deviceId);
      expect(state).toHaveLength(1);
      expect(state[0].last_seen_at).toEqual(state[0].updated_at);
      expect(+state[0].updated_at).toBe(
        Math.max(
          ...results.slice(0, 2).map((r) => Date.parse(r.body.receivedAt)),
        ),
      );
      expect(state[0].updated_at.toISOString()).toBe(
        results[state[0].battery_level === 20 ? 0 : 1].body.receivedAt,
      );
      expect(await rows(y.deviceId)).toHaveLength(1);
    });
    it.each([
      "UPDATE devices SET status='SUSPENDED' WHERE id=$1",
      "UPDATE devices SET status='DECOMMISSIONING' WHERE id=$1",
      'UPDATE devices SET deleted_at=now() WHERE id=$1',
      "UPDATE tenants SET status='SUSPENDED' WHERE id=$1",
      "UPDATE device_credentials SET status='REVOKED',revoked_at=now(),revocation_reason='COMPROMISED' WHERE id=$1",
      "UPDATE device_enrollments SET status='REVOKED',revoked_at=now(),revocation_reason='ADMINISTRATIVE' WHERE id=$1",
    ])('rechecks eligibility after waiting for %s', async (sql) => {
      const { activated, blocked } = get(),
        x = await activated(),
        jwt = await login(x);
      const id = sql.includes('tenants')
        ? x.tenantId
        : sql.includes('credentials')
          ? x.reference.credentialId
          : sql.includes('enrollments')
            ? x.enrollmentId
            : x.deviceId;
      expect((await blocked(() => beat(jwt), sql, [id])).status).toBe(401);
      expect(await rows(x.deviceId)).toHaveLength(0);
    });
    it.each(['devices', 'device_runtime_states'])(
      'rolls back both writes on a witnessed %s failure',
      async (table) => {
        const { activated, db } = get(),
          x = await activated(),
          jwt = await login(x);
        await beat(jwt, { batteryLevel: 45 }).expect(200);
        const before = await rows(x.deviceId);
        await db.query(
          'ALTER TABLE ' +
            table +
            ' ADD CONSTRAINT heartbeat_failure CHECK(false) NOT VALID',
        );
        const spy = vi.spyOn(db.logger, 'logQueryError');
        try {
          await beat(jwt).expect(500);
          expect(
            spy.mock.calls.some(([err]) =>
              String(err).includes('heartbeat_failure'),
            ),
          ).toBe(true);
        } finally {
          spy.mockRestore();
          await db.query(
            'ALTER TABLE ' + table + ' DROP CONSTRAINT heartbeat_failure',
          );
        }
        expect(await rows(x.deviceId)).toEqual(before);
        await beat(jwt).expect(200);
      },
    );
  });
}
