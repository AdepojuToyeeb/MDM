import { execFileSync, spawnSync } from 'node:child_process';
import {
  randomBytes,
  randomUUID,
  generateKeyPairSync,
  sign,
} from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { EnrollmentChallengePurpose as Purpose } from '../../constants/index.js';
import { getLoggerConfig } from '../../config/logger.config.js';
import { envValidationSchema } from '../../config/env.validation.js';
import { EnrollmentSessionService } from './enrollment-session.service.js';
import {
  binary,
  digest,
  fingerprint,
  parseKey,
  signingBytes,
  verifyProof,
} from './protocol.js';

const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const spki = (key: typeof pair.publicKey) =>
  key.export({ format: 'der', type: 'spki' }).toString('base64url');
const encoded = spki(pair.publicKey);
const id = (n: number) => '00000000-0000-4000-8000-00000000000' + n;
const row = {
  id: id(1),
  installationId: id(3),
  publicKeyFingerprint: 'a'.repeat(64),
};
const challenge = { id: id(2), purpose: Purpose.INITIAL_VERIFICATION };
const audience = 'mdm-enrollment',
  value = 'A'.repeat(43);
const payload = signingBytes(audience, row, challenge, value);
it('canonicalizes X.509 bytes and binds every field of the v1 vector', () => {
  expect(parseKey(encoded).publicKeyFingerprint).toBe(
    digest(Buffer.from(encoded, 'base64url')),
  );
  expect(digest(payload)).toBe(
    '494f83d9328f27d961faf25a7752830c431643ddf9d6ef28d33b70d6befed6ce',
  );
  const signature = sign('sha256', payload, pair.privateKey).toString(
    'base64url',
  );
  const verify = (bytes: Buffer) =>
    verifyProof(
      encoded,
      parseKey(encoded).publicKeyFingerprint,
      bytes,
      signature,
    );
  verify(payload);
  for (const changed of [
    Buffer.from(payload.toString().replace('V1', 'V2')),
    signingBytes('other', row, challenge, value),
    signingBytes(audience, row, challenge, 'B'.repeat(43)),
    ...['id', 'installationId', 'publicKeyFingerprint'].map((k) =>
      signingBytes(audience, { ...row, [k]: randomUUID() }, challenge, value),
    ),
    signingBytes(audience, row, { ...challenge, id: id(5) }, value),
    signingBytes(
      audience,
      row,
      { ...challenge, purpose: Purpose.SESSION_RENEWAL },
      value,
    ),
  ])
    expect(() => verify(changed)).toThrow();
  const other = spki(
    generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).publicKey,
  );
  expect(() =>
    verifyProof(
      other,
      parseKey(other).publicKeyFingerprint,
      payload,
      signature,
    ),
  ).toThrow();
  expect(() =>
    verifyProof(
      encoded,
      parseKey(encoded).publicKeyFingerprint,
      payload,
      sign('sha256', payload, {
        key: pair.privateKey,
        dsaEncoding: 'ieee-p1363',
      }).toString('base64url'),
    ),
  ).toThrow();
});
it('rejects malformed, private, noncanonical and unsupported keys', () => {
  for (const key of [
    encoded + '=',
    encoded + 'A',
    ' '.repeat(122),
    'x'.repeat(9999),
    value,
    'A'.repeat(122),
    pair.privateKey
      .export({ format: 'der', type: 'pkcs8' })
      .toString('base64url'),
    spki(generateKeyPairSync('ec', { namedCurve: 'secp256k1' }).publicKey),
    spki(generateKeyPairSync('ec', { namedCurve: 'secp384r1' }).publicKey),
    spki(generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey),
  ])
    expect(() => parseKey(key)).toThrow();
  expect(() => binary(value.slice(1) + 'B', 32, 32)).toThrow();
});
it.skipIf(spawnSync('java', ['-version']).status !== 0)(
  'verifies Java SHA256withECDSA proof',
  () => {
    const [key, signature] = execFileSync(
      'java',
      ['test/fixtures/EnrollmentProof.java', payload.toString('base64url')],
      { encoding: 'utf8' },
    )
      .trim()
      .split(/\s+/);
    verifyProof(key, parseKey(key).publicKeyFingerprint, payload, signature);
  },
);
it('fingerprints only normalized observations, installation and key', () => {
  const info = {
    model: 'test',
    manufacturer: 'demo',
    enrollmentToken: 'excluded',
  };
  const original = fingerprint(id(1), encoded, info);
  expect(
    fingerprint(id(1), encoded, {
      manufacturer: 'demo',
      model: 'test',
      serialNumber: null,
    }),
  ).toBe(original);
  for (const different of [
    fingerprint(id(2), encoded, info),
    fingerprint(id(1), 'other', info),
    fingerprint(id(1), encoded, { ...info, model: 'other' }),
  ])
    expect(different).not.toBe(original);
});
const secret = randomBytes(32),
  issuer = 'example-issuer';
