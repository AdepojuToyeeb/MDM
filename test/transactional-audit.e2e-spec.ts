import { randomUUID, createHash } from 'node:crypto';
import {
  ValidationPipe,
  VersioningType,
  type INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { App } from 'supertest/types.js';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import {
  AuditAction as Action,
  AuditActorType,
  SystemRole,
  PermissionKey,
  MembershipStatus,
  UserStatus,
  TenantStatus,
} from '../src/constants/index.js';
import { AuditLog } from '../src/entities/audit-log.entity.js';
import { User } from '../src/entities/user.entity.js';
import { Tenant } from '../src/entities/tenant.entity.js';
import { Role } from '../src/entities/role.entity.js';
import { RolePermission } from '../src/entities/role-permission.entity.js';
import { Permission } from '../src/entities/permission.entity.js';
import { TenantMembership } from '../src/entities/tenant-membership.entity.js';
import { AuthSession } from '../src/entities/auth-session.entity.js';
import { PasswordResetToken } from '../src/entities/password-reset-token.entity.js';
import { Invitation } from '../src/entities/inviitation.entity.js';
import { RolesService } from '../src/modules/roles/roles.service.js';
import { UsersService } from '../src/modules/users/users.service.js';
import { TenantsService } from '../src/modules/tenants/tenants.service.js';
import { AccountsService } from '../src/modules/accounts/accounts.service.js';
import { InvitationsService } from '../src/modules/invitations/invitations.service.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { PasswordService } from '../src/modules/auth/services/password.service.js';
import { PasswordManagementService } from '../src/modules/auth/services/password-management.service.js';
import { EmailService } from '../src/modules/email/email.service.js';
import type { TenantAccessContext } from '../src/common/types/tenants.type.js';
import type { AuthenticatedIdentity } from '../src/common/types/auth.type.js';
import { createIsolatedDatabase, isTestDatabase } from './isolated-database.js';

describe.skipIf(!isTestDatabase)('transactional IAM audit', () => {
  let database: Awaited<ReturnType<typeof createIsolatedDatabase>>;
  let db: DataSource;
  let app: INestApplication<App>;
  let hash: string;
  const password = 'fixture-existing-password';
  const newPassword = 'fixture-replacement-password';
  const sendEmail = vi.fn().mockResolvedValue('fixture-message');
  let tenant: Tenant,
    role: Role,
    administrator: User,
    actor: User,
    target: User,
    membership: TenantMembership;
  let context: TenantAccessContext, identity: AuthenticatedIdentity;
  let roles: RolesService,
    users: UsersService,
    tenants: TenantsService,
    accounts: AccountsService;
  let invitations: InvitationsService,
    auth: AuthService,
    passwords: PasswordManagementService;

  const logs = () => db.getRepository(AuditLog);
  const account = (label: string, systemRole = SystemRole.NONE) =>
    db.getRepository(User).save({
      firstName: label,
      lastName: 'Fixture',
      email: randomUUID() + '@example.com',
      passwordHash: hash,
      systemRole,
    });
  async function session(userId: string) {
    return db.getRepository(AuthSession).save({
      userId,
      refreshTokenHash: randomUUID().replaceAll('-', '').padEnd(64, '0'),
      expiresAt: new Date(Date.now() + 600000),
      revokedAt: null,
    });
  }
  async function resetToken(userId: string) {
    const token = randomUUID().replaceAll('-', '').padEnd(64, 'a');
    const record = await db.getRepository(PasswordResetToken).save({
      userId,
      tokenHash: createHash('sha256').update(token).digest('hex'),
      expiresAt: new Date(Date.now() + 600000),
      revokedAt: null,
      usedAt: null,
    });
    return { token, record };
  }

  // Captures every event made by one operation, so incidental duplicates fail.
  async function one(
    action: Action,
    operation: () => Promise<unknown>,
    options: {
      tenantId?: string | null;
      actorId?: string;
      resourceId?: string;
      requestId?: string | null;
      metadata?: Record<string, unknown>;
    } = {},
  ) {
    const before = await logs().find({ select: { id: true } });
    const result = await operation();
    const existing = new Set(before.map((row) => row.id));
    const created = (await logs().find()).filter(
      (row) => !existing.has(row.id),
    );
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({
      action,
      actorType: AuditActorType.USER,
      actorId: options.actorId ?? actor.id,
      tenantId: options.tenantId === undefined ? tenant.id : options.tenantId,
      requestId:
        options.requestId === undefined ? context.requestId : options.requestId,
      ...(options.resourceId ? { resourceId: options.resourceId } : {}),
      ...(options.metadata ? { metadata: options.metadata } : {}),
    });
    const serialized = JSON.stringify(created[0].metadata);
    for (const secret of [password, newPassword, hash])
      expect(serialized).not.toContain(secret);
    expect(serialized).not.toMatch(
      /passwordHash|refreshToken|tokenHash|authorization|cookie/i,
    );
    return result;
  }
  async function none(operation: () => Promise<unknown>) {
    const count = await logs().count();
    await operation();
    expect(await logs().count()).toBe(count);
  }

  beforeAll(async () => {
    database = await createIsolatedDatabase();
    db = database.source;
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(DataSource)
      .useValue(db)
      .overrideProvider(EmailService)
      .useValue({ send: sendEmail })
      .compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({
      type: VersioningType.HEADER,
      header: 'X-API-Version',
      defaultVersion: '1',
    });
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
    hash = await app.get(PasswordService).hash(password);
    roles = app.get(RolesService);
    users = app.get(UsersService);
    tenants = app.get(TenantsService);
    accounts = app.get(AccountsService);
    invitations = app.get(InvitationsService);
    auth = app.get(AuthService);
    passwords = app.get(PasswordManagementService);
    await db
      .getRepository(Permission)
      .insert(Object.values(PermissionKey).map((key) => ({ key })));
  });
  beforeEach(async () => {
    sendEmail.mockClear();
    tenant = await db
      .getRepository(Tenant)
      .save({ name: 'Audit tenant', slug: randomUUID() });
    role = await db
      .getRepository(Role)
      .save({ name: 'Audit role', tenantId: tenant.id });
    const permissions = await db.getRepository(Permission).find();
    await db
      .getRepository(RolePermission)
      .insert(
        permissions.map((permission) => ({
          roleId: role.id,
          permissionId: permission.id,
        })),
      );
    administrator = await account('Administrator', SystemRole.SYSTEM_ADMIN);
    actor = await account('Actor');
    target = await account('Target');
    await db
      .getRepository(TenantMembership)
      .save({ tenantId: tenant.id, userId: actor.id, roleId: role.id });
    membership = await db
      .getRepository(TenantMembership)
      .save({ tenantId: tenant.id, userId: target.id, roleId: role.id });
    context = {
      userId: actor.id,
      tenantId: tenant.id,
      systemRole: SystemRole.NONE,
      permissions: Object.values(PermissionKey),
      requestId: randomUUID(),
    };
    identity = { ...context, sessionId: randomUUID() };
  });
  afterAll(async () => {
    await app?.close();
    await database?.close();
  });

  it('audits each role operation once with original values and ignores no-op updates', async () => {
    const created = (await one(Action.ROLE_CREATED, () =>
      roles.create(context, {
        name: 'Created',
        description: 'Initial',
        permissions: [PermissionKey.USERS_READ],
      }),
    )) as { id: string };
    await one(
      Action.ROLE_UPDATED,
      () =>
        roles.update(context, created.id, {
          name: 'Renamed',
          description: 'Changed',
        }),
      {
        metadata: {
          previous: { name: 'Created', description: 'Initial' },
          current: { name: 'Renamed', description: 'Changed' },
        },
      },
    );
    await none(() => roles.update(context, created.id, { name: 'Renamed' }));
    await one(
      Action.ROLE_PERMISSIONS_CHANGED,
      () =>
        roles.replacePermissions(context, created.id, [
          PermissionKey.ROLES_READ,
        ]),
      {
        metadata: {
          previousPermissions: [PermissionKey.USERS_READ],
          newPermissions: [PermissionKey.ROLES_READ],
        },
      },
    );
    await none(() =>
      roles.replacePermissions(context, created.id, [PermissionKey.ROLES_READ]),
    );
    await one(Action.ROLE_DELETED, () => roles.remove(context, created.id));
  });

  it('audits tenant lifecycle atomically with the affected tenant ID', async () => {
    const created = await tenants.create(
      { name: 'Created', slug: randomUUID() },
      identity,
    );
    const event = await logs().findOneByOrFail({
      resourceId: created.id,
      action: Action.TENANT_CREATED,
    });
    expect(event).toMatchObject({
      tenantId: created.id,
      actorId: actor.id,
      requestId: context.requestId,
    });
    await one(
      Action.TENANT_UPDATED,
      () => tenants.update(created.id, { name: 'Changed' }, identity),
      {
        tenantId: created.id,
        metadata: {
          previous: { name: 'Created' },
          current: { name: 'Changed' },
        },
      },
    );
    await none(() => tenants.update(created.id, { name: 'Changed' }, identity));
    await one(
      Action.TENANT_SUSPENDED,
      () =>
        tenants.updateStatus(
          created.id,
          { status: TenantStatus.SUSPENDED },
          identity,
        ),
      { tenantId: created.id },
    );
    await none(() =>
      tenants.updateStatus(
        created.id,
        { status: TenantStatus.SUSPENDED },
        identity,
      ),
    );
    await one(
      Action.TENANT_REACTIVATED,
      () =>
        tenants.updateStatus(
          created.id,
          { status: TenantStatus.ACTIVE },
          identity,
        ),
      { tenantId: created.id },
    );
    await one(
      Action.TENANT_DELETED,
      () => tenants.remove(created.id, identity),
      { tenantId: created.id },
    );
  });

  it('audits user profile, role and membership lifecycle without copying personal fields', async () => {
    await one(
      Action.USER_UPDATED,
      () => users.update(context, target.id, { firstName: 'Updated' }),
      {
        metadata: { changedFields: ['firstName'], membershipId: membership.id },
      },
    );
    await none(() =>
      users.update(context, target.id, { firstName: 'Updated' }),
    );
    const newRole = await db
      .getRepository(Role)
      .save({ tenantId: tenant.id, name: 'Replacement' });
    await one(
      Action.USER_ROLE_CHANGED,
      () => users.updateRole(context, target.id, { roleId: newRole.id }),
      { metadata: { previousRoleId: role.id, newRoleId: newRole.id } },
    );
    await none(() =>
      users.updateRole(context, target.id, { roleId: newRole.id }),
    );
    const oldSession = await session(target.id);
    await one(
      Action.USER_SUSPENDED,
      () =>
        users.updateStatus(context, target.id, {
          status: MembershipStatus.SUSPENDED,
        }),
      { metadata: { previousStatus: 'ACTIVE', newStatus: 'SUSPENDED' } },
    );
    await none(() =>
      users.updateStatus(context, target.id, {
        status: MembershipStatus.SUSPENDED,
      }),
    );
    await one(Action.USER_REACTIVATED, () =>
      users.updateStatus(context, target.id, {
        status: MembershipStatus.ACTIVE,
      }),
    );
    await one(Action.USER_REMOVED, () => users.remove(context, target.id));
    await one(
      Action.USER_RESTORED,
      () => users.restore(context, target.id, { roleId: role.id }),
      { metadata: { previousRoleId: newRole.id, newRoleId: role.id } },
    );
    expect(
      (
        await db
          .getRepository(AuthSession)
          .findOneByOrFail({ id: oldSession.id })
      ).revokedAt,
    ).not.toBeNull();
  });

  it('restores only within the original tenant and checks delegation against the proposed role', async () => {
    await users.remove(context, target.id);
    const replacement = await db
      .getRepository(Role)
      .save({ tenantId: tenant.id, name: 'Empty replacement' });
    const limited = { ...context, permissions: [PermissionKey.USERS_RESTORE] };
    await none(async () => {
      await expect(
        users.restore({ ...limited, tenantId: randomUUID() }, target.id, {
          roleId: replacement.id,
        }),
      ).rejects.toThrow();
    });
    await one(Action.USER_RESTORED, () =>
      users.restore(limited, target.id, { roleId: replacement.id }),
    );
  });

  it('keeps account events system-scoped and credential revocation atomic', async () => {
    const adminIdentity = {
      ...identity,
      userId: administrator.id,
      tenantId: null,
      systemRole: SystemRole.SYSTEM_ADMIN,
    };
    const oldSession = await session(target.id);
    const reset = await resetToken(target.id);
    const options = { tenantId: null, actorId: administrator.id };
    await one(
      Action.ACCOUNT_SUSPENDED,
      () =>
        accounts.updateStatus(adminIdentity, target.id, {
          status: UserStatus.SUSPENDED,
        }),
      options,
    );
    await none(() =>
      accounts.updateStatus(adminIdentity, target.id, {
        status: UserStatus.SUSPENDED,
      }),
    );
    expect(
      (
        await db
          .getRepository(AuthSession)
          .findOneByOrFail({ id: oldSession.id })
      ).revokedAt,
    ).not.toBeNull();
    expect(
      (
        await db
          .getRepository(PasswordResetToken)
          .findOneByOrFail({ id: reset.record.id })
      ).revokedAt,
    ).not.toBeNull();
    await one(
      Action.ACCOUNT_REACTIVATED,
      () =>
        accounts.updateStatus(adminIdentity, target.id, {
          status: UserStatus.ACTIVE,
        }),
      options,
    );
    await one(
      Action.ACCOUNT_DELETED,
      () => accounts.remove(adminIdentity, target.id),
      options,
    );
  });

  it('records invitation creation, resend, revoke and acceptance without email delivery claims or tokens', async () => {
    const recipient = await account('Invitee');
    const created = (await one(Action.INVITATION_CREATED, () =>
      invitations.create(context, { email: recipient.email, roleId: role.id }),
    )) as { id: string };
    await one(Action.INVITATION_RESENT, () =>
      invitations.resend(context, created.id),
    );
    const message = sendEmail.mock.calls.at(-1)![0] as { text: string };
    const token = new URL(
      message.text.split('\n').find((line) => line.startsWith('http'))!,
    ).searchParams.get('token')!;
    await none(async () => {
      await expect(
        invitations.accept({ token, password: 'incorrect' }),
      ).rejects.toThrow();
    });
    await one(
      Action.INVITATION_ACCEPTED,
      () => invitations.accept({ token, password }, context.requestId),
      {
        actorId: recipient.id,
        metadata: { accountCreated: false, userId: recipient.id },
      },
    );
    const acceptance = await logs().findOneByOrFail({
      action: Action.INVITATION_ACCEPTED,
      resourceId: created.id,
    });
    expect(JSON.stringify(acceptance.metadata)).not.toContain(token);
    expect(acceptance.metadata.membershipId).toBeTruthy();
    const second = (await one(Action.INVITATION_CREATED, () =>
      invitations.create(context, {
        email: randomUUID() + '@example.com',
        roleId: role.id,
      }),
    )) as { id: string };
    await one(Action.INVITATION_REVOKED, () =>
      invitations.revoke(context, second.id),
    );
    await none(() => invitations.revoke(context, second.id));
    expect(
      (await logs().findBy({ resourceId: second.id })).every(
        (row) => !('emailAccepted' in row.metadata),
      ),
    ).toBe(true);
  });

  it('does not mistake an SES failure for a failed invitation transaction or confirmed delivery', async () => {
    sendEmail.mockRejectedValueOnce(new Error('SES fixture failure'));
    const result = (await one(Action.INVITATION_CREATED, () =>
      invitations.create(context, {
        email: randomUUID() + '@example.com',
        roleId: role.id,
      }),
    )) as { emailAccepted: boolean };
    expect(result.emailAccepted).toBe(false);
  });

  it('records verified password changes and reset completion with a single event each', async () => {
    const activeSession = await session(actor.id);
    await one(
      Action.PASSWORD_CHANGED,
      () =>
        passwords.changePassword(
          { ...identity, sessionId: activeSession.id },
          { currentPassword: password, newPassword },
        ),
      { tenantId: null },
    );
    expect(
      (
        await db
          .getRepository(AuthSession)
          .findOneByOrFail({ id: activeSession.id })
      ).revokedAt,
    ).not.toBeNull();
    const reset = await resetToken(actor.id);
    await one(
      Action.PASSWORD_RESET_COMPLETED,
      () =>
        passwords.resetPassword(
          { token: reset.token, newPassword: password },
          context.requestId,
        ),
      { tenantId: null },
    );
    expect(
      (
        await db
          .getRepository(PasswordResetToken)
          .findOneByOrFail({ id: reset.record.id })
      ).usedAt,
    ).not.toBeNull();
    await none(async () => {
      await expect(
        passwords.resetPassword({ token: reset.token, newPassword }),
      ).rejects.toThrow();
    });
  });

  it('audits logout state changes once and does not audit login or refresh rotation', async () => {
    const result = await auth.login({ email: actor.email, password });
    await none(() => auth.refresh(result.refreshToken));
    const activeSession = await session(actor.id);
    const caller = { ...identity, sessionId: activeSession.id };
    await one(Action.SESSION_REVOKED, () => auth.logout(caller));
    await none(() => auth.logout(caller));
    await one(Action.ALL_SESSIONS_REVOKED, () => auth.logoutAll(identity));
    await none(() => auth.logoutAll(identity));
  });

  it('rejects foreign tenant resources and insufficient permissions without recording successes', async () => {
    await none(async () => {
      await expect(
        roles.update({ ...context, tenantId: randomUUID() }, role.id, {
          name: 'Foreign',
        }),
      ).rejects.toThrow();
    });
    await none(async () => {
      await expect(
        users.update({ ...context, permissions: [] }, target.id, {
          firstName: 'Forbidden',
        }),
      ).rejects.toThrow();
    });
    await none(async () => {
      await expect(roles.remove(context, role.id)).rejects.toThrow();
    });
    await none(async () => {
      await expect(accounts.remove(identity, target.id)).rejects.toThrow();
    });
  });

  // Overlong request IDs cause an actual PostgreSQL audit INSERT failure.
  // The business operation is otherwise valid and must be fully rolled back.
  it.each([
    'role',
    'tenant',
    'user',
    'invitation',
    'account',
    'password',
    'session',
    'reset',
  ] as const)(
    'rolls back the %s mutation when its audit insertion fails',
    async (operation) => {
      const invalid = { ...context, requestId: 'x'.repeat(129) };
      const invalidIdentity = { ...identity, requestId: invalid.requestId };
      const before = await logs().count();
      if (operation === 'role') {
        await expect(
          roles.update(invalid, role.id, { name: 'Rollback' }),
        ).rejects.toThrow();
        expect(
          (await db.getRepository(Role).findOneByOrFail({ id: role.id })).name,
        ).toBe('Audit role');
      }
      if (operation === 'tenant') {
        await expect(
          tenants.update(tenant.id, { name: 'Rollback' }, invalidIdentity),
        ).rejects.toThrow();
        expect(
          (await db.getRepository(Tenant).findOneByOrFail({ id: tenant.id }))
            .name,
        ).toBe('Audit tenant');
      }
      if (operation === 'user') {
        await expect(
          users.update(invalid, target.id, { firstName: 'Rollback' }),
        ).rejects.toThrow();
        expect(
          (await db.getRepository(User).findOneByOrFail({ id: target.id }))
            .firstName,
        ).toBe('Target');
      }
      if (operation === 'invitation') {
        await expect(
          invitations.create(invalid, {
            email: randomUUID() + '@example.com',
            roleId: role.id,
          }),
        ).rejects.toThrow();
        expect(
          await db.getRepository(Invitation).countBy({ tenantId: tenant.id }),
        ).toBe(0);
        expect(sendEmail).not.toHaveBeenCalled();
      }
      if (operation === 'account') {
        const activeSession = await session(target.id);
        await expect(
          accounts.updateStatus(
            {
              ...invalidIdentity,
              userId: administrator.id,
              systemRole: SystemRole.SYSTEM_ADMIN,
              tenantId: null,
            },
            target.id,
            { status: UserStatus.SUSPENDED },
          ),
        ).rejects.toThrow();
        expect(
          (await db.getRepository(User).findOneByOrFail({ id: target.id }))
            .status,
        ).toBe(UserStatus.ACTIVE);
        expect(
          (
            await db
              .getRepository(AuthSession)
              .findOneByOrFail({ id: activeSession.id })
          ).revokedAt,
        ).toBeNull();
      }
      if (operation === 'password') {
        const activeSession = await session(actor.id);
        await expect(
          passwords.changePassword(
            { ...invalidIdentity, sessionId: activeSession.id },
            { currentPassword: password, newPassword },
          ),
        ).rejects.toThrow();
        const user = await db
          .getRepository(User)
          .createQueryBuilder('user')
          .addSelect('user.passwordHash')
          .where('user.id = :id', { id: actor.id })
          .getOneOrFail();
        expect(user.passwordHash).toBe(hash);
        expect(
          (
            await db
              .getRepository(AuthSession)
              .findOneByOrFail({ id: activeSession.id })
          ).revokedAt,
        ).toBeNull();
      }
      if (operation === 'session') {
        const activeSession = await session(actor.id);
        await expect(
          auth.logout({ ...invalidIdentity, sessionId: activeSession.id }),
        ).rejects.toThrow();
        expect(
          (
            await db
              .getRepository(AuthSession)
              .findOneByOrFail({ id: activeSession.id })
          ).revokedAt,
        ).toBeNull();
      }
      if (operation === 'reset') {
        const reset = await resetToken(actor.id);
        await expect(
          passwords.resetPassword(
            { token: reset.token, newPassword },
            invalid.requestId,
          ),
        ).rejects.toThrow();
        expect(
          (
            await db
              .getRepository(PasswordResetToken)
              .findOneByOrFail({ id: reset.record.id })
          ).usedAt,
        ).toBeNull();
      }
      expect(await logs().count()).toBe(before);
    },
  );

  it.each([false, true])(
    'correlates server-generated HTTP request IDs for system admin = %s',
    async (systemAdmin) => {
      const caller = systemAdmin ? administrator : actor;
      const login = await auth.login({ email: caller.email, password });
      const response = await request(app.getHttpServer())
        .patch('/api/roles/' + role.id)
        .set('Authorization', 'Bearer ' + login.accessToken)
        .set('X-API-Version', '1')
        .set('X-Tenant-ID', tenant.id)
        .set('X-Request-ID', 'untrusted-incoming-id')
        .send({ name: 'HTTP updated' })
        .expect(200);
      const event = await logs().findOneByOrFail({
        resourceId: role.id,
        action: Action.ROLE_UPDATED,
      });
      expect(event).toMatchObject({
        actorId: caller.id,
        tenantId: tenant.id,
        requestId: response.headers['x-request-id'],
      });
      expect(event.requestId).not.toBe('untrusted-incoming-id');
    },
  );
});
