# Phase 5E — Operational device authentication

## 1. Executive summary

An activated installation can prove possession of its registered P-256 key, obtain a short-lived bearer and read its authenticated identity. The feature defaults to disabled. Deploy the migration before enabling traffic. No new package or external service is required.

## 2. Purpose

Activation means approval has completed and the device has an enrollment and credential. It says nothing about current connectivity. Authentication establishes possession at a point in time. None of these calls writes `firstEnrolledAt` or `lastSeenAt`. Online status, heartbeats, inventory and command transport remain outside Phase 5E.

## 3. Authentication boundaries

```mermaid
flowchart LR
  H[Human bearer] --> HG[Human session and permissions] --> Admin[Administration]
  E[Enrollment proof] --> ES[Enrollment session] --> Status[Enrollment status]
  K[Activated installation key] --> Proof[Operational proof] --> D[Device bearer]
  D --> DG[Live device guard] --> Me[Device identity]
```

Human privileges confer no device identity. Enrollment tokens authorize onboarding. Enrollment sessions authorize limited status and renewal operations. Device tokens grant no administrator, tenant membership or enrollment session access. Never send a human bearer, enrollment token, cookie or tenant selector as operational authorization.

## 4. Architecture

`AuthModule` imports `DeviceAuthModule`. The two existing global guards dispatch classified device handlers and enforce device identity on authenticated routes. `@DeviceController()` requires exactly one device classification per handler. Mixing human, public, enrollment or permission metadata fails closed. `@CurrentDevice()` reads the validated request-local identity. The service reuses enrollment encoding, key parsing, proof verification and the database clock.

```mermaid
sequenceDiagram
  participant A as Installation
  participant S as Device auth API
  participant P as PostgreSQL
  A->>S: POST challenge with installation and credential IDs
  S->>P: Check binding, lock, recheck and store digest
  S-->>A: Challenge, ID, signing bytes, 60 seconds
  A->>A: Check context and sign decoded bytes
  A->>S: POST verify with challenge, ID and DER signature
  S->>P: Read binding and key
  S->>S: Rebuild bytes and verify signature
  S->>P: Lock, recheck and consume conditionally
  S->>S: Sign access JWT within transaction
  S->>P: Commit
  S-->>A: Bearer and effective lifetime
  A->>S: GET me with bearer
  S->>P: Read current eligibility
  S-->>A: Five identity UUIDs
```

## 5. File inventory

New files

```text
src/database/migrations/1798800000000-CreateDeviceAuthChallenges.ts
src/entities/device-auth-challenge.entity.ts
src/modules/device-auth/body-limit.ts
src/modules/device-auth/cleanup.ts
src/modules/device-auth/device-auth.controller.ts
src/modules/device-auth/device-auth.dto.ts
src/modules/device-auth/device-auth.module.ts
src/modules/device-auth/device-auth.service.ts
src/modules/device-auth/device-auth.spec.ts
src/modules/device-auth/device-token.service.ts
src/modules/device-auth/device.guard.ts
src/scripts/cleanup-device-auth.ts
test/device-auth.cases.ts
docs/engineering/device-authentication.md
```

Modified files

```text
.env.example
.gitignore
package.json
scripts/dev/test-device-enrollment.mjs
src/common/guards/auth.guard.ts
src/common/guards/route.guard.ts
src/config/env.validation.ts
src/config/logger.config.ts
src/database/entity-registration.spec.ts
src/entities/device-credential.entity.ts
src/entities/device-enrollment.entity.ts
src/modules/agent-enrollment/body-limit.ts
src/modules/auth/auth.module.ts
src/swagger.ts
test/completion.e2e-spec.ts
test/devices.e2e-spec.ts
test/enrollment-foundation.e2e-spec.ts
test/enrollment.e2e-spec.ts
test/isolated-database.ts
```

The existing CLI globs discover the entity and migration. The normal Nest path uses `forFeature` and `autoLoadEntities`. The isolated fixture registers them separately. The only Markdown ignore exception added here is this guide.

