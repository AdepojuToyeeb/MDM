import type { EntityManager } from 'typeorm';
export function batchSize(value: string) {
  if (!/^[1-9]\d{0,3}$/.test(value) || Number(value) > 1000)
    throw new Error('Batch must be 1–1000');
  return Number(value);
}
// One statement per invocation. Keep consumed rows for five minutes for diagnostics.
export async function cleanup(
  manager: EntityManager,
  size: number,
  apply = false,
) {
  batchSize(String(size));
  const rows = await manager.query<{ count: number }[]>(
    `
 WITH candidates AS (
 SELECT id FROM device_auth_challenges
 WHERE (consumed_at IS NULL AND expires_at<=statement_timestamp())
 OR consumed_at<=statement_timestamp()-interval '5 minutes'
 ORDER BY expires_at,id LIMIT $1 ${apply ? 'FOR UPDATE SKIP LOCKED' : ''}
 )
 ${apply ? ', removed AS (DELETE FROM device_auth_challenges d USING candidates c WHERE d.id=c.id RETURNING d.id)' : ''}
 SELECT count(*)::int AS count FROM ${apply ? 'removed' : 'candidates'}`,
    [size],
  );
  return rows[0].count;
}
