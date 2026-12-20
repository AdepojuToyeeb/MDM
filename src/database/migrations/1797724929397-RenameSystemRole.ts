import type { MigrationInterface, QueryRunner } from 'typeorm';

export class RenameSystemRole1797724929397 implements MigrationInterface {
  name = 'RenameSystemRole1797724929397';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "public"."users_platform_role_enum" RENAME VALUE 'PLATFORM_ADMIN' TO 'SYSTEM_ADMIN'`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."users_platform_role_enum" RENAME TO "users_system_role_enum"`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" RENAME COLUMN "platform_role" TO "system_role"`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" RENAME COLUMN "system_role" TO "platform_role"`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."users_system_role_enum" RENAME TO "users_platform_role_enum"`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."users_platform_role_enum" RENAME VALUE 'SYSTEM_ADMIN' TO 'PLATFORM_ADMIN'`,
    );
  }
}
