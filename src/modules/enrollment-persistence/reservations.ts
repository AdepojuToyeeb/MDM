import type { EntityManager } from 'typeorm';
import { EnrollmentRequestStatus } from '../../constants/index.js';
import { DeviceEnrollmentRequest } from '../../entities/device-enrollment-request.entity.js';
import type { DeviceEnrollmentToken as Token } from '../../entities/device-enrollment-token.entity.js';
// CHECK constraints enforce verification and the 24 hour cap. The response
// evaluator discards all reservations when the token itself is terminal.
export async function reservations(
  manager: EntityManager,
  tenantId: string,
  rows: Token[],
  now: Date,
) {
  const counts = new Map<string, number>();
  if (!rows.length) return counts;
  const groups = await manager
    .createQueryBuilder(DeviceEnrollmentRequest, 'request')
    .select('request.enrollmentTokenId', 'id')
    .addSelect('COUNT(*)', 'count')
    .where('request.tenantId = :tenantId', { tenantId })
    .andWhere('request.enrollmentTokenId IN (:...ids)', {
      ids: rows.map((row) => row.id),
    })
    .andWhere('request.status = :state', {
      state: EnrollmentRequestStatus.PENDING_APPROVAL,
    })
    .andWhere(
      'request.reservedAt <= :now AND request.reservationExpiresAt > :now',
      { now },
    )
    .groupBy('request.enrollmentTokenId')
    .getRawMany<{ id: string; count: string }>();
  for (const group of groups) counts.set(group.id, Number(group.count));
  return counts;
}
