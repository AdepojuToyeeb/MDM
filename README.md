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