## 6. Database schema

```mermaid
erDiagram
  TENANTS ||--o{ DEVICES : owns
  DEVICES ||--o{ DEVICE_ENROLLMENTS : records
  DEVICE_ENROLLMENTS ||--o{ DEVICE_CREDENTIALS : binds
  DEVICE_ENROLLMENTS ||--o{ DEVICE_AUTH_CHALLENGES : scopes
  DEVICE_CREDENTIALS ||--o{ DEVICE_AUTH_CHALLENGES : proves
```

`device_auth_challenges` has a UUID primary key `id` and required UUIDs `tenant_id`, `device_id`, `enrollment_id`, `installation_id` and `credential_id`. Two composite foreign keys bind the enrollment to its tenant, device and installation, and the credential to that tenant and enrollment. Parent deletion is restricted. `challenge_hash` holds 64 lowercase SHA-256 hex digits. All times are `timestamptz`. Creation precedes expiry by at most 60 seconds. Nullable `consumed_at` must fall in [creation, expiry). No soft delete, raw nonce, signature, JWT or key goes into this table.

The primary key handles verification. The credential and expiry index supports live counts. Expiry and partial consumption indexes include ID for cleanup.

## 7. Migration walkthrough

`1798800000000-CreateDeviceAuthChallenges.ts` adds unique parent tuples `uq_enrollment_auth_binding` and `uq_credential_auth_binding` to support the exact foreign keys, then creates the table, checks and indexes. Each tuple includes the existing primary key. No backfill or alteration of historical rows is needed. Allow for DDL locks and index construction on populated parents. Both synchronization and automatic migration execution stay off.

Review `npm run migration:show` and apply `npm run migration:run` against the intended target. Verify the new entry and no schema diff before enabling. For rollback first disable authentication on every instance and drain requests. Reverting this latest migration discards challenges and removes its two unique constraints. Devices, credentials, ownership evidence and enrollments remain. Reapply before re-enabling. Earlier migrations retain their own documented prerequisites.

## 8. Device identity

The client supplies only the installation and credential references at issuance. The database supplies the remaining identity. The five UUIDs are `deviceId`, `tenantId`, `enrollmentId`, `credentialId` and `installationId`. Public key material is fetched only during proof verification. All five claims must match the live binding.

## 9. Eligibility matrix

| Record | Required | Denied |
| --- | --- | --- |
| Tenant | ACTIVE and undeleted | SUSPENDED, deleted or absent |
| Device | ACTIVE in the tenant and undeleted | PENDING_ENROLLMENT, SUSPENDED, DECOMMISSIONING, DECOMMISSIONED, deleted or absent |
| Enrollment | ACTIVE for this tenant, device and installation | REVOKED, missing or mismatched |
| Credential | ACTIVE ECDSA_P256 for that enrollment, expiry absent or strictly in the future | REVOKED, expired, unsupported, absent or mismatched |
| Request | Matching installation and credential, matching token identity where required | Any conflicting identity or unsupported context |

```mermaid
flowchart TD
  T{Tenant active and present?} -->|Yes| D{Device active and present?}
  D -->|Yes| E{Active matching enrollment?}
  E -->|Yes| C{Supported active unexpired credential?}
  C -->|Yes| A[Eligible for the requested proof or token check]
  T -->|No| F[Generic denial]
  D -->|No| F
  E -->|No| F
  C -->|No| F
```

Enrollment capacity, token expiration or revocation, approval policy, acceptance of new enrollments and the 24-hour completion recovery window are independent of this query.

## 10. Challenge generation

The backend generates a random UUID and 32 random bytes using Node crypto. It returns the unpadded base64url nonce, stores SHA-256 of the decoded nonce and uses PostgreSQL `clock_timestamp()` for the 60-second lifetime. Multiple challenges can coexist. A credential can have five outstanding live challenges across instances.

## 11. Canonical signing protocol

Decode `signingPayload` from unpadded base64url. The decoded bytes contain exactly these eleven positional lines, with angle-bracket entries replaced by their values.

