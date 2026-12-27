import { sameUuid } from '../../common/utils/uuid.util.js';
import { AuditService } from '../audit-logs/audit.service.js';
import {
  AuditAction,
  AuditActorType,
  AuditResourceType,
} from '../../constants/index.js';
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';

import { InjectDataSource } from '@nestjs/typeorm';

import { DataSource, IsNull, type EntityManager } from 'typeorm';

import { User } from '../../entities/user.entity.js';
import { TenantMembership } from '../../entities/tenant-membership.entity.js';
import { AuthSession } from '../../entities/auth-session.entity.js';
import { PasswordResetToken } from '../../entities/password-reset-token.entity.js';

import { SystemRole, UserStatus } from '../../constants/index.js';

import type { AuthenticatedIdentity } from '../../common/types/auth.type.js';

import type { UpdateAccountStatusDto } from './dto/update-account-status.dto.js';

@Injectable()
export class AccountsService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
  ) {}

  private assertSystemAccess(identity: AuthenticatedIdentity): void {
    if (identity.systemRole !== SystemRole.SYSTEM_ADMIN) {
      throw new ForbiddenException({
        message: 'System administrator access required',
        code: 'SYSTEM_ACCESS_REQUIRED',
      });
    }
  }

  private accountsQuery() {
    return this.dataSource
      .getRepository(User)
      .createQueryBuilder('user')
      .leftJoinAndSelect(
        'user.membership',
        'membership',
        'membership.deletedAt IS NULL',
      )
      .leftJoinAndSelect(
        'membership.tenant',
        'tenant',
        'tenant.deletedAt IS NULL',
      )
      .leftJoinAndSelect('membership.role', 'role', 'role.deletedAt IS NULL')
      .where('user.deletedAt IS NULL');
  }

  private toAccountResponse(user: User) {
    const membership = user.membership;

    return {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      systemRole: user.systemRole,
      status: user.status,

      membership: membership
        ? {
            id: membership.id,
            tenantId: membership.tenantId,
            status: membership.status,

            tenant: membership.tenant
              ? {
                  id: membership.tenant.id,
                  name: membership.tenant.name,
                }
              : null,

            role: membership.role
              ? {
                  id: membership.role.id,
                  name: membership.role.name,
                }
              : null,
          }
        : null,

      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  private async lockSystemAdministrators(
    manager: EntityManager,
  ): Promise<User[]> {
    return manager
      .getRepository(User)
      .createQueryBuilder('user')
      .where('user.systemRole = :role', {
        role: SystemRole.SYSTEM_ADMIN,
      })
      .orderBy('user.id', 'ASC')
      .setLock('pessimistic_write')
      .getMany();
  }

  private async findAccountForUpdate(
    manager: EntityManager,
    identity: AuthenticatedIdentity,
    userId: string,
  ) {
    // Lock administrators in a consistent order
    // before locking any individual target user.
    const administrators = await this.lockSystemAdministrators(manager);

    const actor = administrators.find(
      (administrator) => sameUuid(administrator.id, identity.userId),
    );

    // Revalidate the caller inside the transaction.
    if (!actor || actor.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException({
        message: 'System administrator access required',
        code: 'SYSTEM_ACCESS_REQUIRED',
      });
    }

    const normalizedUserId = userId.toLowerCase();

    const administrator = administrators.find(
      (account) => account.id === normalizedUserId,
    );

    const user =
      administrator ??
      (await manager.getRepository(User).findOne({
        where: {
          id: normalizedUserId,
        },
        lock: {
          mode: 'pessimistic_write',
        },
      }));

    if (!user) {
      throw new NotFoundException({
        message: 'Account not found',
        code: 'ACCOUNT_NOT_FOUND',
      });
    }

    return {
      user,
      administrators,
    };
  }

  private assertNotLastAdministrator(user: User, administrators: User[]): void {
    if (
      user.systemRole !== SystemRole.SYSTEM_ADMIN ||
      user.status !== UserStatus.ACTIVE
    ) {
      return;
    }

    const activeCount = administrators.filter(
      (administrator) => administrator.status === UserStatus.ACTIVE,
    ).length;

    if (activeCount <= 1) {
      throw new ConflictException({
        message:
          'The last active system administrator cannot be suspended or removed',
        code: 'LAST_SYSTEM_ADMIN',
      });
    }
  }

  private async revokeCredentials(
    manager: EntityManager,
    userId: string,
  ): Promise<void> {
    const revokedAt = new Date();

    await manager.getRepository(AuthSession).update(
      {
        userId,
        revokedAt: IsNull(),
      },
      {
        revokedAt,
      },
    );

    await manager.getRepository(PasswordResetToken).update(
      {
        userId,
        usedAt: IsNull(),
        revokedAt: IsNull(),
      },
      {
        revokedAt,
      },
    );
  }

  async findAll(
    identity: AuthenticatedIdentity,
    page = 1,
    limit = 20,
    systemRole?: SystemRole,
  ) {
    this.assertSystemAccess(identity);

    const query = this.accountsQuery();

    if (systemRole !== undefined) {
      query.andWhere('user.systemRole = :systemRole', { systemRole });
    }

    const [accounts, total] = await query
      .orderBy('user.createdAt', 'DESC')
      .addOrderBy('user.id', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data: accounts.map((account) => this.toAccountResponse(account)),
      total,
      page,
      limit,
    };
  }

  async findOne(identity: AuthenticatedIdentity, userId: string) {
    this.assertSystemAccess(identity);

    const account = await this.accountsQuery()
      .andWhere('user.id = :userId', {
        userId,
      })
      .getOne();

    if (!account) {
      throw new NotFoundException({
        message: 'Account not found',
        code: 'ACCOUNT_NOT_FOUND',
      });
    }

    return this.toAccountResponse(account);
  }

  async updateStatus(
    identity: AuthenticatedIdentity,
    userId: string,
    dto: UpdateAccountStatusDto,
  ): Promise<void> {
    this.assertSystemAccess(identity);

    if (
      sameUuid(identity.userId, userId) &&
      dto.status === UserStatus.SUSPENDED
    ) {
      throw new ForbiddenException({
        message: 'You cannot suspend your own account',
        code: 'SELF_SUSPENSION_NOT_ALLOWED',
      });
    }

    await this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const { user, administrators } = await this.findAccountForUpdate(
        manager,
        identity,
        userId,
      );

      if (dto.status === UserStatus.SUSPENDED) {
        this.assertNotLastAdministrator(user, administrators);

        await this.revokeCredentials(manager, user.id);
      }

      if (user.status === dto.status) {
        return;
      }

      await manager
        .getRepository(User)
        .update({ id: user.id }, { status: dto.status });
      await this.auditService.record(manager, {
        tenantId: null,
        actorId: identity.userId,
        actorType: AuditActorType.USER,
        action:
          dto.status === UserStatus.SUSPENDED
            ? AuditAction.ACCOUNT_SUSPENDED
            : AuditAction.ACCOUNT_REACTIVATED,
        resourceType: AuditResourceType.ACCOUNT,
        resourceId: user.id,
        requestId: identity.requestId,
        metadata: { previousStatus: user.status, newStatus: dto.status },
      });
    });
  }

  async remove(identity: AuthenticatedIdentity, userId: string): Promise<void> {
    this.assertSystemAccess(identity);

    if (sameUuid(identity.userId, userId)) {
      throw new ForbiddenException({
        message: 'You cannot remove your own account',
        code: 'SELF_REMOVAL_NOT_ALLOWED',
      });
    }

    await this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const { user, administrators } = await this.findAccountForUpdate(
        manager,
        identity,
        userId,
      );

      this.assertNotLastAdministrator(user, administrators);

      await this.revokeCredentials(manager, user.id);

      // Remove the associated membership,
      // while preserving its historical record.
      await manager.getRepository(TenantMembership).softDelete({
        userId: user.id,
        deletedAt: IsNull(),
      });

      await manager.getRepository(User).softDelete({ id: user.id });
      await this.auditService.record(manager, {
        tenantId: null,
        actorId: identity.userId,
        actorType: AuditActorType.USER,
        action: AuditAction.ACCOUNT_DELETED,
        resourceType: AuditResourceType.ACCOUNT,
        resourceId: user.id,
        requestId: identity.requestId,
      });
    });
  }
}
