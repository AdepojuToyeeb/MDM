import {
  ConflictException,
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource, In, type EntityManager } from 'typeorm';
import {
  AuditAction as Action,
  AuditActorType as Actor,
  AuditResourceType,
  DeviceKeyAlgorithm,
  DeviceStatus,
  EnrollmentApprovalMode as Approval,
  EnrollmentPath,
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
  isRequestExpired,
  reservationCapacity,
  reservationDeadline,
} from '../enrollment-persistence/request-lifecycle.js';
import { EnrollmentChallenges, decisionTime } from './enrollment-challenges.js';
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
  StatusResponseDto,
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
function eligible(
  device: Device,
  policy: Policy,
  serial: string | null,
  request?: Attempt,
) {
  return (
    device.status === DeviceStatus.PENDING_ENROLLMENT &&
    !device.firstEnrolledAt &&
    policy.effectivePaths.includes(EnrollmentPath.EXISTING_ASSET) &&
    (policy.effectiveApprovalMode === Approval.MANUAL ||
      request?.approvalMode === Approval.MANUAL) &&
    (!policy.effectiveRequireSerialNumber ||
      !!(serial && device.serialNumber)) &&
    (!serial || !device.serialNumber || device.serialNumber === serial)
  );
}
function ended(row: Attempt, policy: Policy, now: Date) {
  if (
    policy.status === Lifecycle.REVOKED ||
    policy.status === Lifecycle.EXHAUSTED
  )
    return State.CANCELLED;
  if (
    policy.status === Lifecycle.EXPIRED ||
    isRequestExpired(row, policy.effectiveExpiresAt, now)
  )
    return State.EXPIRED;
  return null;
}
@Injectable()
export class AgentEnrollmentService {
  constructor(
    private readonly db: DataSource,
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
    deviceId: string,
    tokenId: string,
    hash?: string,
  ) {
    const settings = await getSettings(m, tenantId, true).catch((error) => {
      if (error instanceof NotFoundException) denied();
      throw error;
    });
    const device = await m.findOne(Device, {
      where: { tenantId, id: deviceId },
      lock,
    });
    const token = await m.findOne(Token, {
      where: {
        id: tokenId,
        tenantId,
        deviceId,
        ...(hash ? { tokenHash: hash } : {}),
      },
      lock,
    });
    if (!token || !device) denied();
    return { settings, device, token };
  }
  private async current(m: EntityManager, source: Attempt) {
    const { tenantId, deviceId, enrollmentTokenId, id, installationId } =
      source;
    if (!deviceId) denied();
    const scope = await this.scope(m, tenantId, deviceId, enrollmentTokenId);
    const row = await m
      .createQueryBuilder(Attempt, 'r')
      .addSelect('r.publicKey')
      .where({ id, tenantId, deviceId, enrollmentTokenId, installationId })
      .setLock('pessimistic_write')
      .getOne();
    if (!row || row.approvalMode !== Approval.MANUAL) denied();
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
    const { tenantId, deviceId } = source;
    if (!deviceId) unavailable();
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
        deviceId,
        source.id,
        tokenHash,
      );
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
      if (!eligible(device, policy, info.serialNumber, prior ?? undefined))
        unavailable();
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
        approvalMode: policy.effectiveApprovalMode,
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
      if (
        ended(row, policy, now) ||
        !eligible(device, policy, row.serialNumber, row) ||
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
      const policy = evaluateToken(token, settings, now);
      if (
        ended(row, policy, now) ||
        !eligible(device, policy, row.serialNumber, row)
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
      if (
        !policy.isUsable ||
        !canTransition(row.status, State.PENDING_APPROVAL)
      )
        unavailable();
      await this.capacity(m, token, policy, now);
      const deadline = reservationDeadline(now, policy.effectiveExpiresAt);
      if (deadline <= now) proofFailed();
      const patch = {
        verifiedAt: now,
        reservedAt: now,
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
    return this.sessions.issue(id, verified.installationId, verified.deadline);
  }
  status(id: string, installationId: string): Promise<StatusResponseDto> {
    return this.db.transaction('REPEATABLE READ', async (m) => {
      const row = await m.findOneBy(Attempt, { id, installationId });
      if (
        !row ||
        !row.verifiedAt ||
        !row.deviceId ||
        row.status === State.COMPLETED ||
        row.status === State.PENDING_VERIFICATION
      )
        denied();
      const { tenantId } = row;
      const token = await m.findOneBy(Token, {
        tenantId,
        id: row.enrollmentTokenId,
        deviceId: row.deviceId,
      });
      const tenant = await m.findOneBy(Tenant, {
        id: tenantId,
        status: TenantStatus.ACTIVE,
      });
      const device = await m.findOneBy(Device, { tenantId, id: row.deviceId });
      if (!token || !tenant || !device) denied();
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
          (!settings.enabled ||
            !eligible(device, policy, row.serialNumber, row)),
        pollAfterSeconds,
      };
    });
  }
}
