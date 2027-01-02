import { inventoryCases } from './inventory.cases.js';
import { heartbeatCases } from './heartbeat.cases.js';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID, randomBytes } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { DataSource } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import { DeviceTokens } from '../src/modules/device-auth/device-token.service.js';
import { cleanup } from '../src/modules/device-auth/cleanup.js';
import { digest } from '../src/modules/agent-enrollment/protocol.js';

type Server = INestApplication<App>;
type Activation = {
  reference: { installationId: string; credentialId: string };
  tenantId: string;
  deviceId: string;
  enrollmentId: string;
  id: string;
  session: string;
};
export interface Context {
  app: Server;
  peer: Server;
  db: DataSource;
  source: DataSource;
  human: string;
  activated: (automatic?: boolean) => Promise<Activation>;
  another: () => Promise<Activation>;
  proof: (challenge: Record<string, string>) => object;
  blocked: (
    start: () => request.Test,
    sql: string,
    params: string[],
    wait?: boolean,
  ) => Promise<request.Response>;
  snapshot: () => Promise<string>;
}
export function deviceAuthCases(get: () => Context) {
  describe('device authentication', () => {
    const path = '/api/agent/auth/';
    const post = (route: string, body: object, app = get().app) =>
      request(app.getHttpServer())
        .post(path + route)
        .set('X-API-Version', '1')
        .send(body);
    const start = async (x: Activation, server = get().app) =>
      (await post('challenge', x.reference, server).expect(200)).body as Record<
        string,
        string
      >;
    const verify = (body: object, server = get().app) =>
      post('verify', body, server);
    const me = (jwt?: string, app = get().app) => {
      const r = request(app.getHttpServer())
        .get(path + 'me')
        .set('X-API-Version', '1');
      return jwt ? r.set('Authorization', 'Bearer ' + jwt) : r;
    };
    const login = async (x: Activation) =>
      (await verify(get().proof(await start(x))).expect(200)).body
        .accessToken as string;

    heartbeatCases(get, login);
    inventoryCases(get, login);
    it('preserves activated data across migration down/up and rejects inconsistent challenge links', async () => {
      const { source, activated, snapshot } = get();
      const x = await activated();
      const before = await snapshot();
      await source.undoLastMigration(); // Inventory
      await source.undoLastMigration(); // Runtime snapshot
      await source.undoLastMigration();
      expect((await snapshot()) === before).toBe(true);
      await source.runMigrations();
      expect((await snapshot()) === before).toBe(true);
      expect(
        (await source.driver.createSchemaBuilder().log()).upQueries,
      ).toEqual([]);
      const c = await start(x);
      for (const col of [
        'credential_id',
        'installation_id',
        'tenant_id',
        'device_id',
        'enrollment_id',
      ]) {
        await expect(
          source.query(
            'UPDATE device_auth_challenges SET ' +
              col +
              '=gen_random_uuid() WHERE id=$1',
            [c.challengeId],
          ),
        ).rejects.toMatchObject({ code: '23503' });
      }
    });
    it.each([false, true])(
      'authenticates repeatedly after exhaustion, expiry and disabling enrollment (automatic %s)',
      async (automatic) => {
        const { activated, db, snapshot, app, peer, proof } = get();
        const x = await activated(automatic);
        expect(
          await db.query(
            'SELECT used_count=max_uses AS exhausted FROM device_enrollment_tokens WHERE tenant_id=$1 AND revoked_at IS NULL',
            [x.tenantId],
          ),
        ).toEqual([{ exhausted: true }]);
        const first = await login(x);
        await db.query(
          "UPDATE device_enrollment_tokens SET created_at=now()-interval '2 days',expiry_ceiling=now()-interval '1 day',expires_at=now()-interval '1 day' WHERE tenant_id=$1",
          [x.tenantId],
        );
        const config = app.get(ConfigService);
        config.set('AGENT_ENROLLMENT_ENABLED', false);
        try {
          const before = await snapshot();
          const c = await start(x);
          const [stored] = await db.query(
            'SELECT challenge_hash FROM device_auth_challenges WHERE id=$1',
            [c.challengeId],
          );
          expect(
            stored.challenge_hash ===
              digest(Buffer.from(c.challenge, 'base64url')),
          ).toBe(true);
          const token = await verify(proof(c))
            .expect(200)
            .expect('Cache-Control', 'no-store');
          expect(token.body.accessToken !== first).toBe(true);
          expect(token.body).toMatchObject({
            tokenType: 'Bearer',
            expiresIn: 900,
          });
          const current = await me(token.body.accessToken, peer)
            .expect(200)
            .expect('Cache-Control', 'no-store');
          expect(current.body).toEqual({
            ...x.reference,
            tenantId: x.tenantId,
            deviceId: x.deviceId,
            enrollmentId: x.enrollmentId,
          });
          expect((await snapshot()) === before).toBe(true);
          const spec = (
            await request(app.getHttpServer()).get('/swagger/json').expect(200)
          ).body;
          for (const [name, body] of [
            ['challenge', c],
            ['verify', token.body],
            ['me', current.body],
          ] as const) {
            const op = spec.paths[path + name][name === 'me' ? 'get' : 'post'];
            expect(op.security).toEqual(name === 'me' ? [{ device: [] }] : []);
            for (const status of [400, 401, 404, 429, 500, 503]) {
              expect(
                op.responses[status]?.content?.['application/problem+json']
                  ?.example?.status,
              ).toBe(status);
            }
            expect(op.parameters).toContainEqual(
              expect.objectContaining({
                name: 'X-API-Version',
                required: true,
              }),
            );
            const ref = op.responses[200].content[
              'application/json'
            ].schema.$ref
              .split('/')
              .pop();
            expect(Object.keys(body).sort()).toEqual(
              (spec.components.schemas[ref].required as string[])
                .slice()
                .sort(),
            );
          }
        } finally {
          config.set('AGENT_ENROLLMENT_ENABLED', true);
        }
      },
    );
    it('applies credential expiration to the real token and survives enrollment token revocation', async () => {
      const { activated, db, proof } = get(),
        x = await activated();
      await db.query(
        'UPDATE device_enrollment_tokens SET revoked_at=now(),revoked_by=created_by WHERE tenant_id=$1',
        [x.tenantId],
      );
      await db.query(
        "UPDATE device_credentials SET expires_at=clock_timestamp()+interval '2 minutes' WHERE id=$1",
        [x.reference.credentialId],
      );
      const issued = await verify(proof(await start(x))).expect(200);
      expect(issued.body.expiresIn).toBeGreaterThan(0);
      expect(issued.body.expiresIn).toBeLessThanOrEqual(120);
      expect(issued.headers['set-cookie']).toBeUndefined();
      await me(issued.body.accessToken).expect(200);
    });
    it('separates all three authentication domains and rejects unsolicited context', async () => {
      const { app, activated, human } = get(),
        x = await activated(),
        jwt = await login(x);
      const signer = app.get(DeviceTokens);
      const identity = {
        ...x.reference,
        deviceId: x.deviceId,
        tenantId: x.tenantId,
        enrollmentId: x.enrollmentId,
      };
      for (const key of Object.keys(identity)) {
        await me(
          signer.issue({ ...identity, [key]: randomUUID() }, new Date(), null)
            .accessToken,
        ).expect(401);
      }
      await me().expect(401);
      await request(app.getHttpServer())
        .get(path + 'me')
        .set('Authorization', 'Bearer ' + jwt)
        .expect(404);
      await request(app.getHttpServer())
        .post(path + 'challenge')
        .send(x.reference)
        .expect(404);
      await me()
        .set('Cookie', 'refreshToken=' + human)
        .expect(401);
      await me(jwt).query({ tenantId: x.tenantId }).expect(400);
      for (const bearer of [human, x.session, jwt]) {
        if (bearer !== jwt) await me(bearer).expect(401);
        await post('challenge', x.reference)
          .set('Authorization', 'Bearer ' + bearer)
          .expect(401);
      }
      for (const url of [
        '/api/tenants',
        '/api/agent/enrollments/' + x.id + '/status',
      ]) {
        await request(app.getHttpServer())
          .get(url)
          .set('X-API-Version', '1')
          .set('Authorization', 'Bearer ' + jwt)
          .expect(401);
      }
      await me(jwt).set('X-Tenant-ID', x.tenantId).expect(400);
      await post('challenge', { ...x.reference, tenantId: x.tenantId }).expect(
        400,
      );
      await post('challenge', {
        ...x.reference,
        installationId: randomUUID(),
      }).expect(401);
      await post('challenge', { data: 'a'.repeat(2049) }).expect(413);
      const config = app.get(ConfigService);
      config.set('AGENT_AUTH_ENABLED', false);
      try {
        await me(jwt).expect(404);
        await post('challenge', x.reference).expect(404);
        await verify({}).expect(404);
      } finally {
        config.set('AGENT_AUTH_ENABLED', true);
      }
    });
    it('rejects wrong nonce, purpose, encoding and proof without burning valid challenges', async () => {
      const { activated, proof, peer } = get(),
        x = await activated(),
        c = await start(x),
        other = await start(x, peer);
      const valid = proof(c);
      await verify({ ...valid, signature: '!'.repeat(94) }).expect(400);
      for (const bad of [
        { ...valid, challenge: randomBytes(32).toString('base64url') },
        { ...valid, challengeId: other.challengeId },
        proof({ ...c, signingPayload: other.signingPayload }),
        proof({
          ...c,
          signingPayload: Buffer.from(
            Buffer.from(c.signingPayload, 'base64url')
              .toString()
              .replace('DEVICE_ACCESS', 'ENROLLMENT'),
          ).toString('base64url'),
        }),
      ]) {
        const res = await verify(bad)
          .expect(401)
          .expect('Content-Type', /problem\+json/);
        expect(JSON.stringify(res.body).includes(c.challenge)).toBe(false);
      }
      await verify(valid).expect(200);
      await verify(proof(other)).expect(200);
    });
    it('allows one winner across pools and bounds live challenges per credential', async () => {
      const { activated, proof, peer } = get(),
        x = await activated(),
        body = proof(await start(x));
      expect(
        (await Promise.all([verify(body), verify(body, peer)]))
          .map((r) => r.status)
          .sort((a, b) => a - b),
      ).toEqual([200, 401]);
      await verify(body).expect(401);
      const results = await Promise.all(
        Array.from({ length: 6 }, (_, i) =>
          post('challenge', x.reference, i % 2 ? peer : get().app),
        ),
      );
      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        200, 200, 200, 200, 200, 429,
      ]);
    });
    it('isolates keys, identities and concurrent verification on two devices', async () => {
      const { activated, another, proof, peer } = get(),
        x = await activated(),
        c = await start(x),
        one = proof(c),
        y = await another(),
        two = proof(await start(y, peer));
      await verify(proof(c)).expect(401);
      await post('challenge', {
        ...x.reference,
        credentialId: y.reference.credentialId,
      }).expect(401);
      const [a, b] = await Promise.all([
        verify(one).expect(200),
        verify(two, peer).expect(200),
      ]);
      expect((await me(a.body.accessToken).expect(200)).body.deviceId).toBe(
        x.deviceId,
      );
      expect((await me(b.body.accessToken).expect(200)).body.deviceId).toBe(
        y.deviceId,
      );
    });
    const suspended = "UPDATE devices SET status='SUSPENDED' WHERE id=$1";
    const revoked =
      "UPDATE device_credentials SET status='REVOKED',revoked_at=clock_timestamp(),revocation_reason='COMPROMISED' WHERE id=$1";
    const ended =
      "UPDATE device_enrollments SET status='REVOKED',revoked_at=clock_timestamp(),revocation_reason='ADMINISTRATIVE' WHERE id=$1";
    it.each([
      suspended,
      revoked,
      ended,
      'UPDATE devices SET deleted_at=now() WHERE id=$1',
      "UPDATE devices SET status='PENDING_ENROLLMENT' WHERE id=$1",
      "UPDATE devices SET status='DECOMMISSIONING' WHERE id=$1",
      "UPDATE devices SET status='DECOMMISSIONED',decommissioned_at=now(),decommission_reason='RETIRED' WHERE id=$1",
      "UPDATE tenants SET status='SUSPENDED' WHERE id=$1",
      'UPDATE tenants SET deleted_at=now() WHERE id=$1',
      "UPDATE device_credentials SET issued_at=now()-interval '2 hours',expires_at=now()-interval '1 hour' WHERE id=$1",
    ])('rechecks on issue, proof and bearer use after %s', async (sql) => {
      const { activated, db, proof, blocked } = get(),
        x = await activated(),
        jwt = await login(x),
        c = await start(x);
      const ids = [
        sql.includes('tenants')
          ? x.tenantId
          : sql.includes('device_credentials')
            ? x.reference.credentialId
            : sql === ended
              ? x.enrollmentId
              : x.deviceId,
      ];
      if ([suspended, revoked, ended].includes(sql)) {
        expect((await blocked(() => verify(proof(c)), sql, ids)).status).toBe(
          401,
        );
      } else {
        await db.query(sql, ids);
      }
      await verify(proof(c)).expect(401);
      await me(jwt).expect(401);
      await post('challenge', x.reference).expect(401);
      if (sql === suspended) {
        await db.query("UPDATE devices SET status='ACTIVE' WHERE id=$1", ids);
        await me(jwt).expect(200);
      }
    });
    it('observes database expiry after a lock wait', async () => {
      const { activated, proof, blocked } = get(),
        c = await start(await activated());
      const [[row]] = await get().db.query(
        "UPDATE device_auth_challenges SET created_at=clock_timestamp()-interval '1 second', expires_at=clock_timestamp()+interval '500 milliseconds' WHERE id=$1 RETURNING expires_at",
        [c.challengeId],
      );
      const lines = Buffer.from(c.signingPayload, 'base64url')
        .toString()
        .split('\n');
      lines[lines.length - 1] = row.expires_at.toISOString();
      const signed = proof({
        ...c,
        signingPayload: Buffer.from(lines.join('\n')).toString('base64url'),
      });
      const res = await blocked(
        () => verify(signed),
        'SELECT id FROM device_auth_challenges WHERE id=$1 FOR UPDATE',
        [c.challengeId],
        true,
      );
      expect(res.status).toBe(401);
    });
    it('maps unavailable infrastructure without disclosing connection details', async () => {
      const { activated, db } = get(),
        x = await activated(),
        jwt = await login(x);
      const query = vi
        .spyOn(db.manager, 'query')
        .mockRejectedValueOnce(
          Object.assign(new Error('private host'), { code: 'ECONNREFUSED' }),
        );
      try {
        const r = await me(jwt).expect(503);
        expect(JSON.stringify(r.body)).not.toContain('private host');
        expect(query).toHaveBeenCalledTimes(1);
      } finally {
        query.mockRestore();
      }
    });
    it('rolls back insert, consumption and signing failures and permits retry', async () => {
      const { activated, proof, app, db } = get(),
        x = await activated();
      const constraint = async (check: string) =>
        db.query(
          'ALTER TABLE device_auth_challenges ADD CONSTRAINT test_failure CHECK (' +
            check +
            ') NOT VALID',
        );
      const drop = () =>
        db.query(
          'ALTER TABLE device_auth_challenges DROP CONSTRAINT test_failure',
        );
      await constraint('false');
      try {
        await post('challenge', x.reference).expect(500);
      } finally {
        await drop();
      }
      const c = await start(x),
        valid = proof(c);
      await constraint('consumed_at IS NULL');
      try {
        await verify(valid).expect(500);
      } finally {
        await drop();
      }
      const signer = vi
        .spyOn(app.get(DeviceTokens), 'issue')
        .mockImplementationOnce(() => {
          throw Error('test signing failure');
        });
      try {
        const r = await verify(valid).expect(500);
        expect(JSON.stringify(r.body)).not.toContain('test signing failure');
        expect(signer).toHaveBeenCalledTimes(1);
      } finally {
        signer.mockRestore();
      }
      await verify(valid).expect(200);
    });
    it('bounds cleanup, skips locked rows and preserves live and newly consumed challenges', async () => {
      const { activated, proof, source, db } = get(),
        x = await activated(),
        old = await start(x),
        live = await start(x);
      await cleanup(db.manager, 1000, true);
      await db.query(
        "UPDATE device_auth_challenges SET created_at=now()-interval '2 minutes',expires_at=now()-interval '1 minute' WHERE id=$1",
        [old.challengeId],
      );
      await verify(proof(old)).expect(401);
      await source.transaction(async (m) => {
        await m.query(
          'SELECT id FROM device_auth_challenges WHERE id=$1 FOR UPDATE',
          [old.challengeId],
        );
        expect(await cleanup(db.manager, 1)).toBe(1);
        expect(await cleanup(db.manager, 1, true)).toBe(0);
      });
      const [count] = await Promise.all([
        cleanup(db.manager, 1, true),
        verify(proof(live)).expect(200),
      ]);
      expect(count).toBe(1);
      expect(await cleanup(db.manager, 1)).toBe(0);
      await db.query(
        "UPDATE device_auth_challenges SET created_at=created_at-interval '6 minutes',consumed_at=consumed_at-interval '6 minutes',expires_at=expires_at-interval '6 minutes' WHERE id=$1",
        [live.challengeId],
      );
      expect(await cleanup(db.manager, 1, true)).toBe(1);
    });
    it('counts malformed submissions independently of forwarded addresses', async () => {
      const time = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
      try {
        for (let i = 0; i < 30; i++)
          await post('challenge', {})
            .set('X-Forwarded-For', '192.0.2.' + i)
            .expect(400);
        await post('challenge', {}).expect(429).expect('Retry-After', /\d+/);
      } finally {
        time.mockRestore();
      }
    });
  });
}
