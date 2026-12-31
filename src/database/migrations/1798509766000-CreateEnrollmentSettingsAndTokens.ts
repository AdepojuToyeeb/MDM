import type { MigrationInterface, QueryRunner } from 'typeorm';
export class CreateEnrollmentSettingsAndTokens1798509766000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `CREATE TYPE enrollment_mode AS ENUM ('PRE_REGISTERED_ONLY', 'TOKEN_ONLY', 'HYBRID')`,
    );
    await runner.query(
      `CREATE TYPE enrollment_approval_mode AS ENUM ('AUTOMATIC', 'MANUAL')`,
    );
    await runner.query(
      `CREATE TYPE enrollment_token_type AS ENUM ('SINGLE_USE', 'MULTI_USE')`,
    );
    await runner.query(`CREATE TABLE tenant_enrollment_settings (
        tenant_id uuid NOT NULL PRIMARY KEY,
        enabled boolean NOT NULL DEFAULT false,
        enrollment_mode enrollment_mode NOT NULL DEFAULT 'PRE_REGISTERED_ONLY',
        approval_mode enrollment_approval_mode NOT NULL DEFAULT 'MANUAL',
        require_serial_number boolean NOT NULL DEFAULT false,
        default_token_ttl_minutes integer NOT NULL DEFAULT 1440,
        max_token_ttl_minutes integer NOT NULL DEFAULT 10080,
        default_token_uses integer NOT NULL DEFAULT 1,
        max_token_uses integer NOT NULL DEFAULT 100,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT chk_tenant_enrollment_settings_ttl CHECK (default_token_ttl_minutes >= 1 AND default_token_ttl_minutes <= max_token_ttl_minutes AND max_token_ttl_minutes <= 43200),
        CONSTRAINT chk_tenant_enrollment_settings_uses CHECK (default_token_uses >= 1 AND default_token_uses <= max_token_uses AND max_token_uses <= 10000),
        CONSTRAINT fk_tenant_enrollment_settings_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT ON UPDATE NO ACTION
      )`);
    await runner.query(`CREATE TABLE device_enrollment_tokens (
        id uuid NOT NULL PRIMARY KEY DEFAULT uuid_generate_v4(),
        tenant_id uuid NOT NULL,
        device_id uuid,
        name varchar(150) NOT NULL,
        description text,
        token_hash varchar(64) NOT NULL,
        token_type enrollment_token_type NOT NULL,
        approval_mode enrollment_approval_mode NOT NULL,
        enrollment_mode enrollment_mode NOT NULL,
        require_serial_number boolean NOT NULL,
        max_uses integer NOT NULL,
        used_count integer NOT NULL DEFAULT 0,
        expires_at timestamptz NOT NULL,
        expiry_ceiling timestamptz NOT NULL,
        exhausted_at timestamptz,
        revoked_at timestamptz,
        revoked_by uuid,
        created_by uuid NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT chk_device_enrollment_tokens_name CHECK (name <> '' AND name = btrim(name, U&'\\0020\\0009\\000A\\000B\\000C\\000D\\00A0\\1680\\2000\\2001\\2002\\2003\\2004\\2005\\2006\\2007\\2008\\2009\\200A\\2028\\2029\\202F\\205F\\3000\\FEFF')),
        CONSTRAINT chk_device_enrollment_tokens_digest CHECK (token_hash COLLATE "C" ~ '^[0-9a-f]{64}$'),
        CONSTRAINT chk_device_enrollment_tokens_uses CHECK (max_uses BETWEEN 1 AND 10000 AND used_count BETWEEN 0 AND max_uses),
        CONSTRAINT chk_device_enrollment_tokens_type CHECK ((token_type = 'SINGLE_USE' AND max_uses = 1) OR (token_type = 'MULTI_USE' AND max_uses >= 2 AND device_id IS NULL)),
        CONSTRAINT chk_device_enrollment_tokens_expiry CHECK (expiry_ceiling > created_at AND expiry_ceiling <= expires_at AND expires_at <= created_at + interval '43200 minutes'),
        CONSTRAINT chk_device_enrollment_tokens_revocation CHECK ((revoked_at IS NULL) = (revoked_by IS NULL) AND revoked_at >= created_at),
        CONSTRAINT chk_device_enrollment_tokens_exhaustion CHECK (exhausted_at >= created_at),
        CONSTRAINT fk_device_enrollment_tokens_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT fk_device_enrollment_tokens_device_tenant FOREIGN KEY (device_id, tenant_id) REFERENCES devices(id, tenant_id) ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT fk_device_enrollment_tokens_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT fk_device_enrollment_tokens_revoked_by FOREIGN KEY (revoked_by) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT uq_device_enrollment_tokens_token_hash UNIQUE (token_hash)
      )`);
    await runner.query(
      `CREATE INDEX idx_device_enrollment_tokens_tenant_created_at_id ON device_enrollment_tokens (tenant_id, created_at, id)`,
    );
    await runner.query(
      `CREATE INDEX idx_device_enrollment_tokens_tenant_device ON device_enrollment_tokens (tenant_id, device_id)`,
    );
    await runner.query(
      `CREATE INDEX idx_device_enrollment_tokens_tenant_expiry ON device_enrollment_tokens (tenant_id, expiry_ceiling)`,
    );
    await runner.query(
      `INSERT INTO tenant_enrollment_settings (tenant_id) SELECT id FROM tenants`,
    );
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`DROP TABLE device_enrollment_tokens`);
    await runner.query(`DROP TABLE tenant_enrollment_settings`);
    await runner.query(`DROP TYPE enrollment_token_type`);
    await runner.query(`DROP TYPE enrollment_approval_mode`);
    await runner.query(`DROP TYPE enrollment_mode`);
  }
}
