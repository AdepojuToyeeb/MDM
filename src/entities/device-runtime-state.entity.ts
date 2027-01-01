import { Entity, Column, PrimaryColumn, ForeignKey, Check } from 'typeorm';
import { Device } from './device.entity.js';
export enum NetworkType {
  WIFI = 'WIFI',
  CELLULAR = 'CELLULAR',
  ETHERNET = 'ETHERNET',
  VPN = 'VPN',
  OTHER = 'OTHER',
  UNKNOWN = 'UNKNOWN',
}
@Entity('device_runtime_states')
@ForeignKey(() => Device, ['deviceId', 'tenantId'], ['id', 'tenantId'], {
  name: 'fk_runtime_device',
  onDelete: 'RESTRICT',
  onUpdate: 'NO ACTION',
})
@Check('chk_runtime_battery', 'battery_level BETWEEN 0 AND 100')
@Check('chk_runtime_version', "agent_version ~ '[^[:space:]]'")
@Check(
  'chk_runtime_network',
  "network_type IN ('WIFI','CELLULAR','ETHERNET','VPN','OTHER','UNKNOWN')",
)
export class DeviceRuntimeState {
  @PrimaryColumn({
    name: 'device_id',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_device_runtime_states',
  })
  deviceId!: string;
  @Column({ name: 'tenant_id', type: 'uuid' }) tenantId!: string;
  @Column({ name: 'battery_level', type: 'smallint', nullable: true })
  batteryLevel!: number | null;
  @Column({ type: 'boolean', nullable: true }) charging!: boolean | null;
  @Column({ name: 'network_type', type: 'varchar', length: 8, nullable: true })
  networkType!: NetworkType | null;
  @Column({
    name: 'agent_version',
    type: 'varchar',
    length: 64,
    nullable: true,
  })
  agentVersion!: string | null;
  @Column({ name: 'updated_at', type: 'timestamptz' }) updatedAt!: Date;
}
