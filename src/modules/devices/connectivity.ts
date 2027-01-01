import { Logger } from '@nestjs/common';
export enum Connectivity {
  NEVER_SEEN = 'NEVER_SEEN',
  RECENT = 'RECENT',
  DELAYED = 'DELAYED',
  OFFLINE = 'OFFLINE',
}
export function boundaries(asOf: Date) {
  return {
    asOf,
    recent: new Date(asOf.getTime() - 20 * 60000),
    delayed: new Date(asOf.getTime() - 60 * 60000),
  };
}
export function connectivity(seen: Date | null, now: Date) {
  if (seen == null) return Connectivity.NEVER_SEEN;
  const { recent, delayed } = boundaries(now);
  if (
    !(seen instanceof Date) ||
    !Number.isFinite(seen.getTime()) ||
    seen > now
  ) {
    Logger.warn({ event: 'INVALID_LAST_SEEN' }, 'Connectivity');
    return Connectivity.OFFLINE;
  }
  return seen >= recent
    ? Connectivity.RECENT
    : seen >= delayed
      ? Connectivity.DELAYED
      : Connectivity.OFFLINE;
}
export const ranges: Record<Connectivity, string> = {
  NEVER_SEEN: 'device.lastSeenAt IS NULL',
  RECENT: 'device.lastSeenAt BETWEEN :recent AND :asOf',
  DELAYED: 'device.lastSeenAt >= :delayed AND device.lastSeenAt < :recent',
  OFFLINE: '(device.lastSeenAt < :delayed OR device.lastSeenAt > :asOf)',
};
