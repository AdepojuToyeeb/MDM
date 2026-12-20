import { AuditService } from '../modules/audit-logs/audit.service.js';
import {
  AuditAction,
  AuditActorType,
  AuditResourceType,
} from '../constants/index.js';
import { input, password } from '@inquirer/prompts';

import { isEmail } from 'class-validator';

import { User } from '../entities/user.entity.js';

import { SystemRole, UserStatus } from '../constants/index.js';

import { PasswordService } from '../modules/auth/services/password.service.js';

import { isUniqueViolation } from '../database/utils/database-error.utils.js';

import dataSource from '../database/data-source.js';

async function createAdmin(): Promise<void> {
  console.log('Create a system administrator');

  const firstName = (
    await input({
      message: 'First name:',
    })
  ).trim();

  const lastName = (
    await input({
      message: 'Last name:',
    })
  ).trim();

  const email = (
    await input({
      message: 'Email:',
    })
  )
    .trim()
    .toLowerCase();

  if (
    !firstName ||
    firstName.length > 100 ||
    !lastName ||
    lastName.length > 100 ||
    email.length > 254 ||
    !isEmail(email)
  ) {
    console.error('Invalid administrator details.');
    process.exitCode = 1;
    return;
  }

  const plainPassword = await password({
    message: 'Password:',
  });

  const passwordLength = Array.from(plainPassword).length;

  if (passwordLength < 12 || passwordLength > 128) {
    console.error('Password must contain 12–128 characters.');
    process.exitCode = 1;
    return;
  }

  const confirmation = await password({
    message: 'Confirm password:',
  });

  if (plainPassword !== confirmation) {
    console.error('Passwords do not match.');
    process.exitCode = 1;
    return;
  }

  const passwordService = new PasswordService();

  const passwordHash = await passwordService.hash(plainPassword);

  try {
    dataSource.setOptions({
      logging: false,
    });

    await dataSource.initialize();

    await dataSource.transaction(async (manager) => {
      const result = await manager.getRepository(User).insert({
        firstName,
        lastName,
        email,
        passwordHash,
        systemRole: SystemRole.SYSTEM_ADMIN,
        status: UserStatus.ACTIVE,
      });

      await new AuditService(dataSource).record(manager, {
        actorType: AuditActorType.SYSTEM,
        actorId: null,
        tenantId: null,
        action: AuditAction.SYSTEM_ADMIN_CREATED,
        resourceType: AuditResourceType.ACCOUNT,
        resourceId: result.identifiers[0].id as string,
        metadata: { source: 'admin:create' },
        requestId: null,
      });
    });

    console.log('System administrator created successfully.');
  } catch (error: unknown) {
    if (isUniqueViolation(error, 'uq_users_email')) {
      console.error('An account with this email already exists.');

      process.exitCode = 1;
      return;
    }

    throw error;
  } finally {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  }
}

createAdmin().catch(() => {
  console.error('Administrator creation failed.');

  process.exitCode = 1;
});
