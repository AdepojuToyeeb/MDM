import {
  deviceMode,
  DeviceGuard,
} from '../../modules/device-auth/device.guard.js';
import { EnrollmentGuard } from '../../modules/agent-enrollment/enrollment.guard.js';
import { Injectable, UnauthorizedException } from '@nestjs/common';

import type { CanActivate, ExecutionContext } from '@nestjs/common';

import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { isUUID } from 'class-validator';
import {
  UserStatus,
  MembershipStatus,
  TenantStatus,
} from '../../constants/index.js';
import { PermissionKey } from '../../constants/permission-key.enum.js';
import { SystemRole } from '../../constants/index.js';
import { AuthSession } from '../../entities/auth-session.entity.js';
import {
  RouteAccess,
  isAgentMode,
  ROUTE_ACCESS_KEY,
} from '../decorators/route.decorator.js';
import type { AuthenticatedRequest } from '../types/auth.type.js';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly enrollment: EnrollmentGuard,
    private readonly device: DeviceGuard,
    private readonly jwtService: JwtService,

    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  private unauthorized(): UnauthorizedException {
    return new UnauthorizedException({
      message: 'Authentication required or session invalid',
      code: 'UNAUTHENTICATED',
    });
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const device = deviceMode(context, this.reflector);
    if (device) return this.device.authorize(context, device);
    const access = this.reflector.getAllAndOverride<RouteAccess>(
      ROUTE_ACCESS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (isAgentMode(access)) return this.enrollment.authorize(context, access);
    if (access === RouteAccess.PUBLIC) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    const authorization = request.headers.authorization;

    if (!authorization) {
      throw this.unauthorized();
    }

    const [scheme, token, ...remaining] = authorization.trim().split(/\s+/);

    if (scheme?.toLowerCase() !== 'bearer' || !token || remaining.length > 0) {
      throw this.unauthorized();
    }

    let payload: Record<string, unknown>;

    try {
      payload =
        await this.jwtService.verifyAsync<Record<string, unknown>>(token);
    } catch {
      throw this.unauthorized();
    }

    if (
      !payload ||
      typeof payload.sub !== 'string' ||
      typeof payload.sid !== 'string' ||
      typeof payload.exp !== 'number' ||
      !Number.isInteger(payload.exp) ||
      !isUUID(payload.sub) ||
      !isUUID(payload.sid)
    ) {
      throw this.unauthorized();
    }

    const session = await this.dataSource
      .getRepository(AuthSession)
      .createQueryBuilder('session')

      .innerJoinAndSelect(
        'session.user',
        'user',
        'user.deletedAt IS NULL AND user.status = :userStatus',
        { userStatus: UserStatus.ACTIVE },
      )

      .leftJoinAndSelect(
        'user.membership',
        'membership',
        'membership.deletedAt IS NULL AND membership.status = :membershipStatus',
        { membershipStatus: MembershipStatus.ACTIVE },
      )

      .leftJoinAndSelect(
        'membership.tenant',
        'tenant',
        'tenant.deletedAt IS NULL AND tenant.status = :tenantStatus',
        { tenantStatus: TenantStatus.ACTIVE },
      )

      .leftJoinAndSelect('membership.role', 'role', 'role.deletedAt IS NULL')

      .leftJoinAndSelect('role.rolePermissions', 'rolePermission')

      .leftJoinAndSelect('rolePermission.permission', 'permission')

      .where('session.id = :sessionId', {
        sessionId: payload.sid,
      })

      .andWhere('session.userId = :userId', {
        userId: payload.sub,
      })

      .andWhere('session.revokedAt IS NULL')

      .andWhere('session.expiresAt > :now', {
        now: new Date(),
      })

      .getOne();

    const user = session?.user;

    if (!session || !user) {
      throw this.unauthorized();
    }

    if (user.systemRole === SystemRole.SYSTEM_ADMIN) {
      request.auth = {
        userId: user.id,
        sessionId: session.id,
        requestId: request.id == null ? null : String(request.id),
        systemRole: user.systemRole,
        tenantId: null,
        permissions: [],
      };

      return true;
    }

    const membership = user.membership;

    if (!membership || !membership.tenant || !membership.role) {
      throw this.unauthorized();
    }

    const registeredPermissions = new Set<string>(Object.values(PermissionKey));

    const permissions = (membership.role.rolePermissions ?? [])
      .map((assignment) => assignment.permission?.key)
      .filter(
        (key): key is PermissionKey =>
          typeof key === 'string' && registeredPermissions.has(key),
      );

    request.auth = {
      userId: user.id,
      sessionId: session.id,
      requestId: request.id == null ? null : String(request.id),
      systemRole: user.systemRole,
      tenantId: membership.tenantId,
      permissions,
    };

    return true;
  }
}
