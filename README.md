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
