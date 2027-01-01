import {
  ServiceUnavailableException,
  Injectable,
  BadRequestException,
} from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import { DataSource, IsNull, MoreThan, type EntityManager } from 'typeorm';
import { DeviceAuthChallenge as Challenge } from '../../entities/device-auth-challenge.entity.js';
import { decisionTime } from '../enrollment-persistence/decision-time.js';
import {
  binary,
  digest,
  verifyProof,
  limited,
} from '../agent-enrollment/protocol.js';
import { DeviceTokens, denied } from './device-token.service.js';
import type {
  DeviceChallengeDto,
  DeviceProofDto,
  DeviceIdentity,
  DeviceChallengeResponse,
} from './device-auth.dto.js';

// Map only recognized connection failures. Keep unexpected failures visible to the exception filter.
export function deviceFailure(error: unknown): never {
  if (
    error instanceof Error &&
    'code' in error &&
    [
      'ECONNREFUSED',
      'ECONNRESET',
      'ETIMEDOUT',
      '08006',
      '57P01',
      '57P03',
      '53300',
    ].includes(String(error.code))
  )
    throw new ServiceUnavailableException();
  throw error;
}

export function payload(
  audience: string,
  row: DeviceIdentity & { id: string; expiresAt: Date },
  challenge: string,
) {
  return Buffer.from(
    [
      'MDM-DEVICE-AUTH-V1',
      'DEVICE_ACCESS',
      audience,
      ...[
        row.id,
        row.tenantId,
        row.deviceId,
        row.enrollmentId,
        row.credentialId,
        row.installationId,
      ].map((id) => id.toLowerCase()),
      challenge,
      row.expiresAt.toISOString(),
    ].join('\n'),
    'utf8',
  );
}
function identity(row: DeviceIdentity) {
  const { tenantId, deviceId, enrollmentId, credentialId, installationId } =
    row;
  return { tenantId, deviceId, enrollmentId, credentialId, installationId };
}
function matches(a: DeviceIdentity, b: DeviceIdentity) {
  return (
    a.tenantId === b.tenantId &&
    a.deviceId === b.deviceId &&
    a.enrollmentId === b.enrollmentId &&
    a.credentialId === b.credentialId &&
    a.installationId === b.installationId
  );
}
type Binding = DeviceIdentity & {
  expiresAt: Date | null;
  publicKey?: string;
  fingerprint?: string;
};
async function eligible(
  m: EntityManager,
  reference: DeviceChallengeDto,
  withKey = false,
) {
  const [row] = await m.query<Binding[]>(
    `
 SELECT t.id AS "tenantId", d.id AS "deviceId", e.id AS "enrollmentId",
 e.installation_id AS "installationId",c.id AS "credentialId", c.expires_at AS "expiresAt"
 ${withKey ? ', c.public_key AS "publicKey",c.public_key_fingerprint AS fingerprint' : ''}
 FROM device_credentials c
 JOIN device_enrollments e ON (e.id,e.tenant_id)=(c.enrollment_id,c.tenant_id)
 JOIN devices d ON (d.id,d.tenant_id)=(e.device_id,e.tenant_id)
 JOIN tenants t ON t.id=d.tenant_id
 WHERE c.id=$1 AND e.installation_id=$2 AND c.algorithm='ECDSA_P256'
 AND c.status='ACTIVE' AND (c.expires_at IS NULL OR c.expires_at>clock_timestamp())
 AND e.status='ACTIVE' AND d.status='ACTIVE' AND d.deleted_at IS NULL
 AND t.status='ACTIVE' AND t.deleted_at IS NULL`,
    [reference.credentialId, reference.installationId],
  );
  if (!row) denied();
  return row;
}
// Acquire lifecycle locks in enrollment order before re-reading eligibility.
// The credential write lock also serializes the live challenge limit.
async function lockBinding(
  m: EntityManager,
  row: DeviceIdentity,
  writeDevice = false,
) {
  await m.query('SELECT id FROM tenants WHERE id=$1 FOR SHARE', [row.tenantId]);
  await m.query(
    `SELECT id FROM devices WHERE tenant_id=$1 AND id=$2 FOR ${writeDevice ? 'UPDATE' : 'SHARE'}`,
    [row.tenantId, row.deviceId],
  );
  await m.query(
    'SELECT id FROM device_enrollments WHERE tenant_id=$1 AND id=$2 FOR SHARE',
    [row.tenantId, row.enrollmentId],
  );
  await m.query(
    `SELECT id FROM device_credentials WHERE tenant_id=$1 AND id=$2 FOR ${writeDevice ? 'SHARE' : 'UPDATE'}`,
    [row.tenantId, row.credentialId],
  );
}
@Injectable()
export class DeviceAuthService {
  constructor(
    private readonly db: DataSource,
    private readonly tokens: DeviceTokens,
  ) {}
  async current(claims: DeviceIdentity, writeManager?: EntityManager) {
    if (writeManager) await lockBinding(writeManager, claims, true);
    const row = await eligible(writeManager ?? this.db.manager, claims);
    if (!matches(row, claims)) denied();
    return identity(row);
  }
  async challenge(dto: DeviceChallengeDto): Promise<DeviceChallengeResponse> {
    const source = await eligible(this.db.manager, dto);
    return this.db.transaction(async (m) => {
      await lockBinding(m, source);
      const binding = await eligible(m, dto);
      if (!matches(source, binding)) denied();
      const now = await decisionTime(m);
      if (
        (await m.countBy(Challenge, {
          credentialId: binding.credentialId,
          consumedAt: IsNull(),
          expiresAt: MoreThan(now),
        })) >= 5
      )
        limited();
      const challenge = randomBytes(32).toString('base64url');
      const row = {
        ...identity(binding),
        id: randomUUID(),
        createdAt: now,
        expiresAt: new Date(now.getTime() + 60000),
        challengeHash: digest(Buffer.from(challenge, 'base64url')),
      };
      await m.insert(Challenge, row);
      return {
        challengeId: row.id,
        challenge,
        signingPayload: payload(this.tokens.audience, row, challenge).toString(
          'base64url',
        ),
        expiresIn: 60,
      };
    });
  }
  async verify(dto: DeviceProofDto) {
    let hash: string;
    try {
      hash = digest(binary(dto.challenge, 32, 32));
      const der = binary(dto.signature, 8, 72);
      if (der[0] !== 48 || der[1] !== der.length - 2) throw new Error();
    } catch {
      throw new BadRequestException('Invalid device proof encoding');
    }
    const where = {
      id: dto.challengeId.toLowerCase(),
      challengeHash: hash,
      consumedAt: IsNull(),
    };
    const source = await this.db.manager.findOneBy(Challenge, where);
    if (!source) denied();
    const binding = await eligible(this.db.manager, source, true);
    if (!matches(source, binding)) denied();
    const bytes = payload(this.tokens.audience, source, dto.challenge);
    try {
      verifyProof(
        binding.publicKey!,
        binding.fingerprint!,
        bytes,
        dto.signature,
      );
    } catch {
      denied();
    }
    return this.db.transaction(async (m) => {
      await lockBinding(m, source);
      const row = await m.findOne(Challenge, {
        where,
        lock: { mode: 'pessimistic_write' },
      });
      if (
        !row ||
        !payload(this.tokens.audience, row, dto.challenge).equals(bytes)
      )
        denied();
      const live = await eligible(m, row, true);
      if (
        !matches(row, live) ||
        live.publicKey !== binding.publicKey ||
        live.fingerprint !== binding.fingerprint
      )
        denied();
      const now = await decisionTime(m);
      if (now < row.createdAt || now >= row.expiresAt) denied();
      const updated = await m
        .createQueryBuilder()
        .update(Challenge)
        .set({ consumedAt: now })
        .where(where)
        .andWhere('expires_at > clock_timestamp()')
        .execute();
      if (updated.affected !== 1) denied();
      // Sign inside the transaction so signing failures undo consumption.
      return this.tokens.issue(live, now, live.expiresAt);
    });
  }
}
