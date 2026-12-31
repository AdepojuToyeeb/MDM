import type { MigrationInterface, QueryRunner } from 'typeorm';
export class CreateDeviceEnrollmentFoundation1798729452000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE tenant_enrollment_settings ADD COLUMN require_independent_approval boolean NOT NULL DEFAULT false, ADD CONSTRAINT chk_tenant_enrollment_settings_independent CHECK (NOT require_independent_approval OR approval_mode='MANUAL')`,
    );
    await runner.query(
      `ALTER TABLE device_enrollment_tokens ADD COLUMN require_independent_approval boolean NOT NULL DEFAULT false, ADD CONSTRAINT chk_device_enrollment_tokens_independent CHECK (NOT require_independent_approval OR approval_mode='MANUAL')`,
    );
    await runner.query(
      `ALTER TABLE device_enrollment_tokens ADD CONSTRAINT uq_device_enrollment_tokens_id_tenant UNIQUE (id, tenant_id)`,
    );
    await runner.query(
      `CREATE TYPE enrollment_request_status AS ENUM ('PENDING_VERIFICATION', 'PENDING_APPROVAL', 'COMPLETED', 'REJECTED', 'EXPIRED', 'CANCELLED')`,
    );
    await runner.query(
      `CREATE TYPE enrollment_challenge_purpose AS ENUM ('INITIAL_VERIFICATION', 'SESSION_RENEWAL', 'ENROLLMENT_RECOVERY')`,
    );
    await runner.query(
      `CREATE TYPE device_enrollment_status AS ENUM ('ACTIVE', 'REVOKED')`,
    );
    await runner.query(
      `CREATE TYPE device_credential_status AS ENUM ('ACTIVE', 'REVOKED')`,
    );
    await runner.query(
      `CREATE TYPE device_key_algorithm AS ENUM ('ECDSA_P256')`,
    );
    await runner.query(
      `CREATE TYPE enrollment_rejection_reason AS ENUM ('UNRECOGNISED_DEVICE', 'INCORRECT_DEVICE_INFORMATION', 'DUPLICATE_REQUEST', 'UNAUTHORISED_DEVICE', 'OWNERSHIP_CONFLICT', 'SECURITY_CONCERN', 'OTHER')`,
    );
    await runner.query(
      `CREATE TYPE device_enrollment_revocation_reason AS ENUM ('RE_ENROLLMENT', 'DECOMMISSIONED', 'SECURITY_INCIDENT', 'ADMINISTRATIVE', 'OTHER')`,
    );
    await runner.query(
      `CREATE TYPE device_credential_revocation_reason AS ENUM ('ROTATED', 'ENROLLMENT_REVOKED', 'COMPROMISED', 'ADMINISTRATIVE', 'OTHER')`,
    );
    await runner.query(
      `CREATE TYPE device_ownership_claim_status AS ENUM ('ACTIVE', 'RELEASED')`,
    );
    await runner.query(
      `CREATE TYPE ownership_verification_level AS ENUM ('UNVERIFIED', 'SELF_REPORTED', 'ADMIN_VERIFIED')`,
    );
    await runner.query(
      `CREATE TYPE device_identifier_type AS ENUM ('SERIAL_NUMBER')`,
    );
    await runner.query(`CREATE TABLE device_enrollment_requests (
        id uuid NOT NULL PRIMARY KEY DEFAULT uuid_generate_v4(),
        tenant_id uuid NOT NULL,
        enrollment_token_id uuid NOT NULL,
        device_id uuid,
        installation_id uuid NOT NULL,
        idempotency_key uuid NOT NULL,
        request_fingerprint varchar(64) NOT NULL,
        public_key text NOT NULL,
        public_key_fingerprint varchar(64) NOT NULL,
        key_algorithm device_key_algorithm NOT NULL,
        manufacturer varchar(100),
        model varchar(150),
        serial_number varchar(150),
        android_version varchar(30),
        sdk_version integer,
        agent_version varchar(50),
        status enrollment_request_status NOT NULL DEFAULT 'PENDING_VERIFICATION',
        approval_mode enrollment_approval_mode NOT NULL,
        require_independent_approval boolean NOT NULL DEFAULT false,
        verified_at timestamptz,
        verification_expires_at timestamptz NOT NULL,
        reserved_at timestamptz,
        reservation_expires_at timestamptz,
        reviewed_by uuid,
        reviewed_at timestamptz,
        rejection_reason enrollment_rejection_reason,
        rejection_notes text,
        cancellation_reason varchar(100),
        completed_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_request_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT fk_request_device_id FOREIGN KEY (device_id, tenant_id) REFERENCES devices(id, tenant_id) ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT fk_request_enrollment_token_id FOREIGN KEY (enrollment_token_id, tenant_id) REFERENCES device_enrollment_tokens(id, tenant_id) ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT fk_request_reviewed_by FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT chk_request_public_key CHECK (public_key ~ '[^[:space:]]'),
        CONSTRAINT chk_request_fingerprint CHECK (public_key_fingerprint COLLATE "C" ~ '^[0-9a-f]{64}$'),
        CONSTRAINT chk_request_request_digest CHECK (request_fingerprint COLLATE "C" ~ '^[0-9a-f]{64}$'),
        CONSTRAINT chk_request_sdk CHECK (sdk_version IS NULL OR sdk_version > 0),
        CONSTRAINT chk_request_serial CHECK (serial_number IS NULL OR (serial_number = btrim(serial_number) AND serial_number COLLATE "C" ~ '^[ -~]+$' AND serial_number COLLATE "C" !~ '[a-z]')),
        CONSTRAINT chk_request_verification CHECK (verification_expires_at > created_at AND (verified_at IS NULL OR (verified_at >= created_at AND verified_at < verification_expires_at))),
        CONSTRAINT chk_request_reservation CHECK ((reserved_at IS NULL AND reservation_expires_at IS NULL) OR (reserved_at IS NOT NULL AND reservation_expires_at IS NOT NULL AND verified_at IS NOT NULL AND reserved_at >= verified_at AND reservation_expires_at > reserved_at AND reservation_expires_at <= reserved_at + interval '24 hours')),
        CONSTRAINT chk_request_pending CHECK ((status <> 'PENDING_VERIFICATION' OR verified_at IS NULL) AND (status <> 'PENDING_APPROVAL' OR (verified_at IS NOT NULL AND reserved_at IS NOT NULL AND approval_mode='MANUAL'))),
        CONSTRAINT chk_request_review CHECK ((reviewed_by IS NULL AND reviewed_at IS NULL) OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND verified_at IS NOT NULL AND reviewed_at >= verified_at AND status IN ('COMPLETED','REJECTED'))),
        CONSTRAINT chk_request_completion CHECK ((status <> 'COMPLETED' AND completed_at IS NULL) OR (status='COMPLETED' AND device_id IS NOT NULL AND verified_at IS NOT NULL AND completed_at IS NOT NULL AND completed_at >= verified_at AND (approval_mode='AUTOMATIC' OR reviewed_by IS NOT NULL) AND (reviewed_at IS NULL OR reviewed_at <= completed_at))),
        CONSTRAINT chk_request_rejection CHECK ((status <> 'REJECTED' AND rejection_reason IS NULL AND rejection_notes IS NULL) OR (status='REJECTED' AND reviewed_by IS NOT NULL AND rejection_reason IS NOT NULL AND (rejection_reason <> 'OTHER' OR (rejection_notes IS NOT NULL AND rejection_notes ~ '[^[:space:]]')))),
        CONSTRAINT chk_request_cancel CHECK (cancellation_reason IS NULL OR status='CANCELLED'),
        CONSTRAINT chk_request_approval CHECK (NOT require_independent_approval OR approval_mode='MANUAL'),
        CONSTRAINT uq_request_tenant UNIQUE (id, tenant_id),
        CONSTRAINT uq_request_identity UNIQUE (id, tenant_id, device_id, installation_id),
        CONSTRAINT uq_request_idempotency UNIQUE (enrollment_token_id, idempotency_key)
      )`);
    await runner.query(
      `CREATE UNIQUE INDEX uq_request_pending_installation ON device_enrollment_requests (tenant_id, installation_id) WHERE status IN ('PENDING_VERIFICATION','PENDING_APPROVAL')`,
    );
    await runner.query(
      `CREATE INDEX idx_request_history ON device_enrollment_requests (tenant_id, created_at, id)`,
    );
    await runner.query(
      `CREATE INDEX idx_request_state ON device_enrollment_requests (tenant_id, status, created_at, id)`,
    );
    await runner.query(
      `CREATE INDEX idx_request_device ON device_enrollment_requests (tenant_id, device_id, created_at, id)`,
    );
    await runner.query(
      `CREATE INDEX idx_request_capacity ON device_enrollment_requests (tenant_id, enrollment_token_id, reservation_expires_at) WHERE status='PENDING_APPROVAL'`,
    );
    await runner.query(
      `CREATE INDEX idx_request_verification ON device_enrollment_requests (tenant_id, verification_expires_at) WHERE status='PENDING_VERIFICATION'`,
    );
    await runner.query(
      `CREATE INDEX idx_request_approval ON device_enrollment_requests (tenant_id, reservation_expires_at) WHERE status='PENDING_APPROVAL'`,
    );
    await runner.query(
      `CREATE INDEX idx_request_key ON device_enrollment_requests (tenant_id, public_key_fingerprint)`,
    );
    await runner.query(`CREATE TABLE device_enrollment_challenges (
        id uuid NOT NULL PRIMARY KEY DEFAULT uuid_generate_v4(),
        tenant_id uuid NOT NULL,
        enrollment_request_id uuid NOT NULL,
        challenge_hash varchar(64) NOT NULL,
        purpose enrollment_challenge_purpose NOT NULL,
        expires_at timestamptz NOT NULL,
        consumed_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_challenge_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT fk_challenge_enrollment_request_id FOREIGN KEY (enrollment_request_id, tenant_id) REFERENCES device_enrollment_requests(id, tenant_id) ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT chk_challenge_digest CHECK (challenge_hash COLLATE "C" ~ '^[0-9a-f]{64}$'),
        CONSTRAINT chk_challenge_expiry CHECK (expires_at > created_at AND (consumed_at IS NULL OR (consumed_at >= created_at AND consumed_at < expires_at))),
        CONSTRAINT uq_challenge_digest UNIQUE (challenge_hash)
      )`);
    await runner.query(
      `CREATE INDEX idx_challenge_request ON device_enrollment_challenges (tenant_id, enrollment_request_id, created_at, id)`,
    );
    await runner.query(
      `CREATE INDEX idx_challenge_expiry ON device_enrollment_challenges (expires_at)`,
    );
    await runner.query(`CREATE TABLE device_enrollments (
        id uuid NOT NULL PRIMARY KEY DEFAULT uuid_generate_v4(),
        tenant_id uuid NOT NULL,
        device_id uuid NOT NULL,
        enrollment_request_id uuid NOT NULL,
        installation_id uuid NOT NULL,
        status device_enrollment_status NOT NULL DEFAULT 'ACTIVE',
        enrolled_at timestamptz NOT NULL DEFAULT now(),
        revoked_at timestamptz,
        revoked_by uuid,
        revocation_reason device_enrollment_revocation_reason,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_enrollment_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT fk_enrollment_device_id FOREIGN KEY (device_id, tenant_id) REFERENCES devices(id, tenant_id) ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT fk_enrollment_enrollment_request_id FOREIGN KEY (enrollment_request_id, tenant_id, device_id, installation_id) REFERENCES device_enrollment_requests(id, tenant_id, device_id, installation_id) ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT fk_enrollment_revoked_by FOREIGN KEY (revoked_by) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT chk_enrollment_state CHECK ((status='ACTIVE' AND revoked_at IS NULL AND revoked_by IS NULL AND revocation_reason IS NULL) OR (status='REVOKED' AND revoked_at IS NOT NULL AND revoked_at >= enrolled_at AND revocation_reason IS NOT NULL)),
        CONSTRAINT uq_enrollment_tenant UNIQUE (id, tenant_id),
        CONSTRAINT uq_enrollment_request UNIQUE (enrollment_request_id)
      )`);
    await runner.query(
      `CREATE UNIQUE INDEX uq_enrollment_active_device ON device_enrollments (device_id) WHERE status='ACTIVE'`,
    );
    await runner.query(
      `CREATE UNIQUE INDEX uq_enrollment_active_installation ON device_enrollments (tenant_id, installation_id) WHERE status='ACTIVE'`,
    );
    await runner.query(
      `CREATE INDEX idx_enrollment_device ON device_enrollments (tenant_id, device_id, enrolled_at, id)`,
    );
    await runner.query(
      `CREATE INDEX idx_enrollment_history ON device_enrollments (tenant_id, enrolled_at, id)`,
    );
    await runner.query(`CREATE TABLE device_credentials (
        id uuid NOT NULL PRIMARY KEY DEFAULT uuid_generate_v4(),
        tenant_id uuid NOT NULL,
        enrollment_id uuid NOT NULL,
        public_key text NOT NULL,
        public_key_fingerprint varchar(64) NOT NULL,
        algorithm device_key_algorithm NOT NULL,
        status device_credential_status NOT NULL DEFAULT 'ACTIVE',
        issued_at timestamptz NOT NULL DEFAULT now(),
        expires_at timestamptz,
        revoked_at timestamptz,
        revoked_by uuid,
        revocation_reason device_credential_revocation_reason,
        last_used_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_credential_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT fk_credential_enrollment_id FOREIGN KEY (enrollment_id, tenant_id) REFERENCES device_enrollments(id, tenant_id) ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT fk_credential_revoked_by FOREIGN KEY (revoked_by) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT chk_credential_public_key CHECK (public_key ~ '[^[:space:]]'),
        CONSTRAINT chk_credential_fingerprint CHECK (public_key_fingerprint COLLATE "C" ~ '^[0-9a-f]{64}$'),
        CONSTRAINT chk_credential_state CHECK ((status='ACTIVE' AND revoked_at IS NULL AND revoked_by IS NULL AND revocation_reason IS NULL) OR (status='REVOKED' AND revoked_at IS NOT NULL AND revoked_at >= issued_at AND revocation_reason IS NOT NULL)),
        CONSTRAINT chk_credential_time CHECK ((expires_at IS NULL OR expires_at > issued_at) AND (last_used_at IS NULL OR last_used_at >= issued_at))
      )`);
    await runner.query(
      `CREATE UNIQUE INDEX uq_credential_active ON device_credentials (enrollment_id) WHERE status='ACTIVE'`,
    );
    await runner.query(
      `CREATE UNIQUE INDEX uq_credential_active_key ON device_credentials (public_key_fingerprint) WHERE status='ACTIVE'`,
    );
    await runner.query(
      `CREATE INDEX idx_credential_history ON device_credentials (tenant_id, enrollment_id, issued_at, id)`,
    );
    await runner.query(`CREATE TABLE device_ownership_claims (
        id uuid NOT NULL PRIMARY KEY DEFAULT uuid_generate_v4(),
        tenant_id uuid NOT NULL,
        device_id uuid NOT NULL,
        identifier_type device_identifier_type NOT NULL,
        identifier_digest varchar(64) NOT NULL,
        digest_key_version integer NOT NULL,
        verification_level ownership_verification_level NOT NULL,
        status device_ownership_claim_status NOT NULL DEFAULT 'ACTIVE',
        claimed_at timestamptz NOT NULL DEFAULT now(),
        released_at timestamptz,
        released_by uuid,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_claim_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT fk_claim_device_id FOREIGN KEY (device_id, tenant_id) REFERENCES devices(id, tenant_id) ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT fk_claim_released_by FOREIGN KEY (released_by) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT chk_claim_digest CHECK (identifier_digest COLLATE "C" ~ '^[0-9a-f]{64}$'),
        CONSTRAINT chk_claim_version CHECK (digest_key_version > 0),
        CONSTRAINT chk_claim_state CHECK ((status='ACTIVE' AND released_at IS NULL AND released_by IS NULL) OR (status='RELEASED' AND released_at IS NOT NULL AND released_at >= claimed_at))
      )`);
    await runner.query(
      `CREATE INDEX idx_claim_lookup ON device_ownership_claims (identifier_type, digest_key_version, identifier_digest)`,
    );
    await runner.query(
      `CREATE UNIQUE INDEX uq_claim_active ON device_ownership_claims (device_id, identifier_type, digest_key_version, identifier_digest) WHERE status='ACTIVE'`,
    );
    await runner.query(
      `CREATE INDEX idx_claim_history ON device_ownership_claims (tenant_id, claimed_at, id)`,
    );
    await runner.query(
      `CREATE INDEX idx_claim_device ON device_ownership_claims (tenant_id, device_id, claimed_at, id)`,
    );
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`DROP TABLE device_ownership_claims`);
    await runner.query(`DROP TABLE device_credentials`);
    await runner.query(`DROP TABLE device_enrollments`);
    await runner.query(`DROP TABLE device_enrollment_challenges`);
    await runner.query(`DROP TABLE device_enrollment_requests`);
    await runner.query(`DROP TYPE device_identifier_type`);
    await runner.query(`DROP TYPE ownership_verification_level`);
    await runner.query(`DROP TYPE device_ownership_claim_status`);
    await runner.query(`DROP TYPE device_credential_revocation_reason`);
    await runner.query(`DROP TYPE device_enrollment_revocation_reason`);
    await runner.query(`DROP TYPE enrollment_rejection_reason`);
    await runner.query(`DROP TYPE device_key_algorithm`);
    await runner.query(`DROP TYPE device_credential_status`);
    await runner.query(`DROP TYPE device_enrollment_status`);
    await runner.query(`DROP TYPE enrollment_challenge_purpose`);
    await runner.query(`DROP TYPE enrollment_request_status`);
    await runner.query(
      `ALTER TABLE device_enrollment_tokens DROP CONSTRAINT uq_device_enrollment_tokens_id_tenant`,
    );
    await runner.query(
      `ALTER TABLE device_enrollment_tokens DROP CONSTRAINT chk_device_enrollment_tokens_independent, DROP COLUMN require_independent_approval`,
    );
    await runner.query(
      `ALTER TABLE tenant_enrollment_settings DROP CONSTRAINT chk_tenant_enrollment_settings_independent, DROP COLUMN require_independent_approval`,
    );
  }
}