```text
MDM-DEVICE-AUTH-V1
DEVICE_ACCESS
<DEVICE_JWT_AUDIENCE>
<challengeId>
<tenantId>
<deviceId>
<enrollmentId>
<credentialId>
<installationId>
<challenge>
<expiresAt>
```

UTF-8, ten single LF bytes (0x0a), no labels, spaces, BOM, CR or final newline. UUIDs are lowercase with hyphens. Audience is the configured case-sensitive ASCII value matching `[a-zA-Z0-9._:-]{1,128}`. The challenge is 43 base64url characters without padding. Expiry is UTC ISO 8601 with exactly three fractional digits, for example `2030-01-01T00:00:00.123Z`. Expiry is embedded in the bytes. Never derive it from the client's clock plus `expiresIn`. The protocol prefix and purpose separate this proof from enrollment, recovery and renewal.

## 12. Node.js and Java interoperability

The fixed public SPKI, DER signature and exact byte vector are in `src/modules/device-auth/device-auth.spec.ts`. The suite also signs fresh bytes with Node and uses `test/fixtures/EnrollmentProof.java` to generate a fresh secp256r1 key and sign the operational bytes with Java 17. Node verifies both. The Java fixture is a desktop interoperability check. Android providers and hardware remain untested.

## 13. Signature verification

Sign the decoded bytes once with ECDSA P-256 and SHA-256. Return unpadded base64url of the ASN.1 DER signature. Raw concatenated r and s, standard padded Base64, client-provided keys and arbitrary signing payloads are outside the contract. The server hashes the supplied nonce, resolves the challenge by ID and digest, reconstructs canonical bytes and verifies the registered SPKI key, curve, fingerprint and signature through Node crypto. It checks that those bytes and key remain unchanged under lock.

## 14. Operational JWT

The dedicated service signs HS256 with the 32 bytes decoded from the device secret. The protected header has `typ=device+jwt`. Claims are `iss`, `aud`, `sub=deviceId`, `iat`, `exp`, random UUID `jti`, `purpose=DEVICE_ACCESS`, `tenantId`, `enrollmentId`, `credentialId` and `installationId`. Verification pins the algorithm and exact profile, validates UUIDs and integer times, and rejects future issuance and excessive lifetimes. No roles, human accounts, key material, serials or ownership data are included.

## 15. Live request validation

```mermaid
flowchart LR
  R[GET me] --> M{Valid route and context?}
  M -->|Yes| J{Valid device JWT?}
  J -->|Yes| L{Live binding and all claims match?}
  L -->|Yes| I[Attach request identity]
  I --> O[Return five UUIDs]
  M -->|No| X[Reject]
  J -->|No| X
  L -->|No| X
```

One bounded join per authenticated request resolves the current identity. There is no positive eligibility cache. A later lifecycle change can occur after this read. Future state-changing endpoints must check their own transaction requirements.

## 16. Expiration and renewal

Use integer UTC seconds. Expiry is the earlier of issuance plus 900 seconds and credential expiry rounded down. No token is issued with zero remaining seconds. The returned lifetime is `exp - iat`. Account for network latency and synchronized server clocks. Renew early with jitter by signing a fresh challenge. There is no refresh cookie, refresh token or per-login session.

## 17. Revocation

Committed credential or enrollment revocation blocks subsequent live checks and pending proofs. There is no per-JWT denylist. A stolen bearer can be used until expiration while the binding stays eligible. Rotating the shared device signing secret invalidates all tokens using it. Coordinate all replicas.

## 18. Suspension and reactivation

Tenant or device suspension blocks access. Reactivation restores eligibility. An unexpired pre-suspension JWT or still-live challenge can work again if the original binding remains eligible. Permanent invalidation requires a separate lifecycle action such as credential revocation.

## 19. Recovery

After a timeout or lost verification response, discard that attempt and start a fresh challenge. Successful verification cannot be replayed to retrieve a token. A completed installation needs only its existing private key and operational references. Legacy simulator files can recover missing references only while normal proof-based enrollment recovery remains authorized.

