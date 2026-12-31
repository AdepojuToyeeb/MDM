import { Injectable, ServiceUnavailableException } from '@nestjs/common';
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

@Injectable()
export class OwnershipService {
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
          identifierDigest: createHmac('sha256', key)
            .update('SERIAL_NUMBER:' + serial)
            .digest('hex'),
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
    const missing = await m.query(
      "SELECT 1 FROM device_ownership_claims WHERE status='ACTIVE' AND digest_key_version <> ALL($1::int[]) LIMIT 1",
      [this.keys.map((k) => k.version)],
    );
    if (missing.length) throw new ServiceUnavailableException();
    const matches = await m.find(Claim, {
      where: evidence.map((e) => ({
        ...e,
        status: DeviceOwnershipClaimStatus.ACTIVE,
      })),
      select: { deviceId: true, tenantId: true },
    });
    if (matches.some((c) => c.tenantId !== tenantId || c.deviceId !== deviceId))
      conflict();
    return matches.length
      ? null
      : {
          ...evidence[0],
          verificationLevel: OwnershipVerificationLevel.SELF_REPORTED,
        };
  }
}
