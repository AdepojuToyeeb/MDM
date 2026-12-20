import type { AuthenticatedIdentity } from '../../common/types/auth.type.js';
import { AuditService } from '../audit-logs/audit.service.js';
import {
  AuditAction,
  AuditActorType,
  AuditResourceType,
} from '../../constants/index.js';
import {
  Injectable,
  UnauthorizedException,
  type OnModuleInit,
} from '@nestjs/common';

import { InjectDataSource } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { DataSource, IsNull, MoreThan, type EntityManager } from 'typeorm';
import { randomBytes, createHash } from 'node:crypto';

import { User } from '../../entities/user.entity.js';
import { AuthSession } from '../../entities/auth-session.entity.js';
import { TenantMembership } from '../../entities/tenant-membership.entity.js';
import { Tenant } from '../../entities/tenant.entity.js';
import { Role } from '../../entities/role.entity.js';

import {
  UserStatus,
  TenantStatus,
  MembershipStatus,
  SystemRole,
} from '../../constants/index.js';

import { PasswordService } from './services/password.service.js';

import type { LoginDto } from './dto/login.dto.js';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  SESSION_TTL_SECONDS,
} from '../../constants/auth.constant.js';

@Injectable()
export class AuthService implements OnModuleInit {
  private dummyPasswordHash!: string;

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
    private readonly passwordService: PasswordService,
    private readonly jwtService: JwtService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.dummyPasswordHash = await this.passwordService.hash(
      randomBytes(32).toString('hex'),
    );
  }

  private invalidCredentials(): UnauthorizedException {
    return new UnauthorizedException({
      message: 'Invalid email or password',
      code: 'INVALID_CREDENTIALS',
    });
  }

  private async hasActiveTenantAccess(
    manager: EntityManager,
    user: User,
  ): Promise<boolean> {
    if (user.systemRole === SystemRole.SYSTEM_ADMIN) {
      return true;
    }

    const membership = await manager.getRepository(TenantMembership).findOne({
      where: {
        userId: user.id,
        status: MembershipStatus.ACTIVE,
      },
      lock: {
        mode: 'pessimistic_read',
      },
    });

    if (!membership) {
      return false;
    }

    const tenant = await manager.getRepository(Tenant).findOne({
      where: {
        id: membership.tenantId,
        status: TenantStatus.ACTIVE,
      },
      lock: {
        mode: 'pessimistic_read',
      },
    });

    if (!tenant) {
      return false;
    }

    const role = await manager.getRepository(Role).findOne({
      where: {
        id: membership.roleId,
        tenantId: membership.tenantId,
      },
      lock: {
        mode: 'pessimistic_read',
      },
    });

    return role !== null;
  }

  private invalidSession(): UnauthorizedException {
    return new UnauthorizedException({
      message: 'Invalid or expired session',
      code: 'INVALID_SESSION',
    });
  }

  async login(dto: LoginDto) {
    const user = await this.dataSource
      .getRepository(User)
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.email = :email', {
        email: dto.email,
      })
      .getOne();

    const passwordMatches = await this.passwordService.verify(
      dto.password,
      user?.passwordHash ?? this.dummyPasswordHash,
    );

    if (!user || !passwordMatches || user.status !== UserStatus.ACTIVE) {
      throw this.invalidCredentials();
    }

    const refreshToken = randomBytes(32).toString('hex');

    const refreshTokenHash = createHash('sha256')
      .update(refreshToken)
      .digest('hex');

    return this.dataSource.transaction(async (manager) => {
      const currentUser = await manager
        .getRepository(User)
        .createQueryBuilder('user')
        .addSelect('user.passwordHash')
        .where('user.id = :id', { id: user.id })
        .setLock('pessimistic_read')
        .getOne();

      if (
        !currentUser ||
        currentUser.status !== UserStatus.ACTIVE ||
        currentUser.passwordHash !== user.passwordHash
      ) {
        throw this.invalidCredentials();
      }

      if (!(await this.hasActiveTenantAccess(manager, currentUser))) {
        throw this.invalidCredentials();
      }

      const sessionRepository = manager.getRepository(AuthSession);

      const session = sessionRepository.create({
        userId: currentUser.id,
        refreshTokenHash,
        expiresAt: new Date(Date.now() + SESSION_TTL_SECONDS * 1000),
        revokedAt: null,
      });

      const savedSession = await sessionRepository.save(session);

      const accessToken = await this.jwtService.signAsync({
        sub: currentUser.id,
        sid: savedSession.id,
      });

      return {
        accessToken,
        refreshToken,
        sessionExpiresAt: savedSession.expiresAt,
        expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      };
    });
  }

  async refresh(refreshToken: string | undefined) {
    if (!refreshToken || !/^[a-f0-9]{64}$/.test(refreshToken)) {
      throw this.invalidSession();
    }

    const tokenHash = createHash('sha256').update(refreshToken).digest('hex');

    return this.dataSource.transaction(async (manager) => {
      const sessionRepository = manager.getRepository(AuthSession);

      const userRepository = manager.getRepository(User);

      const session = await sessionRepository.findOne({
        where: {
          refreshTokenHash: tokenHash,
          revokedAt: IsNull(),
          expiresAt: MoreThan(new Date()),
        },
        lock: {
          mode: 'pessimistic_write',
        },
      });

      if (!session) {
        throw this.invalidSession();
      }

      const user = await userRepository.findOne({
        where: {
          id: session.userId,
          status: UserStatus.ACTIVE,
        },
      });

      if (!user) {
        throw this.invalidSession();
      }

      if (!(await this.hasActiveTenantAccess(manager, user))) {
        throw this.invalidSession();
      }
      const remainingSeconds = Math.floor(
        (session.expiresAt.getTime() - Date.now()) / 1000,
      );

      if (remainingSeconds <= 0) {
        throw this.invalidSession();
      }

      const newRefreshToken = randomBytes(32).toString('hex');

      const newRefreshTokenHash = createHash('sha256')
        .update(newRefreshToken)
        .digest('hex');

      await sessionRepository.update(session.id, {
        refreshTokenHash: newRefreshTokenHash,
      });

      const expiresIn = Math.min(ACCESS_TOKEN_TTL_SECONDS, remainingSeconds);

      const accessToken = await this.jwtService.signAsync(
        {
          sub: user.id,
          sid: session.id,
        },
        {
          expiresIn,
        },
      );

      return {
        accessToken,
        refreshToken: newRefreshToken,
        sessionExpiresAt: session.expiresAt,
        expiresIn,
      };
    });
  }

  async logout(identity: AuthenticatedIdentity): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const result = await manager
        .getRepository(AuthSession)
        .update(
          {
            id: identity.sessionId,
            userId: identity.userId,
            revokedAt: IsNull(),
          },
          { revokedAt: new Date() },
        );
      if (!result.affected) return;
      await this.auditService.record(manager, {
        tenantId: identity.tenantId,
        actorId: identity.userId,
        actorType: AuditActorType.USER,
        action: AuditAction.SESSION_REVOKED,
        resourceType: AuditResourceType.AUTH_SESSION,
        resourceId: identity.sessionId,
        requestId: identity.requestId,
      });
    });
  }

  async logoutAll(identity: AuthenticatedIdentity): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const result = await manager
        .getRepository(AuthSession)
        .update(
          { userId: identity.userId, revokedAt: IsNull() },
          { revokedAt: new Date() },
        );
      if (!result.affected) return;
      await this.auditService.record(manager, {
        tenantId: identity.tenantId,
        actorId: identity.userId,
        actorType: AuditActorType.USER,
        action: AuditAction.ALL_SESSIONS_REVOKED,
        resourceType: AuditResourceType.ACCOUNT,
        resourceId: identity.userId,
        requestId: identity.requestId,
        metadata: { revokedSessionCount: result.affected },
      });
    });
  }
}
