import { InventoryModule } from './modules/device-inventory/inventory.module.js';
import { DeviceHeartbeatsModule } from './modules/device-heartbeats/device-heartbeats.module.js';
import { AgentEnrollmentModule } from './modules/agent-enrollment/agent-enrollment.module.js';
import { Module } from '@nestjs/common';
import { createObserveModule } from '@nestjs/observe';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { envValidationSchema } from './config/env.validation.js';
import { TypeOrmModule } from '@nestjs/typeorm';
import { createDatabaseConfig } from './config/database.config.js';
import { TenantsModule } from './modules/tenants/tenants.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { TenantMembershipsModule } from './modules/tenant-memberships/tenant-memberships.module.js';
import { APP_FILTER } from '@nestjs/core';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter.js';
import { LoggerModule } from 'nestjs-pino';
import { getLoggerConfig } from './config/logger.config.js';
import { PermissionsModule } from './modules/permissions/permissions.module.js';
import { RolesModule } from './modules/roles/roles.module.js';
import { EmailModule } from './modules/email/email.module.js';
import { InvitationsModule } from './modules/invitations/invitations.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { AccountsModule } from './modules/accounts/accounts.module.js';
import { EnrollmentPersistenceModule } from './modules/enrollment-persistence/enrollment-persistence.module.js';
import { EnrollmentSettingsModule } from './modules/enrollment-settings/enrollment-settings.module.js';
import { EnrollmentTokensModule } from './modules/enrollment-tokens/enrollment-tokens.module.js';
import { DevicesModule } from './modules/devices/devices.module.js';
import { AuditModule } from './modules/audit-logs/audit.module.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    ObserveModule.forRoot({
      appKey: process.env.OBSERVE_APP_KEY ?? 'YOUR_APP_KEY',
      appSecret: process.env.OBSERVE_APP_SECRET ?? 'YOUR_APP_SECRET',
      serviceId: 'mdm-engine',
    }),
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: envValidationSchema,
      validationOptions: {
        libraryOptions: {
          abortEarly: false,
          allowUnknown: true,
        },
      },
    }),

    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],

      useFactory: (config: ConfigService) => ({
        ...createDatabaseConfig({
          DB_HOST: config.getOrThrow<string>('DB_HOST'),
          DB_PORT: String(config.getOrThrow('DB_PORT')),
          DB_USERNAME: config.getOrThrow<string>('DB_USERNAME'),
          DB_PASSWORD: config.getOrThrow<string>('DB_PASSWORD'),
          DB_DATABASE: config.getOrThrow<string>('DB_DATABASE'),
        }),

        autoLoadEntities: true,
      }),
    }),
    LoggerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const isProduction = config.get<string>('NODE_ENV') === 'production';

        return getLoggerConfig(isProduction);
      },
    }),
    AuthModule,
    TenantsModule,
    UsersModule,
    TenantMembershipsModule,
    PermissionsModule,
    RolesModule,
    EmailModule,
    InvitationsModule,
    AccountsModule,
    AuditModule,
    DevicesModule,
    DeviceHeartbeatsModule,
    InventoryModule,
    EnrollmentPersistenceModule,
    AgentEnrollmentModule,
    EnrollmentSettingsModule,
    EnrollmentTokensModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_FILTER,
      useClass: GlobalExceptionFilter,
    },
  ],
})
export class AppModule {}
