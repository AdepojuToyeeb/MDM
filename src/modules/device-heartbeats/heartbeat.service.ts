import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  DeviceAuthService,
  deviceFailure,
} from '../device-auth/device-auth.service.js';
import type { DeviceIdentity } from '../device-auth/device-auth.dto.js';
import { limited } from '../agent-enrollment/protocol.js';
import type { HeartbeatDto } from './heartbeat.dto.js';

export class HeartbeatLimit {
  private minute = -1;
  private readonly counts = new Map<string, number>();
  take(id: string, now: number) {
    const minute = Math.floor(now / 60000);
    if (this.minute !== minute) {
      this.minute = minute;
      this.counts.clear();
    }
    const count = this.counts.get(id) ?? 0;
    if (count >= 12 || (!count && this.counts.size >= 100000)) limited();
    this.counts.set(id, count + 1);
  }
}
@Injectable()
export class HeartbeatService {
  private readonly limit = new HeartbeatLimit();
  constructor(
    private readonly db: DataSource,
    private readonly auth: DeviceAuthService,
  ) {}
  async accept(identity: DeviceIdentity, body: HeartbeatDto) {
    this.limit.take(identity.deviceId, Date.now());
    return this.db
      .transaction(async (m) => {
        const { deviceId, tenantId } = await this.auth.current(identity, m);
        // Raw update intentionally preserves the administrative UpdateDateColumn.
        // The device lock precedes clock sampling. Return the same millisecond in both rows.
        const [receipt] = await m.query<{ receivedAt: Date }[]>(
          `
 WITH instant AS MATERIALIZED (SELECT date_trunc('milliseconds',clock_timestamp()) AS ts),
 seen AS (
 UPDATE devices d SET last_seen_at=i.ts FROM instant i
 WHERE d.id=$1 AND d.tenant_id=$2 AND (d.last_seen_at IS NULL OR d.last_seen_at<=i.ts)
 RETURNING d.id,d.tenant_id,d.last_seen_at
 ), snapshot AS (
 INSERT INTO device_runtime_states(device_id,tenant_id,battery_level,charging,network_type,agent_version,updated_at)
 SELECT id,tenant_id,$3,$4,$5,$6,last_seen_at FROM seen
 ON CONFLICT (device_id) DO UPDATE SET battery_level=EXCLUDED.battery_level,charging=EXCLUDED.charging,
 network_type=EXCLUDED.network_type,agent_version=EXCLUDED.agent_version,updated_at=EXCLUDED.updated_at
 WHERE device_runtime_states.tenant_id=EXCLUDED.tenant_id AND device_runtime_states.updated_at<=EXCLUDED.updated_at
 RETURNING updated_at)
 SELECT updated_at AS "receivedAt" FROM snapshot`,
          [
            deviceId,
            tenantId,
            body.batteryLevel ?? null,
            body.charging ?? null,
            body.networkType ?? null,
            body.agentVersion ?? null,
          ],
        );
        if (!receipt) throw new ServiceUnavailableException();
        return receipt;
      })
      .catch(deviceFailure);
  }
}
