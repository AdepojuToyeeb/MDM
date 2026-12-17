import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateUsersAndTenantMemberships1797033109462 implements MigrationInterface {
  name = 'CreateUsersAndTenantMemberships1797033109462';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."users_status_enum" AS ENUM('ACTIVE', 'SUSPENDED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "users" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, "first_name" character varying(100) NOT NULL, "last_name" character varying(100) NOT NULL, "email" character varying(254) NOT NULL, "password_hash" text NOT NULL, "status" "public"."users_status_enum" NOT NULL DEFAULT 'ACTIVE', CONSTRAINT "uq_users_email" UNIQUE ("email"), CONSTRAINT "chk_users_email_normalized" CHECK ("email" = lower(btrim("email"))), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."tenant_memberships_role_enum" AS ENUM('TENANT_ADMIN', 'OPERATOR', 'VIEWER')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."tenant_memberships_status_enum" AS ENUM('ACTIVE', 'SUSPENDED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "tenant_memberships" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, "user_id" uuid NOT NULL, "tenant_id" uuid NOT NULL, "role" "public"."tenant_memberships_role_enum" NOT NULL, "status" "public"."tenant_memberships_status_enum" NOT NULL DEFAULT 'ACTIVE', CONSTRAINT "REL_7427b391abdef33b40124c1582" UNIQUE ("user_id"), CONSTRAINT "PK_706d16104745b32d75df5836135" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_tenant_memberships_tenant_id" ON "tenant_memberships"  ("tenant_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "tenant_memberships" ADD CONSTRAINT "fk_tenant_memberships_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "tenant_memberships" ADD CONSTRAINT "fk_tenant_memberships_tenant_id" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "tenant_memberships" DROP CONSTRAINT "fk_tenant_memberships_tenant_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "tenant_memberships" DROP CONSTRAINT "fk_tenant_memberships_user_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."idx_tenant_memberships_tenant_id"`,
    );
    await queryRunner.query(`DROP TABLE "tenant_memberships"`);
    await queryRunner.query(
      `DROP TYPE "public"."tenant_memberships_status_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."tenant_memberships_role_enum"`,
    );
    await queryRunner.query(`DROP TABLE "users"`);
    await queryRunner.query(`DROP TYPE "public"."users_status_enum"`);
  }
}
