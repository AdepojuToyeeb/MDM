import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import { isUUID } from 'class-validator';
import { EnrollmentRequestStatus as State } from '../../constants/index.js';
import type { SessionResponseDto } from './enrollment.dto.js';
export const pollAfterSeconds = 5;
function reject(): never {
  throw new UnauthorizedException({
    message: 'Invalid enrollment session',
    code: 'ENROLLMENT_SESSION_INVALID',
  });
}
@Injectable()
export class EnrollmentSessionService {
  readonly audience: string;
  private readonly issuer: string;
  private readonly jwt?: JwtService;
  constructor(config: ConfigService) {
    this.audience = config.getOrThrow<string>('ENROLLMENT_JWT_AUDIENCE');
    this.issuer = config.getOrThrow<string>('ENROLLMENT_JWT_ISSUER');
    const secret = config.get<string>('ENROLLMENT_JWT_SECRET');
    if (secret && /^[0-9a-f]{64}$/i.test(secret))
      this.jwt = new JwtService({ secret: Buffer.from(secret, 'hex') });
  }
  issue(
    requestId: string,
    installationId: string,
    reservationExpiresAt: Date,
  ): SessionResponseDto {
    const iat = Math.floor(Date.now() / 1000);
    const expiresIn = Math.min(
      900,
      Math.floor(reservationExpiresAt.getTime() / 1000) - iat,
    );
    if (!this.jwt || expiresIn <= 0) reject();
    const accessToken = this.jwt.sign(
      { sub: requestId, installationId, purpose: 'ENROLLMENT_STATUS', iat },
      {
        header: { alg: 'HS256', typ: 'enrollment+jwt' },
        algorithm: 'HS256',
        audience: this.audience,
        issuer: this.issuer,
        jwtid: randomUUID(),
        expiresIn,
      },
    );
    return {
      requestId,
      status: State.PENDING_APPROVAL,
      accessToken,
      tokenType: 'Bearer',
      expiresIn,
      reservationExpiresAt,
      pollAfterSeconds,
    };
  }
  authenticate(header: string | undefined, id: string): string {
    const token = header?.match(/^Bearer ([\w.-]+)$/i)?.[1];
    if (!this.jwt || !token || token.length > 2048) reject();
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
        meta.typ !== 'enrollment+jwt' ||
        p.aud !== this.audience ||
        p.purpose !== 'ENROLLMENT_STATUS' ||
        p.sub !== id ||
        !isUUID(id) ||
        typeof p.installationId !== 'string' ||
        !isUUID(p.installationId) ||
        !isUUID(p.jti) ||
        typeof p.exp !== 'number' ||
        typeof p.iat !== 'number' ||
        !Number.isInteger(p.exp) ||
        !Number.isInteger(p.iat) ||
        p.iat > Math.floor(Date.now() / 1000) ||
        p.exp <= p.iat ||
        p.exp - p.iat > 900
      )
        reject();
      return p.installationId;
    } catch {
      return reject();
    }
  }
}
