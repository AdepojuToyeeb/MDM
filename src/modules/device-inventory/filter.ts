import { BadRequestException } from '@nestjs/common';
import type { SelectQueryBuilder } from 'typeorm';
import type { Device } from '../../entities/device.entity.js';
import type { ReadScope } from '../../common/types/tenants.type.js';
import { assertPermission } from '../../common/utils/auth.util.js';
import { PermissionKey } from '../../constants/index.js';
import type { ListDevicesDto } from '../devices/dto/list-devices.dto.js';

const predicates = {
  reportedManufacturer: [
    'HARDWARE',
    'manufacturer',
    'lower(inv.manufacturer) = lower(:reportedManufacturer)',
  ],
  reportedModel: [
    'HARDWARE',
    'model',
    'lower(inv.model) = lower(:reportedModel)',
  ],
  minSdkVersion: [
    'OPERATING_SYSTEM',
    'sdkVersion',
    'inv.sdk_version >= :minSdkVersion',
  ],
  maxSdkVersion: [
    'OPERATING_SYSTEM',
    'sdkVersion',
    'inv.sdk_version <= :maxSdkVersion',
  ],
  minAvailableStorageBytes: [
    'HARDWARE',
    'availableStorageBytes',
    'inv.available_storage_bytes >= :minAvailableStorageBytes',
  ],
  maxAvailableStorageBytes: [
    'HARDWARE',
    'availableStorageBytes',
    'inv.available_storage_bytes <= :maxAvailableStorageBytes',
  ],
  nfcSupported: [
    'HARDWARE',
    'nfcSupported',
    'inv.nfc_supported = :nfcSupported',
  ],
  deviceOwner: ['SECURITY', 'deviceOwner', 'inv.device_owner = :deviceOwner'],
  deviceSecure: [
    'SECURITY',
    'deviceSecure',
    'inv.device_secure = :deviceSecure',
  ],
} as const;
export function filterInventory(
  query: SelectQueryBuilder<Device>,
  scope: ReadScope,
  filters: ListDevicesDto,
) {
  const keys = (Object.keys(predicates) as (keyof typeof predicates)[]).filter(
    (k) => filters[k] !== undefined,
  );
  if (!keys.length) return;
  assertPermission(scope, PermissionKey.DEVICE_INVENTORY_READ);
  for (const [min, max] of [
    [filters.minSdkVersion, filters.maxSdkVersion],
    [filters.minAvailableStorageBytes, filters.maxAvailableStorageBytes],
  ])
    if (min !== undefined && max !== undefined && min > max)
      throw new BadRequestException('Invalid inventory range');
  query
    .innerJoin(
      'device_inventory',
      'inv',
      'inv.device_id=device.id AND inv.tenant_id=device.tenant_id',
    )
    .innerJoin(
      'device_enrollments',
      'active_inventory',
      "active_inventory.id=inv.enrollment_id AND active_inventory.status='ACTIVE'",
    );
  const joined = new Set<string>();
  for (const key of keys) {
    const [section, field, predicate] = predicates[key];
    const alias = 'fresh_' + section.toLowerCase();
    if (!joined.has(section)) {
      query.innerJoin(
        'device_inventory_sync_states',
        alias,
        `${alias}.enrollment_id=inv.enrollment_id AND ${alias}.section='${section}'`,
      );
      joined.add(section);
    }
    query.andWhere(
      `${predicate} AND '${field}'=ANY(${alias}.observed_fields)`,
      { [key]: filters[key] },
    );
  }
}
