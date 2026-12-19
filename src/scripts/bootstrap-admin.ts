import { input, password } from '@inquirer/prompts';
import { isEmail } from 'class-validator';

import { User } from '../entities/user.entity.js';
import { PlatformRole, UserStatus } from '../constants/index.js';

import { PasswordService } from '../modules/auth/services/password.service.js';
import dataSource from '../database/data-source.js';

async function bootstrapAdmin(): Promise<void> {
  const firstName = (await input({ message: 'First name:' })).trim();

  const lastName = (await input({ message: 'Last name:' })).trim();

  const email = (await input({ message: 'Email:' })).trim().toLowerCase();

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
    dataSource.setOptions({ logging: false });

    await dataSource.initialize();

    const created = await dataSource.transaction(
      'READ COMMITTED',
      async (manager) => {
        await manager.query('LOCK TABLE "users" IN SHARE ROW EXCLUSIVE MODE');

        const repository = manager.getRepository(User);

        const existingAdmin = await repository.findOne({
          where: {
            platformRole: PlatformRole.PLATFORM_ADMIN,
          },
          withDeleted: true,
        });

        if (existingAdmin) {
          return false;
        }

        await repository.insert({
          firstName,
          lastName,
          email,
          passwordHash,
          platformRole: PlatformRole.PLATFORM_ADMIN,
          status: UserStatus.ACTIVE,
        });

        return true;
      },
    );

    if (!created) {
      console.error('A platform administrator already exists.');
      process.exitCode = 1;
      return;
    }

    console.log('Platform administrator created successfully.');
  } finally {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  }
}

bootstrapAdmin().catch(() => {
  console.error('Administrator bootstrapping failed.');
  process.exitCode = 1;
});
