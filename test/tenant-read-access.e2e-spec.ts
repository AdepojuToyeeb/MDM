import { randomUUID } from 'node:crypto';
import {
  Controller,
  Get,
  ValidationPipe,
  VersioningType,
  type INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import {
  PermissionKey,
  SystemRole,
  TenantStatus,
  MembershipStatus,
} from '../src/constants/index.js';
import { Tenant } from '../src/entities/tenant.entity.js';
import { Role } from '../src/entities/role.entity.js';
import { Permission } from '../src/entities/permission.entity.js';
import { RolePermission } from '../src/entities/role-permission.entity.js';
import { User } from '../src/entities/user.entity.js';
import { TenantMembership } from '../src/entities/tenant-membership.entity.js';
import { InvitationsService } from '../src/modules/invitations/invitations.service.js';
import { RolesService } from '../src/modules/roles/roles.service.js';
import { UsersService } from '../src/modules/users/users.service.js';
import { EmailService } from '../src/modules/email/email.service.js';
import { PasswordService } from '../src/modules/auth/services/password.service.js';
import { createIsolatedDatabase, isTestDatabase } from './isolated-database.js';

@Controller({ path: 'unclassified', version: '1' })
class UnclassifiedController {
  @Get() read() {
    return 'unreachable';
  }
}

describe.skipIf(!isTestDatabase)('tenant read access over HTTP', () => {
  let database: Awaited<ReturnType<typeof createIsolatedDatabase>>;
  let app: INestApplication<App>;
  let db: DataSource;
  const sendEmail = vi.fn().mockResolvedValue('test-message-id');
  let passwordHash: string;
  const password = 'test-fixture-password';
  const baseGrants = [
    PermissionKey.ROLES_READ,
    PermissionKey.USERS_READ,
    PermissionKey.USERS_UPDATE,
    PermissionKey.ROLES_UPDATE,
  ];
  let admin: string;
  let member: string;
  let catalogueReader: string;

  function api(
    method: 'get' | 'put' | 'patch' | 'delete' | 'post',
    path: string,
    token: string,
    tenantId?: string,
  ) {
    const call = request(app.getHttpServer())
      [method]('/api/' + path)
      .set('Authorization', 'Bearer ' + token)
      .set('X-API-Version', '1');
    return tenantId === undefined ? call : call.set('X-Tenant-ID', tenantId);
  }

  async function user(label: string, systemRole = SystemRole.NONE) {
    return db.getRepository(User).save({
      firstName: label,
      lastName: 'Example',
      email: label + '@example.com',
      passwordHash,
      systemRole,
    });
  }

  async function organization(
    label: string,
    grants: PermissionKey[],
    status = TenantStatus.ACTIVE,
  ) {
    const tenant = await db
      .getRepository(Tenant)
      .save({ name: label, slug: label, status });
    const role = await db
      .getRepository(Role)
      .save({ name: 'Operator', tenantId: tenant.id });
    for (const key of grants) {
      const permission = await db
        .getRepository(Permission)
        .findOneByOrFail({ key });
      await db
        .getRepository(RolePermission)
        .insert({ roleId: role.id, permissionId: permission.id });
    }
    const account = await user(label);
    await db
      .getRepository(TenantMembership)
      .insert({ userId: account.id, tenantId: tenant.id, roleId: role.id });
    return { tenant, role, account };
  }
  type Org = Awaited<ReturnType<typeof organization>>;
  let first: Org, second: Org, suspended: Org, deleted: Org;
  let colleague: User;
  async function login(account: User): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('X-API-Version', '1')
      .send({ email: account.email, password })
      .expect(200);
    return res.body.accessToken;
  }

  beforeAll(async () => {
    database = await createIsolatedDatabase();
    db = database.source;
    const module = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [UnclassifiedController],
    })
      .overrideProvider(EmailService)
      .useValue({ send: sendEmail })
      .overrideProvider(DataSource)
      .useValue(db)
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
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    passwordHash = await app.get(PasswordService).hash(password);
    await db
      .getRepository(Permission)
      .insert(Object.values(PermissionKey).map((key) => ({ key })));
    first = await organization('first', baseGrants);
    second = await organization('second', [PermissionKey.PERMISSIONS_READ]);
    suspended = await organization('suspended', [], TenantStatus.SUSPENDED);
    deleted = await organization('deleted', []);
    await db.getRepository(Tenant).softDelete(deleted.tenant.id);
    const administrator = await user('admin', SystemRole.SYSTEM_ADMIN);
    colleague = await user('colleague');
    for (const account of [administrator, colleague]) {
      await db.getRepository(TenantMembership).insert({
        userId: account.id,
        tenantId: first.tenant.id,
        roleId: first.role.id,
      });
    }
    const removedUser = await user('removed');
    await db.getRepository(TenantMembership).insert({
      userId: removedUser.id,
      tenantId: first.tenant.id,
      roleId: first.role.id,
    });
    await db.getRepository(User).softDelete(removedUser.id);
    const removedRole = await db
      .getRepository(Role)
      .save({ tenantId: first.tenant.id, name: 'Removed' });
    await db.getRepository(Role).softDelete(removedRole.id);
    [admin, member, catalogueReader] = await Promise.all([
      login(administrator),
      login(first.account),
      login(second.account),
    ]);
  });
  afterAll(async () => {
    await app?.close();
    await database?.close();
  });

  describe.each(['users', 'roles'] as const)('%s collection', (path) => {
    function expectedRows(org: Org) {
      return path === 'roles'
        ? [org.role.id]
        : org === first
          ? [first.account.id, colleague.id]
          : [org.account.id];
    }
    it('paginates active and suspended tenants together and returns their identities', async () => {
      const ids: string[] = [];
      const orgs = [first, second, suspended];
      const expected = orgs.flatMap(expectedRows);
      for (let page = 1; page <= expected.length; page++) {
        const { body } = await api('get', path, admin)
          .query({ limit: 1, page })
          .expect(200);
        expect(body).toMatchObject({ total: expected.length, limit: 1, page });
        expect(body.data).toHaveLength(1);
        const [row] = body.data;
        const org = orgs.find((org) => expectedRows(org).includes(row.id))!;
        expect(row.tenantId).toBe(org.tenant.id);
        expect(row.tenant).toEqual({
          id: org.tenant.id,
          name: org.tenant.name,
        });
        if (path === 'roles' && org === first)
          expect(row.permissions.sort()).toEqual([...baseGrants].sort());
        if (path === 'users') {
          expect(row).toMatchObject({
            role: { id: org.role.id, name: org.role.name },
            membershipStatus: MembershipStatus.ACTIVE,
          });
          expect(row).not.toHaveProperty('passwordHash');
        }
        ids.push(row.id);
      }
      expect(ids.sort()).toEqual(expected.sort());
    });

    it('filters admins by selected tenant, including suspended tenants', async () => {
      for (const org of [first, suspended]) {
        const { body } = await api('get', path, admin, org.tenant.id).expect(
          200,
        );
        expect(body.total).toBe(expectedRows(org).length);
        expect(body.data.map((row: { id: string }) => row.id).sort()).toEqual(
          expectedRows(org).sort(),
        );
      }
    });

    it('limits members to their own tenant with or without a header', async () => {
      for (const header of [undefined, first.tenant.id]) {
        const { body } = await api('get', path, member, header).expect(200);
        expect(body.total).toBe(expectedRows(first).length);
        expect(body.data.map((row: { id: string }) => row.id).sort()).toEqual(
          expectedRows(first).sort(),
        );
      }
      await api('get', path, member, second.tenant.id).expect(403);
    });

    it('rejects invalid, missing and deleted selections', async () => {
      for (const token of [member, admin]) {
        expect(
          (await api('get', path, token, 'bad').expect(400)).body.code,
        ).toBe('INVALID_TENANT_ID');
      }
      for (const id of [randomUUID(), deleted.tenant.id]) {
        expect((await api('get', path, admin, id).expect(404)).body.code).toBe(
          'TENANT_NOT_FOUND',
        );
      }
    });

    it('requires an active selection for system detail reads', async () => {
      const detail = path + '/' + expectedRows(suspended)[0];
      expect((await api('get', detail, admin).expect(400)).body.code).toBe(
        'TENANT_ID_REQUIRED',
      );
      await api('get', detail, admin, suspended.tenant.id).expect(403);
      await api('get', detail, admin, first.tenant.id).expect(404);
    });
  });

  it('authorizes the global catalogue and checks active membership on each request', async () => {
    for (const token of [admin, catalogueReader]) {
      const { body } = await api('get', 'permissions', token).expect(200);
      expect(body.map((row: Permission) => row.key)).toEqual(
        Object.values(PermissionKey).sort(),
      );
    }
    expect(
      (await api('get', 'permissions', member).expect(403)).body.code,
    ).toBe('INSUFFICIENT_PERMISSIONS');
    await db
      .getRepository(TenantMembership)
      .update(
        { userId: second.account.id },
        { status: MembershipStatus.SUSPENDED },
      );
    try {
      await api('get', 'permissions', catalogueReader).expect(401);
    } finally {
      await db
        .getRepository(TenantMembership)
        .update(
          { userId: second.account.id },
          { status: MembershipStatus.ACTIVE },
        );
    }
  });

  it('keeps every user and role mutation tenant-scoped', async () => {
    const id = randomUUID();
    const mutations = [
      ['post', 'roles'],
      ['patch', 'roles/' + id],
      ['put', 'roles/' + id + '/permissions'],
      ['delete', 'roles/' + id],
      ['patch', 'users/' + id],
      ['put', 'users/' + id + '/role'],
      ['patch', 'users/' + id + '/status'],
      ['delete', 'users/' + id],
    ] as const;
    for (const [method, path] of mutations) {
      expect((await api(method, path, admin).expect(400)).body.code).toBe(
        'TENANT_ID_REQUIRED',
      );
      await api(method, path, admin, suspended.tenant.id).expect(403);
      await api(method, path, admin, deleted.tenant.id).expect(404);
    }
  });

  it('rejects foreign resource IDs and permission delegation outside the caller’s grants', async () => {
    for (const token of [member, admin]) {
      await api('patch', 'users/' + second.account.id, token, first.tenant.id)
        .send({ firstName: 'Changed' })
        .expect(404);
      await api('patch', 'roles/' + second.role.id, token, first.tenant.id)
        .send({ name: 'Changed' })
        .expect(404);
      await api(
        'put',
        'users/' + colleague.id + '/role',
        token,
        first.tenant.id,
      )
        .send({ roleId: second.role.id })
        .expect(404);
    }
    const res = await api(
      'put',
      'roles/' + first.role.id + '/permissions',
      member,
    )
      .send({ permissions: [PermissionKey.ROLES_DELETE] })
      .expect(403);
    expect(res.body.code).toBe('PERMISSION_DELEGATION_DENIED');
    expect(
      await db
        .getRepository(TenantMembership)
        .findOneByOrFail({ userId: colleague.id }),
    ).toMatchObject({ roleId: first.role.id });
    expect(
      await db.getRepository(RolePermission).countBy({ roleId: first.role.id }),
    ).toBe(baseGrants.length);
  });

  it('allows scoped writes for both a system admin and an authorized member', async () => {
    for (const [token, header] of [
      [admin, first.tenant.id],
      [member, undefined],
    ] as const) {
      await api('patch', 'users/' + colleague.id, token, header)
        .send({ lastName: 'Updated' })
        .expect(200);
      await api('patch', 'roles/' + first.role.id, token, header)
        .send({ description: 'Updated' })
        .expect(200);
    }
    expect(
      await db.getRepository(User).findOneByOrFail({ id: colleague.id }),
    ).toMatchObject({ lastName: 'Updated' });
    expect(
      await db.getRepository(Role).findOneByOrFail({ id: first.role.id }),
    ).toMatchObject({ description: 'Updated' });
  });

  it('rechecks tenant state inside user, role and invitation write transactions', async () => {
    const staleContext = {
      userId: first.account.id,
      tenantId: suspended.tenant.id,
      systemRole: SystemRole.SYSTEM_ADMIN,
      permissions: [],
      requestId: null,
    };
    const error = { response: { code: 'TENANT_NOT_FOUND' } };
    await expect(
      app
        .get(UsersService)
        .update(staleContext, suspended.account.id, { firstName: 'Changed' }),
    ).rejects.toMatchObject(error);
    await expect(
      app
        .get(RolesService)
        .update(staleContext, suspended.role.id, { name: 'Changed' }),
    ).rejects.toMatchObject(error);
    await expect(
      app.get(InvitationsService).create(staleContext, {
        roleId: suspended.role.id,
        email: 'invite@example.com',
      }),
    ).rejects.toMatchObject(error);
  });

  it('creates, lists, resends and accepts invitations for existing accounts', async () => {
    const account = await user('invited-existing');
    const body = { email: account.email, roleId: first.role.id };
    await api('post', 'invitations', admin).send(body).expect(400);
    const created = await api('post', 'invitations', admin, first.tenant.id)
      .send(body)
      .expect(201);
    expect(created.body.emailAccepted).toBe(true);
    expect(
      (
        await api('post', 'invitations', admin, first.tenant.id)
          .send(body)
          .expect(409)
      ).body.code,
    ).toBe('INVITATION_ALREADY_PENDING');
    const listed = await api('get', 'invitations', admin).expect(200);
    expect(listed.body.data).toContainEqual(
      expect.objectContaining({
        id: created.body.id,
        tenant: { id: first.tenant.id, name: first.tenant.name },
      }),
    );
    expect(
      (await api('get', 'invitations', catalogueReader).expect(403)).body.code,
    ).toBe('INSUFFICIENT_PERMISSIONS');
    await api(
      'get',
      'invitations/' + created.body.id,
      admin,
      second.tenant.id,
    ).expect(404);
    await api(
      'post',
      'invitations/' + created.body.id + '/resend',
      admin,
      first.tenant.id,
    ).expect(200);
    const email = sendEmail.mock.calls.at(-1)![0] as { text: string };
    const url = email.text.split('\n').find((line) => line.startsWith('http'))!;
    const token = new URL(url).searchParams.get('token');
    await request(app.getHttpServer())
      .post('/api/invitations/accept')
      .set('X-API-Version', '1')
      .send({ token, password: 'wrong-password' })
      .expect(400);
    const accepted = await request(app.getHttpServer())
      .post('/api/invitations/accept')
      .set('X-API-Version', '1')
      .send({ token, password })
      .expect(200);
    expect(accepted.body.id).toBe(account.id);
    expect(
      await db
        .getRepository(TenantMembership)
        .findOneByOrFail({ userId: account.id }),
    ).toMatchObject({ tenantId: first.tenant.id, roleId: first.role.id });
    await request(app.getHttpServer())
      .post('/api/invitations/accept')
      .set('X-API-Version', '1')
      .send({ token, password })
      .expect(400);
  });

  it('restricts accounts to system admins, filters systemRole and revokes credentials', async () => {
    await api('get', 'accounts', member).expect(403);
    await api('get', 'accounts', admin)
      .query({ systemRole: 'invalid' })
      .expect(400);
    const listed = await api('get', 'accounts', admin)
      .query({ systemRole: SystemRole.SYSTEM_ADMIN })
      .expect(200);
    expect(listed.body.data).toHaveLength(1);
    const administrator = listed.body.data[0];
    expect(administrator.systemRole).toBe(SystemRole.SYSTEM_ADMIN);
    expect(administrator).not.toHaveProperty('platformRole');
    const identity = await api('get', 'auth/me', admin).expect(200);
    expect(identity.body.systemRole).toBe(SystemRole.SYSTEM_ADMIN);
    await api('patch', 'accounts/' + administrator.id + '/status', admin)
      .send({ status: 'SUSPENDED' })
      .expect(403);
    await api('delete', 'accounts/' + administrator.id, admin).expect(403);
    const account = await user('account-without-membership');
    const read = await api('get', 'accounts/' + account.id, admin).expect(200);
    expect(read.body).toMatchObject({
      systemRole: SystemRole.NONE,
      membership: null,
    });
    const ordinary = await api('get', 'accounts', admin)
      .query({ systemRole: SystemRole.NONE })
      .expect(200);
    expect(ordinary.body.data).toContainEqual(
      expect.objectContaining({ id: account.id }),
    );
    const tenantUsers = await api('get', 'users', admin).expect(200);
    expect(tenantUsers.body.data.map((row: User) => row.id)).not.toContain(
      account.id,
    );
    const secondAdmin = await user(
      'second-administrator',
      SystemRole.SYSTEM_ADMIN,
    );
    const secondToken = await login(secondAdmin);
    await api('patch', 'accounts/' + secondAdmin.id + '/status', admin)
      .send({ status: 'SUSPENDED' })
      .expect(204);
    await api('get', 'auth/me', secondToken).expect(401);
    await api('patch', 'accounts/' + secondAdmin.id + '/status', admin)
      .send({ status: 'ACTIVE' })
      .expect(204);
    await api('delete', 'accounts/' + secondAdmin.id, admin).expect(204);
    expect(
      await db.getRepository(User).findOneBy({ id: secondAdmin.id }),
    ).toBeNull();
    await api('delete', 'accounts/' + account.id, admin).expect(204);
  });

  it('denies a route with no authorization metadata, including for an admin', async () => {
    expect(
      (await api('get', 'unclassified', admin).expect(403)).body.code,
    ).toBe('ACCESS_DENIED');
  });
});
