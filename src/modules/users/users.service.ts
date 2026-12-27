import { sameUuid } from '../../common/utils/uuid.util.js';
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  InternalServerErrorException,
  ConflictException,
} from '@nestjs/common';

import { InjectDataSource } from '@nestjs/typeorm';

import { DataSource, IsNull, type EntityManager } from 'typeorm';

import { User } from '../../entities/user.entity.js';
import { Role } from '../../entities/role.entity.js';
import { TenantMembership } from '../../entities/tenant-membership.entity.js';
import { RolePermission } from '../../entities/role-permission.entity.js';
import { AuthSession } from '../../entities/auth-session.entity.js';

import {
  PermissionKey,
  SystemRole,
  MembershipStatus,
  UserStatus,
  TenantStatus,
  MembershipState,
  AuditActorType,
  AuditAction,
  AuditResourceType,
} from '../../constants/index.js';

import type {
  ReadScope,
  TenantAccessContext,
} from '../../common/types/tenants.type.js';

import {
  assertPermission,
  assertDelegation,
} from '../../common/utils/auth.util.js';

import type { UpdateUserDto } from './dto/update-user.dto.js';

import type { UpdateUserRoleDto } from './dto/update-user-role.dto.js';

import type { UpdateUserStatusDto } from './dto/update-user-status.dto.js';

import { lockActiveTenant } from '../../database/utils/active-tenant.js';
import { RestoreUserDto } from './dto/restore-user.dto.js';
import { Tenant } from '../../entities/tenant.entity.js';
import { AuditService } from '../audit-logs/audit.service.js';