## 20. Transaction boundaries

Issuance performs a preliminary lookup, then locks tenant, device and enrollment for share and credential for update, in that order. It rechecks eligibility, counts live rows and inserts within one transaction. Verification performs signature work before locks, takes the same locks and then locks the challenge for update. It rechecks identity, key, nonce, consumption and expiry, conditionally updates one row and signs before commit. DB or signing failures roll back consumption. The caller receives a JWT only after commit.

## 21. Concurrency and replay

```mermaid
stateDiagram-v2
  [*] --> Live
  Live --> Live: Invalid proof while still eligible
  Live --> Consumed: Valid proof and commit
  Live --> Expired: Database deadline
  Consumed --> Removed: Cleanup after five minutes
  Expired --> Removed: Cleanup
```

PostgreSQL serializes competing proofs across pools. The second verifier cannot consume a committed row again. A lifecycle writer that commits first is observed on recheck. Expiry uses fresh database time after waiting and a final update predicate. Independent devices can authenticate concurrently.

## 22. Request limiting

The middleware runs before the general JSON parser. Each application process uses fixed one-minute windows per socket peer and route group. Limits are 30 challenge, 60 verify and 120 other requests under this prefix. Malformed requests count. At 10,000 peer/group entries, fresh buckets are refused until rollover. JSON bodies are limited to 2,048 bytes without compression. The database separately limits outstanding challenges per credential. Failures never revoke a legitimate key.

Forwarding headers do not select the limiter address. A reverse proxy or shared NAT can make many installations share one quota. Multiple replicas have independent counters and restarts reset them. Use trusted edge controls and measure real client distribution before deployment. An attacker who knows both IDs could temporarily occupy the five available slots.

## 23. Diagnostics and sensitive data

Pino records server request ID, method, a fixed device action where recognized, status and transport timing. Early parser or limiter failures return a generated correlation header and may precede Pino. The global exception filter suppresses server exception details. The simulator prints the failed operation, safe status information and a correlation ID where available.

Operators can correlate requests and inspect aggregate failures. These logs cannot reconstruct a device's proof or establish who held a key. Authentication creates no permanent audit event per login. Existing business audit history is preserved. At fleet scale, repeated successful logins would dominate that history. Keep operational metrics separate. Review proxy, APM and database logging independently. Never capture authorization headers, cookies, request bodies, JWTs, signing bytes, signatures, keys, serials, ownership evidence or connection strings.

## 24. Cleanup and capacity

Check the target database first. There is no scheduler. Each invocation builds the CLI and examines or removes one bounded batch. The default is dry run with 250 rows. Valid sizes are 1 through 1,000.

```bash
npm run device:auth:cleanup -- --dry-run --batch=250
npm run device:auth:cleanup -- --apply --batch=250
```

Unconsumed challenges qualify at expiry. Consumed rows qualify five minutes after consumption. The write statement selects eligible IDs in expiry and ID order using `FOR UPDATE SKIP LOCKED`. A dry-run count is capped and can exceed a concurrent deletion count. Repeat later for skipped rows. Only challenge rows are deleted. No audit, enrollment, ownership or credential records are targeted.

Illustrative estimates assume one successful exchange per device every 12 minutes, uniform arrivals, immediate proof and no retries. Each exchange uses two POSTs. The five-minute count omits cleanup lag and unconsumed rows. These are arithmetic estimates, with no measured throughput guarantee.

| Devices | Challenges/day | Average exchanges/s | Approx. consumed rows retained for 5 min |
| ---: | ---: | ---: | ---: |
| 100 | 12,000 | 0.14 | 42 |
| 1,000 | 120,000 | 1.39 | 417 |
| 10,000 | 1,200,000 | 13.89 | 4,167 |
| 100,000 | 12,000,000 | 138.89 | 41,667 |

At 100,000 devices, a minute adds about 8,333 rows. One 1,000-row batch per minute falls behind. Plan cleanup throughput, vacuum, indexes, WAL and burst handling from real measurements. With no cleanup, expired rows accumulate indefinitely.

