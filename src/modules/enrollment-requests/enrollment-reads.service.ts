import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DataSource,
  In,
  type ObjectLiteral,
  type SelectQueryBuilder,
} from 'typeorm';
import {
  PermissionKey as P,
  EnrollmentApprovalMode as Approval,
  EnrollmentRequestStatus as State,
} from '../../constants/index.js';
import type { TenantAccessContext as Context } from '../../common/types/tenants.type.js';
import { assertPermission } from '../../common/utils/auth.util.js';
import { Device } from '../../entities/device.entity.js';
import { DeviceEnrollmentRequest as Attempt } from '../../entities/device-enrollment-request.entity.js';
import { DeviceEnrollment as Enrollment } from '../../entities/device-enrollment.entity.js';
import { DeviceCredential as Credential } from '../../entities/device-credential.entity.js';
import { DeviceEnrollmentToken as Token } from '../../entities/device-enrollment-token.entity.js';
import { getSettings } from '../enrollment-settings/enrollment-policy.js';
import { evaluateToken } from '../enrollment-tokens/token-policy.js';
import { decisionTime } from '../agent-enrollment/enrollment-challenges.js';
import { discrepancies, ended, manual } from './eligibility.js';
import type { RequestQueryDto, HistoryQueryDto } from './review.dto.js';
export function missing(): never {
  throw new NotFoundException({
    code: 'ENROLLMENT_REQUEST_NOT_FOUND',
    message: 'Enrollment request not found',
  });
}
function summary(d: Device) {
  const { id, name, assetTag, manufacturer, model, status } = d;
  return { id, name, assetTag, manufacturer, model, status };
}
function range<T extends ObjectLiteral>(
  q: SelectQueryBuilder<T>,
  column: string,
  dto: RequestQueryDto | HistoryQueryDto,
) {
  const { from, to } = dto;
  const micros = (s: string) =>
    Date.parse(s) * 1000 +
    Number((s.match(/\.(\d+)/)?.[1] ?? '').padEnd(6, '0').slice(3));
  if (
    [from, to].some(
      (s) =>
        s &&
        (!Number.isFinite(Date.parse(s)) ||
          s.startsWith('0000') ||
          /[+-](?:1[6-9]|[2-9]\d):\d\d$/.test(s)),
    ) ||
    (from && to && micros(from) > micros(to))
  )
    throw new BadRequestException('Invalid date range');
  if (from) q.andWhere(column + ' >= :from', { from });
  if (to) q.andWhere(column + ' <= :to', { to });
}
const expiry =
  "LEAST(t.expiry_ceiling,t.expires_at,t.created_at+:ttl*interval '1 minute')";
const state = `CASE WHEN r.status NOT IN ('PENDING_APPROVAL','PENDING_VERIFICATION') THEN r.status::text
 WHEN t.revoked_at IS NOT NULL OR (t.exhausted_at IS NOT NULL OR t.used_count>=LEAST(t.max_uses,:cap)) AND ${expiry}>:now THEN 'CANCELLED'
 WHEN ${expiry}<=:now OR (r.status='PENDING_APPROVAL' AND r.reservation_expires_at<=:now) OR (r.status='PENDING_VERIFICATION' AND r.verification_expires_at<=:now) THEN 'EXPIRED'
 ELSE r.status::text END`;
const approval =
  "CASE WHEN r.status NOT IN ('PENDING_APPROVAL','PENDING_VERIFICATION') THEN r.approval_mode::text WHEN r.approval_mode='MANUAL' OR r.require_independent_approval OR t.approval_mode='MANUAL' OR t.require_independent_approval OR :required THEN 'MANUAL' ELSE 'AUTOMATIC' END";
