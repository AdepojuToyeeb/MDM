import { validateSync } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import {
  EnrollmentMode as Mode,
  EnrollmentApprovalMode as Approval,
  EnrollmentTokenType as Type,
  PermissionKey,
  SystemRole,
} from '../../constants/index.js';
import { TenantEnrollmentSettings } from '../../entities/tenant-enrollment-settings.entity.js';
import { DeviceEnrollmentToken } from '../../entities/device-enrollment-token.entity.js';
import { UpdateEnrollmentSettingsDto } from '../enrollment-settings/dto/update-enrollment-settings.dto.js';
import { proposeSettings } from '../enrollment-settings/enrollment-policy.js';
import {
  generateEnrollmentToken,
  hashEnrollmentToken,
} from './token-secret.js';
import { tokenResponse } from './token-response.js';
import {
  resolveIssuance,
  evaluateToken,
  assertIssuancePermissions,
} from './token-policy.js';
const settings = {
  tenantId: 'tenant',
  createdAt: new Date(0),
  updatedAt: new Date(0),
  enabled: true,
  approvalMode: Approval.MANUAL,
  enrollmentMode: Mode.PRE_REGISTERED_ONLY,
  requireIndependentApproval: false,
  requireSerialNumber: false,
  defaultTokenTtlMinutes: 1440,
  maxTokenTtlMinutes: 10080,
  defaultTokenUses: 1,
  maxTokenUses: 100,
} satisfies TenantEnrollmentSettings;
const row = {
  id: 'id',
  tenantId: 'tenant',
  deviceId: null,
  name: 'fixture',
  description: null,
  tokenHash: 'hidden',
  tokenType: Type.MULTI_USE,
  createdBy: 'user',
  revokedBy: null,
  updatedAt: new Date(0),
  createdAt: new Date(0),
  expiresAt: new Date(600000),
  expiryCeiling: new Date(600000),
  maxUses: 5,
  usedCount: 1,
  revokedAt: null,
  exhaustedAt: null,
  approvalMode: Approval.MANUAL,
  enrollmentMode: Mode.HYBRID,
  requireIndependentApproval: false,
  requireSerialNumber: false,
} satisfies DeviceEnrollmentToken;
const now = new Date(60000);
it.each([null, '1', false, 0, -1, 0.1, 10001])(
  'rejects invalid settings value %j',
  (value) => {
    expect(
      validateSync(
        plainToInstance(UpdateEnrollmentSettingsDto, { maxTokenUses: value }),
      ),
    ).toHaveLength(1);
  },
);
it('validates the full proposal, preserves absent fields and detects no-ops', () => {
  expect(proposeSettings(settings, { enabled: true }).changed).toEqual([]);
  expect(
    proposeSettings(settings, {
      enabled: false,
      defaultTokenUses: 2,
      maxTokenUses: 2,
    }).next,
  ).toMatchObject({ enabled: false, defaultTokenTtlMinutes: 1440 });
  for (const patch of [
    {},
    { defaultTokenUses: 101 },
    { maxTokenTtlMinutes: 60 },
    { maxTokenTtlMinutes: 43201 },
  ])
    expect(() => proposeSettings(settings, patch)).toThrow();
});
it('generates independent secrets, hashes deterministically and maps only metadata', () => {
  const first = generateEnrollmentToken();
  expect(first.token !== generateEnrollmentToken().token).toBe(true);
  for (const value of Object.values(first))
    expect(/^[a-f0-9]{64}$/.test(value)).toBe(true);
  expect(hashEnrollmentToken(first.token) === first.tokenHash).toBe(true);
  const response = tokenResponse(
    { ...row, tokenHash: first.tokenHash },
    settings,
    now,
  );
  expect(response).not.toHaveProperty('tokenHash');
  expect(response).not.toHaveProperty('token');
});
it('resolves default use limits and checks conditional permissions', () => {
  const context = {
    tenantId: 't',
    userId: 'u',
    requestId: null,
    permissions: [PermissionKey.ENROLLMENT_TOKENS_CREATE],
    systemRole: SystemRole.NONE,
  };
  const config = { ...settings, defaultTokenUses: 4 };
  const dto = { name: 'Test' };
  const single = resolveIssuance(settings, dto);
  expect(single.tokenType).toBe(Type.SINGLE_USE);
  for (const params of [
    { deviceId: 'id' },
    { tokenType: Type.SINGLE_USE },
    { maxUses: 1 },
  ])
    expect(resolveIssuance(config, { ...dto, ...params }).maxUses).toBe(1);
  for (const params of [{}, { maxUses: 2 }, { tokenType: Type.MULTI_USE }]) {
    const resolved = resolveIssuance(config, { ...dto, ...params });
    expect(resolved.tokenType).toBe(Type.MULTI_USE);
    expect(() => assertIssuancePermissions(context, resolved)).toThrow();
  }
  expect(() => assertIssuancePermissions(context, single, 'id')).toThrow();
  for (const params of [
    { tokenType: Type.MULTI_USE },
    { tokenType: Type.SINGLE_USE, maxUses: 2 },
    { deviceId: 'id', maxUses: 2 },
    { approvalMode: Approval.AUTOMATIC },
    { maxUses: 101 },
    { expiresInMinutes: 10081 },
  ])
    expect(() => resolveIssuance(settings, { ...dto, ...params })).toThrow();
  expect(() =>
    resolveIssuance(
      { ...settings, enrollmentMode: Mode.TOKEN_ONLY },
      { ...dto, deviceId: 'id' },
    ),
  ).toThrow();
});
for (const issued of Object.values(Mode))
  for (const current of Object.values(Mode)) {
    it(
      'intersects ' +
        issued +
        ' with ' +
        current +
        ' for all approval and serial settings',
      () => {
        for (const original of Object.values(Approval))
          for (const required of Object.values(Approval))
            for (const previous of [true, false])
              for (const serial of [true, false]) {
                const result = evaluateToken(
                  {
                    ...row,
                    enrollmentMode: issued,
                    approvalMode: original,
                    requireSerialNumber: previous,
                  },
                  {
                    ...settings,
                    enrollmentMode: current,
                    approvalMode: required,
                    requireSerialNumber: serial,
                  },
                  now,
                );
                const expected = [];
                if (![issued, current].includes(Mode.TOKEN_ONLY))
                  expected.push('EXISTING_ASSET');
                if (![issued, current].includes(Mode.PRE_REGISTERED_ONLY))
                  expected.push('NEW_ASSET');
                expect(result.effectivePaths).toEqual(expected);
                expect(result.isUsable).toBe(expected.length > 0);
                expect(result.effectiveApprovalMode).toBe(
                  [original, required].includes(Approval.MANUAL)
                    ? 'MANUAL'
                    : 'AUTOMATIC',
                );
                expect(result.effectiveRequireSerialNumber).toBe(
                  previous || serial,
                );
              }
      },
    );
  }
