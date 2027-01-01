import {
  generateKeyPairSync,
  randomUUID,
  sign,
  createPrivateKey,
  createCipheriv,
  createDecipheriv,
  scryptSync,
  randomBytes,
} from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { homedir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  lstatSync,
  realpathSync,
  existsSync,
} from 'node:fs';

let operation = 'configuration';
let flow = 'enrollment';
class SimulationError extends Error {}
function stop(message) {
  throw new SimulationError(message);
}
async function hidden(label) {
  if (!process.stdin.isTTY)
    stop('Use a terminal or supply the passphrase on descriptor 3.');
  process.stderr.write(label + ' (hidden): ');
  // Native readline keeps input hidden on Node 20 without Promise.withResolvers.
  const rl = createInterface({
    input: process.stdin,
    terminal: true,
    output: new Writable({
      write(_chunk, _encoding, done) {
        done();
      },
    }),
    historySize: 0,
  });
  rl.on('SIGINT', () => rl.close());
  try {
    return await rl.question('');
  } finally {
    rl.close();
    process.stderr.write('\n');
  }
}
async function readPipe() {
  let secret = '';
  for await (const part of process.stdin) {
    secret += part;
    if (secret.length > 66) stop('Invalid enrollment token length');
  }
  return secret.trim();
}
function identityFile(resume) {
  const directory = resolve(
    process.env.ENROLLMENT_TEST_DIR ?? join(homedir(), '.mdm-simulator'),
  );
  const repo = realpathSync(fileURLToPath(new URL('../../', import.meta.url)));
  const insideRepo = (path) => path === repo || path.startsWith(repo + '/');
  if (insideRepo(directory) || insideRepo(realpathSync(dirname(directory))))
    stop('Choose a private directory outside the repository.');
  if (!resume && !existsSync(directory)) mkdirSync(directory, { mode: 0o700 });
  const stat = lstatSync(directory);
  if (
    !stat.isDirectory() ||
    stat.uid !== process.getuid() ||
    stat.mode & 0o077 ||
    insideRepo(realpathSync(directory))
  )
    stop('Use a private directory owned by you (0700).');
  const file = join(directory, 'identity.enc');
  if (!resume && existsSync(file))
    stop('Identity exists. Use --resume or select a new directory.');
  if (resume) {
    const info = lstatSync(file);
    if (
      !info.isFile() ||
      info.uid !== process.getuid() ||
      info.mode & 0o077 ||
      info.size > 8192
    )
      stop('Expected a private identity file (0600).');
  }
  return file;
}
function save(file, identity, privateKey, passphrase) {
  const salt = randomBytes(16),
    iv = randomBytes(12);
  const cipher = createCipheriv(
    'aes-256-gcm',
    scryptSync(passphrase, salt, 32),
    iv,
  );
  const clear = JSON.stringify({
    ...identity,
    key: privateKey.export({ format: 'pem', type: 'pkcs8' }),
  });
  const encrypted = Buffer.concat([
    cipher.update(clear, 'utf8'),
    cipher.final(),
  ]);
  writeFileSync(
    file,
    Buffer.concat([salt, iv, cipher.getAuthTag(), encrypted]),
    { mode: 0o600, flag: 'wx' },
  );
}
function load(file, passphrase, origin) {
  const bytes = readFileSync(file);
  const decipher = createDecipheriv(
    'aes-256-gcm',
    scryptSync(passphrase, bytes.subarray(0, 16), 32),
    bytes.subarray(16, 28),
  );
  decipher.setAuthTag(bytes.subarray(28, 44));
  const identity = JSON.parse(
    Buffer.concat([
      decipher.update(bytes.subarray(44)),
      decipher.final(),
    ]).toString(),
  );
  if (identity.origin !== origin)
    stop('Stored backend origin differs. Select the original origin.');
  return {
    privateKey: createPrivateKey(identity.key),
    installationId: identity.installationId,
    requestId: identity.requestId,
  };
}
async function simulate() {
  const flags = process.argv.slice(2);
  const resume = flags.includes('--resume') || flags.includes('--status'),
    persist = flags.includes('--persist');
  if (
    flags.some(
      (x) => !['--persist', '--resume', '--status', '--automatic'].includes(x),
    ) ||
    (resume && persist)
  )
    stop(
      'Choose --persist, --resume or --status. Use --automatic to expect completion.',
    );
  const base = new URL(
    process.env.ENROLLMENT_TEST_URL ?? 'http://127.0.0.1:3000',
  );
  if (
    !['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname) ||
    !['https:', 'http:'].includes(base.protocol) ||
    base.username ||
    base.password ||
    base.pathname !== '/' ||
    base.search ||
    base.hash
  )
    stop('Use a loopback HTTP(S) origin.');
  const endpoint = base.origin + '/api/agent/enrollments';
  let privateKey, installationId, requestId, file, passphrase;
  if (resume) flow = 'recovery';
  if (persist || resume) {
    operation = 'open private simulator identity';
    file = identityFile(resume);
    passphrase =
      process.env.ENROLLMENT_TEST_PASSPHRASE_FD === '3'
        ? readFileSync(3, 'utf8').trimEnd()
        : await hidden('Identity passphrase');
    if (passphrase.length < 12)
      stop('Supply a separate passphrase of at least 12 characters.');
  }
  const key = randomUUID();
  async function call(path, data, expected, token) {
    operation = path.split('/').pop() || 'submit';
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
    const result = await response.json().catch(() => null);
    if (response.status !== expected || !result) {
      const code = /^[A-Z_]{2,80}$/.test(result?.code)
        ? result.code
        : 'UNEXPECTED_RESPONSE';
      const correlation = response.headers.get('x-request-id');
      stop(
        'HTTP ' +
          response.status +
          ' ' +
          code +
          ' request ' +
          (/^[a-f0-9-]{36}$/i.test(correlation) ? correlation : 'unknown'),
      );
    }
    return result;
  }
  let challenge;
  if (resume) {
    operation = 'decrypt identity (check passphrase and origin)';
    ({ privateKey, installationId, requestId } = load(
      file,
      passphrase,
      base.origin,
    ));
    challenge = await call(
      '/' + requestId + '/challenge',
      { installationId },
      200,
    );
  } else {
    operation = 'read enrollment secret';
    const enrollmentToken = (
      process.stdin.isTTY
        ? await hidden('Disposable enrollment secret')
        : await readPipe()
    ).trim();
    if (!/^[a-f0-9]{64}$/.test(enrollmentToken))
      stop(
        'Invalid enrollment token format. Expected 64 lowercase hexadecimal characters.',
      );
    const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    privateKey = pair.privateKey;
    installationId = randomUUID();
    const body = {
      installationId,
      enrollmentToken,
      publicKey: pair.publicKey
        .export({ format: 'der', type: 'spki' })
        .toString('base64url'),
      deviceInfo: {
        model: 'Node simulator',
        serialNumber: process.env.ENROLLMENT_TEST_SERIAL ?? null,
      },
    };
    const first = await call('', body, 201);
    requestId = first.requestId;
    if (persist) {
      operation = 'save encrypted identity';
      save(
        file,
        { installationId, requestId, idempotencyKey: key, origin: base.origin },
        privateKey,
        passphrase,
      );
    }
    challenge = await call('', body, 200);
    if (
      requestId !== challenge.requestId ||
      challenge.purpose !== 'INITIAL_VERIFICATION'
    )
      stop('Unexpected submission retry');
  }
  const path = '/' + requestId;
  function verify({ signingPayload, challengeId, challenge }) {
    operation = 'sign challenge';
    const signature = sign('sha256', Buffer.from(signingPayload, 'base64url'), {
      key: privateKey,
      dsaEncoding: 'der',
    }).toString('base64url');
    return call(path + '/verify', { challengeId, challenge, signature }, 200);
  }
  const session = await verify(challenge);
  const status = await call(
    path + '/status',
    undefined,
    200,
    session.accessToken,
  );
  const expected = flags.includes('--automatic')
    ? 'COMPLETED'
    : resume
      ? session.status === 'COMPLETED'
        ? 'COMPLETED'
        : 'PENDING_APPROVAL'
      : 'PENDING_APPROVAL';
  const actual = [
    'PENDING_APPROVAL',
    'COMPLETED',
    'CANCELLED',
    'REJECTED',
    'EXPIRED',
  ].includes(status.status)
    ? status.status
    : 'UNKNOWN';
  if (actual !== expected)
    stop('Expected ' + expected + ', received ' + actual);
  if (actual === 'COMPLETED') {
    if (!status.deviceId || !status.enrollmentId || !status.credentialId)
      stop('Missing completion references');
    console.log(
      'COMPLETED. Device ACTIVE. Enrollment and credential references received.',
    );
    return;
  }
  if (resume) {
    console.log('PENDING_APPROVAL. Session recovered.');
    return;
  }
  const renewal = await call(
    path + '/challenge',
    { installationId },
    200,
    session.accessToken,
  );
  if (renewal.purpose !== 'SESSION_RENEWAL') stop('Expected renewal challenge');
  const renewed = await verify(renewal);
  const result = await call(
    path + '/status',
    undefined,
    200,
    renewed.accessToken,
  );
  if (
    result.status !== status.status ||
    status.reservationExpiresAt !== result.reservationExpiresAt ||
    session.accessToken === renewed.accessToken
  )
    stop('Unexpected renewal result');
  console.log(
    'PENDING_APPROVAL. Retry, proof, status and renewal verified. Reservation unchanged.',
  );
}
simulate().catch((error) => {
  const code = error.cause?.code ?? error.code;
  const hint =
    error instanceof SimulationError
      ? error.message
      : ({
          ECONNREFUSED: 'Check the local server and port.',
          ENOENT: 'Identity path missing.',
          EEXIST: 'Choose a new identity directory.',
          EACCES: 'Check local permissions.',
        }[code] ?? 'Check input, local identity and backend availability.');
  console.error(
    'Simulation failed during ' + flow + ' / ' + operation + '. ' + hint,
  );
  process.exitCode = 1;
});
