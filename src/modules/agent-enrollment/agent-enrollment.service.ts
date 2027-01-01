import {
  CompletionService,
  outcome,
  recoveryUntil,
} from '../enrollment-requests/completion.service.js';
import { eligible, ended, manual } from '../enrollment-requests/eligibility.js';
import {
  ConflictException,
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource, In, IsNull, type EntityManager } from 'typeorm';
import {
  AuditAction as Action,
  AuditActorType as Actor,
  AuditResourceType,
  DeviceKeyAlgorithm,
  EnrollmentApprovalMode as Approval,
  EnrollmentRequestStatus as State,
  EnrollmentTokenStatus as Lifecycle,
  TenantStatus,
  VERIFICATION_TTL_MINUTES,
} from '../../constants/index.js';
import { Tenant } from '../../entities/tenant.entity.js';
import { Device } from '../../entities/device.entity.js';
import { DeviceEnrollmentRequest as Attempt } from '../../entities/device-enrollment-request.entity.js';
import { DeviceEnrollmentToken as Token } from '../../entities/device-enrollment-token.entity.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { getSettings } from '../enrollment-settings/enrollment-policy.js';
import { evaluateToken } from '../enrollment-tokens/token-policy.js';
import { hashEnrollmentToken } from '../enrollment-tokens/token-secret.js';
import { reservations } from '../enrollment-persistence/reservations.js';
import {
  canTransition,
  holdsReservation,
  reservationCapacity,
  reservationDeadline,
} from '../enrollment-persistence/request-lifecycle.js';
import { decisionTime } from '../enrollment-persistence/decision-time.js';
import { EnrollmentChallenges } from './enrollment-challenges.js';
import {
  EnrollmentSessionService,
  pollAfterSeconds,
} from './enrollment-session.service.js';
import {
  parseKey,
  observations,
  fingerprint,
  denied,
  proofFailed,
} from './protocol.js';
import type {
  SubmitEnrollmentDto,
  VerifyEnrollmentDto,
} from './enrollment.dto.js';

