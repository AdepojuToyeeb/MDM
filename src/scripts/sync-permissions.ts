import { Permission } from '../entities/permission.entity.js';
import { PERMISSION_REGISTRY } from '../constants/index.js';
import dataSource from '../database/data-source.js';

async function syncPermissions(): Promise<void> {
  try {
    await dataSource.initialize();

    const repository = dataSource.getRepository(Permission);

    const permissions = Object.entries(PERMISSION_REGISTRY).map(
      ([key, description]) => ({
        key,
        description,
      }),
    );

    await repository.upsert(permissions, {
      conflictPaths: ['key'],
      skipUpdateIfNoValuesChanged: true,
    });

    const existingPermissions = await repository.find();

    const registeredKeys = new Set(
      permissions.map((permission) => permission.key),
    );

    const obsoletePermissions = existingPermissions.filter(
      (permission) => !registeredKeys.has(permission.key),
    );

    console.log('Permission synchronization completed.');
    console.log(`Registered permissions: ${permissions.length}`);

    if (obsoletePermissions.length > 0) {
      console.warn('Obsolete permissions require manual resolution:');

      for (const permission of obsoletePermissions) {
        console.warn(`- ${permission.key}`);
      }

      process.exitCode = 1;
    }
  } finally {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  }
}

syncPermissions().catch((error: unknown) => {
  console.error('Permission synchronization failed:', error);
  process.exitCode = 1;
});