import type { MigrationInterface, QueryRunner } from 'typeorm';
export class CreateDeviceRuntimeStates1798900000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`CREATE TABLE device_runtime_states (
 device_id uuid CONSTRAINT pk_device_runtime_states PRIMARY KEY,
 tenant_id uuid NOT NULL, battery_level smallint, charging boolean,
 network_type varchar(8), agent_version varchar(64), updated_at timestamptz NOT NULL,
 CONSTRAINT fk_runtime_device FOREIGN KEY (device_id,tenant_id) REFERENCES devices(id,tenant_id) ON DELETE RESTRICT,
 CONSTRAINT chk_runtime_battery CHECK (battery_level BETWEEN 0 AND 100),
 CONSTRAINT chk_runtime_version CHECK (agent_version ~ '[^[:space:]]'),
 CONSTRAINT chk_runtime_network CHECK (network_type IN ('WIFI','CELLULAR','ETHERNET','VPN','OTHER','UNKNOWN'))
 )`);
    await runner.query(
      'CREATE INDEX idx_devices_tenant_seen_id ON devices (tenant_id,last_seen_at,id) WHERE deleted_at IS NULL',
    );
  }
  async down(runner: QueryRunner) {
    await runner.query('DROP INDEX idx_devices_tenant_seen_id');
    await runner.query('DROP TABLE device_runtime_states');
  }
}
