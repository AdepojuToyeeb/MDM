import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';

import { Role } from '../../entities/role.entity.js';
import { Tenant } from '../../entities/tenant.entity.js';
import { RolePermission } from '../../entities/role-permission.entity.js';

import {
  InvitationStatus,
  MembershipStatus,
  PermissionKey,
  PlatformRole,
  TenantStatus,
  UserStatus,
} from '../../constants/index.js';

import { EmailService } from '../email/email.service.js';

import type { CreateInvitationDto } from './dto/create-invitation.dto.js';
import { TenantAccessContext } from '../../common/types/tenants.type.js';
import {
  assertDelegation,
  assertPermission,
} from '../../common/utils/auth.util.js';
import {
  generateInvitationToken,
  hashInvitationToken,
} from '../../common/utils/invitation.util.js';
import { Invitation } from '../../entities/inviitation.entity.js';
import { PasswordService } from '../auth/services/password.service.js';
import { User } from '../../entities/user.entity.js';
import { TenantMembership } from '../../entities/tenant-membership.entity.js';
import { isUniqueViolation } from '../../database/utils/database-error.utils.js';
import { AcceptInvitationDto } from './dto/accept-invitation.dto.js';

import { lockActiveTenant } from '../../database/utils/active-tenant.js';

@Injectable()
export class InvitationsService {
  private readonly logger = new Logger(InvitationsService.name);

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly emailService: EmailService,
    private readonly configService: ConfigService,
    private readonly passwordService: PasswordService,
  ) {}

  private invalidInvitation(): BadRequestException {
    return new BadRequestException({
      message: 'This invitation is invalid or no longer available',
      code: 'INVITATION_UNAVAILABLE',
    });
  }

  private assertPendingInvitation(
    invitation: Invitation | null,
  ): asserts invitation is Invitation {
    if (
      !invitation ||
      invitation.status !== InvitationStatus.PENDING ||
      invitation.expiresAt.getTime() <= Date.now()
    ) {
      throw this.invalidInvitation();
    }
  }

  private async validateInviter(
    manager: EntityManager,
    invitation: Invitation,
  ): Promise<void> {
    const inviter = await manager.getRepository(User).findOne({
      where: {
        id: invitation.invitedBy,
        status: UserStatus.ACTIVE,
      },
      lock: {
        mode: 'pessimistic_read',
      },
    });

    if (!inviter) {
      throw this.invalidInvitation();
    }

    if (inviter.platformRole === PlatformRole.PLATFORM_ADMIN) {
      return;
    }

    const membership = await manager.getRepository(TenantMembership).findOne({
      where: {
        userId: inviter.id,
        tenantId: invitation.tenantId,
        status: MembershipStatus.ACTIVE,
      },
      lock: {
        mode: 'pessimistic_read',
      },
    });

    if (!membership) {
      throw this.invalidInvitation();
    }

    const inviterRole = await manager.getRepository(Role).findOne({
      where: {
        id: membership.roleId,
        tenantId: invitation.tenantId,
      },
      lock: {
        mode: 'pessimistic_read',
      },
    });

    if (!inviterRole) {
      throw this.invalidInvitation();
    }

    const availablePermissions = await this.getRolePermissionKeys(
      manager,
      inviterRole.id,
    );

    const requestedPermissions = await this.getRolePermissionKeys(
      manager,
      invitation.roleId,
    );

    const registeredKeys = new Set<string>(Object.values(PermissionKey));

    const effectivePermissions = new Set(
      availablePermissions.filter((key) => registeredKeys.has(key)),
    );

    const canInvite = effectivePermissions.has(PermissionKey.USERS_CREATE);

    const canDelegate = requestedPermissions.every((permission) =>
      effectivePermissions.has(permission),
    );

    if (!canInvite || !canDelegate) {
      throw this.invalidInvitation();
    }
  }

  private async getRolePermissionKeys(
    manager: EntityManager,
    roleId: string,
  ): Promise<string[]> {
    const assignments = await manager.getRepository(RolePermission).find({
      where: { roleId },
      relations: {
        permission: true,
      },
    });

    return assignments.map((assignment) => assignment.permission!.key);
  }

  private toInvitationResponse(invitation: Invitation) {
    const isExpired =
      invitation.status === InvitationStatus.PENDING &&
      invitation.expiresAt.getTime() <= Date.now();

    return {
      id: invitation.id,
      tenantId: invitation.tenantId,
      roleId: invitation.roleId,
      email: invitation.email,
      invitedBy: invitation.invitedBy,
      status: isExpired ? InvitationStatus.EXPIRED : invitation.status,
      expiresAt: invitation.expiresAt,
      acceptedAt: invitation.acceptedAt,
      createdAt: invitation.createdAt,
    };
  }

  private async sendInvitationEmail(
    invitation: Invitation,
    token: string,
  ): Promise<boolean> {
    try {
      const url = new URL(
        '/accept-invitation',
        this.configService.getOrThrow<string>('APP_WEB_URL'),
      );

      url.searchParams.set('token', token);

      await this.emailService.send({
        to: invitation.email,
        subject: 'MDM platform invitation',
        text: [
          'You have been invited to join the MDM platform.',
          '',
          'Open this link to create your account:',
          url.toString(),
          '',
          'This invitation expires in 24 hours.',
        ].join('\n'),
      });

      return true;
    } catch {
      this.logger.warn(
        `Email sending could not be confirmed for invitation ${invitation.id}`,
      );

      return false;
    }
  }

  async create(context: TenantAccessContext, dto: CreateInvitationDto) {
    assertPermission(context, PermissionKey.USERS_CREATE);

    const token = generateInvitationToken();
    const tokenHash = hashInvitationToken(token);

    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const invitationUrl = new URL(
      '/accept-invitation',
      this.configService.getOrThrow<string>('APP_WEB_URL'),
    );

    invitationUrl.searchParams.set('token', token);

    const invitation = await this.dataSource.transaction(async (manager) => {
      await lockActiveTenant(manager, context.tenantId);

      const role = await manager.getRepository(Role).findOne({
        where: {
          id: dto.roleId,
          tenantId: context.tenantId,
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

      const assignments = await manager.getRepository(RolePermission).find({
        where: {
          roleId: role.id,
        },
        relations: {
          permission: true,
        },
      });

      const permissionKeys = assignments.map(
        (assignment) => assignment.permission!.key,
      );

      assertDelegation(context, permissionKeys);

      const repository = manager.getRepository(Invitation);

      const record = repository.create({
        tenantId: context.tenantId,
        roleId: role.id,
        email: dto.email,
        tokenHash,
        invitedBy: context.userId,
        expiresAt,
        acceptedAt: null,
        status: InvitationStatus.PENDING,
      });

      return repository.save(record);
    });

    const emailAccepted = await this.sendInvitationEmail(invitation, token);

    return {
      ...this.toInvitationResponse(invitation),
      emailAccepted,
    };
  }

  async resend(context: TenantAccessContext, id: string) {
    assertPermission(context, PermissionKey.USERS_CREATE);

    const token = generateInvitationToken();
    const tokenHash = hashInvitationToken(token);

    const invitation = await this.dataSource.transaction(async (manager) => {
      await lockActiveTenant(manager, context.tenantId);
      const repository = manager.getRepository(Invitation);

      const existingInvitation = await repository.findOne({
        where: {
          id,
          tenantId: context.tenantId,
        },
        lock: {
          mode: 'pessimistic_write',
        },
      });

      if (!existingInvitation) {
        throw new NotFoundException({
          message: 'Invitation not found',
          code: 'INVITATION_NOT_FOUND',
        });
      }

      if (
        existingInvitation.status !== InvitationStatus.PENDING &&
        existingInvitation.status !== InvitationStatus.EXPIRED
      ) {
        throw new ConflictException({
          message: 'This invitation cannot be resent',
          code: 'INVITATION_NOT_RESENDABLE',
        });
      }

      const role = await manager.getRepository(Role).findOne({
        where: {
          id: existingInvitation.roleId,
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

      const permissions = await this.getRolePermissionKeys(manager, role.id);

      assertDelegation(context, permissions);

      existingInvitation.tokenHash = tokenHash;
      existingInvitation.expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      existingInvitation.status = InvitationStatus.PENDING;
      existingInvitation.invitedBy = context.userId;

      return repository.save(existingInvitation);
    });

    const emailAccepted = await this.sendInvitationEmail(invitation, token);

    return {
      ...this.toInvitationResponse(invitation),
      emailAccepted,
    };
  }

  async accept(dto: AcceptInvitationDto) {
    const tokenHash = hashInvitationToken(dto.token);

    const invitation = await this.dataSource
      .getRepository(Invitation)
      .findOneBy({
        tokenHash,
      });

    this.assertPendingInvitation(invitation);

    const passwordHash = await this.passwordService.hash(dto.password);

    try {
      return await this.dataSource.transaction(
        'READ COMMITTED',
        async (manager) => {
          const invitationRepository = manager.getRepository(Invitation);

          const lockedInvitation = await invitationRepository.findOne({
            where: {
              tokenHash,
            },
            lock: {
              mode: 'pessimistic_write',
            },
          });

          this.assertPendingInvitation(lockedInvitation);

          const tenant = await manager.getRepository(Tenant).findOne({
            where: {
              id: lockedInvitation.tenantId,
              status: TenantStatus.ACTIVE,
            },
            lock: {
              mode: 'pessimistic_read',
            },
          });

          if (!tenant) {
            throw this.invalidInvitation();
          }

          const role = await manager.getRepository(Role).findOne({
            where: {
              id: lockedInvitation.roleId,
              tenantId: lockedInvitation.tenantId,
            },
            lock: {
              mode: 'pessimistic_read',
            },
          });

          if (!role) {
            throw this.invalidInvitation();
          }

          await this.validateInviter(manager, lockedInvitation);

          // Recheck expiration after acquiring locks.
          this.assertPendingInvitation(lockedInvitation);

          const userRepository = manager.getRepository(User);

          const user = userRepository.create({
            firstName: dto.firstName,
            lastName: dto.lastName,
            email: lockedInvitation.email,
            passwordHash,
            platformRole: PlatformRole.NONE,
            status: UserStatus.ACTIVE,
          });

          const savedUser = await userRepository.save(user);

          await manager.getRepository(TenantMembership).insert({
            userId: savedUser.id,
            tenantId: lockedInvitation.tenantId,
            roleId: lockedInvitation.roleId,
            status: MembershipStatus.ACTIVE,
          });

          await invitationRepository.update(
            { id: lockedInvitation.id },
            {
              status: InvitationStatus.ACCEPTED,
              acceptedAt: new Date(),
            },
          );

          return {
            id: savedUser.id,
            firstName: savedUser.firstName,
            lastName: savedUser.lastName,
            email: savedUser.email,
            tenantId: lockedInvitation.tenantId,
            status: savedUser.status,
          };
        },
      );
    } catch (error: unknown) {
      if (isUniqueViolation(error, 'uq_users_email')) {
        throw new ConflictException({
          message: 'This invitation is no longer available',
          code: 'INVITATION_UNAVAILABLE',
        });
      }

      throw error;
    }
  }

  async findAll(context: TenantAccessContext, page = 1, limit = 20) {
    assertPermission(context, PermissionKey.USERS_READ);

    const [invitations, total] = await this.dataSource
      .getRepository(Invitation)
      .findAndCount({
        where: {
          tenantId: context.tenantId,
        },
        order: {
          createdAt: 'DESC',
          id: 'ASC',
        },
        skip: (page - 1) * limit,
        take: limit,
      });

    return {
      items: invitations.map((invitation) =>
        this.toInvitationResponse(invitation),
      ),
      total,
      page,
      limit,
    };
  }

  async findOne(context: TenantAccessContext, id: string) {
    assertPermission(context, PermissionKey.USERS_READ);

    const invitation = await this.dataSource
      .getRepository(Invitation)
      .findOneBy({
        id,
        tenantId: context.tenantId,
      });

    if (!invitation) {
      throw new NotFoundException({
        message: 'Invitation not found',
        code: 'INVITATION_NOT_FOUND',
      });
    }

    return this.toInvitationResponse(invitation);
  }

  async revoke(context: TenantAccessContext, id: string): Promise<void> {
    assertPermission(context, PermissionKey.USERS_CREATE);

    await this.dataSource.transaction(async (manager) => {
      await lockActiveTenant(manager, context.tenantId);
      const repository = manager.getRepository(Invitation);

      const invitation = await repository.findOne({
        where: {
          id,
          tenantId: context.tenantId,
        },
        lock: {
          mode: 'pessimistic_write',
        },
      });

      if (!invitation) {
        throw new NotFoundException({
          message: 'Invitation not found',
          code: 'INVITATION_NOT_FOUND',
        });
      }

      if (invitation.status === InvitationStatus.REVOKED) {
        return;
      }

      if (invitation.status !== InvitationStatus.PENDING) {
        throw new ConflictException({
          message: 'This invitation cannot be revoked',
          code: 'INVITATION_NOT_REVOCABLE',
        });
      }

      const permissions = await this.getRolePermissionKeys(
        manager,
        invitation.roleId,
      );

      assertDelegation(context, permissions);

      await repository.update(
        { id: invitation.id },
        { status: InvitationStatus.REVOKED },
      );
    });
  }
}