## 25. Swagger and HTTP contract

On a nonproduction server inspect `/docs` or `/swagger/json`. Disabled operational paths are omitted. Each request needs `X-API-Version: 1`. No query string or `X-Tenant-ID` is supported. POSTs require `Content-Type: application/json` and no Authorization header. GET requires `Authorization: Bearer <device-jwt>` and no body. Do not follow redirects. Responses use `Cache-Control: no-store`. All listed fields are required. IDs are UUID strings. Success has HTTP 200 and a direct JSON object.

| Method and path | Request | Response |
| --- | --- | --- |
| POST `/api/agent/auth/challenge` | `{installationId, credentialId}` | `{challengeId, challenge, signingPayload, expiresIn: 60}` |
| POST `/api/agent/auth/verify` | `{challengeId, challenge, signature}` | `{accessToken, tokenType: "Bearer", expiresIn}` with integer seconds 1–900 |
| GET `/api/agent/auth/me` | Device bearer | `{deviceId, tenantId, enrollmentId, credentialId, installationId}` |

The challenge and signing payload are strings. The signature is an unpadded base64url string encoding 8–72 DER bytes. The access token is a compact JWT. The two POSTs declare no bearer security. Only `me` uses the OpenAPI `device` scheme.

Failures use `application/problem+json` with title, status and detail, plus optional code or validation errors. HTTP 400 covers invalid structure, extra fields, unsupported context or malformed encodings. HTTP 401 covers failed authentication, invalid proof, replay and ineligibility without revealing the underlying record. HTTP 404 covers disabled routes and version routing failures. HTTP 413 covers oversized POSTs. For 429 respect `Retry-After`. Unexpected errors return sanitized 500. Recognized connection failures return 503. There is no human override or permission challenge.

## 26. Configuration

| Setting | Default | Requirement |
| --- | --- | --- |
| `AGENT_AUTH_ENABLED` | `false` | Set true to serve operational routes |
| `DEVICE_JWT_SECRET` | empty | Independent 64-hex-character key when enabled |
| `DEVICE_JWT_ISSUER` | `mdm-device-auth` | Distinct from human and enrollment issuers |
| `DEVICE_JWT_AUDIENCE` | `mdm-device` | Distinct from human and enrollment audiences and bound into the proof |

Use identical profiles on replicas. Use distinct audiences for independent deployments. A supplied key is validated even if the feature is disabled. It must differ from human JWT, enrollment JWT and every configured ownership key. Keep existing ownership keys intact. `AGENT_ENROLLMENT_ENABLED` governs onboarding and legacy recovery independently. Normal device authentication requires neither an enrollment JWT nor an active enrollment token.

## 27. Simulator setup

Use Node 22 and the existing dependency lockfile. Install with `npm ci` in a fresh checkout. No Android project, global simulator package or new dependency is required. The script accepts a loopback origin and refuses redirects. For an existing encrypted identity use its original origin and directory. The default directory is `~/.mdm-simulator`. For a new disposable installation choose an unused directory outside the repository.

```bash
export ENROLLMENT_TEST_URL=http://127.0.0.1:3001
export ENROLLMENT_TEST_DIR="$HOME/.mdm-phase5e-test"
export ENROLLMENT_TEST_SERIAL=SIM5E001
export DEVICE_JWT_AUDIENCE=mdm-device
```

Use the configured server audience if customized. Use a private 0700 directory, 0600 `identity.enc` and a separate passphrase of at least 12 characters. The masked prompts avoid secrets in arguments. Automated callers can supply the passphrase on file descriptor 3 with `ENROLLMENT_TEST_PASSPHRASE_FD=3`. The simulator stores the private key and identifiers using scrypt and AES-256-GCM. It writes a private temporary file and atomically publishes it without overwriting an initial file. Completion replaces the encrypted file by rename. Keep it secure, avoid concurrent writers and retain backups under the same protection.

## 28. Manual verification

