import { DeviceAuthModule } from '../device-auth/device-auth.module.js';
import { EnrollmentSecurityModule } from '../agent-enrollment/enrollment-security.module.js';
import { AuditModule } from '../audit-logs/audit.module.js';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { APP_GUARD } from '@nestjs/core';

import type { JwtModuleOptions } from '@nestjs/jwt';

import { PasswordModule } from './password.module.js';
import { ACCESS_TOKEN_TTL_SECONDS } from '../../constants/auth.constant.js';
import { AuthService } from './auth.service.js';
import { AuthController } from './auth.controller.js';
import { PasswordResetToken } from '../../entities/password-reset-token.entity.js';
import { AuthSession } from '../../entities/auth-session.entity.js';
import { JwtAuthGuard } from '../../common/guards/auth.guard.js';
import { RouteAccessGuard } from '../../common/guards/route.guard.js';
import { EmailModule } from '../email/email.module.js';
import { PasswordManagementService } from './services/password-management.service.js';

@Module({
  imports: [
    AuditModule,
    EnrollmentSecurityModule,
    DeviceAuthModule,
    ConfigModule,
    PasswordModule,
    EmailModule,
    TypeOrmModule.forFeature([AuthSession, PasswordResetToken]),

    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],

      useFactory: (config: ConfigService): JwtModuleOptions => ({
        secret: Buffer.from(config.getOrThrow<string>('JWT_SECRET'), 'hex'),

        signOptions: {
          algorithm: 'HS256',
          issuer: config.getOrThrow<string>('JWT_ISSUER'),
          audience: config.getOrThrow<string>('JWT_AUDIENCE'),
          expiresIn: ACCESS_TOKEN_TTL_SECONDS,
        },

        verifyOptions: {
          algorithms: ['HS256'],
          issuer: config.getOrThrow<string>('JWT_ISSUER'),
          audience: config.getOrThrow<string>('JWT_AUDIENCE'),
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    PasswordManagementService,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RouteAccessGuard },
  ],
})
export class AuthModule {}