const session = new EnrollmentSessionService(
  new ConfigService({
    ENROLLMENT_JWT_SECRET: secret.toString('hex'),
    ENROLLMENT_JWT_AUDIENCE: audience,
    ENROLLMENT_JWT_ISSUER: issuer,
  }),
);
it('pins a separate status profile and validates complete claims', () => {
  const jwt = new JwtService({ secret });
  const response = session.issue(id(1), id(2), new Date(Date.now() + 3600000));
  expect(response.expiresIn).toBe(900);
  expect(session.authenticate('Bearer ' + response.accessToken, id(1))).toBe(
    id(2),
  );
  const claims = jwt.verify(response.accessToken);
  expect(Object.keys(claims).sort()).toEqual([
    'aud',
    'exp',
    'iat',
    'installationId',
    'iss',
    'jti',
    'purpose',
    'sub',
  ]);
  const now = Math.floor(Date.now() / 1000);
  for (const bad of [
    { aud: 'other' },
    { iss: 'other' },
    { purpose: 'USER' },
    { jti: 'invalid' },
    { installationId: 1 },
    { sub: id(4) },
    { iat: now - 10, exp: now - 1 },
    { exp: now + 1200 },
    { exp: undefined },
  ]) {
    const malformed = { ...claims, ...bad };
    if (malformed.exp === undefined) delete malformed.exp;
    const token = jwt.sign(malformed, {
      header: { alg: 'HS256', typ: 'enrollment+jwt' },
    });
    expect(() => session.authenticate('Bearer ' + token, id(1))).toThrow();
  }
  for (const token of [
    jwt.sign(claims),
    jwt.sign(claims, {
      algorithm: 'HS384',
      header: { alg: 'HS384', typ: 'enrollment+jwt' },
    }),
  ])
    expect(() => session.authenticate('Bearer ' + token, id(1))).toThrow();
});
it('defaults off and rejects shared key bytes, issuer and audience', () => {
  const base = {
    DB_HOST: 'local',
    DB_PORT: 5432,
    DB_USERNAME: 'test',
    DB_PASSWORD: 'test',
    DB_DATABASE: 'unit_test',
    APP_WEB_URL: 'http://localhost',
    AWS_REGION: 'local',
    EMAIL_FROM: 'test@example.com',
    JWT_SECRET: secret.toString('hex'),
    JWT_ISSUER: 'human',
    JWT_AUDIENCE: 'admin',
  };
  expect(
    envValidationSchema.validate(base).value.AGENT_ENROLLMENT_ENABLED,
  ).toBe(false);
  const enabled = {
    ...base,
    AGENT_ENROLLMENT_ENABLED: true,
    OWNERSHIP_DIGEST_KEYS: '1:' + randomBytes(32).toString('hex'),
    ENROLLMENT_JWT_SECRET: randomBytes(32).toString('hex'),
  };
  expect(envValidationSchema.validate(enabled).error).toBeUndefined();
  const bareKey = enabled.OWNERSHIP_DIGEST_KEYS.slice(2);
  const message = envValidationSchema.validate({
    ...enabled,
    PORT: 3001,
    OWNERSHIP_DIGEST_KEYS: bareKey,
  }).error?.message;
  expect(message).toContain('OWNERSHIP_DIGEST_KEYS');
  expect(message).toContain('1:');
  expect(message).not.toContain(bareKey);
  for (const invalid of [
    { ENROLLMENT_JWT_SECRET: '' },
    { ENROLLMENT_JWT_SECRET: 'abc' },
    { ENROLLMENT_JWT_SECRET: base.JWT_SECRET.toUpperCase() },
    { ENROLLMENT_JWT_ISSUER: 'human' },
    { ENROLLMENT_JWT_AUDIENCE: 'admin' },
  ])
    expect(
      envValidationSchema.validate({ ...enabled, ...invalid }).error,
    ).toBeDefined();
});

it.each([true, false])(
  'limits HTTP logs to correlation and transport metadata (production %s)',
  (production) => {
    const http = getLoggerConfig(production).pinoHttp;
    if (
      !http ||
      Array.isArray(http) ||
      !('serializers' in http) ||
      !http.serializers
    )
      throw Error('Missing HTTP serializers');
    const marker = randomUUID();
    const body = {
      enrollmentToken: marker,
      accessToken: marker,
      serialNumber: marker,
      publicKey: marker,
      privateKey: marker,
      signature: marker,
      challenge: marker,
      OWNERSHIP_DIGEST_KEYS: marker,
    };
    const id = randomUUID();
    const headers = { authorization: marker, cookie: marker };
    expect(
      http.serializers.req({ id, method: 'POST', headers, url: marker, body }),
    ).toEqual({ id, method: 'POST' });
    expect(http.serializers.res({ statusCode: 200, headers, body })).toEqual({
      statusCode: 200,
    });
  },
);
