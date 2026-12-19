import { ForbiddenException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { PermissionKey, PlatformRole } from '../../constants/index.js';
import { RolesController } from '../../modules/roles/roles.controller.js';
import { UsersController } from '../../modules/users/users.controller.js';
import { RouteAccessGuard } from './route.guard.js';

describe('permission-protected routes', () => {
  const guard = new RouteAccessGuard(new Reflector(), {} as DataSource);
  const tenantId = '6b236f3b-8e8d-4e4f-b440-dd122147f725';

  function makeContext(
    controller: typeof RolesController | typeof UsersController,
    permissions: PermissionKey[],
    requestedTenantId?: string,
  ) {
    const request = {
      headers: requestedTenantId ? { 'x-tenant-id': requestedTenantId } : {},
      auth: {
        userId: 'user',
        sessionId: 'session',
        platformRole: PlatformRole.NONE,
        tenantId,
        permissions,
      },
      readScope: undefined,
    };
    const context = {
      getHandler: () => Reflect.get(controller.prototype, 'findAll'),
      getClass: () => controller,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    return { context, request };
  }

  it.each([
    [RolesController, PermissionKey.ROLES_READ],
    [UsersController, PermissionKey.USERS_READ],
  ])(
    'allows the corresponding permission on %s',
    async (controller, permission) => {
      const { context, request } = makeContext(controller, [permission]);
      await expect(guard.canActivate(context)).resolves.toBe(true);
      expect(request.readScope).toMatchObject({ kind: 'tenant', tenantId });
    },
  );

  it('rejects users without the required permission', async () => {
    const { context } = makeContext(UsersController, []);
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('rejects requests for another tenant', async () => {
    const { context } = makeContext(
      RolesController,
      [PermissionKey.ROLES_READ],
      'ce4c96b4-e456-4b69-89dd-13417a52d2ea',
    );
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
