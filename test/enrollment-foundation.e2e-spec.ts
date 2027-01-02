import { CreateDeviceInventoryFoundation1799000000000 } from '../src/database/migrations/1799000000000-CreateDeviceInventoryFoundation.js';
import { CreateDeviceRuntimeStates1798900000000 } from '../src/database/migrations/1798900000000-CreateDeviceRuntimeStates.js';
import { CreateDeviceAuthChallenges1798800000000 } from '../src/database/migrations/1798800000000-CreateDeviceAuthChallenges.js';
import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import {
  auditMigrations,
  createIsolatedDatabase,
  isTestDatabase,
} from './isolated-database.js';
import { CreateDevices1798506691000 } from '../src/database/migrations/1798506691000-CreateDevices.js';
import { CreateEnrollmentSettingsAndTokens1798509766000 } from '../src/database/migrations/1798509766000-CreateEnrollmentSettingsAndTokens.js';
import { CreateDeviceEnrollmentFoundation1798729452000 } from '../src/database/migrations/1798729452000-CreateDeviceEnrollmentFoundation.js';
import { Device } from '../src/entities/device.entity.js';
import { Tenant } from '../src/entities/tenant.entity.js';
import { User } from '../src/entities/user.entity.js';
import { DeviceEnrollmentRequest as RequestRow } from '../src/entities/device-enrollment-request.entity.js';
import { DeviceCredential } from '../src/entities/device-credential.entity.js';
import { DeviceOwnershipClaim } from '../src/entities/device-ownership-claim.entity.js';
import { DeviceEnrollmentChallenge } from '../src/entities/device-enrollment-challenge.entity.js';
import { DeviceEnrollment } from '../src/entities/device-enrollment.entity.js';
import { TenantStatus } from '../src/constants/index.js';