type Joined = Attempt & {
  device: Device | null;
  token: Token;
  enrollment: Enrollment | null;
};
@Injectable()
export class EnrollmentReads {
  constructor(private readonly db: DataSource) {}
  requests(ctx: Context, dto: RequestQueryDto, id?: string) {
    assertPermission(ctx, P.ENROLLMENT_REQUESTS_READ);
    const { tenantId } = ctx,
      { limit, page } = dto;
    return this.db.transaction('REPEATABLE READ', async (m) => {
      const settings = await getSettings(m, tenantId),
        now = await decisionTime(m);
      const q = m
        .createQueryBuilder(Attempt, 'r')
        .innerJoinAndMapOne(
          'r.token',
          Token,
          't',
          't.id=r.enrollment_token_id AND t.tenant_id=r.tenant_id',
        )
        .leftJoinAndMapOne(
          'r.device',
          Device,
          'd',
          'd.id=r.device_id AND d.tenant_id=r.tenant_id',
        )
        .leftJoinAndMapOne(
          'r.enrollment',
          Enrollment,
          'e',
          'e.enrollment_request_id=r.id AND e.tenant_id=r.tenant_id',
        )
        .where('r.tenant_id=:tenantId', { tenantId })
        .setParameters({
          now,
          ttl: settings.maxTokenTtlMinutes,
          cap: settings.maxTokenUses,
          required:
            settings.approvalMode === Approval.MANUAL ||
            settings.requireIndependentApproval,
        });
      if (id) q.andWhere('r.id=:id', { id });
      if (dto.status) q.andWhere(state + '=:status', { status: dto.status });
      if (dto.approvalMode)
        q.andWhere(approval + '=:mode', { mode: dto.approvalMode });
      if (dto.deviceId)
        q.andWhere('r.device_id=:device', { device: dto.deviceId });
      if (dto.enrollmentTokenId)
        q.andWhere('r.enrollment_token_id=:token', {
          token: dto.enrollmentTokenId,
        });
      if (dto.search)
        q.andWhere(
          '(' +
            ['d.name', 'd.asset_tag', 'r.manufacturer', 'r.model']
              .map((c) => c + " ILIKE :needle ESCAPE '!'")
              .join(' OR ') +
            ')',
          { needle: '%' + dto.search.replace(/[!%_]/g, '!$&') + '%' },
        );
      range(q, 'r.created_at', dto);
      const sort = {
        status: state,
        createdAt: 'r.created_at',
        verifiedAt: 'r.verified_at',
        reservationExpiresAt: 'r.reservation_expires_at',
        completedAt: 'r.completed_at',
      }[dto.sortBy];
      const total = id ? 1 : await q.getCount();
      const rows = (await q
        .orderBy(sort, dto.sortOrder, 'NULLS LAST')
        .addOrderBy('r.id', dto.sortOrder)
        .limit(limit)
        .offset((page - 1) * limit)
        .getMany()) as Joined[];
      if (id && !rows.length) missing();
      const data = rows.map((row) => {
        const { device, token } = row,
          policy = evaluateToken(token, settings, now);
        const status = ended(row, policy, now) ?? row.status;
        const open =
          row.status === State.PENDING_APPROVAL ||
          row.status === State.PENDING_VERIFICATION;
        const base = {
          id: row.id,
          tenantId,
          device: device ? summary(device) : null,
          manufacturer: row.manufacturer,
          model: row.model,
          agentVersion: row.agentVersion,
          androidVersion: row.androidVersion,
          status,
          approvalMode: !open
            ? row.approvalMode
            : manual(row, policy)
              ? Approval.MANUAL
              : Approval.AUTOMATIC,
          requireIndependentApproval:
            row.requireIndependentApproval ||
            (open && policy.effectiveRequireIndependentApproval),
          verifiedAt: row.verifiedAt,
          reservationExpiresAt:
            row.reservationExpiresAt && row.status === State.PENDING_APPROVAL
              ? new Date(
                  Math.min(
                    row.reservationExpiresAt.getTime(),
                    policy.effectiveExpiresAt.getTime(),
                  ),
                )
              : row.reservationExpiresAt,
          createdAt: row.createdAt,
          reviewedAt: row.reviewedAt,
          discrepancies: discrepancies(device, row),
        };
        if (!id) return base;
        return {
          ...base,
          installationId: row.installationId,
          verified: !!row.verifiedAt,
          reservedAt: row.reservedAt,
          token: { id: token.id, name: token.name, deviceId: token.deviceId },
          reportedSerialNumber: row.serialNumber,
          registeredSerialNumber: device?.serialNumber ?? null,
          sdkVersion: row.sdkVersion,
          reviewedBy: row.reviewedBy,
          rejectionReason: row.rejectionReason,
          rejectionNotes: row.rejectionNotes,
          cancellationReason: row.cancellationReason,
          completedAt: row.completedAt,
          enrollmentId: row.enrollment?.id ?? null,
          requiresOwnershipReview:
            !!row.serialNumber ||
            !token.deviceId ||
            Object.values(base.discrepancies).includes('MISMATCH'),
        };
      });
      return id ? data[0] : { data, total, page, limit };
    });
  }
  history(ctx: Context, dto: HistoryQueryDto, id?: string) {
    assertPermission(ctx, P.DEVICE_ENROLLMENTS_READ);
    const { tenantId } = ctx,
      { limit, page } = dto;
    return this.db.transaction('REPEATABLE READ', async (m) => {
      const q = m
        .createQueryBuilder(Enrollment, 'e')
        .withDeleted()
        .innerJoinAndMapOne(
          'e.device',
          Device,
          'd',
          'd.id=e.device_id AND d.tenant_id=e.tenant_id',
        )
        .innerJoinAndMapOne(
          'e.request',
          Attempt,
          'r',
          'r.id=e.enrollment_request_id AND r.tenant_id=e.tenant_id',
        )
        .where('e.tenant_id=:tenantId', { tenantId });
      if (id) q.andWhere('e.id=:id', { id });
      if (dto.status) q.andWhere('e.status=:status', { status: dto.status });
      if (dto.deviceId)
        q.andWhere('e.device_id=:device', { device: dto.deviceId });
      range(q, 'e.enrolled_at', dto);
      const total = id ? 1 : await q.getCount();
      const sort = {
        status: 'e.status',
        enrolledAt: 'e.enrolled_at',
        revokedAt: 'e.revoked_at',
      }[dto.sortBy];
      const rows = (await q
        .orderBy(sort, dto.sortOrder, 'NULLS LAST')
        .addOrderBy('e.id', dto.sortOrder)
        .limit(limit)
        .offset((page - 1) * limit)
        .getMany()) as (Enrollment & { device: Device; request: Attempt })[];
      if (id && !rows.length)
        throw new NotFoundException({
          code: 'DEVICE_ENROLLMENT_NOT_FOUND',
          message: 'Device enrollment not found',
        });
      const credentials = rows.length
        ? await m.find(Credential, {
            select: {
              id: true,
              enrollmentId: true,
              algorithm: true,
              status: true,
              issuedAt: true,
              expiresAt: true,
              revokedAt: true,
              lastUsedAt: true,
            },
            where: { tenantId, enrollmentId: In(rows.map((r) => r.id)) },
            order: { issuedAt: 'DESC', id: 'DESC' },
          })
        : [];
      const data = rows.map((row) => {
        const {
          id: enrollmentId,
          deviceId,
          enrollmentRequestId,
          status,
          enrolledAt,
          revokedAt,
        } = row;
        const base = {
          id: enrollmentId,
          tenantId,
          deviceId,
          device: summary(row.device),
          enrollmentRequestId,
          status,
          enrolledAt,
          revokedAt,
          approvalMode: row.request.approvalMode,
          credentials: credentials
            .filter((c) => c.enrollmentId === enrollmentId)
            .map(
              ({
                id,
                algorithm,
                status,
                issuedAt,
                expiresAt,
                revokedAt,
                lastUsedAt,
              }) => ({
                id,
                algorithm,
                status,
                issuedAt,
                expiresAt,
                revokedAt,
                lastUsedAt,
              }),
            ),
        };
        return id
          ? {
              ...base,
              installationId: row.installationId,
              revokedBy: row.revokedBy,
              revocationReason: row.revocationReason,
            }
          : base;
      });
      return id ? data[0] : { data, total, page, limit };
    });
  }
}
