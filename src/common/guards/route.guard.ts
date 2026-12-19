import {
  Injectable,
  RequestMethod,
  ForbiddenException,
  UnauthorizedException,
  BadRequestException,
  NotFoundException,
  InternalServerErrorException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';

import { METHOD_METADATA } from '@nestjs/common/constants.js';
import type { ReadScope } from '../types/tenants.type.js';
import { Reflector } from '@nestjs/core';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { isUUID } from 'class-validator';

import { PlatformRole } from '../../constants/platform-role.enum.js';
import { TenantStatus } from '../../constants/index.js';
import { Tenant } from '../../entities/tenant.entity.js';

import {
  RouteAccess,
  ROUTE_ACCESS_KEY,
} from '../decorators/route.decorator.js';

import type {
  AuthenticatedIdentity,
  AuthenticatedRequest,
} from '../types/auth.type.js';
import { REQUIRED_PERMISSIONS_KEY } from '../decorators/permissions.decorator.js';

type PermissionKey = AuthenticatedIdentity['permissions'][number];

@Injectable()
export class RouteAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,

    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const access = this.reflector.getAllAndOverride<RouteAccess>(
      ROUTE_ACCESS_KEY,
      [context.getHandler(), context.getClass()],
    );

    const requiredPermissions = this.reflector.get<readonly PermissionKey[]>(
      REQUIRED_PERMISSIONS_KEY,
      context.getHandler(),
    );

    // Reject inconsistent authorization declarations.
    if (
      requiredPermissions !== undefined &&
      access !== RouteAccess.PERMISSIONS &&
      access !== RouteAccess.GLOBAL_CAPABLE_READ &&
      access !== RouteAccess.PERMISSION_CATALOGUE
    ) {
      throw new InternalServerErrorException(
        'Conflicting route access configuration',
      );
    }

    if (access === RouteAccess.PUBLIC) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    const identity = request.auth;

    if (!identity) {
      throw new UnauthorizedException({
        message: 'Authentication required',
        code: 'UNAUTHENTICATED',
      });
    }

    switch (access) {
      case RouteAccess.AUTHENTICATED:
        return true;

      case RouteAccess.PLATFORM_ONLY:
        return this.assertPlatformAccess(identity);

      case RouteAccess.PERMISSIONS:
      case RouteAccess.GLOBAL_CAPABLE_READ:
      case RouteAccess.PERMISSION_CATALOGUE: {
        if (!requiredPermissions?.length) {
          throw new InternalServerErrorException(
            'Route permissions are not configured',
          );
        }

        if (access === RouteAccess.PERMISSIONS) {
          request.tenantContextId = await this.resolveTenantContext(
            request,
            identity,
            false,
          );
        } else {
          if (
            this.reflector.get(METHOD_METADATA, context.getHandler()) !==
            RequestMethod.GET
          ) {
            throw new InternalServerErrorException(
              'Read access requires a GET handler',
            );
          }
          if (access === RouteAccess.GLOBAL_CAPABLE_READ) {
            request.readScope = await this.resolveReadScope(request, identity);
          }
          // Catalogue access needs only the membership verified by JwtAuthGuard.
        }

        if (
          identity.platformRole !== PlatformRole.PLATFORM_ADMIN &&
          !requiredPermissions.every((permission) =>
            identity.permissions.includes(permission),
          )
        ) {
          throw new ForbiddenException({
            message: 'Insufficient permissions',
            code: 'INSUFFICIENT_PERMISSIONS',
          });
        }

        return true;
      }

      default:
        throw new ForbiddenException({
          message: 'You do not have permission to access this resource',
          code: 'ACCESS_DENIED',
        });
    }
  }

  private assertPlatformAccess(identity: AuthenticatedIdentity): boolean {
    if (identity.platformRole !== PlatformRole.PLATFORM_ADMIN) {
      throw new ForbiddenException({
        message: 'Platform administrator access required',
        code: 'PLATFORM_ACCESS_REQUIRED',
      });
    }

    return true;
  }

  private async resolveReadScope(
    request: AuthenticatedRequest,
    identity: AuthenticatedIdentity,
  ): Promise<ReadScope> {
    const { platformRole, permissions } = identity;
    if (
      platformRole === PlatformRole.PLATFORM_ADMIN &&
      request.headers['x-tenant-id'] === undefined
    ) {
      return { kind: 'global', platformRole, permissions };
    }
    const tenantId = await this.resolveTenantContext(request, identity, true);
    return { kind: 'tenant', tenantId, platformRole, permissions };
  }

  private async resolveTenantContext(
    request: AuthenticatedRequest,
    identity: AuthenticatedIdentity,
    allowSuspended: boolean,
  ): Promise<string> {
    const header = request.headers['x-tenant-id'];

    if (
      header !== undefined &&
      (typeof header !== 'string' || !isUUID(header))
    ) {
      throw new BadRequestException({
        message: 'Invalid tenant ID',
        code: 'INVALID_TENANT_ID',
      });
    }

    const requestedTenantId = header?.toLowerCase();

    if (identity.platformRole === PlatformRole.PLATFORM_ADMIN) {
      if (!requestedTenantId) {
        throw new BadRequestException({
          message: 'Tenant ID is required',
          code: 'TENANT_ID_REQUIRED',
        });
      }

      const tenant = await this.dataSource.getRepository(Tenant).findOne({
        where: {
          id: requestedTenantId,
        },
      });

      if (!tenant) {
        throw new NotFoundException({
          message: 'Tenant not found',
          code: 'TENANT_NOT_FOUND',
        });
      }

      if (!allowSuspended && tenant.status !== TenantStatus.ACTIVE) {
        throw new ForbiddenException({
          message: 'Tenant is not active',
          code: 'TENANT_INACTIVE',
        });
      }

      return tenant.id;
    }

    if (!identity.tenantId) {
      throw new ForbiddenException({
        message: 'Tenant membership required',
        code: 'TENANT_ACCESS_REQUIRED',
      });
    }

    if (
      requestedTenantId &&
      requestedTenantId !== identity.tenantId.toLowerCase()
    ) {
      throw new ForbiddenException({
        message: 'Access to this tenant is not allowed',
        code: 'TENANT_ACCESS_DENIED',
      });
    }

    return identity.tenantId;
  }
}
