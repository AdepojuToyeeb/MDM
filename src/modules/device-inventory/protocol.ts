import { BadRequestException, ConflictException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { fields, type Report, type Section } from './inventory.dto.js';
import type { InventorySyncState } from '../../entities/device-inventory.entity.js';

function invalid(code = 'INVALID_INVENTORY'): never {
  throw new BadRequestException({ code, message: 'Invalid inventory report' });
}
export function normalize(section: Section, report: Report) {
  const { revision, collectionStatus: status, schemaVersion } = report;
  if (schemaVersion !== 1) invalid('UNSUPPORTED_INVENTORY_SCHEMA');
  const observedAt = new Date(report.observedAt);
  if (!Number.isFinite(observedAt.valueOf()) || observedAt.getUTCFullYear() < 1)
    invalid();
  const scope: readonly string[] = fields[section];
  const data: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(report.data) as [
    string,
    unknown,
  ][]) {
    if (value === undefined) continue;
    if (!scope.includes(name) || value === null) invalid();
    if (typeof value === 'string') {
      const clean = value.trim();
      if (
        !clean ||
        (![
          'encryptionStatus',
          'signingKeySecurityLevel',
          'lockTaskMode',
        ].includes(name) &&
          /^(unknown|n\/a|null|undefined|<unknown>)$/i.test(clean))
      )
        invalid();
      if (
        name === 'currentLocale' &&
        !/^[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*$/.test(clean)
      )
        invalid();
      if (name === 'timeZone' && !/^[A-Za-z0-9_+:/.-]+$/.test(clean)) invalid();
      data[name] = clean;
    } else if (Array.isArray(value)) {
      if (value.some((v) => /^(unknown|null|undefined)$/i.test(String(v))))
        invalid();
      data[name] = [...new Set<unknown>(value)];
    } else data[name] = value;
  }
  const observedFields = Object.keys(data).sort();
  const limitations = [...report.limitations].sort();
  const count = observedFields.length;
  if ((status === 'COMPLETE') !== (limitations.length === 0)) invalid();
  if (
    status === 'COMPLETE'
      ? count !== scope.length
      : status === 'PARTIAL'
        ? count === 0 || count >= scope.length
        : count !== 0
  )
    invalid();
  if (
    (status === 'FAILED' && !limitations.includes('COLLECTION_ERROR')) ||
    (status === 'UNAVAILABLE' && limitations.includes('COLLECTION_ERROR'))
  )
    invalid();
  if (section === 'HARDWARE') {
    const {
      availableStorageBytes: a,
      totalStorageBytes: t,
      screenWidthPixels: w,
      screenHeightPixels: h,
    } = data;
    if (
      (a === undefined) !== (t === undefined) ||
      Number(a) > Number(t) ||
      Number(w) > Number(h)
    )
      invalid();
  }
  const canonical = JSON.stringify([
    schemaVersion,
    section,
    revision,
    observedAt,
    status,
    limitations,
    observedFields.map((k) => [k, data[k]]),
  ]);
  return {
    data,
    observedAt,
    observedFields,
    limitations,
    acceptedPayloadDigest: createHash('sha256')
      .update(canonical, 'utf8')
      .digest('hex'),
  };
}
export function decide(
  previous: Pick<
    InventorySyncState,
    'acceptedRevision' | 'acceptedPayloadDigest'
  > | null,
  revision: number,
  digest: string,
) {
  const current = previous?.acceptedRevision ?? 0;
  if (
    previous &&
    current === revision &&
    previous.acceptedPayloadDigest === digest
  )
    return 'ALREADY_ACCEPTED';
  const code =
    revision < current
      ? 'STALE_REVISION'
      : revision === current
        ? 'REVISION_CONFLICT'
        : revision - current > (previous ? 1024 : 1)
          ? 'REVISION_GAP'
          : null;
  if (code)
    throw new ConflictException({
      code,
      message: 'Reconcile inventory revision',
    });
  return 'ACCEPTED';
}
