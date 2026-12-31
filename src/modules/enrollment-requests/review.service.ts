import { Injectable, ForbiddenException, HttpException } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import {
  AuditActorType,
  AuditAction,
  AuditResourceType,
  PermissionKey as P,
  EnrollmentRequestStatus as State,
  SystemRole,
  UserStatus,
  MembershipStatus,
  DeviceStatus,
} from '../../constants/index.js';
import { assertPermission } from '../../common/utils/auth.util.js';
import type { TenantAccessContext as Context } from '../../common/types/tenants.type.js';
import { User } from '../../entities/user.entity.js';
import { TenantMembership } from '../../entities/tenant-membership.entity.js';
import { Role } from '../../entities/role.entity.js';
import { RolePermission } from '../../entities/role-permission.entity.js';
import { Device } from '../../entities/device.entity.js';
import { DeviceEnrollmentRequest as Attempt } from '../../entities/device-enrollment-request.entity.js';
import { DeviceEnrollmentToken as Token } from '../../entities/device-enrollment-token.entity.js';
import { DeviceEnrollment as Enrollment } from '../../entities/device-enrollment.entity.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { getSettings } from '../enrollment-settings/enrollment-policy.js';
import { evaluateToken } from '../enrollment-tokens/token-policy.js';
import { decisionTime } from '../agent-enrollment/enrollment-challenges.js';
import { conflict, ended, independent } from './eligibility.js';
import { missing } from './enrollment-reads.service.js';
import { CompletionService } from './completion.service.js';
import type {
  RejectDto,
  CancelDto,
  BulkItemDto,
  BulkDto,
} from './review.dto.js';
const lock = { mode: 'pessimistic_write' } as const;
const read = { mode: 'pessimistic_read' } as const;
function forbidden(): never {
  throw new ForbiddenException({
    code: 'INSUFFICIENT_PERMISSIONS',
    message: 'Insufficient permissions',
  });
}
async function authorize(m: EntityManager, ctx: Context, permissions: P[]) {
  const { tenantId, userId } = ctx;
  const user = await m.findOne(User, {
    where: { id: userId, status: UserStatus.ACTIVE },
    lock: read,
  });
  if (!user || user.systemRole !== ctx.systemRole) forbidden();
  if (user.systemRole === SystemRole.SYSTEM_ADMIN) return;
  const membership = await m.findOne(TenantMembership, {
    where: { userId, tenantId, status: MembershipStatus.ACTIVE },
    lock: read,
  });
  if (!membership) forbidden();
  const role = await m.findOne(Role, {
    where: { tenantId, id: membership.roleId },
    lock: read,
  });
  if (!role) forbidden();
  const grants = await m.find(RolePermission, {
    where: { roleId: role.id },
    relations: { permission: true },
  });
  if (!permissions.every((p) => grants.some((g) => g.permission?.key === p)))
    forbidden();
}
type Operation =
  | { kind: 'approve'; bulk: boolean }
  | { kind: 'reject'; body: RejectDto }
  | { kind: 'cancel'; body: CancelDto };
