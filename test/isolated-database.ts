import { CreateDeviceInventoryFoundation1799000000000 } from '../src/database/migrations/1799000000000-CreateDeviceInventoryFoundation.js';
import {
  DeviceInventory,
  InventorySyncState,
} from '../src/entities/device-inventory.entity.js';
import { CreateDeviceRuntimeStates1798900000000 } from '../src/database/migrations/1798900000000-CreateDeviceRuntimeStates.js';
import { DeviceRuntimeState } from '../src/entities/device-runtime-state.entity.js';
import { DeviceAuthChallenge } from '../src/entities/device-auth-challenge.entity.js';
import { CreateDeviceAuthChallenges1798800000000 } from '../src/database/migrations/1798800000000-CreateDeviceAuthChallenges.js';
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { DataSource, type MigrationInterface } from 'typeorm';
import { createDatabaseConfig } from '../src/config/database.config.js';
import { Tenant } from '../src/entities/tenant.entity.js';
import { User } from '../src/entities/user.entity.js';
import { TenantMembership } from '../src/entities/tenant-membership.entity.js';
import { Role } from '../src/entities/role.entity.js';
import { Permission } from '../src/entities/permission.entity.js';
import { RolePermission } from '../src/entities/role-permission.entity.js';
import { AuthSession } from '../src/entities/auth-session.entity.js';
import { Invitation } from '../src/entities/inviitation.entity.js';
import { CreateTenants1796947387188 } from '../src/database/migrations/1796947387188-CreateTenants.js';
import { RenameTenantConstraints1797017861060 } from '../src/database/migrations/1797017861060-RenameTenantConstraints.js';
import { CreateUsersAndTenantMemberships1797033109462 } from '../src/database/migrations/1797033109462-CreateUsersAndTenantMemberships.js';
import { CreateIamSchema1797611929182 } from '../src/database/migrations/1797611929182-CreateIamSchema.js';
import { CreateInvitations1797677586041 } from '../src/database/migrations/1797677586041-CreateInvitations.js';
import { CreateAuthSessions1797698154551 } from '../src/database/migrations/1797698154551-CreateAuthSessions.js';

import { PasswordResetToken } from '../src/entities/password-reset-token.entity.js';
import { CreatePasswordResetTokens1797724929396 } from '../src/database/migrations/1797724929396-CreatePasswordResetTokens.js';
import { RenameSystemRole1797724929397 } from '../src/database/migrations/1797724929397-RenameSystemRole.js';

import { TenantEnrollmentSettings } from '../src/entities/tenant-enrollment-settings.entity.js';
import { DeviceEnrollmentRequest } from '../src/entities/device-enrollment-request.entity.js';
import { DeviceEnrollmentChallenge } from '../src/entities/device-enrollment-challenge.entity.js';
import { DeviceEnrollment } from '../src/entities/device-enrollment.entity.js';
import { DeviceCredential } from '../src/entities/device-credential.entity.js';
import { DeviceOwnershipClaim } from '../src/entities/device-ownership-claim.entity.js';
import { CreateDeviceEnrollmentFoundation1798729452000 } from '../src/database/migrations/1798729452000-CreateDeviceEnrollmentFoundation.js';
import { DeviceEnrollmentToken } from '../src/entities/device-enrollment-token.entity.js';
import { Device } from '../src/entities/device.entity.js';
import { CreateEnrollmentSettingsAndTokens1798509766000 } from '../src/database/migrations/1798509766000-CreateEnrollmentSettingsAndTokens.js';
import { CreateDevices1798506691000 } from '../src/database/migrations/1798506691000-CreateDevices.js';
import { AuditLog } from '../src/entities/audit-log.entity.js';
import { CreateAuditLogs1797729630856 } from '../src/database/migrations/1797729630856-CreateAuditLogs.js';

export const isTestDatabase =
  process.env.DB_DATABASE?.endsWith('_test') === true;
export const membershipMigrations = [
  CreateTenants1796947387188,
  RenameTenantConstraints1797017861060,
  CreateUsersAndTenantMemberships1797033109462,
];

export const auditMigrations = [
  ...membershipMigrations,
  CreateIamSchema1797611929182,
  CreateInvitations1797677586041,
  CreateAuthSessions1797698154551,
  CreatePasswordResetTokens1797724929396,
  RenameSystemRole1797724929397,
  CreateAuditLogs1797729630856,
];

// Each suite owns a fresh database because the migrations explicitly target public.
export async function createIsolatedDatabase(
  migrations: (new () => MigrationInterface)[] = [
    ...auditMigrations,
    CreateDevices1798506691000,
    CreateEnrollmentSettingsAndTokens1798509766000,
    CreateDeviceEnrollmentFoundation1798729452000,
    CreateDeviceAuthChallenges1798800000000,
    CreateDeviceRuntimeStates1798900000000,
    CreateDeviceInventoryFoundation1799000000000,
  ],
) {
  if (!isTestDatabase)
    throw new Error('Set DB_DATABASE to a dedicated *_test database.');
  const config = createDatabaseConfig(process.env);
  const admin = await new DataSource(config).initialize();
  const database = 'mdm_' + randomUUID().replaceAll('-', '') + '_test';
  const source = new DataSource({
    ...createDatabaseConfig({ ...process.env, DB_DATABASE: database }),
    entities: [
      Tenant,
      User,
      TenantMembership,
      Role,
      Permission,
      RolePermission,
      AuthSession,
      PasswordResetToken,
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
    ],
    migrations,
  });
  async function close() {
    try {
      if (source.isInitialized) await source.destroy();
      await admin.query('DROP DATABASE "' + database + '"');
    } finally {
      await admin.destroy();
    }
  }
  try {
    await admin.query('CREATE DATABASE "' + database + '"');
  } catch (error) {
    await admin.destroy();
    throw error;
  }
  try {
    await source.initialize();
    await source.runMigrations();
    return { source, close };
  } catch (error) {
    await close();
    throw error;
  }
}
