<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ npm install
```

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Observability

In production applications, observability is essential for understanding how your system behaves, detecting issues early, and maintaining reliable performance.

[NestJS Observe](https://observe.nestjs.com) automatically instruments your NestJS application, giving you deep visibility into your system with minimal setup:

- **Distributed tracing:** Follow requests across services and understand how they flow through your system.
- **Waterfall analysis:** Visualize request execution and identify slow operations, bottlenecks, and unexpected delays.
- **Performance analysis:** Analyze application performance in real time and quickly pinpoint areas that need optimization.
- **Metrics:** Track key application and infrastructure metrics to understand system health and performance trends.
- **Logging:** Centralize and correlate logs with traces and other telemetry to make debugging easier.
- **Error tracking:** Detect errors quickly and investigate their root causes with the surrounding context.
- **SLA monitoring:** Track service-level objectives and identify when your application is approaching or exceeding defined thresholds.
- **Alarms and alerts:** Set up alerts for critical errors, performance degradation, SLA violations, and other anomalies so your team can react quickly.

This project is already instrumented. To connect it, run this and approve the code it prints at [observe.nestjs.com/link](https://observe.nestjs.com/link) - signing up for free if you have no account:

```bash
$ npx @nestjs/observe link
```

It writes the app key and secret into `.env` and makes every `nest start` script (`start`, `start:dev`, `start:debug`) load it. In production, set `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in the environment instead.

