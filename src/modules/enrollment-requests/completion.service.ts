import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { IsNull, type EntityManager } from 'typeorm';
import {
  AuditAction as Action,
  AuditActorType as Actor,
  AuditResourceType as Resource,
  DeviceStatus,
  DeviceKeyAlgorithm,
  EnrollmentRequestStatus as State,
  DeviceCredentialStatus,
  DeviceEnrollmentStatus,
} from '../../constants/index.js';
import { isUniqueViolation } from '../../database/utils/database-error.utils.js';
import { Device } from '../../entities/device.entity.js';
import { DeviceEnrollment as Enrollment } from '../../entities/device-enrollment.entity.js';
import { DeviceCredential as Credential } from '../../entities/device-credential.entity.js';
import { DeviceOwnershipClaim as Claim } from '../../entities/device-ownership-claim.entity.js';
import { DeviceEnrollmentRequest as Attempt } from '../../entities/device-enrollment-request.entity.js';
import { DeviceEnrollmentToken as Token } from '../../entities/device-enrollment-token.entity.js';
import type { TenantEnrollmentSettings as Settings } from '../../entities/tenant-enrollment-settings.entity.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { parseKey, denied } from '../agent-enrollment/protocol.js';
import { decisionTime } from '../agent-enrollment/enrollment-challenges.js';
import { evaluateToken } from '../enrollment-tokens/token-policy.js';
import { OwnershipService } from './ownership.service.js';
import { checkCompletion, conflict, independent } from './eligibility.js';
export type Scope = {
  row: Attempt;
  token: Token;
  device: Device | null;
  settings: Settings;
};
export const recoveryUntil = (row: Attempt) =>
  new Date(row.completedAt!.getTime() + 86400000);
type Decision =
  | { kind: 'manual'; reviewer: string; bulk: boolean }
  | { kind: 'automatic'; challengeExpiry: Date };
