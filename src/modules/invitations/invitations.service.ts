import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';

import {
  DataSource,
  MoreThan,
  Not,
  type EntityManager,
} from 'typeorm';

import { Role } from '../../entities/role.entity.js';
import { Tenant } from '../../entities/tenant.entity.js';
import { RolePermission } from '../../entities/role-permission.entity.js';
import { Invitation } from '../../entities/inviitation.entity.js';
import { User } from '../../entities/user.entity.js';
import { TenantMembership } from '../../entities/tenant-membership.entity.js';

import {
  InvitationStatus,
  MembershipStatus,
  PermissionKey,
  PlatformRole,
  TenantStatus,
  UserStatus,
} from '../../constants/index.js';

import { EmailService } from '../email/email.service.js';
import { PasswordService } from '../auth/services/password.service.js';

import type {
  CreateInvitationDto,
} from './dto/create-invitation.dto.js';

import type {
  AcceptInvitationDto,
} from './dto/accept-invitation.dto.js';

import type {
  TenantAccessContext,
  ReadScope,
} from '../../common/types/tenants.type.js';

import {
  assertDelegation,
  assertPermission,
} from '../../common/utils/auth.util.js';

import {
  generateInvitationToken,
  hashInvitationToken,
} from '../../common/utils/invitation.util.js';

import {
  isUniqueViolation,
} from '../../database/utils/database-error.utils.js';

import {
  lockActiveTenant,
} from '../../database/utils/active-tenant.js';

@Injectable()
export class InvitationsService {
  private readonly logger = new Logger(
    InvitationsService.name,
  );

  private readonly invitationTtlMs =
    24 * 60 * 60 * 1000;

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,