Or do it by hand: create an application and an API key at [observe.nestjs.com](https://observe.nestjs.com), and set the pair as `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in the environment the app runs in.

The free plan needs no payment details and covers 300,000 events a month. You can also browse the [live demo](https://www.observe-demo.nestjs.com/dashboard) first - the whole dashboard over a busy service's data, with nothing to install.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Auto-instrument your application with [NestJS Observe](https://observe.nestjs.com). Distributed tracing, metrics, and logging made easy. Error tracking and performance monitoring for your NestJS applications.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
# MDM


## Accounts and tenant users

Accounts and tenant users are API-level representations of the existing
`users` and `tenant_memberships` tables. An account is the global identity
stored in `users`, with a `systemRole` of `NONE` or `SYSTEM_ADMIN`.
There is no separate accounts table.

System administrators manage global identities through `GET /api/accounts`,
`GET /api/accounts/:id`, `PATCH /api/accounts/:id/status`, and
`DELETE /api/accounts/:id`. Listing accepts an optional `systemRole` filter.
These endpoints require system administrator access, bearer authentication,
and `X-API-Version: 1`. Account suspension and removal revoke credentials.
The existing self-protection and last active system administrator checks apply.

### Memberships and access

`GET /api/users` lists ordinary tenant users. System administrators and
identities without a membership are excluded. The `membershipState` query
accepts `CURRENT` (default, including suspended memberships), `REMOVED`
(soft-deleted memberships) or `ALL` (both). Check `removedAt` separately
from membership status. Removing a membership leaves the global account.

Use `POST /api/users/:id/restore` with a `roleId` to reactivate a removed
membership. This requires an eligible account, an active tenant, a role in
that tenant and authority to delegate its permissions. Tenant callers need
`users:restore`. Success returns 204. Restoration does not recreate sessions.

Tenant callers are scoped to their verified tenant and permissions. System
administrators can omit `X-Tenant-ID` on global-capable reads (users, roles,
invitations and audit lists, plus audit detail) to include suspended tenants.
For tenant-scoped mutations and ordinary tenant resource details they must
select an active tenant. Send a bearer token and `X-API-Version: 1`.

### Collections and audit history

The tenants, users, accounts, roles, invitations and audit-logs collections
use one-based `page` and `limit` (default 20, maximum 100). A typical empty
result looks like this.

```json
{ "data": [], "total": 0, "page": 1, "limit": 20 }
```

`total` counts all matching rows in scope before pagination. Clients should
read tenant pagination fields at the top level and compute page count with
`Math.ceil(total / limit)`. Audit consumers must switch from `items` to `data`.

Use `GET /api/audit-logs` and `GET /api/audit-logs/:id`. Tenant callers need
`audit-logs:read`. An absent or out-of-scope event returns 404. Filter by
`actorId`, `actorType`, `action`, `resourceType`, `resourceId`, `requestId`,
`from` or `to`. See `/docs` for request formats and `/swagger/json` for OpenAPI.

New passwords require 12–128 characters for administrators, new invitees,
changes and resets. Login, existing invitees and current-password checks
accept 1–128 characters so existing credentials can still be verified.

### Database setup and upgrades

Check the target environment and `npm run migration:show` before deploying.
On a fresh database run `npm run migration:run`, then `npm run permissions:sync`
before serving traffic. Repeat synchronization after registry changes. It
upserts permission definitions and reports obsolete keys with a nonzero exit
for manual review. It does not delete keys or assign grants to roles.
Apply `RenameSystemRole1797724929397` before starting the application with
the renamed system administrator enum and column.

**Legacy upgrade gate.** If `CreateIamSchema1797611929182` is pending and
the legacy table exists, check `SELECT count(*) FROM tenant_memberships`.
Every row counts, including soft-deleted rows. Proceed only at zero.
The migration drops the role enum column and immediately adds a required
UUID without a backfill. PostgreSQL 17 rejected a one-row rehearsal with
SQLSTATE 23502. No documented intent to restrict upgrades was found.
A later migration cannot run past this failure.

For a populated legacy table, stop and obtain approval for a separate
upgrade path before this step. Do not clear rows or blindly mark it applied.

1. Rehearse on a restored backup. Inventory tenant and role counts and agree
   on grants for each legacy TENANT_ADMIN, OPERATOR and VIEWER role.
2. Plan a maintenance window, pause writes and take a recoverable backup.
   The approved alternative must create the equivalent IAM schema while
   retaining the enum. Seed roles and permissions, map each tenant and enum
   pair to its own role UUID and backfill a nullable shadow column.
3. Verify row counts, membership states, grants, zero missing or ambiguous
   mappings and tenant ownership. Enforce non-null and composite references.
4. Cut over columns, verify schema and migration history against a fresh
   installation, then run remaining migrations and synchronize permissions.
   Smoke-test access before reopening writes. Retain the mapping and backup
   for rollback because custom grants cannot be inferred from the legacy enum.

See the [production readiness backlog](docs/engineering/production-readiness.md).

## Device registry

A device is a persistent administrative asset owned by one tenant. Registration
allocates a UUID and stores the administrator's description of the hardware.
Future enrollments, credentials, assignments and reported inventory belong in
separate records. Agent observations must preserve the registered manufacturer
and model even when the actual hardware differs. Enrollment, inventory,
telemetry, MQTT, remote control and lifecycle transitions are outside this release.

### Deployment and access

After checking the database target and the legacy upgrade gate above, inspect
pending migrations. Apply the reviewed migrations and synchronize the permission
catalogue before starting the application.

```sh
npm run migration:show
npm run migration:run
npm run permissions:sync
npm run start:dev
```

`1798506691000-CreateDevices.ts` adds the registry without seeding assets.
**Reverting this migration drops the table and destroys all registry records.**
Startup never applies migrations automatically. Synchronization registers keys.
Grant them explicitly to the appropriate tenant roles.

Send `Authorization: Bearer <token>` and `X-API-Version: 1`. Members may omit
`X-Tenant-ID` or supply their own UUID. A different tenant selector returns 403.
System administrators bypass role permissions. They must select an active
tenant for writes and detail. They may omit the selector on lists to include
all visible tenants or select one tenant, including a suspended tenant.

| Operation | Permission | Success | Important errors |
| --- | --- | --- | --- |
| POST /api/devices | devices:create | 201 device | 400 invalid input, 409 duplicate identifier |
| GET /api/devices | devices:read | 200 page with tenant summaries | 400 invalid filter or sort |
| GET /api/devices/:id | devices:read | 200 device | 400 invalid UUID, 404 missing or foreign device |
| PATCH /api/devices/:id | devices:update | 200 device | 400 empty or invalid edit, 404 missing or foreign device, 409 duplicate or restricted edit |

Create requires a trimmed `name` (1–150 characters). Optional nullable fields are
`serialNumber` (150), `assetTag` (100), `manufacturer` (100), `model` (150)
and `description` (2000). Blank values fail validation. PATCH accepts only
these six fields, preserves omitted fields and clears nullable values on null.
Tenant ownership, lifecycle fields and timestamps are server-controlled.
Scoped lookups return the same `DEVICE_NOT_FOUND` for missing and inaccessible IDs.

Registration sets ANDROID, CUSTOM_AGENT and PENDING_ENROLLMENT. Only a pending
device with no first enrollment can change or clear its serial number.
ACTIVE and SUSPENDED devices permit other metadata edits. DECOMMISSIONING and
DECOMMISSIONED devices reject edits. No endpoint changes status.

### Integrity and audit

- Name checks reject empty or untrimmed names. Identifier checks require nonempty
  printable ASCII (space through tilde) after trimming, with uppercase letters.
  Internal spaces and punctuation remain significant. The API uppercases input.
- Ordinary unique constraints on tenant plus serial and tenant plus asset tag
  allow multiple nulls and reuse across tenants. Soft deletion reserves values.
  Physical ownership verification belongs to enrollment. The unique ID and tenant
  pair supports future same-tenant foreign keys.
- Restrictive foreign keys protect tenant ownership and the optional global user
  credited with decommissioning. A completed decommission requires time and reason.
  Completion fields remain null in other states.
- Writes lock the active tenant before any target device. Registration records
  DEVICE_REGISTERED with platform, provider and status. Effective updates record
  DEVICE_UPDATED with changed field names only. Both use resource DEVICE and
  commit atomically with the asset. Unchanged edits preserve updatedAt. Audit
  reads batch visible device names and IDs without copying asset identifiers.

### Device queries

Lists return `{ "data": [], "total": 0, "page": 1, "limit": 20 }`.
Each item includes `tenant` with ID and name. Page numbers start at 1 and the
maximum limit is 100. Use `search` for case-insensitive literal substrings
of name, serial or tag, including literal percent and underscore. Combine with
`manufacturer` (case-insensitive exact), `platform`, `managementProvider` and
`status`. Use `sortBy` with name, serialNumber, assetTag, manufacturer, model,
status, createdAt, updatedAt or lastSeenAt and `sortOrder` ASC or DESC.
The default is createdAt DESC. ID breaks ties in the same direction. Nulls sort last.

Tenant/status supports scoped status queries. Tenant/creation/ID and global
creation/ID indexes support default ordered pages with backward scans. Leading
wildcard search may scan the authorized rows. Measure larger datasets before
adding specialized indexes.

### Example requests

Use a tenant member token with all three device grants. Set DEVICE to the
returned ID before the detail and edit requests.

```bash
URL='http://localhost:3000/api/devices'
TOKEN='<tenant-member-access-token>'
TENANT='<tenant-uuid>'
OTHER='<other-tenant-uuid>'
auth=(-H "Authorization: Bearer $TOKEN" -H 'X-API-Version: 1')
headers=("${auth[@]}" -H "X-Tenant-ID: $TENANT" -H 'Content-Type: application/json')

curl -i "${headers[@]}" "$URL" -d '{"name":"Reception","serialNumber":"sam001","assetTag":"ABJ-001"}'
curl -i "${headers[@]}" "$URL?search=sam&page=1&limit=20"
DEVICE='<returned-device-uuid>'
curl -i "${headers[@]}" "$URL/$DEVICE"
curl -i "${headers[@]}" -X PATCH "$URL/$DEVICE" -d '{"name":"Front desk","assetTag":null}'
# Normalized duplicate serial returns 409
curl -i "${headers[@]}" "$URL" -d '{"name":"Second","serialNumber":" SAM001 "}'
# Foreign tenant selection returns 403
curl -i "${auth[@]}" -H "X-Tenant-ID: $OTHER" "$URL"
```

### Verification

Use a dedicated PostgreSQL 17 instance with a fixture role allowed to create
databases and install uuid-ossp. The control database must exist and end in
`_test`. Supply the application's other required test configuration. The
fixture creates and drops a random database per suite. The commands below
exclude the suite that executes the administrator provisioning script.

```bash
npx tsc --noEmit
npm run build
npm run lint
npm test
DB_HOST='<isolated-host>' DB_PORT='<isolated-port>' DB_USERNAME='<fixture-role>' \
  DB_PASSWORD='<fixture-password>' DB_DATABASE=devices_test NODE_ENV=test \
  npm run test:e2e -- --exclude test/admin-create-audit.e2e-spec.ts
```

## Enrollment administration

Phase 5C authorizes future enrollment. Issuing a token leaves device status,
timestamps and usage counters untouched. Android provisioning, redemption,
approval processing, device authentication and MQTT belong to later phases.

### Deployment

Pause tenant creation on all old instances before migration. Review pending
migrations, apply them, synchronize the catalogue and deploy every API instance
before reopening tenant creation. Grant the new permissions explicitly to roles.
Use the final command for local startup.

```sh
npm run migration:show
npm run migration:run
npm run permissions:sync
npm run start:dev
```

Migration `1798509766000-CreateEnrollmentSettingsAndTokens.ts` inserts disabled
settings for every physical tenant in one statement, including suspended and
soft-deleted rows. **Reversal destroys settings and token history.** New tenant
creation inserts defaults and the tenant audit event in the same transaction.
A missing policy produces a sanitized 500 and requires operational repair.

### Policy and authorizations

Every tenant starts disabled with PRE_REGISTERED_ONLY, MANUAL approval and
optional serial numbers. Default and maximum lifetimes are 1440 and 10080
minutes. Default and maximum uses are 1 and 100. Send positive JSON integers.
Defaults must fit their tenant maximum. Platform ceilings are 43200 minutes
and 10000 uses. PATCH validates the combined policy. Set a smaller default and
maximum together when needed. Defaults apply at issuance only.

PRE_REGISTERED_ONLY permits existing assets, TOKEN_ONLY permits new assets,
and HYBRID permits both. Every path requires a token. A serial alone confers
no authority. Unbound bulk tokens under PRE_REGISTERED_ONLY still require
resolution of a registered asset. A binding requires a pending device in the
same tenant and its registered serial when mandatory. A composite foreign
key enforces ownership. Only one outstanding authorization per bound device
is allowed, including temporarily blocked authorizations. Revoke it to replace it.

A binding or explicit SINGLE_USE resolves to one use. Otherwise supply maxUses
or inherit defaultTokenUses. Two or more uses require MULTI_USE and both
creation grants. Explicit type and count must agree. A caller can request
MANUAL under AUTOMATIC. A mandatory MANUAL policy always prevails.

Store the returned secret securely at issuance. Only the 201 response contains
`token` and carries `Cache-Control: no-store`. The server generates 32 random
bytes encoded as lowercase hexadecimal and stores only a unique SHA-256
digest. Revoke and replace a lost secret. Use the record UUID for administration.

The API intersects issued and current paths, further restricting bound tokens
to their specific existing asset. MANUAL and required serial each prevail if
either policy requires them. The use cap is the smaller of issued and current
limits. Reducing the cap to or below usage permanently sets exhausted_at.
Remaining capacity bottoms out at zero. Expiry is the earliest of original
expiry, stored expiry_ceiling and issuance plus current maximum lifetime.
Tightening lowers the stored ceiling permanently, even before expiration.
Relaxation cannot extend it. This also covers tokens left unread during changes.

Status precedence is REVOKED, EXPIRED (inclusive deadline), EXHAUSTED, ACTIVE.
Check isUsable and unavailableReason as well. Pausing blocks issuance and use,
preserves revocation access and lets deadlines run. Resuming can restore valid
authorizations with compatible paths. Individual revocation is idempotent.
Bulk revocation includes temporarily blocked tokens and preserves terminal
history. Both operations leave tenant policy and enrolled devices intact.

Mutations lock the active tenant, then the settings row exclusively, then any
device and token rows, then write audit events. This serializes same-tenant
mutations across processes. Large policy reductions and bulk updates can delay
other writes in that tenant. Future redemption must repeat policy and device
checks under these locks and consume capacity atomically. An unbound token
and a submitted serial must never take over an existing asset.

Tenant plus creation time and ID support ordered pages. Tenant plus device
supports binding checks. Tenant plus expiry ceiling supports lifetime range
queries. Status evaluation and substring search can still scan tenant rows.

### API and audit

All routes require bearer authentication, version 1 and active tenant scope.
System administrators must select X-Tenant-ID. Members may omit their own
selector. Foreign resources return 404. Device binding also requires devices:read.

| Method and route | Permission | Success |
| --- | --- | --- |
| GET /api/enrollment-settings | enrollment-settings:read | 200 policy |
| PATCH /api/enrollment-settings | enrollment-settings:update | 200 merged policy |
| POST /api/enrollment-tokens | enrollment-tokens:create plus enrollment-tokens:create-bulk for multiple uses | 201 metadata and one-time secret |
| GET /api/enrollment-tokens | enrollment-tokens:read | 200 data, total, page, limit |
| GET /api/enrollment-tokens/:id | enrollment-tokens:read | 200 metadata |
| POST /api/enrollment-tokens/:id/revoke | enrollment-tokens:revoke | 204 including terminal records |
| POST /api/enrollment-tokens/revoke-all | enrollment-tokens:revoke-all | 200 revokedCount |

List filters include literal name search, status, tokenType, issued approvalMode,
deviceId and createdBy. Use page and limit (1 and 20 by default, limit up to 100).
Sort by name, createdAt, expiresAt, maxUses or usedCount using sortBy and
sortOrder. Default order is createdAt DESC with ID as the tie-breaker.

ENROLLMENT_ENABLED and ENROLLMENT_DISABLED track switches. Other changes
produce ENROLLMENT_SETTINGS_UPDATED with changed fields, safe before/after
values and aggregate restriction counts. ENROLLMENT_TOKEN_CREATED stores
issuance limits, approval, mode and binding presence. ENROLLMENT_TOKEN_REVOKED
records type. ENROLLMENT_TOKENS_REVOKED_ALL records the affected count.
Unchanged settings and empty revocations produce no mutation events.
Resource summaries use tenant or token names. Audit writes share the business
transaction and exclude secrets, digests and free-form descriptions.

### Enrollment curl examples

Run in Bash with placeholders replaced. Save the secret from each successful
creation privately. TOKEN_ID below is a record UUID.

```bash
BASE='http://localhost:3000/api'
DEVICE_ID='<device-uuid>'
TOKEN_ID='<token-record-uuid>'
headers=(-H 'Authorization: Bearer <access-token>' -H 'X-API-Version: 1' -H 'X-Tenant-ID: <tenant-uuid>' -H 'Content-Type: application/json')
curl "${headers[@]}" "$BASE/enrollment-settings"
curl "${headers[@]}" -X PATCH "$BASE/enrollment-settings" -d '{"enabled":true}'
curl "${headers[@]}" "$BASE/enrollment-tokens" -d '{"name":"Reception","deviceId":"'"$DEVICE_ID"'","tokenType":"SINGLE_USE","expiresInMinutes":60}'
curl "${headers[@]}" "$BASE/enrollment-tokens" -d '{"name":"Field deployment","tokenType":"MULTI_USE","maxUses":50}'
# Creation response secret placeholder is <one-time-visible-enrollment-secret>
curl "${headers[@]}" "$BASE/enrollment-tokens?status=ACTIVE&limit=20"
curl "${headers[@]}" "$BASE/enrollment-tokens/$TOKEN_ID"
curl "${headers[@]}" -X POST "$BASE/enrollment-tokens/$TOKEN_ID/revoke"
curl "${headers[@]}" -X PATCH "$BASE/enrollment-settings" -d '{"enabled":false}'
curl "${headers[@]}" "$BASE/enrollment-tokens/revoke-all" -d '{"confirm":true}'
```

### DBeaver verification

The first query should return zero rows. Replace the tenant placeholder for
the scoped checks.

```sql
SELECT t.id FROM tenants t
LEFT JOIN tenant_enrollment_settings s ON s.tenant_id = t.id
WHERE s.tenant_id IS NULL;

SELECT * FROM tenant_enrollment_settings WHERE tenant_id = '<tenant-uuid>';
SELECT id, device_id, token_type, used_count, max_uses, expires_at,
       expiry_ceiling, exhausted_at, revoked_at
FROM device_enrollment_tokens WHERE tenant_id = '<tenant-uuid>'
ORDER BY created_at DESC, id DESC LIMIT 20;

SELECT action, resource_type, resource_id, request_id, created_at
FROM audit_logs WHERE tenant_id = '<tenant-uuid>'
AND resource_type IN ('ENROLLMENT_SETTINGS', 'ENROLLMENT_TOKEN')
ORDER BY created_at DESC LIMIT 20;
```

Run the full suite only with an isolated PostgreSQL fixture and test application
configuration. The administrator regression suite mocks prompts and redirects
its connection to a disposable database.

```bash
npx tsc --noEmit
npm run build
npm run lint
npm test
DB_HOST='<private-socket-directory>' DB_PORT=5432 DB_USERNAME='<fixture-role>' \
  DB_PASSWORD='<fixture-password>' DB_DATABASE=enrollment_test NODE_ENV=test npm run test:e2e
```

## Phase 5D.1 enrollment persistence

The five tables below support enrollment. Phase 5D.2 uses attempts and challenges.
Approval, token redemption, operational authentication and activation remain deferred.
An asset can predate enrollment and survive a factory reset. A reported serial,
installation UUID or unverified public key grants no authority. Reported fields
stay on the attempt and never overwrite the asset.

### Administrative API changes

GET and PATCH /api/enrollment-settings expose `requireIndependentApproval`
(default false). For example, PATCH
`{"approvalMode":"MANUAL","requireIndependentApproval":true}`.
Validation uses the merged policy. Explicit null or true combined with AUTOMATIC
returns 400. A no-op preserves updatedAt. Settings changes and token creation
record the flag in existing transactional audits. Grants remain unchanged.

Token create, list and detail return the original `requireIndependentApproval`,
`effectiveRequireIndependentApproval` (issued OR current), `reservedCount` and
`availableUses`. True forces effective MANUAL review. Issuance inherits the
setting without a client override. Relaxation preserves a stricter snapshot.
At submission preserve the effective requirement on the request. Future review
must recheck it alongside current restrictions and exclude the token creator
even if that person is a system administrator. Only creation returns the secret.

### Database schema and relationships

[Migration and exact DDL](src/database/migrations/1798729452000-CreateDeviceEnrollmentFoundation.ts)
and [enum values and TTLs](src/constants/enrollment-foundation.ts).
Both tenant_enrollment_settings and device_enrollment_tokens gain
`require_independent_approval boolean NOT NULL DEFAULT false` with a manual-only
check when true. Tokens also gain UNIQUE (id, tenant_id) for scoped references.

Every new table has a generated UUID primary key `id`, required UUID `tenant_id`
and `created_at timestamptz DEFAULT now()`. All except challenges also have
`updated_at timestamptz DEFAULT now()`. These timestamps are required.
Additional columns follow. A trailing ? means nullable, ts means timestamptz,
vN means varchar(N), and * marks values excluded from ordinary ORM selection.

```text
device_enrollment_requests
  enrollment_token_id uuid, device_id uuid?, installation_id uuid, idempotency_key uuid
  request_fingerprint v64, public_key text*, public_key_fingerprint v64
  key_algorithm device_key_algorithm, manufacturer v100?, model v150?, serial_number v150?
  android_version v30?, sdk_version integer?, agent_version v50?
  status enrollment_request_status = PENDING_VERIFICATION
  approval_mode enrollment_approval_mode, require_independent_approval boolean = false
  verified_at ts?, verification_expires_at ts, reserved_at ts?, reservation_expires_at ts?
  reviewed_by uuid?, reviewed_at ts?, rejection_reason enrollment_rejection_reason?
  rejection_notes text?, cancellation_reason v100?, completed_at ts?

device_enrollment_challenges
  enrollment_request_id uuid, challenge_hash v64*, purpose enrollment_challenge_purpose
  expires_at ts, consumed_at ts?

device_enrollments
  device_id uuid, enrollment_request_id uuid, installation_id uuid
  status device_enrollment_status = ACTIVE, enrolled_at ts = now()
  revoked_at ts?, revoked_by uuid?, revocation_reason device_enrollment_revocation_reason?

device_credentials
  enrollment_id uuid, public_key text*, public_key_fingerprint v64
  algorithm device_key_algorithm, status device_credential_status = ACTIVE
  issued_at ts = now(), expires_at ts?, last_used_at ts?
  revoked_at ts?, revoked_by uuid?, revocation_reason device_credential_revocation_reason?

device_ownership_claims
  device_id uuid, identifier_type device_identifier_type, identifier_digest v64*
  digest_key_version integer, verification_level ownership_verification_level
  status device_ownership_claim_status = ACTIVE, claimed_at ts = now()
  released_at ts?, released_by uuid?
```

```mermaid
erDiagram
  tenants ||--|| tenant_enrollment_settings : configures
  tenants ||--o{ device_enrollment_tokens : authorizes
  tenants ||--o{ devices : registers
  device_enrollment_tokens ||--o{ device_enrollment_requests : scopes
  devices o|--o{ device_enrollment_requests : resolves
  device_enrollment_requests ||--o{ device_enrollment_challenges : receives
  device_enrollment_requests ||--o| device_enrollments : yields
  devices ||--o{ device_enrollments : retains
  device_enrollments ||--o{ device_credentials : rotates
  devices ||--o{ device_ownership_claims : records
```

All five tenant IDs reference tenants. Device, token, challenge-to-request and
credential-to-enrollment references include tenant_id, supported by unique
(id, tenant_id) pairs. Each enrollment references the unique request tuple
(id, tenant_id, device_id, installation_id). This binds identity. The service
must still verify completion. Review, revocation and release actors reference
users directly so a system administrator needs no membership. Foreign keys
restrict deletion and use NO ACTION on update. Scalar IDs with lazy TypeORM
foreign key targets avoid eager loading, circular ESM relations and cascades.

### Database constraints and index rationale

- Requests are unique per (enrollment_token_id, idempotency_key). On replay,
  reauthorize and compare the request fingerprint before returning any result.
  A different fingerprint signals conflict. The key alone grants no access.
  A partial unique (tenant_id, installation_id) covers both pending states.
  It also supports current installation lookup. No time function enters its predicate.
- Request history indexes support tenant, status and device pages by creation
  time with ID tie-breaking. Two partial deadline indexes find pending work
  per tenant. A separate token and reservation expiry index serves page counts.
  The tenant fingerprint index finds related attempts without reserving keys.
- Fingerprints and digests require 64 lowercase hex characters. Public keys
  require non-whitespace text. SDK versions must be positive and reported
  serials follow the trimmed uppercase printable ASCII device convention.
  Verification must occur from creation until strictly before its deadline.
  Reservation times must be paired, start after or at verification and end
  within 24 hours. Pending verification has no proof timestamp. Pending
  approval requires verification, a reservation and MANUAL mode. Independent
  approval requires MANUAL. Review actor and time must agree and follow proof.
  Completion requires proof, resolved asset, completion time and review for
  manual mode. Rejection requires review and reason, with meaningful notes
  for OTHER. Cancellation reasons are confined to cancelled attempts.
- Challenge hashes are unique. Expiry follows creation and consumption falls
  within [creation, expiry). Request history and expiry indexes support
  retrieval and eventual cleanup. Raw challenges have no storage column.
- Each request permits at most one enrollment. Partial unique indexes allow
  one ACTIVE enrollment per device and per tenant installation. Tenant and
  device time indexes preserve ordered history across re-enrollment.
- Each enrollment permits one ACTIVE credential. An active fingerprint is
  globally unique to prevent simultaneous key binding. Revoke before rotation.
  Revocation frees the fingerprint at database level. Future policy must
  separately decide whether a compromised key can ever return. The partial
  index supports active key lookup and the enrollment index orders key history.
  Credential expiry must follow issue and last use cannot precede issue.
  Both credentials and enrollments require reason and time on revocation,
  never before issue or enrollment. System revocation may omit the actor.
  ACTIVE rows cannot contain revocation metadata.
- Claims require a positive key version. ACTIVE rows have no release details.
  RELEASED rows require a release time at or after claim. An active evidence
  tuple (device, type, key version, digest) is unique per device. Tenant and
  device indexes order history. The internal type/version/digest index supports
  future conflict checks across tenants. Self-reports cannot reserve a serial
  globally or override verified ownership. Missing evidence remains absent.

### Application lifecycle and capacity

| Stored state | Permitted next states |
| --- | --- |
| PENDING_VERIFICATION | PENDING_APPROVAL, COMPLETED, EXPIRED, CANCELLED |
| PENDING_APPROVAL | COMPLETED, REJECTED, EXPIRED, CANCELLED |
| COMPLETED, REJECTED, EXPIRED, CANCELLED | None |

The direct completion path is for automatic approval. This matrix checks
transitions only. A new attempt requires fresh authorization. Challenge TTL
is 60 seconds and verification lifetime is 10 minutes. UTC deadlines are inclusive
for expiry. Verification expires at verification_expires_at. Approval expires
at the earliest of reservation_expires_at, reserved_at + 24 hours and effective
token expiry (including the permanent ceiling). Pauses never extend deadlines.

- usedCount records completed enrollments. remainingUses retains the existing
  max(0, effectiveMaxUses − usedCount) semantics with zero on permanent exhaustion.
- reservedCount counts verified PENDING_APPROVAL rows whose reservation has
  started and remains live on an ACTIVE token. All other states contribute zero.
  availableUses = max(0, remainingUses − reservedCount). Terminal tokens always
  report zero reservations and zero available uses.
- A pause preserves live reservations and numerical capacity while isUsable
  is false. A fully reserved token can remain ACTIVE with CAPACITY_RESERVED.
  A valid final holder must be able to complete after revalidation even when
  no capacity exists for additional reservations.
- A single grouped query per nonempty token page or detail uses the same
  tenant, evaluation instant and repeatable-read transaction as the token read.
  Counts require no mutable counter or cleanup worker. GET never changes history.
  Revocation immediately invalidates reservations without deleting attempts.

### Enrollment transaction requirements

**5D.2** rechecks live policy under lock and resolves stale attempts when a
replacement is submitted. Revocation invalidates the authorization immediately.
See [agent enrollment](#phase-5d2-agent-enrollment) for the protocol.

**5D.3** must enforce approval authority and separation of duties. Coordinate
tenant eligibility, locked settings, token restrictions, existing reservations,
device eligibility, ownership evidence, request finalization, credential
registration, activation, token consumption and audit atomically for every
completion path. A tenant lock cannot serialize competing global hardware
claims. Use a shared concurrency boundary across tenants and a server-controlled
versioned keyed digest with a rotation strategy. No digest generation or
cross-tenant search API exists here. **5D.4** covers recovery and end-to-end
concurrency, including reservation and consumption races.

### Migration and read-only DBeaver checks

Confirm the target connection and backup before manual deployment. Run the
following against the intended environment before starting the updated app.
No permission synchronization is needed for this change.

```bash
npm run migration:show
npm run migration:run
npm run migration:show
```

Existing rows inherit false. The migration leaves hashes, counters, expiry
ceilings, revocations, IAM, audit and device records intact and creates no
attempts. **Rollback drops all five tables, their history and both independent
approval flags.** Only when this migration is latest and that loss is acceptable,
run `npm run migration:revert`. Reapply with `npm run migration:run`.

```sql
SELECT current_database(), current_schema(), version();
SELECT name FROM migrations ORDER BY timestamp DESC LIMIT 3;
SELECT table_name, column_default, is_nullable FROM information_schema.columns
WHERE table_schema = 'public' AND column_name = 'require_independent_approval';
SELECT conrelid::regclass AS relation, conname, pg_get_constraintdef(oid)
FROM pg_constraint WHERE conrelid IN (
  'device_enrollment_requests'::regclass, 'device_enrollment_challenges'::regclass,
  'device_enrollments'::regclass, 'device_credentials'::regclass,
  'device_ownership_claims'::regclass
) ORDER BY 1, 2;
SELECT tablename, indexname, indexdef FROM pg_indexes
WHERE schemaname = 'public' AND tablename LIKE 'device_%' ORDER BY 1, 2;
SELECT (SELECT count(*) FROM device_enrollment_requests) AS requests,
       (SELECT count(*) FROM device_enrollment_challenges) AS challenges,
       (SELECT count(*) FROM device_enrollments) AS enrollments,
       (SELECT count(*) FROM device_credentials) AS credentials,
       (SELECT count(*) FROM device_ownership_claims) AS claims;
```

## Phase 5D.2 agent enrollment

A manually reviewed attempt for a pre-registered, device-bound installation
stops at **PENDING_APPROVAL**. The device remains PENDING_ENROLLMENT. The server
creates no assets, enrollments, credentials or claims and leaves firstEnrolledAt,
lastSeenAt and usedCount unchanged. Automatic finalization and unbound asset
resolution are deferred to 5D.3. Ineligible paths fail before request creation.

### Local configuration and simulation

Use an isolated, already migrated Phase 5D.1 environment with an existing
authorized test operator. No migration, permission sync or environment file
edit is required for this milestone. The API defaults to
`AGENT_ENROLLMENT_ENABLED=false`. Disabled routes return 404 and are omitted
from Swagger paths. The CLI retains its prior environment requirements.

For a local development shell with the usual project configuration, run

```bash
export AGENT_ENROLLMENT_ENABLED=true
export ENROLLMENT_JWT_SECRET="$(openssl rand -hex 32)"
export ENROLLMENT_JWT_ISSUER=mdm-agent-enrollment
export ENROLLMENT_JWT_AUDIENCE=mdm-enrollment
npm run start:dev
```

The signing key must be 32 independent random bytes encoded as 64 hex
characters. Use a stable, separately managed test key for server restart tests.
Changing it invalidates sessions. Issuer and audience default to the values
above and must differ from their human counterparts. Use a distinct audience
per environment. Keep the service on a trusted local network.

In a second Bash shell use an isolated tenant and a fresh pending asset with
serial SIM001. Set DEVICE_ID to an existing eligible test asset if already
registered and omit the registration command. The following example needs
curl and jq. Disable shell tracing. Never put the secret in a URL.

```bash
set -eo pipefail
BASE=http://127.0.0.1:3000/api
TENANT_ID='<test-tenant-uuid>'
read -rsp 'Test administrator bearer: ' ADMIN_JWT
echo
admin() {
  printf 'Authorization: Bearer %s\n' "$ADMIN_JWT" |
    curl -fsS -H @- -H 'X-API-Version: 1' -H "X-Tenant-ID: $TENANT_ID" \
      -H 'Content-Type: application/json' "$@"
}
admin -X PATCH "$BASE/enrollment-settings" \
  -d '{"enabled":true,"enrollmentMode":"PRE_REGISTERED_ONLY","approvalMode":"MANUAL","requireIndependentApproval":true}' > /dev/null
DEVICE_ID=$(admin "$BASE/devices" -d '{"name":"Local emulator","serialNumber":"SIM001"}' | jq -er .id)
admin "$BASE/enrollment-tokens" \
  -d "$(jq -nc --arg id "$DEVICE_ID" '{name:"Local PoC",deviceId:$id,tokenType:"SINGLE_USE",expiresInMinutes:60}')" |
  jq -er .token | ENROLLMENT_TEST_SERIAL=SIM001 npm run --silent enrollment:test
admin "$BASE/enrollment-tokens?deviceId=$DEVICE_ID" |
  jq '.data[] | {status,usedCount,reservedCount,availableUses}'
unset ADMIN_JWT
```

Alternatively, with a separately issued disposable token, run
`ENROLLMENT_TEST_SERIAL=SIM001 npm run enrollment:test` and enter the token
at the masked prompt. Each invocation creates a new installation, idempotency
key and in-memory key pair. The client submits twice, signs a fresh challenge,
polls, requests SESSION_RENEWAL, signs again and checks status and the unchanged
deadline. It prints a redacted result. It accepts only loopback origins via
`ENROLLMENT_TEST_URL` (default http://127.0.0.1:3000) and refuses redirects.
Exiting loses the private key. Use a fresh eligible authorization for another
run. An outstanding bound token can block reissuance until revocation or expiry.

### Agent API

Every operation requires `X-API-Version: 1`. POST bodies are uncompressed
application/json up to 8192 bytes. Responses use Cache-Control no-store.
Omit X-Tenant-ID and query parameters. Tenant and device come from the
authorization. The global human guard dispatches four explicit access modes to
the enrollment guard. Unclassified routes retain the existing denial policy.

| Method and route | Authorization and inputs | Success |
| --- | --- | --- |
| POST /api/agent/enrollments | Idempotency-Key UUID header. Body contains enrollmentToken, installationId, publicKey, deviceInfo | 201 new challenge or 200 authorized retry |
| POST /api/agent/enrollments/:id/challenge | Body contains installationId only. Optional enrollment bearer for renewal | 200 fresh challenge |
| POST /api/agent/enrollments/:id/verify | Body contains challengeId, challenge and signature from the registered key | 200 status session |
| GET /api/agent/enrollments/:id/status | Authorization Bearer with the restricted enrollment JWT | 200 current outcome |

Errors use application/problem+json. Expect 400 for malformed input, 401
for unavailable authorization, proof or session, 403 for prohibited paths,
404 when disabled, 409 for conflicts or unavailable capacity, 413 for large
bodies, 429 for throttling and sanitized 500 for unexpected failures.

Submission requires the original 64-character lowercase hexadecimal secret,
a UUID and a canonical public key. deviceInfo is required. Its optional
nullable fields are manufacturer, model, serialNumber, androidVersion,
sdkVersion (positive integer) and agentVersion. Strings are trimmed. Serial
numbers follow the registry's printable ASCII uppercase convention. A supplied
conflicting serial fails. When required, both registered and submitted
serials must be present and match. Observations never establish ownership.

The server looks up the Phase 5C digest, then locks active tenant, settings,
device, token, relevant request and challenge in order as applicable. It
revalidates the token digest, device binding, eligibility, effective policy
and capacity. The tenant settings lock serializes competing writers. Existing
manual and independent review requirements survive later relaxation.

A retry uses the same secret, key and normalized body. The request fingerprint
is SHA-256 over a fixed-order JSON array of lowercase installation UUID, key
fingerprint and normalized observations with missing fields mapped to null.
The token-scoped retry key alone grants no access. An equivalent retry
returns a new challenge for the existing request. A changed fingerprint or
another live attempt for that installation returns 409. Replacement under
fresh authorization can persist stale EXPIRED or CANCELLED states under lock.
GET never materializes these states.

### Android signing contract

Use a P-256 EC key, uncompressed point, canonical X.509 SubjectPublicKeyInfo
DER (91 bytes). Encode all binary fields with unpadded Base64URL. Calculate
the lowercase SHA-256 hex fingerprint over DER. Keep the private key on the
installation. The server returns requestId, status, challengeId, challenge,
signingPayload, purpose, expiresIn and verificationExpiresAt (null after proof).

Decode signingPayload and sign the exact bytes with Java SHA256withECDSA.
Send the ASN.1 DER signature, 8–72 bytes. Do not double-hash or use raw
P1363 signatures. The server independently reconstructs UTF-8 bytes from
these eight lines, separated by one LF, without a trailing LF. This synthetic
vector uses request, challenge and installation UUIDs in that order.

```text
MDM-ENROLLMENT-V1
INITIAL_VERIFICATION
mdm-enrollment
00000000-0000-4000-8000-000000000001
00000000-0000-4000-8000-000000000002
00000000-0000-4000-8000-000000000003
aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA
```

Expected SHA-256 of these bytes is
`494f83d9328f27d961faf25a7752830c431643ddf9d6ef28d33b70d6befed6ce`.
UUIDs are lowercase. Audience accepts letters, digits, dot, underscore,
colon and hyphen. The last field encodes 32 random bytes in live challenges.
Only their SHA-256 digest is stored. The Java test fixture generates a fresh
synthetic key and signs the vector when Java is installed.

### Proof, reservations and recovery

Initial verification lasts ten minutes. Challenges last up to 60 seconds
and are capped by the applicable workflow and token deadlines. The server
selects INITIAL_VERIFICATION before proof, SESSION_RENEWAL for an existing
verified bearer or ENROLLMENT_RECOVERY for a verified request without a
bearer. Request and installation UUIDs can solicit a challenge. Only the
original key can complete proof. No replacement key is accepted.

ECDSA verification precedes locking. Under lock the server rechecks the key,
request, purpose, tenant, challenge digest and authorization. The conditional
single-use update checks PostgreSQL clock_timestamp() after waiting for locks.
Failed eligibility, capacity or audit writes roll it back. Initial proof
atomically records verification and reserves one use until the earlier of
24 hours or effective token expiry. Available capacity is max(0, remainingUses
minus valid reservations). A reserved single-use token stays ACTIVE with
usedCount 0, reservedCount 1 and availableUses 0. The existing holder can
recover without another free slot. A pause prevents new allocation and
preserves valid deadlines.

Verification returns requestId, status, accessToken, tokenType Bearer,
expiresIn, reservationExpiresAt and pollAfterSeconds. The HS256 JWT has
type enrollment+jwt, dedicated issuer and audience, request UUID sub,
installationId, purpose ENROLLMENT_STATUS, jti, iat and exp. It lasts at
most 900 seconds and ends by the reservation deadline. It grants only bound
status access and renewal context. There is no refresh token or cookie.

- Lost submission response — retry the identical authorized submission.
- Expired challenge — request another with the installation UUID.
- Lost verification response, JWT issuance failure after commit, expired JWT,
  restart or offline interval — retain request ID, installation UUID and original
  key. POST /:id/challenge without a bearer, sign and POST /:id/verify.
  With a current JWT include it on the challenge call for explicit renewal.
- GET /:id/status with the returned bearer at intervals of at least five
  seconds. Check paused and reservationExpiresAt. Back off when paused.
  Stop on EXPIRED, CANCELLED or REJECTED. Revocation yields a generic
  CANCELLED outcome. Only an existing unexpired session can read terminal
  outcomes. No notes, management credentials or terminal renewals are available.
- After request expiry or key loss obtain fresh authorization. A live attempt
  can require expiry or operator revocation before replacement.

### Abuse controls and audit

Per socket peer per UTC minute the limits are 12 submissions, 20 challenge
requests, 24 proof attempts including failures and 30 polls. Forwarding
headers are ignored. The in-process map caps at 10,000 peer/operation pairs.
A full map rejects new pairs until reset. This single-instance control resets
on restart, allows bursts at window boundaries and can group clients behind
NAT or proxies. Plan trusted proxy handling and shared limits before production.
A separate database check under the request lock permits up to three live,
unconsumed challenges per purpose, including retries. Issuance never replaces
another live challenge. Respect Retry-After on 429. Historical challenge
retention and cleanup remain operational work.

ENROLLMENT_REQUEST_SUBMITTED uses ENROLLMENT_ATTEMPT. The initial
ENROLLMENT_REQUEST_VERIFIED uses VERIFIED_INSTALLATION. Materialized
ENROLLMENT_REQUEST_EXPIRED and ENROLLMENT_REQUEST_CANCELLED use SYSTEM.
All use resource ENROLLMENT_REQUEST, null human actor ID, server correlation
ID and the mutation transaction. Polling, renewal, retry and recovery omit
duplicate events. Never log credentials, signatures, raw observations or
challenge material. Monitor HTTP status counts and latency.

### Read-only enrollment verification in DBeaver

Replace the tenant placeholder. Use the administrative token detail endpoint
for effective policy and capacity including current settings.

```sql
SELECT r.id, r.status, r.verified_at, r.reserved_at, r.reservation_expires_at,
       t.used_count, t.revoked_at, d.status AS device_status,
       d.first_enrolled_at, d.last_seen_at
FROM device_enrollment_requests r
JOIN device_enrollment_tokens t ON (t.id,t.tenant_id)=(r.enrollment_token_id,r.tenant_id)
JOIN devices d ON (d.id,d.tenant_id)=(r.device_id,r.tenant_id)
WHERE r.tenant_id = '<tenant-uuid>'
ORDER BY r.created_at DESC LIMIT 20;

SELECT enrollment_request_id, purpose, expires_at, consumed_at
FROM device_enrollment_challenges WHERE tenant_id = '<tenant-uuid>'
ORDER BY created_at DESC LIMIT 20;

SELECT resource_id, action, actor_type, request_id, created_at
FROM audit_logs WHERE tenant_id = '<tenant-uuid>' AND resource_type='ENROLLMENT_REQUEST'
ORDER BY created_at DESC LIMIT 20;
```