it('preserves terminal states and evaluates exact time boundaries', () => {
  const exhausted = { ...row, exhaustedAt: now };
  expect(evaluateToken(exhausted, settings, now)).toMatchObject({
    status: 'EXHAUSTED',
    remainingUses: 0,
  });
  expect(
    evaluateToken({ ...exhausted, expiryCeiling: now }, settings, now).status,
  ).toBe('EXPIRED');
  expect(
    evaluateToken(
      { ...exhausted, expiryCeiling: now, revokedAt: now },
      settings,
      now,
    ).status,
  ).toBe('REVOKED');
  expect(
    evaluateToken(row, { ...settings, maxTokenTtlMinutes: 1 }, now).status,
  ).toBe('EXPIRED');
  expect(
    evaluateToken(
      { ...row, usedCount: 4 },
      { ...settings, maxTokenUses: 2 },
      now,
    ).remainingUses,
  ).toBe(0);
  expect(
    evaluateToken(row, { ...settings, enabled: false }, now),
  ).toMatchObject({ status: 'ACTIVE', isUsable: false });
  expect(
    evaluateToken(
      { ...row, deviceId: 'bound' },
      { ...settings, enrollmentMode: Mode.HYBRID },
      now,
    ).effectivePaths,
  ).toEqual(['EXISTING_ASSET']);
});

it('retains the stricter independent approval requirement and projects safe capacity', () => {
  const strict = { ...settings, requireIndependentApproval: true };
  const relaxed = { ...settings, approvalMode: Approval.AUTOMATIC };
  const snapshot = resolveIssuance(strict, { name: 'test' });
  expect(snapshot.requireIndependentApproval).toBe(true);
  expect(() =>
    resolveIssuance(strict, { name: 'test', approvalMode: Approval.AUTOMATIC }),
  ).toThrow();
  expect(() =>
    proposeSettings(relaxed, { requireIndependentApproval: true }),
  ).toThrow();
  expect(
    proposeSettings(strict, { requireIndependentApproval: true }).changed,
  ).toEqual([]);
  expect(
    proposeSettings(relaxed, {
      approvalMode: Approval.MANUAL,
      requireIndependentApproval: true,
    }).changed,
  ).toContain('requireIndependentApproval');
  expect(
    validateSync(
      plainToInstance(UpdateEnrollmentSettingsDto, {
        requireIndependentApproval: null,
      }),
    ),
  ).not.toHaveLength(0);
  for (const response of [
    tokenResponse(
      {
        ...row,
        requireIndependentApproval: snapshot.requireIndependentApproval,
      },
      relaxed,
      now,
      2,
    ),
    tokenResponse({ ...row, approvalMode: Approval.AUTOMATIC }, strict, now, 2),
  ]) {
    expect(response).toMatchObject({
      remainingUses: 4,
      reservedCount: 2,
      availableUses: 2,
      effectiveRequireIndependentApproval: true,
      effectiveApprovalMode: 'MANUAL',
    });
    for (const field of ['token', 'tokenHash', 'publicKey', 'identifierDigest'])
      expect(response).not.toHaveProperty(field);
  }
  expect(
    tokenResponse({ ...row, expiryCeiling: now }, settings, now, 1),
  ).toMatchObject({ reservedCount: 0, availableUses: 0, status: 'EXPIRED' });
});
