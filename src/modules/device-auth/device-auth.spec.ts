import { execFileSync, spawnSync } from 'node:child_process';
import {
  randomBytes,
  randomUUID,
  sign,
  generateKeyPairSync,
} from 'node:crypto';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { it, expect } from 'vitest';
import { Public } from '../../common/decorators/route.decorator.js';
import { getLoggerConfig } from '../../config/logger.config.js';
import { envValidationSchema } from '../../config/env.validation.js';
import { digest, verifyProof } from '../agent-enrollment/protocol.js';
import { payload } from './device-auth.service.js';
import {
  DeviceAuthenticated,
  DeviceController,
  deviceMode,
} from './device.guard.js';
import { DeviceTokens, denied } from './device-token.service.js';
import { batchSize } from './cleanup.js';

const secret = randomBytes(32);
const config = {
  AGENT_AUTH_ENABLED: true,
  DEVICE_JWT_SECRET: secret.toString('hex'),
  DEVICE_JWT_ISSUER: 'mdm-device-auth',
  DEVICE_JWT_AUDIENCE: 'mdm-device',
};
const tokens = new DeviceTokens(new ConfigService(config));
const [id, tenantId, deviceId, enrollmentId, credentialId, installationId] = [
  'abcdef00-0000-4000-8000-000000000000',
  'abcdef00-0000-4000-8000-000000000001',
  'abcdef00-0000-4000-8000-000000000002',
  'abcdef00-0000-4000-8000-000000000003',
  'abcdef00-0000-4000-8000-000000000004',
  'abcdef00-0000-4000-8000-000000000005',
];
const identity = {
  tenantId,
  deviceId,
  enrollmentId,
  credentialId,
  installationId,
};
const canonical = Buffer.from(
  'MDM-DEVICE-AUTH-V1\nDEVICE_ACCESS\nmdm-device\nabcdef00-0000-4000-8000-000000000000\nabcdef00-0000-4000-8000-000000000001\nabcdef00-0000-4000-8000-000000000002\nabcdef00-0000-4000-8000-000000000003\nabcdef00-0000-4000-8000-000000000004\nabcdef00-0000-4000-8000-000000000005\nAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\n2030-01-01T00:00:00.123Z',
);
const bytes = payload(
  'mdm-device',
  {
    ...identity,
    id: id.toUpperCase(),
    expiresAt: new Date('2030-01-01T00:00:00.123Z'),
  },
  'A'.repeat(43),
);
function check(key: string, sig: string) {
  const fingerprint = digest(Buffer.from(key, 'base64url'));
  verifyProof(key, fingerprint, bytes, sig);
  expect(() =>
    verifyProof(
      key,
      fingerprint,
      Buffer.concat([bytes, Buffer.from('\n')]),
      sig,
    ),
  ).toThrow();
}
it('matches fixed canonical bytes and a synthetic P-256 SPKI and DER proof', () => {
  expect(bytes.equals(canonical)).toBe(true);
  check(
    'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEKTix_9D_f1R6VA4_pAGZRa4ULXjFPLAqEtvyv-BtTfIXdSVVFhsa_Bx2d3qZjBDxVCBMr-I0_L7Vxv74A5HjHw',
    'MEYCIQCkx4IJHqQCCEtbGslawgn_MVis8SR1MLMzh5fPTuWbOwIhAIanFv74263k4V05ZLpUID6b2saOurb3lYlBFPbir5tw',
  );
  const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  check(
    pair.publicKey
      .export({ format: 'der', type: 'spki' })
      .toString('base64url'),
    sign('sha256', bytes, pair.privateKey).toString('base64url'),
  );
});
it.skipIf(spawnSync('java', ['-version']).status !== 0)(
  'verifies a Java SHA256withECDSA operational proof',
  () => {
    const [key, sig] = execFileSync(
      'java',
      ['test/fixtures/EnrollmentProof.java', bytes.toString('base64url')],
      { encoding: 'utf8' },
    )
      .trim()
      .split(/\s+/);
    check(key, sig);
  },
);
it('accepts independent authentication without enrollment and rejects key and profile collisions', () => {
  const base = {
    DB_HOST: 'local',
    DB_PORT: 5432,
    DB_USERNAME: 'test',
    DB_PASSWORD: 'test',
    DB_DATABASE: 'unit_test',
    APP_WEB_URL: 'http://localhost',
    AWS_REGION: 'local',
    EMAIL_FROM: 'test@example.com',
    JWT_SECRET: randomBytes(32).toString('hex'),
    JWT_ISSUER: 'human',
    JWT_AUDIENCE: 'admin',
  };
  expect(envValidationSchema.validate(base).value.AGENT_AUTH_ENABLED).toBe(
    false,
  );
  expect(
    envValidationSchema.validate({ ...base, ...config }).error,
  ).toBeUndefined();
  for (const override of [
    { DEVICE_JWT_SECRET: '' },
    { DEVICE_JWT_SECRET: 'g'.repeat(64) },
    { DEVICE_JWT_SECRET: base.JWT_SECRET.toUpperCase() },
    { ENROLLMENT_JWT_SECRET: config.DEVICE_JWT_SECRET },
    { OWNERSHIP_DIGEST_KEYS: '1:' + config.DEVICE_JWT_SECRET },
    { DEVICE_JWT_AUDIENCE: 'admin' },
    { DEVICE_JWT_AUDIENCE: 'mdm-enrollment' },
    { DEVICE_JWT_ISSUER: 'mdm-agent-enrollment' },
    { DEVICE_JWT_AUDIENCE: 'a\nb' },
  ]) {
    const error = envValidationSchema.validate({
      ...base,
      ...config,
      ...override,
    }).error;
    expect(error).toBeDefined();
    expect(error?.message).not.toContain(config.DEVICE_JWT_SECRET);
  }
});
it('denies missing or conflicting operational metadata', () => {
  @DeviceController()
  class Routes {
    @DeviceAuthenticated() valid() {}
    missing() {}
    @Public() @DeviceAuthenticated() conflict() {}
  }
  const mode = (key: keyof Routes) =>
    deviceMode(
      {
        getClass: () => Routes,
        getHandler: () => Routes.prototype[key],
      } as unknown as ExecutionContext,
      new Reflector(),
    );
  expect(mode('valid')).toBe('authenticated');
  expect(() => mode('missing')).toThrow();
  expect(() => mode('conflict')).toThrow();
  Public()(Routes);
  expect(() => mode('valid')).toThrow();
});
it('caps access by credential expiry and returns only the bound identity', () => {
  const now = new Date();
  const response = tokens.issue(identity, now, new Date(now.getTime() + 45000));
  expect(response.expiresIn).toBe(45);
  expect(tokens.authenticate('Bearer ' + response.accessToken)).toEqual(
    identity,
  );
  expect(() => tokens.issue(identity, now, now)).toThrow();
  expect(tokens.issue(identity, now, null).expiresIn).toBe(900);
});
it('checks the protected profile, claims, time bounds and generic denial', () => {
  const jwt = new JwtService({ secret });
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    sub: deviceId,
    tenantId,
    enrollmentId,
    credentialId,
    installationId,
    iss: config.DEVICE_JWT_ISSUER,
    aud: config.DEVICE_JWT_AUDIENCE,
    jti: randomUUID(),
    iat: now,
    exp: now + 100,
    purpose: 'DEVICE_ACCESS',
  };
  function read(
    changes: object,
    typ = 'device+jwt',
    alg: 'HS256' | 'HS384' = 'HS256',
  ) {
    const value = JSON.parse(JSON.stringify({ ...claims, ...changes }));
    return tokens.authenticate(
      'Bearer ' +
        jwt.sign(value, {
          noTimestamp: !value.iat,
          algorithm: alg,
          header: { alg, typ },
        }),
    );
  }
  expect(read({})).toEqual(identity);
  for (const changes of [
    ...Object.keys(claims).map((k) => ({ [k]: undefined })),
    { purpose: 'ENROLLMENT' },
    { aud: 'other' },
    { iss: 'other' },
    { exp: now + 901 },
    { exp: now - 1 },
    { iat: now + 60 },
    { tenantId: 'bad' },
    { sub: 42 },
    { jti: [] },
  ]) {
    expect(() => read(changes)).toThrow('Device authentication failed');
  }
  expect(() => read({}, 'JWT')).toThrow();
  expect(() => read({}, 'device+jwt', 'HS384')).toThrow();
  expect(denied).toThrow('Device authentication failed');
});
it('bounds cleanup arguments', () => {
  expect(batchSize('1000')).toBe(1000);
  for (const value of ['0', '-1', '1001', '1e2', '1.2', ''])
    expect(() => batchSize(value)).toThrow();
});

it.each([false, true])(
  'logs only bounded device actions and transport metadata (production %s)',
  (production) => {
    const http = getLoggerConfig(production).pinoHttp;
    if (
      !http ||
      Array.isArray(http) ||
      !('serializers' in http) ||
      !http.serializers
    )
      throw Error('Missing HTTP serializers');
    const marker = randomUUID(),
      id = randomUUID();
    const headers = { authorization: marker };
    const body = {
      challenge: marker,
      signature: marker,
      signingPayload: marker,
      accessToken: marker,
      publicKey: marker,
    };
    for (const action of ['challenge', 'verify', 'me']) {
      expect(
        http.serializers.req({
          method: 'POST',
          id,
          headers,
          body,
          url: '/api/agent/auth/' + action + '?value=' + marker,
        }),
      ).toEqual({ method: 'POST', id, deviceAuth: action });
    }
    expect(
      http.serializers.req({
        method: 'GET',
        id,
        url: '/api/agent/auth/' + marker,
      }),
    ).toEqual({ method: 'GET', id });
    expect(http.serializers.res({ statusCode: 200, body, headers })).toEqual({
      statusCode: 200,
    });
  },
);
