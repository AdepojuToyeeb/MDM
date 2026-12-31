import { createHash, createPublicKey, verify } from 'node:crypto';
import {
  BadRequestException,
  UnauthorizedException,
  HttpException,
} from '@nestjs/common';
import type { DeviceEnrollmentRequest as Attempt } from '../../entities/device-enrollment-request.entity.js';
import type { EnrollmentChallengePurpose } from '../../constants/index.js';
import type { EnrollmentDeviceInfoDto } from './enrollment.dto.js';

export function invalid(): never {
  throw new BadRequestException({
    code: 'INVALID_ENROLLMENT_REQUEST',
    message: 'Invalid enrollment request',
  });
}
export function denied(): never {
  throw new UnauthorizedException({
    code: 'INVALID_ENROLLMENT_AUTHORIZATION',
    message: 'Enrollment authorization unavailable',
  });
}
export function proofFailed(): never {
  throw new UnauthorizedException({
    code: 'INVALID_ENROLLMENT_PROOF',
    message: 'Invalid enrollment proof',
  });
}
export function limited(): never {
  throw new HttpException(
    { code: 'RATE_LIMIT_EXCEEDED', message: 'Retry later' },
    429,
  );
}
export function digest(bytes: Buffer | string) {
  return createHash('sha256').update(bytes).digest('hex');
}
export function binary(input: string, min: number, max: number) {
  if (
    typeof input !== 'string' ||
    input.length > Math.ceil((max * 4) / 3) ||
    !/^[-_A-Za-z0-9]+$/.test(input)
  )
    invalid();
  const bytes = Buffer.from(input, 'base64url');
  if (
    bytes.length < min ||
    bytes.length > max ||
    bytes.toString('base64url') !== input
  )
    invalid();
  return bytes;
}
export function parseKey(input: string) {
  const bytes = binary(input, 91, 91);
  try {
    const key = createPublicKey({ key: bytes, type: 'spki', format: 'der' });
    const der = key.export({ type: 'spki', format: 'der' });
    if (
      key.asymmetricKeyType !== 'ec' ||
      key.asymmetricKeyDetails?.namedCurve !== 'prime256v1' ||
      !der.equals(bytes)
    )
      invalid();
    return {
      key,
      publicKey: der.toString('base64url'),
      publicKeyFingerprint: digest(der),
    };
  } catch {
    return invalid();
  }
}
export function observations(info: EnrollmentDeviceInfoDto) {
  return {
    manufacturer: info.manufacturer ?? null,
    model: info.model ?? null,
    serialNumber: info.serialNumber ?? null,
    androidVersion: info.androidVersion ?? null,
    sdkVersion: info.sdkVersion ?? null,
    agentVersion: info.agentVersion ?? null,
  };
}
export function fingerprint(
  installationId: string,
  key: string,
  info: EnrollmentDeviceInfoDto,
) {
  return digest(
    JSON.stringify([installationId.toLowerCase(), key, observations(info)]),
  );
}
export function signingBytes(
  audience: string,
  row: Pick<Attempt, 'id' | 'installationId' | 'publicKeyFingerprint'>,
  challenge: { id: string; purpose: EnrollmentChallengePurpose },
  value: string,
) {
  return Buffer.from(
    [
      'MDM-ENROLLMENT-V1',
      challenge.purpose,
      audience,
      row.id,
      challenge.id,
      row.installationId,
      row.publicKeyFingerprint,
      value,
    ].join('\n'),
    'utf8',
  );
}
export function verifyProof(
  publicKey: string,
  fingerprint: string,
  payload: Buffer,
  signature: string,
) {
  const bytes = binary(signature, 8, 72);
  if (bytes[0] !== 0x30 || bytes[1] !== bytes.length - 2) invalid();
  const parsed = parseKey(publicKey);
  if (parsed.publicKeyFingerprint !== fingerprint) proofFailed();
  try {
    if (
      verify('sha256', payload, { key: parsed.key, dsaEncoding: 'der' }, bytes)
    )
      return;
  } catch {
    proofFailed();
  }
  proofFailed();
}
