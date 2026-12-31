import { Injectable } from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import { IsNull, MoreThan, Raw, type EntityManager } from 'typeorm';
import {
  CHALLENGE_TTL_SECONDS,
  EnrollmentChallengePurpose as Purpose,
  EnrollmentRequestStatus as State,
} from '../../constants/index.js';
import { DeviceEnrollmentChallenge as Challenge } from '../../entities/device-enrollment-challenge.entity.js';
import { DeviceEnrollmentRequest as Attempt } from '../../entities/device-enrollment-request.entity.js';
import { EnrollmentSessionService } from './enrollment-session.service.js';
import {
  binary,
  digest,
  limited,
  proofFailed,
  signingBytes,
  verifyProof,
  denied,
} from './protocol.js';
import type {
  VerifyEnrollmentDto,
  ChallengeResponseDto,
} from './enrollment.dto.js';

export async function decisionTime(manager: EntityManager) {
  const [row] = await manager.query<{ instant: Date }[]>(
    'SELECT clock_timestamp() AS instant',
  );
  return row.instant;
}
function matches(state: State, purpose: Purpose) {
  if (state === State.COMPLETED) return purpose === Purpose.ENROLLMENT_RECOVERY;
  return state === State.PENDING_VERIFICATION
    ? purpose === Purpose.INITIAL_VERIFICATION
    : state === State.PENDING_APPROVAL &&
        (purpose === Purpose.ENROLLMENT_RECOVERY ||
          purpose === Purpose.SESSION_RENEWAL);
}
@Injectable()
export class EnrollmentChallenges {
  constructor(private readonly sessions: EnrollmentSessionService) {}
  // Caller holds the request lock (or just inserted the request).
  async issue(
    m: EntityManager,
    row: Attempt,
    expiry: Date,
    now: Date,
    renew = false,
  ): Promise<ChallengeResponseDto> {
    const initial = row.status === State.PENDING_VERIFICATION;
    const purpose = initial
      ? Purpose.INITIAL_VERIFICATION
      : renew
        ? Purpose.SESSION_RENEWAL
        : Purpose.ENROLLMENT_RECOVERY;
    if (!matches(row.status, purpose)) denied();
    const binding = {
      tenantId: row.tenantId,
      enrollmentRequestId: row.id,
      purpose,
    };
    if (
      (await m.countBy(Challenge, {
        ...binding,
        consumedAt: IsNull(),
        expiresAt: MoreThan(now),
      })) >= 3
    )
      limited();
    const challenge = randomBytes(32),
      value = challenge.toString('base64url');
    const expiresAt = new Date(
      Math.min(
        now.getTime() + CHALLENGE_TTL_SECONDS * 1000,
        expiry.getTime(),
        (initial
          ? row.verificationExpiresAt
          : row.status === State.COMPLETED
            ? expiry
            : row.reservationExpiresAt!
        ).getTime(),
      ),
    );
    if (expiresAt <= now) denied();
    const entry = {
      ...binding,
      id: randomUUID(),
      challengeHash: digest(challenge),
      createdAt: now,
      expiresAt,
    };
    await m.insert(Challenge, entry);
    return {
      requestId: row.id,
      status: row.status,
      challengeId: entry.id,
      challenge: value,
      signingPayload: signingBytes(
        this.sessions.audience,
        row,
        entry,
        value,
      ).toString('base64url'),
      purpose,
      expiresIn: Math.ceil((expiresAt.getTime() - now.getTime()) / 1000),
      verificationExpiresAt: initial ? row.verificationExpiresAt : null,
    };
  }
  async preflight(m: EntityManager, id: string, dto: VerifyEnrollmentDto) {
    const hash = digest(binary(dto.challenge, 32, 32));
    const row = await m
      .createQueryBuilder(Attempt, 'r')
      .addSelect('r.publicKey')
      .where('r.id=:id', { id })
      .getOne();
    if (!row) proofFailed();
    const challenge = await m.findOneBy(Challenge, {
      id: dto.challengeId.toLowerCase(),
      tenantId: row.tenantId,
      enrollmentRequestId: id,
      challengeHash: hash,
      consumedAt: IsNull(),
      expiresAt: Raw((alias) => alias + ' > clock_timestamp()'),
    });
    if (!challenge || !matches(row.status, challenge.purpose)) proofFailed();
    verifyProof(
      row.publicKey,
      row.publicKeyFingerprint,
      signingBytes(this.sessions.audience, row, challenge, dto.challenge),
      dto.signature,
    );
    return { row, challenge, hash };
  }
  async consume(
    m: EntityManager,
    row: Attempt,
    proof: Awaited<ReturnType<EnrollmentChallenges['preflight']>>,
  ) {
    const { challenge, hash } = proof;
    if (
      row.publicKey !== proof.row.publicKey ||
      row.publicKeyFingerprint !== proof.row.publicKeyFingerprint ||
      row.installationId !== proof.row.installationId ||
      !matches(row.status, challenge.purpose)
    )
      proofFailed();
    const binding = {
      id: challenge.id,
      tenantId: row.tenantId,
      enrollmentRequestId: row.id,
      purpose: challenge.purpose,
      challengeHash: hash,
      consumedAt: IsNull(),
    };
    if (
      !(await m.findOne(Challenge, {
        where: binding,
        lock: { mode: 'pessimistic_write' },
      }))
    )
      proofFailed();
    // Observe database time after every lock wait, then enforce expiry again on update.
    const now = await decisionTime(m);
    const result = await m
      .createQueryBuilder()
      .update(Challenge)
      .set({ consumedAt: now })
      .where(binding)
      .andWhere('expires_at > clock_timestamp()')
      .execute();
    if (result.affected !== 1) proofFailed();
    return now;
  }
}
