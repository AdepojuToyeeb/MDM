import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { password } from '@inquirer/prompts';

async function simulate() {
  const base = new URL(
    process.env.ENROLLMENT_TEST_URL ?? 'http://127.0.0.1:3000',
  );
  if (
    !['127.0.0.1', '[::1]', 'localhost'].includes(base.hostname) ||
    !['https:', 'http:'].includes(base.protocol) ||
    base.username ||
    base.password
  )
    throw Error();
  const endpoint = base.origin + '/api/agent/enrollments';
  const { privateKey, publicKey } = generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const installationId = randomUUID(),
    key = randomUUID();
  const enrollmentToken = process.stdin.isTTY
    ? await password({ message: 'Disposable enrollment secret', mask: '*' })
    : await readPipe();
  if (!/^[a-f0-9]{64}$/.test(enrollmentToken)) throw Error();
  const body = {
    installationId,
    enrollmentToken,
    publicKey: publicKey
      .export({ type: 'spki', format: 'der' })
      .toString('base64url'),
    deviceInfo: {
      model: 'Node simulator',
      serialNumber: process.env.ENROLLMENT_TEST_SERIAL ?? null,
    },
  };
  async function call(path, data, expected, token) {
    const response = await fetch(endpoint + path, {
      method: data ? 'POST' : 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      headers: {
        'X-API-Version': '1',
        'Content-Type': 'application/json',
        ...(!path ? { 'Idempotency-Key': key } : {}),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: JSON.stringify(data),
    });
    if (response.status !== expected) {
      console.error('Enrollment HTTP status', response.status);
      throw Error();
    }
    return response.json();
  }
  const first = await call('', body, 201);
  const retry = await call('', body, 200);
  if (
    first.requestId !== retry.requestId ||
    retry.purpose !== 'INITIAL_VERIFICATION'
  )
    throw Error();
  const path = '/' + first.requestId;
  function verify({ signingPayload, challengeId, challenge }) {
    const signature = sign('sha256', Buffer.from(signingPayload, 'base64url'), {
      key: privateKey,
      dsaEncoding: 'der',
    }).toString('base64url');
    return call(path + '/verify', { challengeId, challenge, signature }, 200);
  }
  const session = await verify(retry);
  const status = await call(
    path + '/status',
    undefined,
    200,
    session.accessToken,
  );
  const challenge = await call(
    path + '/challenge',
    { installationId },
    200,
    session.accessToken,
  );
  if (challenge.purpose !== 'SESSION_RENEWAL') throw Error();
  const renewed = await verify(challenge);
  const result = await call(
    path + '/status',
    undefined,
    200,
    renewed.accessToken,
  );
  if (
    status.status !== 'PENDING_APPROVAL' ||
    result.status !== status.status ||
    status.reservationExpiresAt !== result.reservationExpiresAt ||
    session.accessToken === renewed.accessToken
  )
    throw Error();
  console.log(
    'PENDING_APPROVAL. Retry, proof, status and renewal verified. Reservation unchanged.',
  );
}
async function readPipe() {
  let secret = '';
  for await (const part of process.stdin) {
    secret += part;
    if (secret.length > 66) throw Error();
  }
  return secret.trim();
}
simulate().catch(() => {
  console.error(
    'Simulation stopped. Check local configuration and token eligibility.',
  );
  process.exitCode = 1;
});
