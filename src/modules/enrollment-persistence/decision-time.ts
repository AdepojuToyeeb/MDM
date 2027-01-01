import type { EntityManager } from 'typeorm';
// PostgreSQL now() is fixed at transaction start, before any lock waits.
export async function decisionTime(manager: EntityManager) {
  const [row] = await manager.query<{ instant: Date }[]>(
    'SELECT clock_timestamp() AS instant',
  );
  return row.instant;
}
