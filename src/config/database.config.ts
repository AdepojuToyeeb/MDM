import type { DataSourceOptions } from 'typeorm';

export function createDatabaseConfig(
  env: NodeJS.ProcessEnv,
): DataSourceOptions {
  return {
    type: 'postgres',
    host: env.DB_HOST,
    port: Number(env.DB_PORT),
    username: env.DB_USERNAME,
    password: env.DB_PASSWORD,
    database: env.DB_DATABASE,

    synchronize: false,
    migrationsRun: false,
  };
}