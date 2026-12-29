import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateDevices1798506691000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `CREATE TYPE "device_platform_enum" AS ENUM ('ANDROID')`,
    );
    await runner.query(
      `CREATE TYPE "device_management_provider_enum" AS ENUM ('CUSTOM_AGENT')`,
    );
    await runner.query(
      `CREATE TYPE "device_status_enum" AS ENUM ('PENDING_ENROLLMENT', 'ACTIVE', 'SUSPENDED', 'DECOMMISSIONING', 'DECOMMISSIONED')`,
    );
    await runner.query(
      `CREATE TYPE "device_decommission_reason_enum" AS ENUM ('RETIRED', 'DAMAGED', 'LOST', 'STOLEN', 'SOLD', 'TRANSFERRED', 'OTHER')`,
    );
    await runner.query(`CREATE TABLE devices (
        id uuid NOT NULL PRIMARY KEY DEFAULT uuid_generate_v4(),
        tenant_id uuid NOT NULL,
        name varchar(150) NOT NULL,
        serial_number varchar(150),
        asset_tag varchar(100),
        manufacturer varchar(100),
        model varchar(150),
        description text,
        platform device_platform_enum NOT NULL DEFAULT 'ANDROID',
        management_provider device_management_provider_enum NOT NULL DEFAULT 'CUSTOM_AGENT',
        status device_status_enum NOT NULL DEFAULT 'PENDING_ENROLLMENT',
        first_enrolled_at timestamptz,
        last_seen_at timestamptz,
        decommissioned_at timestamptz,
        decommissioned_by uuid,
        decommission_reason device_decommission_reason_enum,
        decommission_notes text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz,
        CONSTRAINT chk_devices_name CHECK (name <> '' AND name = btrim(name, U&'\\0020\\0009\\000A\\000B\\000C\\000D\\00A0\\1680\\2000\\2001\\2002\\2003\\2004\\2005\\2006\\2007\\2008\\2009\\200A\\2028\\2029\\202F\\205F\\3000\\FEFF')),
        CONSTRAINT chk_devices_decommission CHECK ((status = 'DECOMMISSIONED' AND decommissioned_at IS NOT NULL AND decommission_reason IS NOT NULL) OR (status <> 'DECOMMISSIONED' AND decommissioned_at IS NULL AND decommissioned_by IS NULL AND decommission_reason IS NULL AND decommission_notes IS NULL)),
        CONSTRAINT chk_devices_serial_number CHECK (serial_number = btrim(serial_number) AND serial_number COLLATE "C" ~ '^[ -~]+$' AND serial_number COLLATE "C" !~ '[a-z]'),
        CONSTRAINT chk_devices_asset_tag CHECK (asset_tag = btrim(asset_tag) AND asset_tag COLLATE "C" ~ '^[ -~]+$' AND asset_tag COLLATE "C" !~ '[a-z]'),
        CONSTRAINT uq_devices_tenant_serial_number UNIQUE (tenant_id, serial_number),
        CONSTRAINT uq_devices_tenant_asset_tag UNIQUE (tenant_id, asset_tag),
        CONSTRAINT uq_devices_id_tenant_id UNIQUE (id, tenant_id),
        CONSTRAINT fk_devices_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT fk_devices_decommissioned_by FOREIGN KEY (decommissioned_by) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE NO ACTION
      )`);
    await runner.query(
      `CREATE INDEX idx_devices_tenant_status ON devices (tenant_id, status)`,
    );
    await runner.query(
      `CREATE INDEX idx_devices_tenant_created_at_id ON devices (tenant_id, created_at, id)`,
    );
    await runner.query(
      `CREATE INDEX idx_devices_created_at_id ON devices (created_at, id)`,
    );
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`DROP TABLE devices`);
    await runner.query(`DROP TYPE "device_platform_enum"`);
    await runner.query(`DROP TYPE "device_management_provider_enum"`);
    await runner.query(`DROP TYPE "device_status_enum"`);
    await runner.query(`DROP TYPE "device_decommission_reason_enum"`);
  }
}