@Injectable()
export class ReviewService {
  constructor(
    private readonly db: DataSource,
    private readonly completion: CompletionService,
    private readonly audit: AuditService,
  ) {}
  private decide(ctx: Context, id: string, op: Operation) {
    const permissions =
      op.kind === 'reject'
        ? [P.ENROLLMENT_REQUESTS_REJECT]
        : op.kind === 'cancel'
          ? [P.ENROLLMENT_REQUESTS_CANCEL]
          : [
              P.ENROLLMENT_REQUESTS_APPROVE,
              ...(op.bulk ? [P.ENROLLMENT_REQUESTS_APPROVE_BULK] : []),
            ];
    for (const p of permissions) assertPermission(ctx, p);
    const { tenantId, userId, requestId } = ctx;
    return this.db.transaction(async (m) => {
      const settings = await getSettings(m, tenantId, true);
      await authorize(m, ctx, permissions);
      const source = await m.findOneBy(Attempt, { tenantId, id });
      if (!source) missing();
      const device = source.deviceId
        ? await m.findOne(Device, {
            where: { id: source.deviceId, tenantId },
            lock,
          })
        : null;
      const token = await m.findOneOrFail(Token, {
        where: { tenantId, id: source.enrollmentTokenId },
        lock,
      });
      const row = await m
        .createQueryBuilder(Attempt, 'r')
        .addSelect('r.publicKey')
        .where({ tenantId, id })
        .setLock('pessimistic_write')
        .getOne();
      if (
        !row ||
        row.deviceId !== source.deviceId ||
        row.enrollmentTokenId !== token.id
      )
        missing();
      const now = await decisionTime(m),
        policy = evaluateToken(token, settings, now);
      if (op.kind === 'approve') {
        independent(
          row.requireIndependentApproval ||
            policy.effectiveRequireIndependentApproval,
          token.createdBy,
          userId,
        );
        if (row.status === State.COMPLETED) {
          if (!device || device.status !== DeviceStatus.ACTIVE)
            conflict('DEVICE_NOT_ELIGIBLE');
          const enrollment = await m.findOneByOrFail(Enrollment, {
            tenantId,
            enrollmentRequestId: id,
          });
          return {
            existing: true,
            result: {
              requestId: id,
              deviceId: enrollment.deviceId,
              enrollmentId: enrollment.id,
              status: State.COMPLETED,
              deviceStatus: DeviceStatus.ACTIVE,
              enrolledAt: enrollment.enrolledAt,
            },
          };
        }
        if (ended(row, policy, now) === State.EXPIRED)
          conflict('ENROLLMENT_REQUEST_EXPIRED');
        const result = await this.completion.complete(
          m,
          { row, token, device, settings },
          { kind: 'manual', reviewer: userId, bulk: op.bulk },
          requestId,
        );
        return { existing: false, result };
      }
      if (op.kind === 'cancel' && row.status === State.CANCELLED) return;
      if (
        op.kind === 'reject' &&
        row.status === State.REJECTED &&
        row.rejectionReason === op.body.reason &&
        row.rejectionNotes === (op.body.notes ?? null)
      )
        return;
      const terminal = ended(row, policy, now);
      if (terminal) conflict('ENROLLMENT_REQUEST_' + terminal);
      const reject = op.kind === 'reject';
      if (
        row.status !== State.PENDING_APPROVAL &&
        (reject || row.status !== State.PENDING_VERIFICATION)
      )
        conflict(
          reject
            ? 'ENROLLMENT_REQUEST_NOT_REJECTABLE'
            : 'ENROLLMENT_REQUEST_NOT_CANCELLABLE',
        );
      const changes =
        op.kind === 'reject'
          ? {
              status: State.REJECTED,
              reviewedBy: userId,
              reviewedAt: now,
              rejectionReason: op.body.reason,
              rejectionNotes: op.body.notes ?? null,
            }
          : { status: State.CANCELLED, cancellationReason: op.body.reason };
      await m.update(Attempt, { tenantId, id }, changes);
      await this.audit.record(m, {
        tenantId,
        actorId: userId,
        actorType: AuditActorType.USER,
        action: reject
          ? AuditAction.ENROLLMENT_REQUEST_REJECTED
          : AuditAction.ENROLLMENT_REQUEST_CANCELLED,
        resourceType: AuditResourceType.ENROLLMENT_REQUEST,
        resourceId: id,
        requestId,
        metadata: { reason: op.body.reason },
      });
    });
  }
  async approve(ctx: Context, id: string) {
    return (await this.decide(ctx, id, { kind: 'approve', bulk: false }))!
      .result;
  }
  reject(ctx: Context, id: string, body: RejectDto) {
    return this.decide(ctx, id, { kind: 'reject', body });
  }
  cancel(ctx: Context, id: string, body: CancelDto) {
    return this.decide(ctx, id, { kind: 'cancel', body });
  }
  async bulk(ctx: Context, dto: BulkDto) {
    assertPermission(ctx, P.ENROLLMENT_REQUESTS_APPROVE);
    assertPermission(ctx, P.ENROLLMENT_REQUESTS_APPROVE_BULK);
    const results: BulkItemDto[] = [];
    let successful = 0,
      failed = 0,
      alreadyCompleted = 0;
    for (const requestId of dto.requestIds) {
      try {
        const { existing, result } = (await this.decide(ctx, requestId, {
          kind: 'approve',
          bulk: true,
        }))!;
        if (existing) alreadyCompleted++;
        else successful++;
        results.push({
          requestId,
          status: existing ? 'ALREADY_COMPLETED' : 'COMPLETED',
          deviceId: result.deviceId,
          enrollmentId: result.enrollmentId,
          code: null,
        });
      } catch (error) {
        if (
          !(error instanceof HttpException) ||
          ![403, 404, 409].includes(error.getStatus())
        )
          throw error;
        const body = error.getResponse();
        if (
          typeof body !== 'object' ||
          !('code' in body) ||
          typeof body.code !== 'string' ||
          body.code === 'INSUFFICIENT_PERMISSIONS'
        )
          throw error;
        failed++;
        results.push({
          requestId,
          status: 'FAILED',
          deviceId: null,
          enrollmentId: null,
          code: body.code,
        });
      }
    }
    return {
      total: results.length,
      successful,
      failed,
      alreadyCompleted,
      results,
    };
  }
}
