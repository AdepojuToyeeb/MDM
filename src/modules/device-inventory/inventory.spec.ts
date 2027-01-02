import { PermissionKey } from '../../constants/index.js';
import { PERMISSION_REGISTRY } from '../../constants/permission-registry.js';
import { describe, it, expect } from 'vitest';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  HardwareReport,
  OsReport,
  SecurityReport,
  fields,
} from './inventory.dto.js';
import { normalize, decide } from './protocol.js';
import { observation } from './inventory.service.js';
import { ListDevicesDto } from '../devices/dto/list-devices.dto.js';

const base = {
  schemaVersion: 1,
  revision: 1,
  collectionStatus: 'PARTIAL',
  limitations: ['API_UNAVAILABLE'],
  observedAt: '2027-01-02T00:00:00Z',
  data: { model: 'Test' },
};
const options = { whitelist: true, forbidNonWhitelisted: true };
describe('inventory protocol', () => {
  it('registers the independent permission for synchronization', () => {
    expect(PermissionKey.DEVICE_INVENTORY_READ).toBe('device-inventory:read');
    expect(
      PERMISSION_REGISTRY[PermissionKey.DEVICE_INVENTORY_READ],
    ).toBeTruthy();
  });
  it.each([
    { revision: 0 },
    { revision: 2 ** 31 },
    { revision: '1' },
    { schemaVersion: '1' },
    { observedAt: '2027-01-01' },
    { observedAt: '2027-02-30T00:00:00Z' },
    { observedAt: '2027-01-01T00:00:00' },
    { limitations: ['unsafe'] },
    { collectionStatus: 'UNKNOWN' },
    { data: { nfcSupported: 'false' } },
    { data: { totalRamBytes: 2 ** 53 } },
    { data: { screenWidthPixels: -1 } },
    { data: { model: null } },
    { data: { supportedAbis: [] } },
    { data: { deviceId: 'x' } },
  ])('invalid hardware envelope %#', (extra) => {
    expect(
      validateSync(
        plainToInstance(HardwareReport, { ...base, ...extra }),
        options,
      ).length,
    ).toBeGreaterThan(0);
  });
  it.each([
    { sdkVersion: 0 },
    { sdkVersion: '35' },
    { securityPatchDate: '2026-02-29' },
    { securityPatchDate: '2025-12-01T00:00:00Z' },
  ])('invalid OS %#', (data) => {
    expect(
      validateSync(plainToInstance(OsReport, { ...base, data }), options)
        .length,
    ).toBeGreaterThan(0);
  });
  it('validates enums and explicit false', () => {
    expect(
      validateSync(
        plainToInstance(SecurityReport, {
          ...base,
          data: { deviceSecure: false, lockTaskMode: 'UNKNOWN' },
        }),
        options,
      ),
    ).toEqual([]);
    expect(
      validateSync(
        plainToInstance(SecurityReport, {
          ...base,
          data: { lockTaskMode: 'OFF' },
        }),
        options,
      ),
    ).toHaveLength(1);
  });
  it('normalizes dictionaries, equivalent instants and ABI duplicates without losing preference order or byte precision', () => {
    const data = {
      model: ' Test ',
      supportedAbis: ['a', 'b', 'a'],
      totalRamBytes: 2 ** 40,
    };
    const normalized = normalize('HARDWARE', { ...base, data });
    expect(normalized.data).toEqual({
      model: 'Test',
      supportedAbis: ['a', 'b'],
      totalRamBytes: 2 ** 40,
    });
    expect(
      normalize('HARDWARE', {
        ...base,
        observedAt: '2027-01-02T01:00:00+01:00',
        data: {
          totalRamBytes: 2 ** 40,
          supportedAbis: ['a', 'b'],
          model: 'Test',
        },
      }),
    ).toEqual(normalized);
    expect(
      normalize('HARDWARE', {
        ...base,
        data: { ...data, supportedAbis: ['b', 'a'] },
      }).acceptedPayloadDigest,
    ).not.toEqual(normalized.acceptedPayloadDigest);
  });
  it('enforces coverage, paired measurements and status rules', () => {
    for (const value of [
      { ...base, schemaVersion: 2 },
      { ...base, data: { model: 'UNKNOWN' } },
      {
        ...base,
        collectionStatus: 'FAILED',
        limitations: ['COLLECTION_ERROR'],
      },
      { ...base, collectionStatus: 'UNAVAILABLE' },
      { ...base, collectionStatus: 'COMPLETE', limitations: [] },
      { ...base, data: { totalStorageBytes: 10 } },
      { ...base, data: { totalStorageBytes: 10, availableStorageBytes: 11 } },
    ])
      expect(() => normalize('HARDWARE', value)).toThrow();
    for (const status of ['FAILED', 'UNAVAILABLE'])
      expect(
        normalize('HARDWARE', {
          ...base,
          data: {},
          collectionStatus: status,
          limitations: [
            status === 'FAILED' ? 'COLLECTION_ERROR' : 'API_UNAVAILABLE',
          ],
        }).observedFields,
      ).toEqual([]);
    const data = {
      deviceAdminActive: true,
      deviceOwner: true,
      profileOwner: false,
      deviceSecure: false,
      encryptionStatus: 'ACTIVE',
      cameraDisabled: true,
      screenCaptureDisabled: false,
      usbFileTransferRestricted: true,
      lockTaskMode: 'NONE',
      signingKeySecurityLevel: 'UNKNOWN',
    };
    expect(
      normalize('SECURITY', {
        ...base,
        collectionStatus: 'COMPLETE',
        limitations: [],
        data,
      }).observedFields,
    ).toEqual(fields.SECURITY);
  });
  it('bounds gaps and preserves idempotency', () => {
    const prior = { acceptedRevision: 3, acceptedPayloadDigest: 'a' };
    expect(decide(null, 1, 'a')).toBe('ACCEPTED');
    expect(decide(prior, 3, 'a')).toBe('ALREADY_ACCEPTED');
    expect(decide(prior, 5, 'a')).toBe('ACCEPTED');
    for (const action of [
      () => decide(null, 2, 'a'),
      () => decide(prior, 3, 'b'),
      () => decide(prior, 2, 'a'),
      () => decide(prior, 1028, 'a'),
    ])
      expect(action).toThrow();
    expect(observation('SECURITY', null, [])).toMatchObject({
      collectionStatus: 'NEVER_REPORTED',
      data: {},
      observedFields: [],
    });
  });
  it.each([
    { minSdkVersion: '-1' },
    { deviceOwner: '0' },
    { deviceSecure: 'TRUE' },
    { maxAvailableStorageBytes: '9007199254740992' },
  ])('rejects ambiguous query %#', (input) => {
    expect(
      validateSync(plainToInstance(ListDevicesDto, input), options).length,
    ).toBeGreaterThan(0);
  });
});
