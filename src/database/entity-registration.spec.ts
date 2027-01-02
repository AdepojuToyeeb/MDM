import {
  DeviceInventory,
  InventorySyncState,
} from '../entities/device-inventory.entity.js';
import { DeviceRuntimeState } from '../entities/device-runtime-state.entity.js';
import { DeviceAuthChallenge } from '../entities/device-auth-challenge.entity.js';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { TenantsModule } from '../modules/tenants/tenants.module.js';
import { UsersModule } from '../modules/users/users.module.js';
import { TenantMembershipsModule } from '../modules/tenant-memberships/tenant-memberships.module.js';
import { RolesModule } from '../modules/roles/roles.module.js';
import { PermissionsModule } from '../modules/permissions/permissions.module.js';
import { AuthModule } from '../modules/auth/auth.module.js';
import { InvitationsModule } from '../modules/invitations/invitations.module.js';
import { Tenant } from '../entities/tenant.entity.js';
import { User } from '../entities/user.entity.js';
import { TenantMembership } from '../entities/tenant-membership.entity.js';
import { Role } from '../entities/role.entity.js';
import { RolePermission } from '../entities/role-permission.entity.js';
import { Permission } from '../entities/permission.entity.js';
import { PasswordResetToken } from '../entities/password-reset-token.entity.js';
import { EnrollmentPersistenceModule } from '../modules/enrollment-persistence/enrollment-persistence.module.js';
import { EnrollmentSettingsModule } from '../modules/enrollment-settings/enrollment-settings.module.js';
import { EnrollmentTokensModule } from '../modules/enrollment-tokens/enrollment-tokens.module.js';
import { DevicesModule } from '../modules/devices/devices.module.js';
import { TenantEnrollmentSettings } from '../entities/tenant-enrollment-settings.entity.js';
import { DeviceEnrollmentRequest } from '../entities/device-enrollment-request.entity.js';
import { DeviceEnrollmentChallenge } from '../entities/device-enrollment-challenge.entity.js';
import { DeviceEnrollment } from '../entities/device-enrollment.entity.js';
import { DeviceCredential } from '../entities/device-credential.entity.js';
import { DeviceOwnershipClaim } from '../entities/device-ownership-claim.entity.js';
import { DeviceEnrollmentToken } from '../entities/device-enrollment-token.entity.js';
import { Device } from '../entities/device.entity.js';
import { AuditLog } from '../entities/audit-log.entity.js';
import { AuthSession } from '../entities/auth-session.entity.js';
import { Invitation } from '../entities/inviitation.entity.js';

it('builds metadata for all registered entity relationships', async () => {
  const module = await Test.createTestingModule({
    imports: [
      TypeOrmModule.forRootAsync({
        useFactory: () => ({
          type: 'postgres' as const,
          autoLoadEntities: true,
          manualInitialization: true,
          retryAttempts: 1,
        }),
        dataSourceFactory: async (options) => {
          const dataSource = new DataSource(options!);
          await dataSource['buildMetadatas']();
          return dataSource;
        },
      }),
      TenantsModule,
      UsersModule,
      TenantMembershipsModule,
      RolesModule,
      PermissionsModule,
      AuthModule,
      InvitationsModule,
      DevicesModule,
      EnrollmentPersistenceModule,
      EnrollmentSettingsModule,
      EnrollmentTokensModule,
    ],
  })
    .overrideProvider(ConfigService)
    .useValue({ getOrThrow: () => 'ab'.repeat(32), get: () => undefined })
    .compile();

  const dataSource = module.get(DataSource);
  try {
    // Assert discovery only. Nest supplies the entities to the DataSource.
    for (const entity of [
      Tenant,
      User,
      TenantMembership,
      Role,
      RolePermission,
      Permission,
      AuthSession,
      Invitation,
      AuditLog,
      Device,
      TenantEnrollmentSettings,
      DeviceEnrollmentToken,
      DeviceEnrollmentRequest,
      DeviceEnrollmentChallenge,
      DeviceAuthChallenge,
      DeviceRuntimeState,
      DeviceInventory,
      InventorySyncState,
      DeviceEnrollment,
      DeviceCredential,
      DeviceOwnershipClaim,
      PasswordResetToken,
    ]) {
      expect(dataSource.hasMetadata(entity), entity.name).toBe(true);
    }
  } finally {
    await module.close();
  }
});
