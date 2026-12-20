import { AuditService } from '../../audit-logs/audit.service.js';
import {
  AuditAction,
  AuditActorType,
  AuditResourceType,
} from '../../../constants/index.js';
import type { AuthenticatedIdentity } from '../../../common/types/auth.type.js';
import {
  Injectable,
  Logger,
  BadRequestException,
  UnauthorizedException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';

import { DataSource, IsNull, MoreThan, type EntityManager } from 'typeorm';

import { randomBytes, createHash } from 'node:crypto';

import { User } from '../../../entities/user.entity.js';
import { AuthSession } from '../../../entities/auth-session.entity.js';
import { PasswordResetToken } from '../../../entities/password-reset-token.entity.js';

import { UserStatus } from '../../../constants/index.js';

import { PasswordService } from './password.service.js';
import { EmailService } from '../../email/email.service.js';

import type { ChangePasswordDto } from '../dto/change-password.dto.js';

import type { ForgotPasswordDto } from '../dto/forgot-password.dto.js';

import type { ResetPasswordDto } from '../dto/reset-password.dto.js';

@Injectable()
export class PasswordManagementService {
  private readonly logger = new Logger(PasswordManagementService.name);

  private readonly resetTokenTtlMs = 15 * 60 * 1000;

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,

    private readonly passwordService: PasswordService,
    private readonly emailService: EmailService,
    private readonly configService: ConfigService,
  ) {}

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private invalidResetToken(): BadRequestException {
    return new BadRequestException({
      message: 'Invalid or expired password reset token',
      code: 'INVALID_RESET_TOKEN',
    });
  }

  private assertValidResetToken(
    token: PasswordResetToken | null,
  ): asserts token is PasswordResetToken {
    if (
      !token ||
      token.usedAt ||
      token.revokedAt ||
      token.expiresAt.getTime() <= Date.now()
    ) {
      throw this.invalidResetToken();
    }
  }

  private async revokeSessions(
    manager: EntityManager,
    userId: string,
  ): Promise<number> {
    const result = await manager.getRepository(AuthSession).update(
      {
        userId,
        revokedAt: IsNull(),
      },
      {
        revokedAt: new Date(),
      },
    );
    return result.affected ?? 0;
  }

  private async revokeResetTokens(
    manager: EntityManager,
    userId: string,
  ): Promise<number> {
    const result = await manager.getRepository(PasswordResetToken).update(
      {
        userId,
        usedAt: IsNull(),
        revokedAt: IsNull(),
      },
      {
        revokedAt: new Date(),
      },
    );
    return result.affected ?? 0;
  }

  private async sendResetEmail(email: string, token: string): Promise<void> {
    const url = new URL(
      '/reset-password',
      this.configService.getOrThrow<string>('APP_WEB_URL'),
    );

    url.searchParams.set('token', token);

    await this.emailService.send({
      to: email,
      subject: 'Reset your MDM password',
      text: [
        'A password reset was requested for your account.',
        '',
        'Open this link to reset your password:',
        url.toString(),
        '',
        'This link expires in 15 minutes.',
        '',
        'If you did not request this reset, you can disregard this email.',
      ].join('\n'),
    });
  }

  async forgotPassword(dto: ForgotPasswordDto): Promise<void> {
    const email = dto.email.trim().toLowerCase();

    const token = randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(token);

    const recipient = await this.dataSource.transaction(async (manager) => {
      const user = await manager.getRepository(User).findOne({
        where: {
          email,
          status: UserStatus.ACTIVE,
        },
        lock: {
          mode: 'pessimistic_write',
        },
      });

      if (!user) {
        return null;
      }

      // Invalidate previously issued reset tokens.
      await this.revokeResetTokens(manager, user.id);

      const repository = manager.getRepository(PasswordResetToken);

      const resetToken = repository.create({
        userId: user.id,
        tokenHash,

        expiresAt: new Date(Date.now() + this.resetTokenTtlMs),

        usedAt: null,
        revokedAt: null,
      });

      await repository.save(resetToken);

      return {
        id: user.id,
        email: user.email,
      };
    });

    if (!recipient) {
      return;
    }

    try {
      await this.sendResetEmail(recipient.email, token);
    } catch {
      // Never log the token or the reset URL.
      this.logger.warn(
        `Password reset email could not be confirmed for user ${recipient.id}`,
      );
    }
  }

  async changePassword(
    identity: AuthenticatedIdentity,
    dto: ChangePasswordDto,
  ): Promise<void> {
    const { userId, sessionId } = identity;
    const user = await this.dataSource
      .getRepository(User)
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.id = :userId', {
        userId,
      })
      .andWhere('user.status = :status', {
        status: UserStatus.ACTIVE,
      })
      .getOne();

    if (!user) {
      throw new UnauthorizedException({
        message: 'Authentication required',
        code: 'UNAUTHENTICATED',
      });
    }

    const passwordMatches = await this.passwordService.verify(
      dto.currentPassword,
      user.passwordHash,
    );

    if (!passwordMatches) {
      throw new UnauthorizedException({
        message: 'Current password is incorrect',
        code: 'INVALID_CURRENT_PASSWORD',
      });
    }

    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException({
        message: 'New password must differ from the current password',
        code: 'PASSWORD_UNCHANGED',
      });
    }

    const newPasswordHash = await this.passwordService.hash(dto.newPassword);

    await this.dataSource.transaction(async (manager) => {
      const userRepository = manager.getRepository(User);

      const currentUser = await userRepository
        .createQueryBuilder('user')
        .addSelect('user.passwordHash')
        .where('user.id = :userId', {
          userId,
        })
        .setLock('pessimistic_write')
        .getOne();

      if (
        !currentUser ||
        currentUser.status !== UserStatus.ACTIVE ||
        currentUser.passwordHash !== user.passwordHash
      ) {
        throw new UnauthorizedException({
          message: 'Account credentials have changed',
          code: 'CREDENTIALS_CHANGED',
        });
      }

      const session = await manager.getRepository(AuthSession).findOne({
        where: {
          id: sessionId,
          userId,
          revokedAt: IsNull(),
          expiresAt: MoreThan(new Date()),
        },
        lock: {
          mode: 'pessimistic_write',
        },
      });

      if (!session || session.expiresAt.getTime() <= Date.now()) {
        throw new UnauthorizedException({
          message: 'Invalid or expired session',
          code: 'INVALID_SESSION',
        });
      }

      await userRepository.update(
        {
          id: userId,
        },
        {
          passwordHash: newPasswordHash,
        },
      );

      const revokedSessionCount = await this.revokeSessions(manager, userId);

      const revokedResetTokenCount = await this.revokeResetTokens(
        manager,
        userId,
      );
      await this.auditService.record(manager, {
        tenantId: null,
        actorId: userId,
        actorType: AuditActorType.USER,
        action: AuditAction.PASSWORD_CHANGED,
        resourceType: AuditResourceType.ACCOUNT,
        resourceId: userId,
        requestId: identity.requestId,
        metadata: { revokedSessionCount, revokedResetTokenCount },
      });
    });
  }

  async resetPassword(
    dto: ResetPasswordDto,
    requestId: string | null = null,
  ): Promise<void> {
    const tokenHash = this.hashToken(dto.token);

    const resetToken = await this.dataSource
      .getRepository(PasswordResetToken)
      .findOneBy({
        tokenHash,
      });

    this.assertValidResetToken(resetToken);

    // Perform expensive hashing before taking locks.
    const newPasswordHash = await this.passwordService.hash(dto.newPassword);

    await this.dataSource.transaction(async (manager) => {
      const userRepository = manager.getRepository(User);

      const tokenRepository = manager.getRepository(PasswordResetToken);

      // All password management operations
      // lock the user first.
      const user = await userRepository.findOne({
        where: {
          id: resetToken.userId,
          status: UserStatus.ACTIVE,
        },
        lock: {
          mode: 'pessimistic_write',
        },
      });

      if (!user) {
        throw this.invalidResetToken();
      }

      const lockedToken = await tokenRepository.findOne({
        where: {
          id: resetToken.id,
          userId: user.id,
          tokenHash,
        },
        lock: {
          mode: 'pessimistic_write',
        },
      });

      this.assertValidResetToken(lockedToken);

      await userRepository.update(
        {
          id: user.id,
        },
        {
          passwordHash: newPasswordHash,
        },
      );

      await tokenRepository.update(
        {
          id: lockedToken.id,
        },
        {
          usedAt: new Date(),
        },
      );

      const revokedResetTokenCount = await this.revokeResetTokens(
        manager,
        user.id,
      );

      const revokedSessionCount = await this.revokeSessions(manager, user.id);
      await this.auditService.record(manager, {
        tenantId: null,
        actorId: user.id,
        actorType: AuditActorType.USER,
        action: AuditAction.PASSWORD_RESET_COMPLETED,
        resourceType: AuditResourceType.ACCOUNT,
        resourceId: user.id,
        requestId,
        metadata: { revokedSessionCount, revokedResetTokenCount },
      });
    });
  }
}
