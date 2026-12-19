import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  InternalServerErrorException,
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
  PlatformRole,
  MembershipStatus,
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

@Injectable()
export class UsersService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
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
      .andWhere('user.platformRole = :platformRole', {
        platformRole: PlatformRole.NONE,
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
        platformRole: PlatformRole.NONE,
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

  async findAll(context: ReadScope, page = 1, limit = 20) {
    assertPermission(context, PermissionKey.USERS_READ);

    const query = this.usersQuery().innerJoinAndSelect(
      'membership.tenant',
      'tenant',
    );
    if (context.kind !== 'global') {
      query.andWhere('membership.tenantId = :tenantId', {
        tenantId: context.tenantId,
      });
    }

    const [memberships, total] = await query
      .orderBy('user.createdAt', 'DESC')
      .addOrderBy('user.id', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      items: memberships.map((membership) => ({
        ...this.toUserResponse(membership),
        tenant: { id: membership.tenantId, name: membership.tenant!.name },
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

      if (dto.firstName !== undefined) {
        user.firstName = dto.firstName;
      }

      if (dto.lastName !== undefined) {
        user.lastName = dto.lastName;
      }

      const savedUser = await manager.getRepository(User).save(user);

      return this.toUserResponse(membership, savedUser, role);
    });
  }

  async updateRole(
    context: TenantAccessContext,
    userId: string,
    dto: UpdateUserRoleDto,
  ) {
    assertPermission(context, PermissionKey.USERS_UPDATE);

    if (context.userId === userId) {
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

      if (membership.roleId === dto.roleId.toLowerCase()) {
        return this.toUserResponse(membership, user, currentRole);
      }

      // Validates both tenant ownership and
      // authority over the proposed new role.
      const newRole = await this.assertCanManageRole(
        manager,
        context,
        dto.roleId,
      );

      membership.roleId = newRole.id;

      const savedMembership = await manager
        .getRepository(TenantMembership)
        .save(membership);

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
      context.userId === userId &&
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
    });
  }

  async remove(context: TenantAccessContext, userId: string): Promise<void> {
    assertPermission(context, PermissionKey.USERS_DELETE);

    if (context.userId === userId) {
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
    });
  }
}