1. Use a separate disposable PostgreSQL 17 database and synthetic accounts. Confirm `DB_HOST`, `DB_PORT`, `DB_USERNAME` and `DB_DATABASE` point only to that database. Supply the existing application settings from `.env.example` through the test environment. Disable real email delivery and external telemetry. Avoid shell tracing.
2. In the server shell enable device authentication. Generate a fresh local key once and retain it securely for restarts. If enrolling a fresh device, enable enrollment with its own signing secret and versioned ownership key. The following key generation is for a **new empty test environment only**.

```bash
export AGENT_AUTH_ENABLED=true
export DEVICE_JWT_SECRET="$(openssl rand -hex 32)"
export DEVICE_JWT_ISSUER=mdm-device-auth DEVICE_JWT_AUDIENCE=mdm-device
export AGENT_ENROLLMENT_ENABLED=true
export ENROLLMENT_JWT_SECRET="$(openssl rand -hex 32)"
export OWNERSHIP_DIGEST_KEYS="1:$(openssl rand -hex 32)"
npm run migration:show
npm run migration:run
npm run permissions:sync
npm run admin:create
PORT=3001 npm run start:dev
```

3. In a second shell use section 27. For a **completed existing identity** on its original test server, skip enrollment and go to step 6. Never point an existing identity at a fresh database and expect the old credential to exist.
4. For a new installation use the human API through Swagger. Sign in, create or select an active tenant and use API version 1 and the appropriate human tenant context. PATCH `/api/enrollment-settings` with `{"enabled":true,"enrollmentMode":"PRE_REGISTERED_ONLY","approvalMode":"MANUAL","requireIndependentApproval":true}`. POST `/api/devices` with `{"name":"Local simulator","serialNumber":"SIM5E001"}`. POST `/api/enrollment-tokens` with `{"name":"Local test","deviceId":"<returned UUID>","tokenType":"SINGLE_USE","expiresInMinutes":60}`. Keep the disposable token private.
5. Run `npm run enrollment:test -- --persist`. Enter the passphrase and disposable token when prompted. Expect `PENDING_APPROVAL`. With a different authorized reviewer, find the request in GET `/api/enrollment-requests` and POST `/api/enrollment-requests/{id}/approve`. Run `npm run enrollment:test -- --resume` within 24 hours and expect `COMPLETED`. For automatic enrollment instead configure AUTOMATIC with independent approval false and use `npm run enrollment:test -- --persist --automatic` with a fresh eligible device and directory.
6. Run `npm run device:auth:test`. Supply the same passphrase. The simulator signs twice, verifies both identities and checks for distinct JWTs. Expect `Operational identity verified twice with distinct access tokens.` Run again after restarting the server with the same keys. Complete files work with new enrollment disabled.
7. If references are missing, the simulator attempts authorized proof-based recovery and saves the completion references. After recovery expiry restore a complete encrypted backup or contact the administrator. Wrong origin, corrupted file, wrong passphrase or invalidated credential must fail without printing secrets. A lost response is recoverable by rerunning the command.
8. Verify unchanged device timestamps, enrollment counts, credential counts, audit history and token usage. Test suspension and reactivation only on a disposable device. Expect 401 during suspension. Use section 24 for optional cleanup. Never run these commands against shared records without a separate deployment decision.

## 29. Verification results

Verified on Node 22.23.5, PostgreSQL 17.11 on a private Unix socket and OpenJDK 17.0.14. The fixture role could create disposable databases. Email was stubbed. The compiled worker tests ran with `ENROLLMENT_PROCESS_TEST=1` after the build completed.

