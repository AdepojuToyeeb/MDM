import { validateSync } from 'class-validator';
import { connectivity } from '../devices/connectivity.js';
import { HeartbeatDto } from './heartbeat.dto.js';
import { DataSource } from 'typeorm';
import { DeviceAuthService } from '../device-auth/device-auth.service.js';
import { DeviceTokens } from '../device-auth/device-token.service.js';
import { ConfigService } from '@nestjs/config';
import { HeartbeatService, HeartbeatLimit } from './heartbeat.service.js';

const now = new Date('2027-01-01T12:00:00Z');
it.each([
  [0, 'RECENT'],
  [1199999, 'RECENT'],
  [1200000, 'RECENT'],
  [1200001, 'DELAYED'],
  [3599999, 'DELAYED'],
  [3600000, 'DELAYED'],
  [3600001, 'OFFLINE'],
  [-1, 'OFFLINE'],
  [NaN, 'OFFLINE'],
] as const)('classifies age %s', (age, expected) =>
  expect(connectivity(new Date(+now - age), now)).toBe(expected),
);
it('does not infer a first heartbeat', () =>
  expect(connectivity(null, now)).toBe('NEVER_SEEN'));
const invalid = (v: object) =>
  validateSync(Object.assign(new HeartbeatDto(), v), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
it.each([
  {},
  { batteryLevel: 0, charging: false },
  { batteryLevel: 100, networkType: 'UNKNOWN' },
  { batteryLevel: null, networkType: null, agentVersion: null, charging: null },
])('accepts %j', (v) => expect(invalid(v)).toEqual([]));
it.each([
  { batteryLevel: -1 },
  { batteryLevel: 101 },
  { batteryLevel: 0.1 },
  { batteryLevel: '1' },
  { charging: 'true' },
  { charging: 1 },
  { networkType: 'LTE' },
  { agentVersion: '  ' },
  { agentVersion: 'x'.repeat(65) },
  { agentVersion: 'a\nb' },
  { deviceId: 'x' },
])('rejects %j', (v) => expect(invalid(v)).toHaveLength(1));
it('bounds bursts per identity and resets the minute', () => {
  const limit = new HeartbeatLimit();
  for (let n = 0; n < 12; n++) limit.take('a', 0);
  expect(() => limit.take('a', 59999)).toThrow();
  limit.take('b', 59999);
  limit.take('a', 60000);
});

it('uses the verified identity and transaction manager, preserves zero and propagates failed writes', async () => {
  const db = new DataSource({ type: 'postgres' });
  const auth = new DeviceAuthService(
    db,
    new DeviceTokens(
      new ConfigService({
        DEVICE_JWT_AUDIENCE: 'device',
        DEVICE_JWT_ISSUER: 'issuer',
        AGENT_AUTH_ENABLED: false,
      }),
    ),
  );
  const identity = {
    deviceId: 'device',
    tenantId: 'tenant',
    installationId: 'install',
    credentialId: 'credential',
    enrollmentId: 'enrollment',
  };
  const current = vi.spyOn(auth, 'current').mockResolvedValue(identity);
  const manager = db.createEntityManager();
  vi.spyOn(db, 'transaction').mockImplementation(async (...args: unknown[]) => {
    const run = args.at(-1);
    if (typeof run !== 'function') throw Error();
    return run(manager);
  });
  const query = vi
    .spyOn(manager, 'query')
    .mockResolvedValueOnce([{ receivedAt: now }])
    .mockRejectedValueOnce(Error('write failed'))
    .mockResolvedValueOnce([]);
  const service = new HeartbeatService(db, auth);
  expect(
    await service.accept(identity, { batteryLevel: 0, charging: false }),
  ).toEqual({ receivedAt: now });
  expect(current).toHaveBeenCalledWith(identity, manager);
  expect(query).toHaveBeenCalledWith(expect.any(String), [
    'device',
    'tenant',
    0,
    false,
    null,
    null,
  ]);
  await expect(service.accept(identity, {})).rejects.toThrow('write failed');
  await expect(service.accept(identity, {})).rejects.toMatchObject({
    status: 503,
  });
});