@Injectable()
export class CompletionService {
  constructor(
    private readonly ownership: OwnershipService,
    private readonly audit: AuditService,
  ) {}
  async complete(
    m: EntityManager,
    scope: Scope,
    decision: Decision,
    requestId: string | null,
  ) {
    if (!m.queryRunner?.isTransactionActive)
      throw Error('Enrollment requires an active transaction');
    try {
      return await this.finalize(m, scope, decision, requestId);
    } catch (error) {
      if (
        [
          'uq_enrollment_active_device',
          'uq_enrollment_active_installation',
          'uq_enrollment_request',
          'uq_credential_active',
          'uq_credential_active_key',
          'uq_claim_active',
          'uq_devices_tenant_serial_number',
        ].some((name) => isUniqueViolation(error, name))
      )
        conflict();
      throw error;
    }
  }
  private async finalize(
    m: EntityManager,
    { row, token, device, settings }: Scope,
    decision: Decision,
    requestId: string | null,
  ) {
    const { tenantId, installationId } = row;
    const automatic = decision.kind === 'automatic',
      actorId = automatic ? null : decision.reviewer;
    if (
      token.tenantId !== tenantId ||
      settings.tenantId !== tenantId ||
      token.id !== row.enrollmentTokenId ||
      row.deviceId !== (device?.id ?? null) ||
      (device && device.tenantId !== tenantId) ||
      (token.deviceId && token.deviceId !== row.deviceId) ||
      row.keyAlgorithm !== DeviceKeyAlgorithm.ECDSA_P256 ||
      !row.verifiedAt
    )
      conflict();
    const required =
      row.requireIndependentApproval ||
      settings.requireIndependentApproval ||
      token.requireIndependentApproval;
    if (!automatic) independent(required, token.createdBy, decision.reviewer);
    if (automatic && device && !token.deviceId) conflict();
    const key = parseKey(row.publicKey);
    if (key.publicKeyFingerprint !== row.publicKeyFingerprint) conflict();
    const evidence = await this.ownership.coordinate(
      m,
      row.serialNumber,
      row.publicKeyFingerprint,
      tenantId,
      row.deviceId,
    );
    if (
      !device &&
      row.serialNumber &&
      (await m.exists(Device, {
        where: { tenantId, serialNumber: row.serialNumber },
        withDeleted: true,
      }))
    )
      conflict();
    if (
      device &&
      (await m.existsBy(Enrollment, { tenantId, deviceId: device.id }))
    )
      conflict('DEVICE_ALREADY_ENROLLED');
    if (
      await m.existsBy(Credential, {
        publicKeyFingerprint: row.publicKeyFingerprint,
        status: DeviceCredentialStatus.ACTIVE,
      })
    )
      conflict();
    const now = await decisionTime(m),
      policy = evaluateToken(token, settings, now);
    if (automatic && now >= decision.challengeExpiry)
      conflict('ENROLLMENT_REQUEST_EXPIRED');
    checkCompletion(
      row,
      device,
      policy,
      now,
      automatic,
      !automatic && decision.bulk,
    );
    // Manual attempts only yield to earlier live holders. Automatic attempts yield to all.
    const holders = m
      .createQueryBuilder(Attempt, 'r')
      .where(
        'r.tenantId=:tenantId AND r.enrollmentTokenId=:tokenId AND r.status=:status AND r.reserved_at <= :now AND r.reservation_expires_at > :now',
        { tenantId, tokenId: token.id, status: State.PENDING_APPROVAL, now },
      );
    if (!automatic)
      holders.andWhere(
        '(r.reserved_at,r.id)<(SELECT reserved_at,id FROM device_enrollment_requests WHERE id=:id AND tenant_id=:tenantId)',
        { id: row.id },
      );
    if ((await holders.getCount()) >= policy.remainingUses)
      conflict('ENROLLMENT_CAPACITY_UNAVAILABLE');
    const deviceId = device?.id ?? randomUUID(),
      enrollmentId = randomUUID(),
      credentialId = randomUUID();
    const record = (
      action: Action,
      resourceType: Resource,
      resourceId: string,
    ) =>
      this.audit.record(m, {
        tenantId,
        actorId,
        actorType: automatic ? Actor.VERIFIED_INSTALLATION : Actor.USER,
        action,
        resourceType,
        resourceId,
        requestId,
        metadata: {
          enrollmentRequestId: row.id,
          deviceId,
          enrollmentId,
          automatic,
          newAsset: !device,
        },
      });
    if (!device) {
      await m.insert(Device, {
        id: deviceId,
        tenantId,
        name: 'Android ' + deviceId.slice(0, 8),
      });
      const linked = await m.update(
        Attempt,
        { id: row.id, tenantId, deviceId: IsNull() },
        { deviceId },
      );
      if (linked.affected !== 1) conflict();
      await record(Action.DEVICE_REGISTERED, Resource.DEVICE, deviceId);
    }
    await m.insert(Enrollment, {
      id: enrollmentId,
      tenantId,
      deviceId,
      enrollmentRequestId: row.id,
      installationId,
      enrolledAt: now,
    });
    await m.insert(Credential, {
      id: credentialId,
      tenantId,
      enrollmentId,
      publicKey: key.publicKey,
      publicKeyFingerprint: key.publicKeyFingerprint,
      algorithm: row.keyAlgorithm,
      issuedAt: now,
    });
    if (evidence) {
      const claimId = randomUUID();
      await m.insert(Claim, {
        ...evidence,
        id: claimId,
        tenantId,
        deviceId,
        claimedAt: now,
      });
      await record(
        Action.DEVICE_OWNERSHIP_CLAIM_CREATED,
        Resource.DEVICE_OWNERSHIP_CLAIM,
        claimId,
      );
    }
    const activated = await m.update(
      Device,
      {
        tenantId,
        id: deviceId,
        status: DeviceStatus.PENDING_ENROLLMENT,
        firstEnrolledAt: IsNull(),
        deletedAt: IsNull(),
      },
      { status: DeviceStatus.ACTIVE, firstEnrolledAt: now },
    );
    if (activated.affected !== 1) conflict('DEVICE_NOT_ELIGIBLE');
    const usedCount = token.usedCount + 1;
    const result = await m.update(
      Token,
      {
        tenantId,
        id: token.id,
        usedCount: token.usedCount,
        revokedAt: IsNull(),
        exhaustedAt: IsNull(),
      },
      {
        usedCount,
        exhaustedAt: usedCount >= policy.effectiveMaxUses ? now : null,
      },
    );
    if (result.affected !== 1) conflict('ENROLLMENT_CAPACITY_UNAVAILABLE');
    const completed = await m.update(
      Attempt,
      { id: row.id, tenantId, deviceId, status: row.status },
      {
        status: State.COMPLETED,
        verifiedAt: row.verifiedAt,
        completedAt: now,
        reviewedBy: actorId,
        reviewedAt: automatic ? null : now,
        requireIndependentApproval: required,
      },
    );
    if (completed.affected !== 1) conflict('ENROLLMENT_REQUEST_NOT_APPROVABLE');
    await record(
      Action.ENROLLMENT_REQUEST_APPROVED,
      Resource.ENROLLMENT_REQUEST,
      row.id,
    );
    await record(
      Action.DEVICE_ENROLLED,
      Resource.DEVICE_ENROLLMENT,
      enrollmentId,
    );
    await record(
      Action.DEVICE_CREDENTIAL_REGISTERED,
      Resource.DEVICE_CREDENTIAL,
      credentialId,
    );
    return {
      requestId: row.id,
      deviceId,
      enrollmentId,
      status: State.COMPLETED,
      deviceStatus: DeviceStatus.ACTIVE,
      enrolledAt: now,
    };
  }
}
export async function outcome(m: EntityManager, row: Attempt, now: Date) {
  if (
    row.status !== State.COMPLETED ||
    !row.completedAt ||
    !row.deviceId ||
    now >= recoveryUntil(row)
  )
    denied();
  const { tenantId, deviceId, installationId } = row;
  const enrollment = await m.findOneBy(Enrollment, {
    tenantId,
    deviceId,
    installationId,
    enrollmentRequestId: row.id,
    status: DeviceEnrollmentStatus.ACTIVE,
  });
  if (
    !enrollment ||
    !(await m.existsBy(Device, {
      id: deviceId,
      tenantId,
      status: DeviceStatus.ACTIVE,
    }))
  )
    denied();
  const credential = await m.findOneBy(Credential, {
    tenantId,
    enrollmentId: enrollment.id,
    status: DeviceCredentialStatus.ACTIVE,
    publicKeyFingerprint: row.publicKeyFingerprint,
    algorithm: row.keyAlgorithm,
  });
  if (!credential || (credential.expiresAt && now >= credential.expiresAt))
    denied();
  return {
    requestId: row.id,
    status: State.COMPLETED,
    deviceId,
    enrollmentId: enrollment.id,
    credentialId: credential.id,
    enrolledAt: enrollment.enrolledAt,
  };
}
