import 'reflect-metadata';
import 'dotenv/config';

import { DataSource } from 'typeorm';
import { fileURLToPath } from 'node:url';

import { createDatabaseConfig } from '../config/database.config.js';
import { cliEnvValidationSchema } from '../config/env.validation.js';

const { error, value } = cliEnvValidationSchema.validate(
  process.env,
  { allowUnknown: true },
);

if (error) {
  throw new Error(error.message);
}

export default new DataSource({
  ...createDatabaseConfig(value),

  entities: [
    fileURLToPath(
      new URL('../**/*.entity{.ts,.js}', import.meta.url),
    ),
  ],

  migrations: [
    fileURLToPath(
      new URL('./migrations/*{.ts,.js}', import.meta.url),
    ),
  ],

  migrationsTableName: 'migrations',
});