    private readonly emailService: EmailService,
    private readonly configService: ConfigService,
    private readonly passwordService: PasswordService,
  ) {}

  private invalidInvitation(): BadRequestException {
    return new BadRequestException({
      message:
        'This invitation is invalid or no longer available',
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

  private async lockTenantForInvitation(
    manager: EntityManager,
    tenantId: string,
  ): Promise<void> {
    const tenant = await manager
      .getRepository(Tenant)
      .findOne({
        where: {
          id: tenantId,
          status: TenantStatus.ACTIVE,
        },
        lock: {
          mode: 'pessimistic_write',
        },
      });

    if (!tenant) {
      throw new NotFoundException({
        message: 'Active tenant not found',
        code: 'TENANT_NOT_FOUND',
      });
    }
  }

  private async assertNoPendingInvitation(
    manager: EntityManager,
    tenantId: string,
    email: string,
    excludeInvitationId?: string,
  ): Promise<void> {
    const exists = await manager
      .getRepository(Invitation)
      .existsBy({
        tenantId,
        email,
        status: InvitationStatus.PENDING,
        expiresAt: MoreThan(new Date()),
        ...(excludeInvitationId && {
          id: Not(excludeInvitationId),
        }),
      });

    if (exists) {
      throw new ConflictException({
        message:
          'A pending invitation already exists for this email',
        code: 'INVITATION_ALREADY_PENDING',
      });
    }
  }

  private async assertRecipientEligible(
    manager: EntityManager,
    email: string,
  ): Promise<void> {
    const user = await manager
      .getRepository(User)
      .findOne({
        where: { email },
        withDeleted: true,
      });

    if (!user) {
      return;
    }

    if (
      user.deletedAt ||
      user.status !== UserStatus.ACTIVE ||
      user.platformRole !== PlatformRole.NONE
    ) {
      throw new ConflictException({
        message:
          'This recipient is not eligible for an invitation',
        code: 'RECIPIENT_NOT_ELIGIBLE',
      });
    }

    const membership = await manager
      .getRepository(TenantMembership)
      .findOne({
        where: {
          userId: user.id,
        },
        withDeleted: true,
      });

    if (membership) {
      throw new ConflictException({
        message:
          'This recipient is not eligible for an invitation',
        code: 'RECIPIENT_NOT_ELIGIBLE',
      });
    }
  }

  private async getRolePermissionKeys(
    manager: EntityManager,
    roleId: string,
  ): Promise<string[]> {
    const assignments = await manager
      .getRepository(RolePermission)
      .find({
        where: {
          roleId,
        },
        relations: {
          permission: true,
        },
      });

    return assignments.map(
      (assignment) => assignment.permission!.key,
    );
  }

  private async validateInviter(
    manager: EntityManager,
    invitation: Invitation,
  ): Promise<void> {
    const inviter = await manager
      .getRepository(User)
      .findOne({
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

    if (
      inviter.platformRole === PlatformRole.PLATFORM_ADMIN
    ) {
      return;
    }

    const membership = await manager
      .getRepository(TenantMembership)
      .findOne({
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

    const inviterRole = await manager
      .getRepository(Role)
      .findOne({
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

    const availablePermissions =
      await this.getRolePermissionKeys(
        manager,
        inviterRole.id,
      );

    const requestedPermissions =
      await this.getRolePermissionKeys(
        manager,
        invitation.roleId,
      );

    const registeredKeys = new Set<string>(
      Object.values(PermissionKey),
    );

    const effectivePermissions = new Set(
      availablePermissions.filter(
        (key) => registeredKeys.has(key),
      ),
    );

    const canInvite = effectivePermissions.has(
      PermissionKey.USERS_CREATE,
    );

    const canDelegate = requestedPermissions.every(
      (permission) =>
        effectivePermissions.has(permission),
    );

    if (!canInvite || !canDelegate) {
      throw this.invalidInvitation();
    }
  }

  private toInvitationResponse(
    invitation: Invitation,
  ) {
    const isExpired =
      invitation.status === InvitationStatus.PENDING &&
      invitation.expiresAt.getTime() <= Date.now();

    return {
      id: invitation.id,
      tenantId: invitation.tenantId,
      roleId: invitation.roleId,
      email: invitation.email,
      invitedBy: invitation.invitedBy,

      status: isExpired
        ? InvitationStatus.EXPIRED
        : invitation.status,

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
        this.configService.getOrThrow<string>(
          'APP_WEB_URL',
        ),
      );

      url.searchParams.set('token', token);

      await this.emailService.send({
        to: invitation.email,
        subject: 'MDM platform invitation',
        text: [
          'You have been invited to join the MDM platform.',
          '',
          'Open this link to accept your invitation:',
          url.toString(),
          '',
          'This invitation expires in 24 hours.',
        ].join('\n'),
      });

      return true;
    } catch (error: unknown) {
      this.logger.warn({
        message: 'Email sending could not be confirmed',
        invitationId: invitation.id,
        error: error instanceof Error ? error.name : 'UnknownError',
      });

      return false;
    }
  }

  async create(
    context: TenantAccessContext,
    dto: CreateInvitationDto,
  ) {
    assertPermission(
      context,
      PermissionKey.USERS_CREATE,
    );

    const email = dto.email.trim().toLowerCase();

    const token = generateInvitationToken();
    const tokenHash = hashInvitationToken(token);

    const invitation =
      await this.dataSource.transaction(
        async (manager) => {
          await this.lockTenantForInvitation(
            manager,
            context.tenantId,
          );

          const role = await manager
            .getRepository(Role)
            .findOne({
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

          const permissions =
            await this.getRolePermissionKeys(
              manager,
              role.id,
            );

          assertDelegation(context, permissions);

          await this.assertNoPendingInvitation(
            manager,
            context.tenantId,
            email,
          );

          await this.assertRecipientEligible(
            manager,
            email,
          );

          const repository =
            manager.getRepository(Invitation);

          const record = repository.create({
            tenantId: context.tenantId,
            roleId: role.id,
            email,
            tokenHash,
            invitedBy: context.userId,

            expiresAt: new Date(
              Date.now() + this.invitationTtlMs,
            ),

            acceptedAt: null,
            status: InvitationStatus.PENDING,
          });

          return repository.save(record);
        },
      );

    const emailAccepted =
      await this.sendInvitationEmail(
        invitation,
        token,
      );

    return {
      ...this.toInvitationResponse(invitation),
      emailAccepted,
    };
  }

  async findAll(
    context: ReadScope,
    page = 1,
    limit = 20,
  ) {
    assertPermission(
      context,
      PermissionKey.USERS_READ,
    );

    const query = this.dataSource
      .getRepository(Invitation)
      .createQueryBuilder('invitation')
      .innerJoinAndSelect(
        'invitation.tenant',
        'tenant',
      )
      .where('tenant.deletedAt IS NULL');

    if (context.kind !== 'global') {
      query.andWhere(
        'invitation.tenantId = :tenantId',
        {
          tenantId: context.tenantId,
        },
      );
    }

    const [invitations, total] = await query
      .orderBy(
        'invitation.createdAt',
        'DESC',
      )
      .addOrderBy(
        'invitation.id',
        'ASC',
      )
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      items: invitations.map((invitation) => ({
        ...this.toInvitationResponse(invitation),

        tenant: {
          id: invitation.tenantId,
          name: invitation.tenant!.name,
        },
      })),

      total,
      page,
      limit,
    };
  }

  async findOne(
    context: TenantAccessContext,
    id: string,
  ) {
    assertPermission(
      context,
      PermissionKey.USERS_READ,
    );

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

  async resend(
    context: TenantAccessContext,
    id: string,
  ) {
    assertPermission(
      context,
      PermissionKey.USERS_CREATE,
    );

    const token = generateInvitationToken();
    const tokenHash = hashInvitationToken(token);

    const invitation =
      await this.dataSource.transaction(
        async (manager) => {
          await this.lockTenantForInvitation(
            manager,
            context.tenantId,
          );

          const repository =
            manager.getRepository(Invitation);

          const existingInvitation =
            await repository.findOne({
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
            existingInvitation.status !==
              InvitationStatus.PENDING &&
            existingInvitation.status !==
              InvitationStatus.EXPIRED
          ) {
            throw new ConflictException({
              message:
                'This invitation cannot be resent',
              code: 'INVITATION_NOT_RESENDABLE',
            });
          }

          const role = await manager
            .getRepository(Role)
            .findOne({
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

          const permissions =
            await this.getRolePermissionKeys(
              manager,
              role.id,
            );

          assertDelegation(context, permissions);

          await this.assertRecipientEligible(
            manager,
            existingInvitation.email,
          );

          await this.assertNoPendingInvitation(
            manager,
            context.tenantId,
            existingInvitation.email,
            existingInvitation.id,
          );

          existingInvitation.tokenHash = tokenHash;

          existingInvitation.expiresAt = new Date(
            Date.now() + this.invitationTtlMs,
          );

          existingInvitation.status =
            InvitationStatus.PENDING;

          existingInvitation.invitedBy =
            context.userId;

          return repository.save(
            existingInvitation,
          );
        },
      );

    const emailAccepted =
      await this.sendInvitationEmail(
        invitation,
        token,
      );

    return {
      ...this.toInvitationResponse(invitation),
      emailAccepted,
    };
  }

  async revoke(
    context: TenantAccessContext,
    id: string,
  ): Promise<void> {
    assertPermission(
      context,
      PermissionKey.USERS_CREATE,
    );

    await this.dataSource.transaction(
      async (manager) => {
        await lockActiveTenant(
          manager,
          context.tenantId,
        );

        const repository =
          manager.getRepository(Invitation);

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

        if (
          invitation.status === InvitationStatus.REVOKED
        ) {
          return;
        }

        if (
          invitation.status !== InvitationStatus.PENDING
        ) {
          throw new ConflictException({
            message:
              'This invitation cannot be revoked',
            code: 'INVITATION_NOT_REVOCABLE',
          });
        }

        // Include deleted roles so an outstanding
        // invitation can still be revoked.
        const role = await manager
          .getRepository(Role)
          .findOne({
            where: {
              id: invitation.roleId,
              tenantId: context.tenantId,
            },
            withDeleted: true,
            lock: {
              mode: 'pessimistic_read',
            },
          });

        if (!role) {
          throw this.invalidInvitation();
        }

        const permissions =
          await this.getRolePermissionKeys(
            manager,
            role.id,
          );

        assertDelegation(context, permissions);

        await repository.update(
          {
            id: invitation.id,
            tenantId: context.tenantId,
          },
          {
            status: InvitationStatus.REVOKED,
          },
        );
      },
    );
  }

  async accept(dto: AcceptInvitationDto) {
    const tokenHash = hashInvitationToken(dto.token);

    const invitation = await this.dataSource
      .getRepository(Invitation)
      .findOneBy({ tokenHash });

    this.assertPendingInvitation(invitation);

    // Determine whether this is a new or
    // existing account before starting a transaction.
    const existingUser = await this.dataSource
      .getRepository(User)
      .createQueryBuilder('user')
      .withDeleted()
      .addSelect('user.passwordHash')
      .where('user.email = :email', {
        email: invitation.email,
      })
      .getOne();

    let newPasswordHash: string | undefined;

    if (existingUser) {
      if (
        existingUser.deletedAt ||
        existingUser.status !== UserStatus.ACTIVE ||
        existingUser.platformRole !== PlatformRole.NONE
      ) {
        throw this.invalidInvitation();
      }

      const passwordMatches =
        await this.passwordService.verify(
          dto.password,
          existingUser.passwordHash,
        );

      if (!passwordMatches) {
        throw this.invalidInvitation();
      }
    } else {
      if (!dto.firstName || !dto.lastName) {
        throw new BadRequestException({
          message:
            'First name and last name are required for new accounts',
          code: 'INVITATION_PROFILE_REQUIRED',
        });
      }

      if (Array.from(dto.password).length < 12) {
        throw new BadRequestException({
          message:
            'Password must contain at least 12 characters',
          code: 'PASSWORD_TOO_SHORT',
        });
      }

      newPasswordHash =
        await this.passwordService.hash(dto.password);
    }

    try {
      return await this.dataSource.transaction(
        'READ COMMITTED',
        async (manager) => {
          const invitationRepository =
            manager.getRepository(Invitation);

          const userRepository =
            manager.getRepository(User);

          const membershipRepository =
            manager.getRepository(TenantMembership);

          // Lock tenant first, consistently with
          // invitation creation, resend and revocation.
          const tenant = await manager
            .getRepository(Tenant)
            .findOne({
              where: {
                id: invitation.tenantId,
                status: TenantStatus.ACTIVE,
              },
              lock: {
                mode: 'pessimistic_read',
              },
            });

          if (!tenant) {
            throw this.invalidInvitation();
          }

          const lockedInvitation =
            await invitationRepository.findOne({
              where: {
                id: invitation.id,
                tenantId: tenant.id,
                tokenHash,
              },
              lock: {
                mode: 'pessimistic_write',
              },
            });

          this.assertPendingInvitation(
            lockedInvitation,
          );

          const role = await manager
            .getRepository(Role)
            .findOne({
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

          await this.validateInviter(
            manager,
            lockedInvitation,
          );

          let savedUser: User;

          if (existingUser) {
            const currentUser = await userRepository
              .createQueryBuilder('user')
              .withDeleted()
              .addSelect('user.passwordHash')
              .where('user.id = :id', {
                id: existingUser.id,
              })
              .andWhere('user.email = :email', {
                email: lockedInvitation.email,
              })
              .setLock('pessimistic_write')
              .getOne();

            // Ensure the account did not change
            // after password verification.
            if (
              !currentUser ||
              currentUser.deletedAt ||
              currentUser.status !== UserStatus.ACTIVE ||
              currentUser.platformRole !== PlatformRole.NONE ||
              currentUser.passwordHash !==
                existingUser.passwordHash
            ) {
              throw this.invalidInvitation();
            }

            const existingMembership =
              await membershipRepository.findOne({
                where: {
                  userId: currentUser.id,
                },
                withDeleted: true,
              });

            if (existingMembership) {
              throw this.invalidInvitation();
            }

            // Preserve the existing account.
            savedUser = currentUser;
          } else {
            if (
              !dto.firstName ||
              !dto.lastName ||
              !newPasswordHash
            ) {
              throw this.invalidInvitation();
            }

            const user = userRepository.create({
              firstName: dto.firstName,
              lastName: dto.lastName,
              email: lockedInvitation.email,
              passwordHash: newPasswordHash,
              platformRole: PlatformRole.NONE,
              status: UserStatus.ACTIVE,
            });

            savedUser = await userRepository.save(user);
          }

          // Recheck expiry after all required locks
          // and account validations.
          this.assertPendingInvitation(
            lockedInvitation,
          );

          await membershipRepository.insert({
            userId: savedUser.id,
            tenantId: lockedInvitation.tenantId,
            roleId: lockedInvitation.roleId,
            status: MembershipStatus.ACTIVE,
          });

          await invitationRepository.update(
            {
              id: lockedInvitation.id,
              tenantId: lockedInvitation.tenantId,
            },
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
      if (
        isUniqueViolation(
          error,
          'uq_users_email',
        ) ||
        isUniqueViolation(
          error,
          'REL_7427b391abdef33b40124c1582',
        )
      ) {
        throw new ConflictException({
          message:
            'This invitation is no longer available',
          code: 'INVITATION_UNAVAILABLE',
        });
      }

      throw error;
    }
  }
}