import {
  Logger,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import {
  DeviceIdentifierType,
  DeviceOwnershipClaimStatus,
  OwnershipVerificationLevel,
} from '../../constants/index.js';
import { DeviceOwnershipClaim as Claim } from '../../entities/device-ownership-claim.entity.js';
import { conflict } from './eligibility.js';

function digest(key: Buffer, serial: string) {
  return createHmac('sha256', key)
    .update('SERIAL_NUMBER:' + serial)
    .digest('hex');
}
@Injectable()
export class OwnershipService {
  private readonly logger = new Logger(OwnershipService.name);
  private readonly keys: { version: number; key: Buffer }[];
  constructor(config: ConfigService) {
    this.keys = (config.get<string>('OWNERSHIP_DIGEST_KEYS') || '')
      .split(',')
      .filter(Boolean)
      .map((entry) => {
        const [version, key] = entry.split(':');
        return { version: Number(version), key: Buffer.from(key, 'hex') };
      })
      .sort((a, b) => b.version - a.version);
  }
  // Each 5D.3 serial claim and its completed attempt share a device and decision time.
  // Verify one retained reference per active version without exposing it to callers.
  private async checkVersions(m: EntityManager) {
    const rows = await m.query<
      { version: number; digest: string; serial: string | null }[]
    >(`
      WITH samples AS (
        SELECT DISTINCT ON (digest_key_version) digest_key_version AS version,
               identifier_digest AS digest, tenant_id, device_id, claimed_at
        FROM device_ownership_claims
        WHERE status='ACTIVE' AND identifier_type='SERIAL_NUMBER'
        ORDER BY digest_key_version, claimed_at, id
      )
      SELECT s.version,s.digest,r.serial_number AS serial
      FROM samples s LEFT JOIN device_enrollments e
        ON (e.tenant_id,e.device_id,e.enrolled_at)=(s.tenant_id,s.device_id,s.claimed_at)
      LEFT JOIN device_enrollment_requests r
        ON (r.tenant_id,r.id)=(e.tenant_id,e.enrollment_request_id)
        AND r.status='COMPLETED'`);
    for (const row of rows) {
      const configured = this.keys.find((k) => k.version === row.version);
      if (
        !configured ||
        !row.serial ||
        digest(configured.key, row.serial) !== row.digest
      ) {
        this.logger.error({ event: 'OWNERSHIP_KEY_VERIFICATION_FAILED' });
        throw new ServiceUnavailableException();
      }
    }
    return rows.some((row) => row.version === this.keys[0].version);
  }
  async coordinate(
    m: EntityManager,
    serial: string | null,
    fingerprint: string,
    tenantId: string,
    deviceId: string | null,
  ) {
    const identifierType = DeviceIdentifierType.SERIAL_NUMBER;
    const evidence = serial
      ? this.keys.map(({ version, key }) => ({
          identifierType,
          digestKeyVersion: version,
          identifierDigest: digest(key, serial),
        }))
      : [];
    if (serial && !evidence.length) throw new ServiceUnavailableException();
    // Both global key uniqueness and matching evidence must serialize across tenants.
    const locks = [fingerprint, ...evidence.map((e) => e.identifierDigest)].map(
      (hex) => Buffer.from(hex, 'hex').readBigInt64BE().toString(),
    );
    for (const id of [...new Set(locks)].sort())
      await m.query('SELECT pg_advisory_xact_lock($1::bigint)', [id]);
    if (!serial) return null;
    if (!(await this.checkVersions(m))) {
      // First writers with disjoint key sets cannot coordinate via their digests.
      // Use PostgreSQL's separate two-int lock space, then re-read after waiting.
      await m.query('SELECT pg_advisory_xact_lock(1296321871, 1)');
      await this.checkVersions(m);
    }
    const matches = await m.find(Claim, {
      where: evidence.map((e) => ({
        ...e,
        status: DeviceOwnershipClaimStatus.ACTIVE,
      })),
      select: { deviceId: true, tenantId: true },
    });
    if (
      matches.some((c) => c.tenantId !== tenantId || c.deviceId !== deviceId)
    ) {
      this.logger.warn({ event: 'OWNERSHIP_REVIEW_REQUIRED' });
      conflict();
    }
    return matches.length
      ? null
      : {
          ...evidence[0],
          verificationLevel: OwnershipVerificationLevel.SELF_REPORTED,
        };
  }
}