describe.skipIf(!isTestDatabase)('device enrollment persistence', () => {
  let fixture: Awaited<ReturnType<typeof createIsolatedDatabase>>,
    db: DataSource;
  const a = randomUUID(),
    b = randomUUID(),
    user = randomUUID(),
    token = randomUUID(),
    otherToken = randomUUID(),
    device = randomUUID(),
    otherDevice = randomUUID(),
    second = randomUUID();
  const entities = [
    RequestRow,
    DeviceEnrollmentChallenge,
    DeviceEnrollment,
    DeviceCredential,
    DeviceOwnershipClaim,
  ];
  const original = [
    'tenants',
    'users',
    'roles',
    'tenant_memberships',
    'role_permissions',
    'permissions',
    'devices',
    'audit_logs',
    'tenant_enrollment_settings',
    'device_enrollment_tokens',
  ];
  const snapshot = () =>
    Promise.all(
      original.map((table) =>
        db.query(
          `SELECT to_jsonb(t)-'require_independent_approval' AS row FROM ${table} t ORDER BY 1`,
        ),
      ),
    );
  beforeAll(async () => {
    fixture = await createIsolatedDatabase([
      ...auditMigrations,
      CreateDevices1798506691000,
      CreateEnrollmentSettingsAndTokens1798509766000,
    ]);
    db = fixture.source;
    await db.getRepository(User).insert({
      id: user,
      firstName: 'Example',
      lastName: 'User',
      email: 'fixture@example.com',
      passwordHash: 'fixture',
    });
    await db.getRepository(Tenant).insert(
      [a, b, randomUUID()].map((id, i) => ({
        id,
        name: 'Fixture',
        slug: 'tenant-' + i,
        status: i === 2 ? TenantStatus.SUSPENDED : TenantStatus.ACTIVE,
      })),
    );
    const role = randomUUID(),
      permission = randomUUID();
    await db.query(
      "INSERT INTO roles(id,tenant_id,name) VALUES ($1,$2,'Operator')",
      [role, a],
    );
    await db.query(
      "INSERT INTO permissions(id,key) VALUES ($1,'devices:read')",
      [permission],
    );
    await db.query(
      'INSERT INTO role_permissions(role_id,permission_id) VALUES ($1,$2)',
      [role, permission],
    );
    await db.query(
      'INSERT INTO tenant_memberships(tenant_id,user_id,role_id) VALUES ($1,$2,$3)',
      [a, user, role],
    );
    await db.query(
      `INSERT INTO tenant_enrollment_settings(tenant_id,enabled,approval_mode) SELECT id,id=$1,CASE WHEN id=$1 THEN 'MANUAL' ELSE 'AUTOMATIC' END::enrollment_approval_mode FROM tenants`,
      [a],
    );
    await db.getRepository(Device).insert(
      [device, otherDevice, second].map((id) => ({
        id,
        tenantId: id === otherDevice ? b : a,
        name: 'Tablet',
      })),
    );
    await db.query(
      `INSERT INTO audit_logs(tenant_id,actor_id,actor_type,action,resource_type) VALUES ($1,$2,'USER','ENROLLMENT_ENABLED','ENROLLMENT_SETTINGS')`,
      [a, user],
    );
    await db.query(
      `INSERT INTO device_enrollment_tokens(id,tenant_id,name,token_hash,token_type,approval_mode,enrollment_mode,require_serial_number,max_uses,used_count,created_by,created_at,expires_at,expiry_ceiling,revoked_at,revoked_by)
  VALUES ($1,$2,'Multi',repeat('a',64),'MULTI_USE','MANUAL','HYBRID',false,20,3,$3,now()-interval '1 day',now()+interval '2 days',now()+interval '1 day',null,null),
  ($4,$5,'Single',repeat('b',64),'SINGLE_USE','AUTOMATIC','TOKEN_ONLY',false,1,0,$3,now(),now()+interval '1 day',now()+interval '1 day',null,null),
  (uuid_generate_v4(),$2,'Expired',repeat('c',64),'SINGLE_USE','MANUAL','HYBRID',false,1,0,$3,now()-interval '2 days',now()-interval '1 day',now()-interval '1 day',null,null),
  (uuid_generate_v4(),$2,'Revoked',repeat('d',64),'SINGLE_USE','MANUAL','HYBRID',false,1,0,$3,now()-interval '1 day',now()+interval '1 day',now()+interval '1 day',now(),$3)`,
      [token, a, user, otherToken, b],
    );
    const before = JSON.stringify(await snapshot());
    db.migrations.push(new CreateDeviceEnrollmentFoundation1798729452000());
    for (const pass of [1, 2]) {
      expect(await db.runMigrations()).toHaveLength(1);
      expect(JSON.stringify(await snapshot()) === before).toBe(true);
      for (const table of original.slice(-2))
        expect(
          await db.query(
            `SELECT 1 FROM ${table} WHERE require_independent_approval IS DISTINCT FROM false`,
          ),
        ).toHaveLength(0);
      for (const entity of entities)
        expect(await db.getRepository(entity).count()).toBe(0);
      if (pass === 1) {
        await db.undoLastMigration();
        expect(JSON.stringify(await snapshot()) === before).toBe(true);
        expect(
          await db.query(
            "SELECT column_name FROM information_schema.columns WHERE column_name='require_independent_approval'",
          ),
        ).toHaveLength(0);
      }
    }
  });
  afterAll(async () => {
    await fixture?.close();
  });
  it('matches entity metadata after populated upgrade, reversal and reapplication', async () => {
    db.migrations.push(new CreateDeviceAuthChallenges1798800000000());
    expect(await db.runMigrations()).toHaveLength(1);
    db.migrations.push(new CreateDeviceRuntimeStates1798900000000());
    expect(await db.runMigrations()).toHaveLength(1);
    db.migrations.push(new CreateDeviceInventoryFoundation1799000000000());
    expect(await db.runMigrations()).toHaveLength(1);
    expect((await db.driver.createSchemaBuilder().log()).upQueries).toEqual([]);
    for (const entity of entities) {
      const metadata = db.getMetadata(entity);
      const constraints = await db.query<{ conname: string }[]>(
        'SELECT conname FROM pg_constraint WHERE conrelid=$1::regclass',
        [metadata.tableName],
      );
      for (const constraint of [
        ...metadata.checks,
        ...metadata.foreignKeys,
        ...metadata.uniques,
      ])
        expect(constraints).toContainEqual({ conname: constraint.name });
      const indexes = await db.query<{ indexname: string }[]>(
        'SELECT indexname FROM pg_indexes WHERE tablename=$1',
        [metadata.tableName],
      );
      for (const index of metadata.indices)
        expect(indexes).toContainEqual({ indexname: index.name });
    }
  });
  const request = ({
    tenant = a,
    auth = token,
    asset = device,
    installation = randomUUID(),
    key = randomUUID(),
    status = 'PENDING_VERIFICATION',
    id = randomUUID(),
  } = {}) =>
    db.query(
      `INSERT INTO device_enrollment_requests(id,tenant_id,enrollment_token_id,device_id,installation_id,idempotency_key,request_fingerprint,public_key,public_key_fingerprint,key_algorithm,approval_mode,status,verification_expires_at,verified_at,completed_at,reviewed_by,reviewed_at,rejection_reason)
 VALUES ($1,$2,$3,$4,$5,$6,repeat('a',64),'fixture',repeat('a',64),'ECDSA_P256',
 (CASE WHEN $7='COMPLETED' THEN 'AUTOMATIC' ELSE 'MANUAL' END)::enrollment_approval_mode,$7::text::enrollment_request_status,now()+interval '10 minutes',
 CASE WHEN $7 IN ('COMPLETED','REJECTED') THEN now() END,CASE WHEN $7='COMPLETED' THEN now() END,CASE WHEN $7='REJECTED' THEN $8::uuid END,CASE WHEN $7='REJECTED' THEN now() END,CASE WHEN $7='REJECTED' THEN 'SECURITY_CONCERN'::enrollment_rejection_reason END)`,
      [id, tenant, auth, asset, installation, key, status, user],
    );
  const completed = async (asset = device) => {
    const identity = { id: randomUUID(), installation: randomUUID(), asset };
    await request({ ...identity, status: 'COMPLETED' });
    return identity;
  };
  const enroll = (
    { id, installation, asset }: Awaited<ReturnType<typeof completed>>,
    tenant = a,
  ) =>
    db.query(
      `INSERT INTO device_enrollments(tenant_id,device_id,enrollment_request_id,installation_id) VALUES($1,$2,$3,$4)`,
      [tenant, asset, id, installation],
    );
  const credential = (id: string, key: string, tenant = a) =>
    db.query(
      `INSERT INTO device_credentials(tenant_id,enrollment_id,public_key,public_key_fingerprint,algorithm) VALUES($1,$2,'fixture',$3,'ECDSA_P256')`,
      [tenant, id, key.repeat(64)],
    );
  const claim = (tenant: string, asset: string) =>
    db.query(
      `INSERT INTO device_ownership_claims(tenant_id,device_id,identifier_type,identifier_digest,digest_key_version,verification_level) VALUES($1,$2,'SERIAL_NUMBER',repeat('a',64),1,'SELF_REPORTED')`,
      [tenant, asset],
    );
  const challenge = (tenant: string, id: string) =>
    db.query(
      `INSERT INTO device_enrollment_challenges(tenant_id,enrollment_request_id,challenge_hash,purpose,expires_at) VALUES($1,$2,repeat('a',64),'INITIAL_VERIFICATION',now()+interval '60 seconds')`,
      [tenant, id],
    );
  const fails = (operation: Promise<unknown>, code = '23503') =>
    expect(operation).rejects.toMatchObject({ code });
  it('rejects foreign tenant references and mismatched identity tuples', async () => {
    await fails(request({ auth: otherToken }));
    await fails(request({ asset: otherDevice }));
    const row = await completed(second);
    await fails(challenge(b, row.id));
    await challenge(a, row.id);
    await fails(challenge(a, row.id), '23505');
    await fails(
      db.query(
        'UPDATE device_enrollment_challenges SET consumed_at=expires_at WHERE enrollment_request_id=$1',
        [row.id],
      ),
      '23514',
    );
    expect(
      await db
        .getRepository(DeviceEnrollmentChallenge)
        .findOneByOrFail({ enrollmentRequestId: row.id }),
    ).toMatchObject({ challengeHash: undefined });
    await fails(enroll({ ...row, asset: otherDevice }));
    await fails(enroll({ ...row, asset: otherDevice }, b));
    await fails(enroll({ ...row, asset: device }));
    await fails(enroll({ ...row, installation: randomUUID() }));
    await enroll(row);
    const active = await db
      .getRepository(DeviceEnrollment)
      .findOneByOrFail({ deviceId: second });
    await fails(credential(active.id, 'a', b));
    await fails(claim(a, otherDevice));
    await claim(a, second);
    await claim(b, otherDevice);
    await fails(claim(a, second), '23505');
    await fails(
      db.query(
        "UPDATE device_ownership_claims SET status='RELEASED',released_at=claimed_at-interval '1 second' WHERE device_id=$1",
        [second],
      ),
      '23514',
    );
    expect(
      await db
        .getRepository(DeviceOwnershipClaim)
        .findOneByOrFail({ deviceId: second }),
    ).toMatchObject({ identifierDigest: undefined });
  });
  it('rejects stale pending replacements until expiry is materialized', async () => {
    const installation = randomUUID(),
      id = randomUUID();
    await request({ installation, id });
    await db.query(
      "UPDATE device_enrollment_requests SET created_at=now()-interval '11 minutes',verification_expires_at=now()-interval '1 minute' WHERE id=$1",
      [id],
    );
    await fails(request({ installation }), '23505');
    await db.query(
      "UPDATE device_enrollment_requests SET status='EXPIRED' WHERE id=$1",
      [id],
    );
    await request({ installation });
  });
  it('releases persisted installation uniqueness only after terminal status', async () => {
    for (const status of ['REJECTED', 'CANCELLED', 'EXPIRED']) {
      const installation = randomUUID();
      await request({ installation, status });
      await request({ installation });
      await fails(request({ installation }), '23505');
    }
  });
  it('validates lifecycle columns, identifiers and policy independently of HTTP', async () => {
    const id = randomUUID();
    await request({ id });
    const row = await db.getRepository(RequestRow).findOneByOrFail({ id });
    expect(row.createdAt).toBeInstanceOf(Date);
    expect(row).toMatchObject({ publicKey: undefined });
    expect(row.reservedAt).toBeNull();
    for (const change of [
      "public_key_fingerprint=repeat('Z',64)",
      "request_fingerprint='bad'",
      "public_key='  '",
      'sdk_version=0',
      'verification_expires_at=created_at',
      "status='PENDING_APPROVAL'",
      "status='COMPLETED'",
      "status='REJECTED'",
      "status='PENDING_APPROVAL',verified_at=created_at,reserved_at=created_at,reservation_expires_at=created_at+interval '25 hours'",
      "approval_mode='AUTOMATIC',require_independent_approval=true",
    ])
      await fails(
        db.query(
          'UPDATE device_enrollment_requests SET ' + change + ' WHERE id=$1',
          [id],
        ),
        '23514',
      );
    for (const table of original.slice(-2))
      await fails(
        db.query(
          `UPDATE ${table} SET approval_mode='AUTOMATIC',require_independent_approval=true`,
        ),
        '23514',
      );
  });

  async function race(attempts: Promise<unknown>[], constraint: string) {
    const results = await Promise.allSettled(attempts);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected')?.reason).toMatchObject({
      code: '23505',
      constraint,
    });
  }
  it('serializes duplicate token keys and pending installations within their scopes', async () => {
    const key = randomUUID(),
      installation = randomUUID();
    await race([request({ key }), request({ key })], 'uq_request_idempotency');
    await race(
      [request({ installation }), request({ installation })],
      'uq_request_pending_installation',
    );
    await request({
      tenant: b,
      auth: otherToken,
      asset: otherDevice,
      key,
      installation,
    });
    expect(
      await db
        .getRepository(RequestRow)
        .countBy({ tenantId: a, idempotencyKey: key }),
    ).toBe(1);
    expect(
      await db
        .getRepository(RequestRow)
        .countBy({ tenantId: a, installationId: installation }),
    ).toBe(1);
  });
  it('allows one concurrent enrollment and credential, then explicit rotation and re-enrollment', async () => {
    const first = await completed(),
      next = await completed();
    await race([enroll(first), enroll(next)], 'uq_enrollment_active_device');
    const enrollments = db.getRepository(DeviceEnrollment);
    expect(await enrollments.countBy({ deviceId: device })).toBe(1);
    const { id } = await enrollments.findOneByOrFail({ deviceId: device });
    await race(
      [credential(id, 'c'), credential(id, 'd')],
      'uq_credential_active',
    );
    const credentials = db.getRepository(DeviceCredential);
    expect(await credentials.countBy({ enrollmentId: id })).toBe(1);
    expect(
      await credentials.findOneByOrFail({ enrollmentId: id }),
    ).toMatchObject({ publicKey: undefined });
    await fails(
      db.query(
        "UPDATE device_credentials SET status='REVOKED',revoked_at=issued_at-interval '1 second',revocation_reason='ROTATED' WHERE enrollment_id=$1",
        [id],
      ),
      '23514',
    );
    await db.query(
      "UPDATE device_credentials SET status='REVOKED',revoked_at=now(),revocation_reason='ROTATED' WHERE enrollment_id=$1",
      [id],
    );
    await credential(id, 'e');
    expect(await credentials.countBy({ enrollmentId: id })).toBe(2);
    await db.query(
      "UPDATE device_credentials SET status='REVOKED',revoked_at=now(),revocation_reason='ENROLLMENT_REVOKED' WHERE enrollment_id=$1 AND status='ACTIVE'",
      [id],
    );
    await db.query(
      "UPDATE device_enrollments SET status='REVOKED',revoked_at=now(),revocation_reason='RE_ENROLLMENT' WHERE id=$1",
      [id],
    );
    await enroll(await completed());
    expect(await enrollments.countBy({ deviceId: device })).toBe(2);
  });
});
