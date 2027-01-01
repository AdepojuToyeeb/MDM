import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import { isUUID } from 'class-validator';
import type { DeviceIdentity, DeviceTokenResponse } from './device-auth.dto.js';
export function denied(): never {
  throw new UnauthorizedException({
    code: 'DEVICE_AUTH_FAILED',
    message: 'Device authentication failed',
  });
}
const purpose = 'DEVICE_ACCESS';
@Injectable()
export class DeviceTokens {
  private readonly jwt?: JwtService;
  readonly audience: string;
  private readonly issuer: string;
  constructor(config: ConfigService) {
    this.issuer = config.getOrThrow<string>('DEVICE_JWT_ISSUER');
    this.audience = config.getOrThrow<string>('DEVICE_JWT_AUDIENCE');
    if (config.get('AGENT_AUTH_ENABLED') === true)
      this.jwt = new JwtService({
        secret: Buffer.from(
          config.getOrThrow<string>('DEVICE_JWT_SECRET'),
          'hex',
        ),
      });
  }
  issue(
    identity: DeviceIdentity,
    now: Date,
    expiresAt: Date | null,
  ): DeviceTokenResponse {
    const iat = Math.floor(now.getTime() / 1000);
    const expiresIn = expiresAt
      ? Math.min(900, Math.floor(expiresAt.getTime() / 1000) - iat)
      : 900;
    if (!this.jwt || expiresIn <= 0) denied();
    const { deviceId, tenantId, enrollmentId, credentialId, installationId } =
      identity;
    const accessToken = this.jwt.sign(
      {
        sub: deviceId,
        tenantId,
        enrollmentId,
        credentialId,
        installationId,
        iat,
        purpose,
      },
      {
        issuer: this.issuer,
        audience: this.audience,
        algorithm: 'HS256',
        header: { alg: 'HS256', typ: 'device+jwt' },
        jwtid: randomUUID(),
        expiresIn,
      },
    );
    return { accessToken, tokenType: 'Bearer', expiresIn };
  }
  authenticate(header: string | undefined): DeviceIdentity {
    const token = header?.match(/^Bearer ([\w.-]{1,2048})$/i)?.[1];
    if (!token || !this.jwt) denied();
    try {
      const { header: meta, payload: p } = this.jwt.verify<{
        header: { typ: string };
        payload: Record<string, unknown>;
      }>(token, {
        algorithms: ['HS256'],
        issuer: this.issuer,
        audience: this.audience,
        complete: true,
      });
      if (
        meta.typ !== 'device+jwt' ||
        p.iss !== this.issuer ||
        p.aud !== this.audience ||
        p.purpose !== purpose ||
        typeof p.exp !== 'number' ||
        typeof p.iat !== 'number' ||
        !Number.isSafeInteger(p.exp) ||
        !Number.isSafeInteger(p.iat) ||
        p.iat > Math.floor(Date.now() / 1000) ||
        p.exp <= p.iat ||
        p.exp - p.iat > 900
      )
        denied();
      const uuid = (v: unknown) =>
        typeof v === 'string' && isUUID(v) ? v.toLowerCase() : denied();
      uuid(p.jti);
      return {
        deviceId: uuid(p.sub),
        tenantId: uuid(p.tenantId),
        installationId: uuid(p.installationId),
        enrollmentId: uuid(p.enrollmentId),
        credentialId: uuid(p.credentialId),
      };
    } catch {
      return denied();
    }
  }
}
