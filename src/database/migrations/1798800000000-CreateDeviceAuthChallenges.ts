import type { MigrationInterface, QueryRunner } from 'typeorm';
export class CreateDeviceAuthChallenges1798800000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      `ALTER TABLE device_enrollments ADD CONSTRAINT uq_enrollment_auth_binding UNIQUE (id, tenant_id, device_id, installation_id)`,
    );
    await runner.query(
      `ALTER TABLE device_credentials ADD CONSTRAINT uq_credential_auth_binding UNIQUE (id, tenant_id, enrollment_id)`,
    );
    await runner.query(`CREATE TABLE device_auth_challenges (
 id uuid DEFAULT uuid_generate_v4() CONSTRAINT pk_device_auth_challenges PRIMARY KEY,
 tenant_id uuid NOT NULL, device_id uuid NOT NULL, enrollment_id uuid NOT NULL,
 credential_id uuid NOT NULL, installation_id uuid NOT NULL, challenge_hash varchar(64) NOT NULL,
 expires_at timestamptz NOT NULL, consumed_at timestamptz, created_at timestamptz NOT NULL,
 CONSTRAINT fk_auth_challenge_enrollment FOREIGN KEY (enrollment_id,tenant_id,device_id,installation_id)
 REFERENCES device_enrollments (id,tenant_id,device_id,installation_id) ON DELETE RESTRICT,
 CONSTRAINT fk_auth_challenge_credential FOREIGN KEY (credential_id,tenant_id,enrollment_id)
 REFERENCES device_credentials (id,tenant_id,enrollment_id) ON DELETE RESTRICT,
 CONSTRAINT chk_auth_challenge_hash CHECK (challenge_hash COLLATE "C" ~ '^[0-9a-f]{64}$'),
 CONSTRAINT chk_auth_challenge_time CHECK (expires_at > created_at AND expires_at <= created_at + interval '60 seconds' AND (consumed_at IS NULL OR (consumed_at >= created_at AND consumed_at < expires_at)))
)`);
    await runner.query(
      'CREATE INDEX idx_auth_challenge_expiry ON device_auth_challenges (expires_at,id)',
    );
    await runner.query(
      'CREATE INDEX idx_auth_challenge_consumed ON device_auth_challenges (consumed_at,id) WHERE consumed_at IS NOT NULL',
    );
    await runner.query(
      'CREATE INDEX idx_auth_challenge_credential ON device_auth_challenges (credential_id,expires_at)',
    );
  }
  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE device_auth_challenges');
    await runner.query(
      'ALTER TABLE device_credentials DROP CONSTRAINT uq_credential_auth_binding',
    );
    await runner.query(
      'ALTER TABLE device_enrollments DROP CONSTRAINT uq_enrollment_auth_binding',
    );
  }
}
