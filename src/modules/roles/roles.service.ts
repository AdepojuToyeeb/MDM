import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';

import { InjectDataSource } from '@nestjs/typeorm';

import { DataSource, In, type EntityManager } from 'typeorm';

import { Role } from '../../entities/role.entity.js';
import { Permission } from '../../entities/permission.entity.js';
import { RolePermission } from '../../entities/role-permission.entity.js';
import { TenantMembership } from '../../entities/tenant-membership.entity.js';

import {
  AuditAction,
  AuditActorType,
  AuditResourceType,
  PermissionKey,
} from '../../constants/index.js';

import type { CreateRoleDto } from './dto/create-role.dto.js';
import type { UpdateRoleDto } from './dto/update-role.dto.js';

import type {
  ReadScope,
  TenantAccessContext,
} from '../../common/types/tenants.type.js';

import { isUniqueViolation } from '../../database/utils/database-error.utils.js';

import {
  assertDelegation,
  assertPermission,
} from '../../common/utils/auth.util.js';

import { lockActiveTenant } from '../../database/utils/active-tenant.js';
import { AuditService } from '../audit-logs/audit.service.js';

@Injectable()
export class RolesService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
  ) {}

  private toRoleResponse(
    role: Role,
    permissions: readonly string[] = role.rolePermissions?.map(
      (assignment) => assignment.permission!.key,
    ) ?? [],
  ) {
    return {
      id: role.id,
      tenantId: role.tenantId,
      name: role.name,
      description: role.description,
      permissions,
      createdAt: role.createdAt,
      updatedAt: role.updatedAt,
    };
  }

  private async findRoleForUpdate(
    manager: EntityManager,
    tenantId: string,
    id: string,
  ): Promise<Role> {
    await lockActiveTenant(manager, tenantId);
    const role = await manager.getRepository(Role).findOne({
      where: {
        id,
        tenantId,
      },
      lock: {
        mode: 'pessimistic_write',
      },
    });

    if (!role) {
      throw new NotFoundException({
        message: 'Role not found',
        code: 'ROLE_NOT_FOUND',
      });
    }

    return role;
  }

  private async getRolePermissionKeys(
    manager: EntityManager,
    roleId: string,
  ): Promise<string[]> {
    const assignments = await manager.getRepository(RolePermission).find({
      where: {
        roleId,
      },
      relations: {
        permission: true,
      },
    });

    return assignments.map((assignment) => assignment.permission!.key);
  }

  private async getRegisteredPermissions(
    manager: EntityManager,
    permissionKeys: CreateRoleDto['permissions'],
  ): Promise<Permission[]> {
    const uniqueKeys = [...new Set(permissionKeys)];

    if (uniqueKeys.length !== permissionKeys.length) {
      throw new BadRequestException({
        message: 'Duplicate permissions are not allowed',
        code: 'DUPLICATE_PERMISSIONS',
      });
    }

    if (uniqueKeys.length === 0) {
      return [];
    }

    const permissions = await manager.getRepository(Permission).findBy({
      key: In(uniqueKeys),
    });

    if (permissions.length !== uniqueKeys.length) {
      throw new ServiceUnavailableException({
        message: 'Permission registry is not synchronized',
        code: 'PERMISSION_REGISTRY_OUT_OF_SYNC',
      });
    }

    return permissions;
  }

  private handleRoleWriteError(error: unknown): never {
    if (isUniqueViolation(error, 'uq_roles_tenant_id_name')) {
      throw new ConflictException({
        message: 'A role with this name already exists',
        code: 'ROLE_NAME_ALREADY_EXISTS',
      });
    }

    throw error;
  }

  async create(context: TenantAccessContext, dto: CreateRoleDto) {
    assertPermission(context, PermissionKey.ROLES_CREATE);

    assertDelegation(context, dto.permissions);

    try {
      return await this.dataSource.transaction(async (manager) => {
        await lockActiveTenant(manager, context.tenantId);

        const roleRepository = manager.getRepository(Role);

        const rolePermissionRepository = manager.getRepository(RolePermission);

        const permissions = await this.getRegisteredPermissions(
          manager,
          dto.permissions,
        );

        const role = roleRepository.create({
          tenantId: context.tenantId,
          name: dto.name,
          description: dto.description ?? null,
        });

        const savedRole = await roleRepository.save(role);

        if (permissions.length > 0) {
          await rolePermissionRepository.insert(
            permissions.map((permission) => ({
              roleId: savedRole.id,
              permissionId: permission.id,
            })),
          );
        }
        await this.auditService.record(manager, {
          tenantId: context.tenantId,
          actorId: context.userId,
          actorType: AuditActorType.USER,
          action: AuditAction.ROLE_CREATED,
          resourceType: AuditResourceType.ROLE,
          resourceId: savedRole.id,
          requestId: context.requestId,
          metadata: {
            name: savedRole.name,
            description: savedRole.description,
            permissions: dto.permissions,
          },
        });
        return this.toRoleResponse(savedRole, dto.permissions);
      });
    } catch (error: unknown) {
      return this.handleRoleWriteError(error);
    }
  }

  async findAll(context: ReadScope, page = 1, limit = 20) {
    assertPermission(context, PermissionKey.ROLES_READ);

    const query = this.dataSource
      .getRepository(Role)
      .createQueryBuilder('role')
      .innerJoinAndSelect('role.tenant', 'tenant')
      .leftJoinAndSelect('role.rolePermissions', 'assignment')
      .leftJoinAndSelect('assignment.permission', 'permission');

    if (context.kind !== 'global') {
      query.andWhere('role.tenantId = :tenantId', {
        tenantId: context.tenantId,
      });
    }

    const [roles, total] = await query
      .orderBy('role.createdAt', 'DESC')
      .addOrderBy('role.id', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data: roles.map((role) => ({
        ...this.toRoleResponse(role),
        tenant: { id: role.tenantId, name: role.tenant!.name },
      })),
      total,
      page,
      limit,
    };
  }

  async findOne(context: TenantAccessContext, id: string) {
    assertPermission(context, PermissionKey.ROLES_READ);

    const role = await this.dataSource.getRepository(Role).findOne({
      where: {
        id,
        tenantId: context.tenantId,
      },
      relations: {
        rolePermissions: {
          permission: true,
        },
      },
    });

    if (!role) {
      throw new NotFoundException({
        message: 'Role not found',
        code: 'ROLE_NOT_FOUND',
      });
    }

    return this.toRoleResponse(role);
  }

  async update(context: TenantAccessContext, id: string, dto: UpdateRoleDto) {
    assertPermission(context, PermissionKey.ROLES_UPDATE);

    try {
      return await this.dataSource.transaction(async (manager) => {
        const roleRepository = manager.getRepository(Role);

        const role = await this.findRoleForUpdate(
          manager,
          context.tenantId,
          id,
        );

        const currentPermissions = await this.getRolePermissionKeys(
          manager,
          role.id,
        );

        // Prevent modifying roles above
        // the caller's privilege level.
        assertDelegation(context, currentPermissions);

        const previous = { name: role.name, description: role.description };
        if (dto.name !== undefined) {
          role.name = dto.name;
        }

        if (dto.description !== undefined) {
          role.description = dto.description;
        }

        if (
          role.name === previous.name &&
          role.description === previous.description
        ) {
          return this.toRoleResponse(role, currentPermissions);
        }
        const savedRole = await roleRepository.save(role);
        await this.auditService.record(manager, {
          tenantId: context.tenantId,
          actorId: context.userId,
          actorType: AuditActorType.USER,
          action: AuditAction.ROLE_UPDATED,
          resourceType: AuditResourceType.ROLE,
          resourceId: role.id,
          requestId: context.requestId,
          metadata: {
            previous,
            current: { name: role.name, description: role.description },
          },
        });
        return this.toRoleResponse(savedRole, currentPermissions);
      });
    } catch (error: unknown) {
      return this.handleRoleWriteError(error);
    }
  }

  async replacePermissions(
    context: TenantAccessContext,
    id: string,
    permissionKeys: CreateRoleDto['permissions'],
  ) {
    assertPermission(context, PermissionKey.ROLES_UPDATE);

    return this.dataSource.transaction(async (manager) => {
      const roleRepository = manager.getRepository(Role);

      const rolePermissionRepository = manager.getRepository(RolePermission);

      const role = await this.findRoleForUpdate(manager, context.tenantId, id);

      const currentPermissions = await this.getRolePermissionKeys(
        manager,
        role.id,
      );

      // Verify authority over the existing role.
      assertDelegation(context, currentPermissions);

      // Verify authority to grant the new permissions.
      assertDelegation(context, permissionKeys);

      const permissions = await this.getRegisteredPermissions(
        manager,
        permissionKeys,
      );

      if (
        currentPermissions.length === permissionKeys.length &&
        currentPermissions.every((key) =>
          permissionKeys.includes(key as PermissionKey),
        )
      ) {
        return this.toRoleResponse(role, currentPermissions);
      }

      await rolePermissionRepository.delete({
        roleId: role.id,
      });

      if (permissions.length > 0) {
        await rolePermissionRepository.insert(
          permissions.map((permission) => ({
            roleId: role.id,
            permissionId: permission.id,
          })),
        );
      }

      // Permission associations have changed.
      role.updatedAt = new Date();

      const savedRole = await roleRepository.save(role);

      await this.auditService.record(manager, {
        tenantId: context.tenantId,
        actorId: context.userId,
        actorType: AuditActorType.USER,
        action: AuditAction.ROLE_PERMISSIONS_CHANGED,
        resourceType: AuditResourceType.ROLE,
        resourceId: role.id,
        requestId: context.requestId,
        metadata: {
          name: role.name,
          previousPermissions: currentPermissions,
          newPermissions: permissionKeys,
        },
      });
      return this.toRoleResponse(savedRole, permissionKeys);
    });
  }

  async remove(context: TenantAccessContext, id: string): Promise<void> {
    assertPermission(context, PermissionKey.ROLES_DELETE);

    await this.dataSource.transaction(async (manager) => {
      const role = await this.findRoleForUpdate(manager, context.tenantId, id);

      const permissions = await this.getRolePermissionKeys(manager, role.id);

      assertDelegation(context, permissions);

      const isAssigned = await manager
        .getRepository(TenantMembership)
        .existsBy({
          tenantId: context.tenantId,
          roleId: role.id,
        });

      if (isAssigned) {
        throw new ConflictException({
          message: 'Reassign all users before deleting this role',
          code: 'ROLE_IN_USE',
        });
      }

      await manager.getRepository(Role).softDelete({
        id: role.id,
        tenantId: context.tenantId,
      });
      await this.auditService.record(manager, {
        tenantId: context.tenantId,
        actorId: context.userId,
        actorType: AuditActorType.USER,
        action: AuditAction.ROLE_DELETED,
        resourceType: AuditResourceType.ROLE,
        resourceId: role.id,
        requestId: context.requestId,
        metadata: { name: role.name, permissions },
      });
    });
  }
}