| Check | Final result |
| --- | --- |
| `npx tsc --noEmit`, `npm run build`, `npm run lint` | Passed, no lint warnings |
| `npm test` | 134 passed in 21 files |
| `npm run test:e2e` including DB, HTTP and worker tests | 264 passed in 12 files |
| Combined | 398 passed, 0 failed, 0 skipped, 0 pending |
| Migration and schema | 13 migrations on a fresh CLI database, zero drift. Populated rollback and reapply preserved business snapshots. Invalid composite links rejected |
| Cleanup | Compiled dry-run and apply on empty CLI database returned zero. Real rows, retention, bounded deletion, concurrent verification and skipped locks covered in integration tests |
| Protocol | Fixed synthetic proof, Node signing and desktop Java signing verified. Wrong proof purpose, mismatched references and replay rejected |
| OpenAPI | Checked actual success fields, security declarations, required version header and documented error statuses |
| Concurrency | One 200 and one 401 for the same proof across pools. Independent devices succeeded. Real lock waits observed for suspension, enrollment and credential revocation and expiry |
| Failure recovery | Insert, consumption and signing failures rolled back. Dropped verification responses, worker restarts, simulator restarts and fresh proof recovery succeeded |
| Simulator | Manual and automatic enrollment, encrypted legacy upgrade, repeated authentication past recovery expiry, bad origin, corrupted file, bad passphrase, suspension and revocation exercised |
| Privacy | Business snapshots unchanged. Serializer checks passed in both modes. Captured test logs contained no scanned token, key, signature or nonce field markers |

Earlier runs exposed missing module configuration, test assumptions about cleanup isolation, JWT fixture construction, version routing and TypeORM update results. Those were corrected. Rebuilding during an intermediate worker run interrupted three worker starts. Final verification ran sequentially. The PostgreSQL driver emitted a concurrent-query deprecation warning during CLI schema inspection. Recheck before a future driver upgrade. Test totals count final runs once.

## 30. Engineering decisions

Existing P-256 credentials avoid another registration lifecycle. PostgreSQL transactions make single use enforceable across processes. Signature verification outside the transaction reduces lock duration. Comparing the key and reconstructed bytes under lock prevents relying on stale preflight data. A short bearer with a live binding check avoids storing tokens and sessions while allowing current lifecycle decisions. This adds a database read to every authenticated request.

## 31. Limitations

No individual JWT revocation, distributed limiter, automated cleanup, attestation, credential rotation, presence tracking or offline authorization is provided. Secret rotation, shared proxy behavior, real network outages and long-term fleet performance were not exercised. Injected infrastructure failures establish response mapping only. The tests do not prove absence of leakage in third-party systems.

## 32. Production readiness

The verified backend is suitable for Phase 5F development. Before production, validate real Android key behavior, TLS and proxy trust, secret management and rotation, clock synchronization, cleanup cadence and retention, load and failure recovery, alerting and independent security review. Measure DDL lock duration with representative data. Keep the feature disabled until migration and configuration are complete.

## 33. Kotlin agent integration requirements

* Bind a trusted HTTPS origin and configured audience to the installation. Retain its original secp256r1 signing key alias, installation UUID and completed device, enrollment and credential UUIDs. Retain tenant UUID when known and compare it to the verified identity. Keep recovery identifiers separately while recovery is available. Never export an Android private key.
* Enrollment public key representation is X.509 SubjectPublicKeyInfo DER encoded as unpadded base64url. Operational requests do not resubmit the public key. Use the exact paths, JSON field names and headers in section 25. Never accept a redirect to another origin.
* Decode with the URL-safe alphabet, no padding or wrapping. Check version, purpose, audience, challenge, IDs and deadline against sections 8 and 11. Reject unexpected bytes. Use `Signature.getInstance("SHA256withECDSA")`, initialize with the enrolled private key, update with the original decoded bytes and sign. Do not prehash or reserialize. Encode the DER output as unpadded base64url.
* Keep the bearer in memory. Check the identity response against the installation before use. Renew with one coordinated fresh challenge before expiry. After restart authenticate again. For lost responses or expired challenges start fresh. On repeated 401 stop rapid retries and request operator review. Correct 400/413 input errors, check feature and version for 404, honor 429 delays and use bounded backoff with jitter for transport or 5xx failures.
* Never silently generate a replacement key, bypass recovery deadlines or log token or signing material. Validate this contract on physical Android devices before rollout.