@Injectable()
export class UsersService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
  ) {}

  private toUserResponse(
    membership: TenantMembership,
    user = membership.user,
    role = membership.role,
  ) {
    if (!user || !role) {
      throw new InternalServerErrorException(
        'User membership relations were not loaded',
      );
    }

    return {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      status: user.status,
      tenantId: membership.tenantId,
      membershipStatus: membership.status,

      role: {
        id: role.id,
        name: role.name,
      },

      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  private usersQuery() {
    return this.dataSource
      .getRepository(TenantMembership)
      .createQueryBuilder('membership')
      .innerJoinAndSelect('membership.user', 'user')
      .innerJoinAndSelect('membership.role', 'role')
      .andWhere('membership.deletedAt IS NULL')
      .andWhere('user.deletedAt IS NULL')
      .andWhere('role.deletedAt IS NULL')
      .andWhere('user.systemRole = :systemRole', {
        systemRole: SystemRole.NONE,
      });
  }

  private async assertCanManageRole(
    manager: EntityManager,
    context: TenantAccessContext,
    roleId: string,
  ): Promise<Role> {
    const role = await manager.getRepository(Role).findOne({
      where: {
        id: roleId,
        tenantId: context.tenantId,
      },
      lock: {
        mode: 'pessimistic_read',
      },
    });

    if (!role) {
      throw new NotFoundException({
        message: 'Role not found',
        code: 'ROLE_NOT_FOUND',
      });
    }

    const assignments = await manager.getRepository(RolePermission).find({
      where: {
        roleId: role.id,
      },
      relations: {
        permission: true,
      },
    });

    const permissions = assignments.map(
      (assignment) => assignment.permission!.key,
    );

    assertDelegation(context, permissions);

    return role;
  }

  private async revokeUserSessions(
    manager: EntityManager,
    userId: string,
  ): Promise<void> {
    await manager.getRepository(AuthSession).update(
      {
        userId,
        revokedAt: IsNull(),
      },
      {
        revokedAt: new Date(),
      },
    );
  }

  private async findMembershipForUpdate(
    manager: EntityManager,
    context: TenantAccessContext,
    userId: string,
    revokeSessions = false,
  ) {
    await lockActiveTenant(manager, context.tenantId);
    const membershipRepository = manager.getRepository(TenantMembership);

    const userRepository = manager.getRepository(User);

    // Verify tenant ownership before locking the user.
    const existingMembership = await membershipRepository.findOne({
      where: {
        userId,
        tenantId: context.tenantId,
      },
    });

    if (!existingMembership) {
      throw new NotFoundException({
        message: 'User not found',
        code: 'USER_NOT_FOUND',
      });
    }

    // Coordinate with concurrent login attempts.
    const user = await userRepository.findOne({
      where: {
        id: userId,
        systemRole: SystemRole.NONE,
      },
      lock: {
        mode: 'pessimistic_write',
      },
    });

    if (!user) {
      throw new NotFoundException({
        message: 'User not found',
        code: 'USER_NOT_FOUND',
      });
    }

    // Maintain the locking order established
    // for our existing token refresh implementation.
    if (revokeSessions) {
      await this.revokeUserSessions(manager, user.id);
    }

    const membership = await membershipRepository.findOne({
      where: {
        userId: user.id,
        tenantId: context.tenantId,
      },
      lock: {
        mode: 'pessimistic_write',
      },
    });

    if (!membership) {
      throw new NotFoundException({
        message: 'User not found',
        code: 'USER_NOT_FOUND',
      });
    }

    const role = await this.assertCanManageRole(
      manager,
      context,
      membership.roleId,
    );

    return {
      user,
      membership,
      role,
    };
  }

  async findAll(
    context: ReadScope,
    page = 1,
    limit = 20,
    membershipState = MembershipState.CURRENT,
  ) {
    assertPermission(context, PermissionKey.USERS_READ);

    const query = this.dataSource
      .getRepository(TenantMembership)
      .createQueryBuilder('membership')
      .withDeleted()
      .innerJoinAndSelect('membership.user', 'user')
      .innerJoinAndSelect('membership.tenant', 'tenant')
      .innerJoinAndSelect('membership.role', 'role')
      .where('user.deletedAt IS NULL')
      .andWhere('tenant.deletedAt IS NULL')
      .andWhere('user.systemRole = :systemRole', {
        systemRole: SystemRole.NONE,
      })
      .andWhere('role.tenantId = membership.tenantId');

    if (context.kind !== 'global') {
      query.andWhere('membership.tenantId = :tenantId', {
        tenantId: context.tenantId,
      });
    }

    switch (membershipState) {
      case MembershipState.CURRENT:
        query.andWhere('membership.deletedAt IS NULL');
        query.andWhere('role.deletedAt IS NULL');
        break;

      case MembershipState.REMOVED:
        query.andWhere('membership.deletedAt IS NOT NULL');
        break;

      case MembershipState.ALL:
        query.andWhere(
          '(membership.deletedAt IS NOT NULL OR role.deletedAt IS NULL)',
        );
        break;
    }

    const [memberships, total] = await query
      .orderBy('user.createdAt', 'DESC')
      .addOrderBy('user.id', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data: memberships.map((membership) => ({
        ...this.toUserResponse(membership),

        membershipState: membership.deletedAt
          ? MembershipState.REMOVED
          : MembershipState.CURRENT,

        removedAt: membership.deletedAt,

        tenant: {
          id: membership.tenantId,
          name: membership.tenant!.name,
        },
      })),

      total,
      page,
      limit,
    };
  }
  async findOne(context: TenantAccessContext, userId: string) {
    assertPermission(context, PermissionKey.USERS_READ);

    const membership = await this.usersQuery()
      .andWhere('membership.tenantId = :tenantId', {
        tenantId: context.tenantId,
      })
      .andWhere('membership.userId = :userId', { userId })
      .getOne();

    if (!membership) {
      throw new NotFoundException({
        message: 'User not found',
        code: 'USER_NOT_FOUND',
      });
    }

    return this.toUserResponse(membership);
  }

  async update(
    context: TenantAccessContext,
    userId: string,
    dto: UpdateUserDto,
  ) {
    assertPermission(context, PermissionKey.USERS_UPDATE);

    return this.dataSource.transaction(async (manager) => {
      const { user, membership, role } = await this.findMembershipForUpdate(
        manager,
        context,
        userId,
      );

      const changedFields = (['firstName', 'lastName'] as const).filter(
        (field) => dto[field] !== undefined && dto[field] !== user[field],
      );
      if (changedFields.length === 0)
        return this.toUserResponse(membership, user, role);

      if (dto.firstName !== undefined) {
        user.firstName = dto.firstName;
      }

      if (dto.lastName !== undefined) {
        user.lastName = dto.lastName;
      }

      const savedUser = await manager.getRepository(User).save(user);
      await this.auditService.record(manager, {
        tenantId: context.tenantId,
        actorId: context.userId,
        actorType: AuditActorType.USER,
        action: AuditAction.USER_UPDATED,
        resourceType: AuditResourceType.USER,
        resourceId: user.id,
        requestId: context.requestId,
        metadata: { membershipId: membership.id, changedFields },
      });

      return this.toUserResponse(membership, savedUser, role);
    });
  }

  async updateRole(
    context: TenantAccessContext,
    userId: string,
    dto: UpdateUserRoleDto,
  ) {
    assertPermission(context, PermissionKey.USERS_UPDATE);

    if (sameUuid(context.userId, userId)) {
      throw new ForbiddenException({
        message: 'You cannot change your own role',
        code: 'SELF_ROLE_CHANGE_NOT_ALLOWED',
      });
    }

    return this.dataSource.transaction(async (manager) => {
      // Validates authority over the existing role.
      const {
        user,
        membership,
        role: currentRole,
      } = await this.findMembershipForUpdate(manager, context, userId);

      if (sameUuid(membership.roleId, dto.roleId)) {
        return this.toUserResponse(membership, user, currentRole);
      }

      // Validates both tenant ownership and
      // authority over the proposed new role.
      const newRole = await this.assertCanManageRole(
        manager,
        context,
        dto.roleId,
      );

      const previousRoleId = membership.roleId;
      membership.roleId = newRole.id;

      const savedMembership = await manager
        .getRepository(TenantMembership)
        .save(membership);

      await this.auditService.record(manager, {
        tenantId: context.tenantId,
        actorId: context.userId,
        actorType: AuditActorType.USER,
        action: AuditAction.USER_ROLE_CHANGED,
        resourceType: AuditResourceType.USER,
        resourceId: user.id,
        requestId: context.requestId,
        metadata: {
          membershipId: membership.id,
          previousRoleId,
          newRoleId: newRole.id,
        },
      });
      return this.toUserResponse(savedMembership, user, newRole);
    });
  }

  async updateStatus(
    context: TenantAccessContext,
    userId: string,
    dto: UpdateUserStatusDto,
  ): Promise<void> {
    assertPermission(context, PermissionKey.USERS_SUSPEND);

    if (
      sameUuid(context.userId, userId) &&
      dto.status === MembershipStatus.SUSPENDED
    ) {
      throw new ForbiddenException({
        message: 'You cannot suspend your own membership',
        code: 'SELF_SUSPENSION_NOT_ALLOWED',
      });
    }

    await this.dataSource.transaction(async (manager) => {
      const shouldRevokeSessions = dto.status === MembershipStatus.SUSPENDED;

      const { membership } = await this.findMembershipForUpdate(
        manager,
        context,
        userId,
        shouldRevokeSessions,
      );

      if (membership.status === dto.status) {
        return;
      }

      await manager.getRepository(TenantMembership).update(
        {
          id: membership.id,
          tenantId: context.tenantId,
        },
        {
          status: dto.status,
        },
      );
      await this.auditService.record(manager, {
        tenantId: context.tenantId,
        actorId: context.userId,
        actorType: AuditActorType.USER,
        action:
          dto.status === MembershipStatus.SUSPENDED
            ? AuditAction.USER_SUSPENDED
            : AuditAction.USER_REACTIVATED,
        resourceType: AuditResourceType.USER,
        resourceId: userId,
        requestId: context.requestId,
        metadata: {
          membershipId: membership.id,
          previousStatus: membership.status,
          newStatus: dto.status,
        },
      });
    });
  }

  async remove(context: TenantAccessContext, userId: string): Promise<void> {
    assertPermission(context, PermissionKey.USERS_DELETE);

    if (sameUuid(context.userId, userId)) {
      throw new ForbiddenException({
        message: 'You cannot remove your own membership',
        code: 'SELF_REMOVAL_NOT_ALLOWED',
      });
    }

    await this.dataSource.transaction(async (manager) => {
      const { membership } = await this.findMembershipForUpdate(
        manager,
        context,
        userId,
        true,
      );

      await manager.getRepository(TenantMembership).softDelete({
        id: membership.id,
        tenantId: context.tenantId,
      });
      await this.auditService.record(manager, {
        tenantId: context.tenantId,
        actorId: context.userId,
        actorType: AuditActorType.USER,
        action: AuditAction.USER_REMOVED,
        resourceType: AuditResourceType.USER,
        resourceId: userId,
        requestId: context.requestId,
        metadata: {
          membershipId: membership.id,
          previousStatus: membership.status,
          previousRoleId: membership.roleId,
        },
      });
    });
  }

  async restore(
    context: TenantAccessContext,
    userId: string,
    dto: RestoreUserDto,
  ): Promise<void> {
    assertPermission(context, PermissionKey.USERS_RESTORE);

    await this.dataSource.transaction(async (manager) => {
      const userRepository = manager.getRepository(User);
      const membershipRepository = manager.getRepository(TenantMembership);
      const tenantRepository = manager.getRepository(Tenant);
      const roleRepository = manager.getRepository(Role);
      const rolePermissionRepository = manager.getRepository(RolePermission);

      const user = await userRepository.findOne({
        where: {
          id: userId,
        },
        withDeleted: true,
        lock: {
          mode: 'pessimistic_write',
        },
      });

      const membership = await membershipRepository.findOne({
        where: {
          userId,
          tenantId: context.tenantId,
        },
        withDeleted: true,
        lock: {
          mode: 'pessimistic_write',
        },
      });

      if (!user || !membership) {
        throw new NotFoundException({
          message: 'User not found',
          code: 'USER_NOT_FOUND',
        });
      }

      if (!membership.deletedAt) {
        throw new ConflictException({
          message: 'Membership has not been removed',
          code: 'MEMBERSHIP_NOT_REMOVED',
        });
      }

      if (
        user.deletedAt ||
        user.status !== UserStatus.ACTIVE ||
        user.systemRole !== SystemRole.NONE
      ) {
        throw new ConflictException({
          message: 'User account is not eligible for restoration',
          code: 'ACCOUNT_NOT_RESTORABLE',
        });
      }

      const tenant = await tenantRepository.findOne({
        where: {
          id: context.tenantId,
          status: TenantStatus.ACTIVE,
        },
        lock: {
          mode: 'pessimistic_read',
        },
      });

      if (!tenant) {
        throw new ConflictException({
          message: 'Tenant is not active',
          code: 'TENANT_INACTIVE',
        });
      }

      const role = await roleRepository.findOne({
        where: {
          id: dto.roleId,
          tenantId: context.tenantId,
        },
        lock: {
          mode: 'pessimistic_read',
        },
      });

      if (!role) {
        throw new NotFoundException({
          message: 'Role not found',
          code: 'ROLE_NOT_FOUND',
        });
      }

      const assignments = await rolePermissionRepository.find({
        where: {
          roleId: role.id,
        },
        relations: {
          permission: true,
        },
      });

      const permissions = assignments.map(
        (assignment) => assignment.permission!.key,
      );

      assertDelegation(context, permissions);

      await membershipRepository.update(
        {
          id: membership.id,
          tenantId: context.tenantId,
        },
        {
          roleId: role.id,
          status: MembershipStatus.ACTIVE,
          deletedAt: null,
        },
      );

      await this.auditService.record(manager, {
        tenantId: context.tenantId,
        actorId: context.userId,
        actorType: AuditActorType.USER,
        requestId: context.requestId,
        action: AuditAction.USER_RESTORED,
        resourceType: AuditResourceType.USER,
        resourceId: userId,
        metadata: {
          membershipId: membership.id,
          previousRoleId: membership.roleId,
          newRoleId: role.id,
          previousStatus: membership.status,
          newStatus: MembershipStatus.ACTIVE,
        },
      });
    });
  }
}