const lock = { mode: 'pessimistic_write' } as const;
type Policy = ReturnType<typeof evaluateToken>;
function conflict(code = 'ENROLLMENT_REQUEST_CONFLICT'): never {
  throw new ConflictException({ code, message: 'Enrollment request conflict' });
}
function unavailable(): never {
  throw new ForbiddenException({
    code: 'ENROLLMENT_PATH_UNAVAILABLE',
    message: 'Enrollment path unavailable',
  });
}
@Injectable()
export class AgentEnrollmentService {
  constructor(
    private readonly db: DataSource,
    private readonly completion: CompletionService,
    private readonly audit: AuditService,
    private readonly challenges: EnrollmentChallenges,
    private readonly sessions: EnrollmentSessionService,
  ) {}
  private record(
    m: EntityManager,
    row: Attempt,
    action: Action,
    actorType: Actor,
    requestId: string,
  ) {
    return this.audit.record(m, {
      tenantId: row.tenantId,
      actorId: null,
      actorType,
      action,
      resourceType: AuditResourceType.ENROLLMENT_REQUEST,
      resourceId: row.id,
      requestId,
      metadata: {
        status: row.status,
        approvalMode: row.approvalMode,
        requireIndependentApproval: row.requireIndependentApproval,
        reservationExpiresAt: row.reservationExpiresAt?.toISOString() ?? null,
      },
    });
  }
  private async scope(
    m: EntityManager,
    tenantId: string,
    deviceId: string | null,
    tokenId: string,
    source: { hash: string; serial: string | null } | { requestId: string },
  ) {
    const { hash, serial } =
      'hash' in source ? source : { hash: undefined, serial: null };
    const settings = await getSettings(m, tenantId, true).catch((error) => {
      if (error instanceof NotFoundException) denied();
      throw error;
    });
    // Approval can bind a new asset while this transaction waits for settings.
    // Read the committed binding before taking the device and token locks.
    if ('requestId' in source && !deviceId) {
      const current = await m.findOneBy(Attempt, {
        tenantId,
        id: source.requestId,
        enrollmentTokenId: tokenId,
      });
      if (!current) denied();
      deviceId = current.deviceId;
    }
    const device = deviceId
      ? await m.findOne(Device, { where: { tenantId, id: deviceId }, lock })
      : serial
        ? await m.findOne(Device, {
            where: { tenantId, serialNumber: serial },
            withDeleted: true,
            lock,
          })
        : null;
    const token = await m.findOne(Token, {
      where: {
        id: tokenId,
        tenantId,
        ...(hash ? { tokenHash: hash } : {}),
      },
      lock,
    });
    if (
      !token ||
      (deviceId && !device) ||
      (token.deviceId && token.deviceId !== deviceId) ||
      (hash && token.deviceId !== deviceId)
    )
      denied();
    return { settings, device, token };
  }
  private async current(m: EntityManager, source: Attempt) {
    const { tenantId, deviceId, enrollmentTokenId, id, installationId } =
      source;

    const scope = await this.scope(m, tenantId, deviceId, enrollmentTokenId, {
      requestId: id,
    });
    const row = await m
      .createQueryBuilder(Attempt, 'r')
      .addSelect('r.publicKey')
      .where({
        id,
        tenantId,
        deviceId: scope.device?.id ?? IsNull(),
        enrollmentTokenId,
        installationId,
      })
      .setLock('pessimistic_write')
      .getOne();
    if (!row) denied();
    return { ...scope, row };
  }
  private async capacity(
    m: EntityManager,
    token: Token,
    policy: Policy,
    now: Date,
  ) {
    const counts = await reservations(m, token.tenantId, [token], now);
    if (!reservationCapacity(policy, counts.get(token.id) ?? 0).availableUses)
      conflict('ENROLLMENT_CAPACITY_UNAVAILABLE');
  }
  async submit(dto: SubmitEnrollmentDto, header: string, correlation: string) {
    const tokenHash = hashEnrollmentToken(dto.enrollmentToken);
    const source = await this.db.manager.findOneBy(Token, { tokenHash });
    if (!source) denied();
    const { tenantId } = source;
    const { publicKey, publicKeyFingerprint } = parseKey(dto.publicKey);
    const installationId = dto.installationId.toLowerCase(),
      idempotencyKey = header.toLowerCase();
    const info = observations(dto.deviceInfo),
      requestFingerprint = fingerprint(
        installationId,
        publicKeyFingerprint,
        info,
      );
    return this.db.transaction(async (m) => {
      const { settings, device, token } = await this.scope(
        m,
        tenantId,
        source.deviceId,
        source.id,
        { hash: tokenHash, serial: info.serialNumber },
      );
      const deviceId = device?.id ?? null;
      const prior = await m.findOne(Attempt, {
        where: { tenantId, enrollmentTokenId: token.id, idempotencyKey },
        lock,
      });
      const pending =
        prior ??
        (await m.findOne(Attempt, {
          where: {
            tenantId,
            installationId,
            status: In([State.PENDING_VERIFICATION, State.PENDING_APPROVAL]),
          },
          lock,
        }));
      const now = await decisionTime(m),
        policy = evaluateToken(token, settings, now);
      if (policy.status !== Lifecycle.ACTIVE) denied();
      if (!settings.enabled) unavailable();
      if (prior && prior.requestFingerprint !== requestFingerprint)
        conflict('IDEMPOTENCY_CONFLICT');
      if (!eligible(device, policy, info.serialNumber)) unavailable();
      if (prior) {
        if (
          prior.deviceId !== deviceId ||
          prior.installationId !== installationId ||
          prior.publicKeyFingerprint !== publicKeyFingerprint ||
          ended(prior, policy, now) ||
          ![State.PENDING_VERIFICATION, State.PENDING_APPROVAL].includes(
            prior.status,
          )
        )
          conflict();
        return {
          created: false,
          body: await this.challenges.issue(
            m,
            prior,
            policy.effectiveExpiresAt,
            now,
          ),
        };
      }
      if (pending) {
        // Settings lock serializes every token mutation for this tenant.
        const previous = await m.findOneByOrFail(Token, {
          id: pending.enrollmentTokenId,
          tenantId,
        });
        const terminal = ended(
          pending,
          evaluateToken(previous, settings, now),
          now,
        );
        if (!terminal || !canTransition(pending.status, terminal)) conflict();
        pending.status = terminal;
        await m.update(
          Attempt,
          { id: pending.id, tenantId },
          {
            status: terminal,
            cancellationReason:
              terminal === State.CANCELLED ? 'AUTHORIZATION_INVALIDATED' : null,
          },
        );
        await this.record(
          m,
          pending,
          terminal === State.EXPIRED
            ? Action.ENROLLMENT_REQUEST_EXPIRED
            : Action.ENROLLMENT_REQUEST_CANCELLED,
          Actor.SYSTEM,
          correlation,
        );
      }
      await this.capacity(m, token, policy, now);
      const row = m.create(Attempt, {
        ...info,
        id: randomUUID(),
        tenantId,
        deviceId,
        enrollmentTokenId: token.id,
        idempotencyKey,
        installationId,
        requestFingerprint,
        publicKey,
        publicKeyFingerprint,
        keyAlgorithm: DeviceKeyAlgorithm.ECDSA_P256,
        status: State.PENDING_VERIFICATION,
        approvalMode:
          !token.deviceId && device
            ? Approval.MANUAL
            : policy.effectiveApprovalMode,
        requireIndependentApproval: policy.effectiveRequireIndependentApproval,
        createdAt: now,
        updatedAt: now,
        verificationExpiresAt: new Date(
          now.getTime() + VERIFICATION_TTL_MINUTES * 60000,
        ),
      });
      await m.insert(Attempt, row);
      const body = await this.challenges.issue(
        m,
        row,
        policy.effectiveExpiresAt,
        now,
      );
      await this.record(
        m,
        row,
        Action.ENROLLMENT_REQUEST_SUBMITTED,
        Actor.ENROLLMENT_ATTEMPT,
        correlation,
      );
      return { created: true, body };
    });
  }
  async challenge(id: string, installationId: string, session?: string) {
    if (session && session !== installationId) denied();
    const source = await this.db.manager.findOneBy(Attempt, {
      id,
      installationId,
    });
    if (!source) denied();
    return this.db.transaction(async (m) => {
      const { settings, device, token, row } = await this.current(m, source);
      const now = await decisionTime(m),
        policy = evaluateToken(token, settings, now);
      if (row.status === State.COMPLETED) {
        await outcome(m, row, now);
        return this.challenges.issue(m, row, recoveryUntil(row), now);
      }
      if (
        ended(row, policy, now) ||
        !eligible(device, policy, row.serialNumber) ||
        (!settings.enabled && row.status !== State.PENDING_APPROVAL)
      )
        denied();
      return this.challenges.issue(
        m,
        row,
        policy.effectiveExpiresAt,
        now,
        !!session,
      );
    });
  }
  async verify(id: string, dto: VerifyEnrollmentDto, correlation: string) {
    const proof = await this.challenges.preflight(this.db.manager, id, dto);
    const verified = await this.db.transaction(async (m) => {
      const { settings, device, token, row } = await this.current(m, proof.row);
      const now = await this.challenges.consume(m, row, proof);
      if (row.status === State.COMPLETED) {
        await outcome(m, row, now);
        return {
          installationId: row.installationId,
          deadline: recoveryUntil(row),
          completed: true,
        };
      }
      const policy = evaluateToken(token, settings, now);
      if (
        ended(row, policy, now) ||
        !eligible(device, policy, row.serialNumber)
      )
        proofFailed();
      if (row.status === State.PENDING_APPROVAL) {
        if (
          !holdsReservation(row, policy.status, policy.effectiveExpiresAt, now)
        )
          proofFailed();
        return {
          installationId: row.installationId,
          deadline: new Date(
            Math.min(
              row.reservationExpiresAt!.getTime(),
              policy.effectiveExpiresAt.getTime(),
            ),
          ),
        };
      }
      const requiresReview = manual(row, policy);
      if (
        !policy.isUsable ||
        !canTransition(
          row.status,
          requiresReview ? State.PENDING_APPROVAL : State.COMPLETED,
        )
      )
        unavailable();
      if (!requiresReview) {
        row.verifiedAt = now;
        await this.record(
          m,
          row,
          Action.ENROLLMENT_REQUEST_VERIFIED,
          Actor.VERIFIED_INSTALLATION,
          correlation,
        );
        const result = await this.completion.complete(
          m,
          { row, token, settings, device },
          { kind: 'automatic', challengeExpiry: proof.challenge.expiresAt },
          correlation,
        );
        return {
          installationId: row.installationId,
          deadline: new Date(result.enrolledAt.getTime() + 86400000),
          completed: true,
        };
      }
      await this.capacity(m, token, policy, now);
      const deadline = reservationDeadline(now, policy.effectiveExpiresAt);
      if (deadline <= now) proofFailed();
      const patch = {
        verifiedAt: now,
        reservedAt: now,
        approvalMode: Approval.MANUAL,
        reservationExpiresAt: deadline,
        status: State.PENDING_APPROVAL,
        requireIndependentApproval:
          row.requireIndependentApproval ||
          policy.effectiveRequireIndependentApproval,
      };
      const updated = await m.update(
        Attempt,
        { id, tenantId: row.tenantId, status: State.PENDING_VERIFICATION },
        patch,
      );
      if (updated.affected !== 1) conflict();
      await this.record(
        m,
        Object.assign(row, patch),
        Action.ENROLLMENT_REQUEST_VERIFIED,
        Actor.VERIFIED_INSTALLATION,
        correlation,
      );
      return { installationId: row.installationId, deadline };
    });
    const session = this.sessions.issue(
      id,
      verified.installationId,
      verified.deadline,
    );
    if (verified.completed)
      return {
        requestId: id,
        status: State.COMPLETED,
        accessToken: session.accessToken,
        expiresIn: session.expiresIn,
        tokenType: session.tokenType,
        recoveryExpiresAt: verified.deadline,
      };
    return session;
  }
  status(id: string, installationId: string) {
    return this.db.transaction('REPEATABLE READ', async (m) => {
      const row = await m.findOneBy(Attempt, { id, installationId });
      if (!row || !row.verifiedAt || row.status === State.PENDING_VERIFICATION)
        denied();
      const { tenantId } = row;
      const token = await m.findOneBy(Token, {
        tenantId,
        id: row.enrollmentTokenId,
      });
      const tenant = await m.findOneBy(Tenant, {
        id: tenantId,
        status: TenantStatus.ACTIVE,
      });
      if (!tenant || !token) denied();
      if (row.status === State.COMPLETED)
        return outcome(m, row, await decisionTime(m));
      const device = row.deviceId
        ? await m.findOneBy(Device, { tenantId, id: row.deviceId })
        : null;
      if (
        (row.deviceId && !device) ||
        (token.deviceId && token.deviceId !== row.deviceId)
      )
        denied();
      const settings = await getSettings(m, tenantId);
      const now = await decisionTime(m),
        policy = evaluateToken(token, settings, now);
      const status =
        row.status === State.PENDING_APPROVAL
          ? (ended(row, policy, now) ?? row.status)
          : row.status;
      const pending = status === State.PENDING_APPROVAL;
      return {
        requestId: id,
        status,
        reservationExpiresAt: pending
          ? new Date(
              Math.min(
                row.reservationExpiresAt!.getTime(),
                policy.effectiveExpiresAt.getTime(),
              ),
            )
          : null,
        paused:
          pending &&
          (!settings.enabled || !eligible(device, policy, row.serialNumber)),
        pollAfterSeconds,
      };
    });
  }
}
