import { DeviceTokens } from '../src/modules/device-auth/device-token.service.js';
import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import type { Context } from './device-auth.cases.js';
export function inventoryCases(
  get: () => Context,
  login: (x: Awaited<ReturnType<Context['activated']>>) => Promise<string>,
) {
  describe('inventory', () => {
    const path = '/api/agent/inventory/';
    const report = (
      revision = 1,
      data: object = {
        manufacturer: ' Acme ',
        nfcSupported: false,
        totalStorageBytes: 2 ** 40,
        availableStorageBytes: 2 ** 38,
      },
    ) => ({
      revision,
      schemaVersion: 1,
      observedAt: '2027-01-02T12:00:00Z',
      data,
      collectionStatus: 'PARTIAL',
      limitations: ['API_UNAVAILABLE'],
    });
    const put = (
      token: string,
      body: object = report(),
      section = 'hardware',
      server = get().app,
    ) =>
      request(server.getHttpServer())
        .put(path + section)
        .set('Authorization', 'Bearer ' + token)
        .set('X-API-Version', '1')
        .send(body);
    const read = (tenant: string, id: string, query: object = {}) =>
      request(get().app.getHttpServer())
        .get('/api/devices' + (id ? '/' + id + '/inventory' : ''))
        .set('Authorization', 'Bearer ' + get().human)
        .set('X-API-Version', '1')
        .set('X-Tenant-ID', tenant)
        .query(query);
    const rows = (device: string) =>
      get().db.query('SELECT * FROM device_inventory WHERE device_id=$1', [
        device,
      ]);
    const states = (device: string) =>
      get().db.query(
        'SELECT * FROM device_inventory_sync_states WHERE device_id=$1 ORDER BY section',
        [device],
      );
    it('upgrades populated data, preserves registry and enforces freshness, identity and contract', async () => {
      const { activated, app, source, snapshot } = get(),
        x = await activated(),
        jwt = await login(x);
      await request(app.getHttpServer())
        .post('/api/agent/heartbeat')
        .set('Authorization', 'Bearer ' + jwt)
        .set('X-API-Version', '1')
        .send({ charging: true })
        .expect(200);
      const before = await snapshot();
      const runtime = () =>
        source.query('SELECT * FROM device_runtime_states WHERE device_id=$1', [
          x.deviceId,
        ]);
      const old = await runtime();
      await source.undoLastMigration();
      expect(await source.runMigrations()).toHaveLength(1);
      expect(
        (await source.driver.createSchemaBuilder().log()).upQueries,
      ).toEqual([]);
      const detail = () => read(x.tenantId, x.deviceId).expect(200);
      expect((await detail()).body.hardware.collectionStatus).toBe(
        'NEVER_REPORTED',
      );
      const first = await put(jwt).expect(200);
      expect((await put(jwt).expect(200)).body).toEqual({
        ...first.body,
        result: 'ALREADY_ACCEPTED',
      });
      const sync = await request(app.getHttpServer())
        .get(path + 'sync-state')
        .set('Authorization', 'Bearer ' + jwt)
        .set('X-API-Version', '1')
        .expect(200);
      expect(sync.body.sections).toHaveLength(1);
      const spec = (await request(app.getHttpServer()).get('/swagger/json'))
        .body;
      for (const [endpoint, verb, body] of [
        [path + 'hardware', 'put', first.body],
        [path + 'sync-state', 'get', sync.body],
        ['/api/devices/{id}/inventory', 'get', (await detail()).body],
      ] as const) {
        const op = spec.paths[endpoint][verb];
        const name = op.responses[200].content['application/json'].schema.$ref
          .split('/')
          .pop();
        expect(spec.components.schemas[name].required.sort()).toEqual(
          Object.keys(body).sort(),
        );
      }
      const list = () =>
        read(x.tenantId, '', {
          nfcSupported: false,
          reportedManufacturer: 'acme',
          minAvailableStorageBytes: 2 ** 37,
          status: 'ACTIVE',
          connectivityStatus: 'RECENT',
        }).expect(200);
      expect((await list()).body.total).toBe(1);
      await read(x.tenantId, '', {
        minSdkVersion: 35,
        maxSdkVersion: 33,
      }).expect(400);
      await read(x.tenantId, randomUUID()).expect(404);
      await put(jwt, report(2, { model: 'Model' })).expect(200);
      expect((await list()).body.total).toBe(0);
      expect((await detail()).body.hardware).toMatchObject({
        data: {
          manufacturer: 'Acme',
          model: 'Model',
          nfcSupported: false,
          availableStorageBytes: 2 ** 38,
        },
        observedFields: ['model'],
      });
      for (const [revision, status, code] of [
        [3, 'FAILED', 'COLLECTION_ERROR'],
        [4, 'UNAVAILABLE', 'API_UNAVAILABLE'],
      ] as const) {
        await put(jwt, {
          ...report(revision, {}),
          collectionStatus: status,
          limitations: [code],
        }).expect(200);
        expect((await detail()).body.hardware).toMatchObject({
          data: { model: 'Model' },
          collectionStatus: status,
          observedFields: [],
        });
      }
      expect((await put(jwt).expect(409)).body.code).toBe('STALE_REVISION');
      expect((await put(jwt, report(4)).expect(409)).body.code).toBe(
        'REVISION_CONFLICT',
      );
      expect(await runtime()).toEqual(old);
      expect((await snapshot()) === before).toBe(true);
      await expect(
        source.query(
          'UPDATE device_inventory SET tenant_id=$1 WHERE device_id=$2',
          [randomUUID(), x.deviceId],
        ),
      ).rejects.toMatchObject({ code: '23503' });
    });
    it('keeps admin responses and section schemas aligned across successful and failed attempts', async () => {
      const { app, activated } = get(),
        x = await activated(),
        jwt = await login(x);
      const security = {
        deviceOwner: true,
        profileOwner: false,
        deviceAdminActive: true,
        deviceSecure: false,
        encryptionStatus: 'ACTIVE',
        cameraDisabled: true,
        screenCaptureDisabled: false,
        usbFileTransferRestricted: true,
        lockTaskMode: 'LOCKED',
        signingKeySecurityLevel: 'UNKNOWN',
      };
      const body = {
        ...report(1, security),
        collectionStatus: 'COMPLETE',
        limitations: [],
      };
      const receipt = await put(jwt, body, 'security').expect(200);
      const spec = (await request(app.getHttpServer()).get('/swagger/json'))
        .body;
      const prefix = '/api/devices/{id}/inventory/';
      for (const route of ['hardware', 'os', 'security']) {
        const detail = await request(app.getHttpServer())
          .get('/api/devices/' + x.deviceId + '/inventory/' + route)
          .set('X-API-Version', '1')
          .set('X-Tenant-ID', x.tenantId)
          .set('Authorization', 'Bearer ' + get().human)
          .expect(200);
        const definition = spec.paths[
          prefix + route
        ].get.responses[200].content['application/json'].schema.$ref
          .split('/')
          .pop();
        expect(Object.keys(detail.body).sort()).toEqual(
          spec.components.schemas[definition].required.sort(),
        );
        expect(spec.paths[path + route].put.security).toEqual([{ device: [] }]);
        if (route === 'security')
          expect(detail.body).toMatchObject({
            data: security,
            lastCompleteCollectionAt: receipt.body.receivedAt,
          });
      }
      expect(
        (
          await read(x.tenantId, '', {
            deviceOwner: true,
            deviceSecure: false,
          }).expect(200)
        ).body.total,
      ).toBe(1);
      expect(
        (await put(jwt, { ...body, schemaVersion: 2 }, 'security').expect(400))
          .body.code,
      ).toBe('UNSUPPORTED_INVENTORY_SCHEMA');
      await put(
        jwt,
        {
          ...report(2, {}),
          collectionStatus: 'FAILED',
          limitations: ['COLLECTION_ERROR'],
        },
        'security',
      ).expect(200);
      expect(
        (await read(x.tenantId, x.deviceId).expect(200)).body.security,
      ).toMatchObject({
        data: security,
        lastCompleteCollectionAt: receipt.body.receivedAt,
        observedFields: [],
      });
    });
    it('bounds repeated inventory writes independently from heartbeat traffic', async () => {
      const { app, activated } = get(),
        x = await activated(),
        jwt = await login(x);
      const time = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
      try {
        for (let n = 0; n < 12; n++) await put(jwt).expect(200);
        await put(jwt)
          .expect(429)
          .expect('Retry-After', /^[0-9]+$/);
        await request(app.getHttpServer())
          .post('/api/agent/heartbeat')
          .set('Authorization', 'Bearer ' + jwt)
          .set('X-API-Version', '1')
          .send({})
          .expect(200);
      } finally {
        time.mockRestore();
      }
    });
    it('rejects unrelated credentials, identifiers, null and unbounded inputs', async () => {
      const x = await get().activated(),
        jwt = await login(x);
      const issuer = get().app.get(DeviceTokens);
      const identity = {
        ...x.reference,
        tenantId: x.tenantId,
        deviceId: x.deviceId,
        enrollmentId: x.enrollmentId,
      };
      await put(
        issuer.issue(
          { ...identity, installationId: randomUUID() },
          new Date(),
          null,
        ).accessToken,
      ).expect(401);
      await put(
        issuer.issue(identity, new Date(Date.now() - 3600000), null)
          .accessToken,
      ).expect(401);
      for (const token of [x.session, get().human])
        await put(token).expect(401);
      for (const extra of [
        { tenantId: x.tenantId },
        { deviceId: x.deviceId },
        { data: { serialNumber: 'x' } },
        { data: { model: null } },
        { data: { nfcSupported: 'false' } },
        { data: { sdkVersion: 35 } },
        { data: { supportedAbis: [] } },
        { schemaVersion: 2 },
      ])
        await put(jwt, { ...report(), ...extra }).expect(400);
      await put(jwt, { junk: 'x'.repeat(9000) }).expect(413);
      await put(jwt).set('X-Tenant-ID', x.tenantId).expect(400);
      expect(await rows(x.deviceId)).toEqual([]);
    });
    it('serializes section inserts, retries, conflicts, heartbeat and independent devices across servers', async () => {
      const { activated, another, peer, app } = get(),
        x = await activated(),
        jwt = await login(x),
        y = await another(),
        other = await login(y);
      const results = await Promise.all([
        put(jwt),
        put(jwt, report(), 'hardware', peer),
        put(jwt, report(1, { sdkVersion: 35 }), 'os', peer),
        put(jwt, report(1, { deviceSecure: false }), 'security'),
        put(other),
        request(app.getHttpServer())
          .post('/api/agent/heartbeat')
          .set('Authorization', 'Bearer ' + jwt)
          .set('X-API-Version', '1')
          .send({}),
      ]);
      expect(results.map((r) => r.status)).toEqual(Array(6).fill(200));
      expect(
        results
          .slice(0, 2)
          .map((r) => String(r.body.result))
          .sort(),
      ).toEqual(['ACCEPTED', 'ALREADY_ACCEPTED']);
      const race = await Promise.all([
        put(jwt, report(2, { model: 'A' })),
        put(jwt, report(2, { model: 'B' }), 'hardware', peer),
      ]);
      expect(race.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        200, 409,
      ]);
      await Promise.all([
        put(jwt, report(3)),
        put(jwt, report(4), 'hardware', peer).expect(200),
      ]);
      expect(await rows(x.deviceId)).toMatchObject([
        { sdk_version: 35, device_secure: false, nfc_supported: false },
      ]);
      expect(await states(x.deviceId)).toHaveLength(3);
      expect((await states(x.deviceId))[0].accepted_revision).toBe(4);
      expect(await states(y.deviceId)).toHaveLength(1);
      const pages = await Promise.all(
        [1, 2].map((page) =>
          read(x.tenantId, '', { nfcSupported: false, page, limit: 1 }).expect(
            200,
          ),
        ),
      );
      expect(pages.map((p) => p.body.total)).toEqual([2, 2]);
      expect(pages[0].body.data[0].id).not.toBe(pages[1].body.data[0].id);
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
      expect((await blocked(() => put(jwt), sql, [id])).status).toBe(401);
      expect(await rows(x.deviceId)).toHaveLength(0);
    });

    it.each(['device_inventory', 'device_inventory_sync_states'])(
      'witnesses and rolls back insert and update failures on %s',
      async (table) => {
        const { activated, db } = get(),
          x = await activated(),
          jwt = await login(x);
        for (const revision of [1, 2]) {
          const before = await rows(x.deviceId),
            sync = await states(x.deviceId);
          await db.query(
            'ALTER TABLE ' +
              table +
              ' ADD CONSTRAINT inv_failure CHECK(false) NOT VALID',
          );
          const spy = vi.spyOn(db.logger, 'logQueryError');
          try {
            await put(jwt, report(revision)).expect(500);
            expect(
              spy.mock.calls.some(([err]) =>
                String(err).includes('inv_failure'),
              ),
            ).toBe(true);
          } finally {
            spy.mockRestore();
            await db.query(
              'ALTER TABLE ' + table + ' DROP CONSTRAINT inv_failure',
            );
          }
          expect(await rows(x.deviceId)).toEqual(before);
          expect(await states(x.deviceId)).toEqual(sync);
          await put(jwt, report(revision)).expect(200);
        }
      },
    );
  });
}
