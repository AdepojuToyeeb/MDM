import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateIamSchema1797611929182 implements MigrationInterface {
    name = 'CreateIamSchema1797611929182'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "tenant_memberships" RENAME COLUMN "role" TO "role_id"`);
        await queryRunner.query(`ALTER TYPE "public"."tenant_memberships_role_enum" RENAME TO "tenant_memberships_role_id_enum"`);
        await queryRunner.query(`CREATE TABLE "permissions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "key" character varying(100) NOT NULL, "description" text, CONSTRAINT "uq_permissions_key" UNIQUE ("key"), CONSTRAINT "PK_920331560282b8bd21bb02290df" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "role_permissions" ("role_id" uuid NOT NULL, "permission_id" uuid NOT NULL, CONSTRAINT "PK_25d24010f53bb80b78e412c9656" PRIMARY KEY ("role_id", "permission_id"))`);
        await queryRunner.query(`CREATE TABLE "roles" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, "tenant_id" uuid NOT NULL, "name" character varying(100) NOT NULL, "description" text, CONSTRAINT "uq_roles_tenant_id_id" UNIQUE ("tenant_id", "id"), CONSTRAINT "uq_roles_tenant_id_name" UNIQUE ("tenant_id", "name"), CONSTRAINT "PK_c1433d71a4838793a49dcad46ab" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."users_platform_role_enum" AS ENUM('NONE', 'PLATFORM_ADMIN')`);
        await queryRunner.query(`ALTER TABLE "users" ADD "platform_role" "public"."users_platform_role_enum" NOT NULL DEFAULT 'NONE'`);
        await queryRunner.query(`ALTER TABLE "tenant_memberships" DROP COLUMN "role_id"`);
        await queryRunner.query(`ALTER TABLE "tenant_memberships" ADD "role_id" uuid NOT NULL`);
        await queryRunner.query(`ALTER TABLE "role_permissions" ADD CONSTRAINT "fk_role_permissions_role_id" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "role_permissions" ADD CONSTRAINT "fk_role_permissions_permission_id" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "roles" ADD CONSTRAINT "fk_roles_tenant_id" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "tenant_memberships" ADD CONSTRAINT "fk_memberships_tenant_role" FOREIGN KEY ("role_id", "tenant_id") REFERENCES "roles"("id","tenant_id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "tenant_memberships" DROP CONSTRAINT "fk_memberships_tenant_role"`);
        await queryRunner.query(`ALTER TABLE "roles" DROP CONSTRAINT "fk_roles_tenant_id"`);
        await queryRunner.query(`ALTER TABLE "role_permissions" DROP CONSTRAINT "fk_role_permissions_permission_id"`);
        await queryRunner.query(`ALTER TABLE "role_permissions" DROP CONSTRAINT "fk_role_permissions_role_id"`);
        await queryRunner.query(`ALTER TABLE "tenant_memberships" DROP COLUMN "role_id"`);
        await queryRunner.query(`ALTER TABLE "tenant_memberships" ADD "role_id" "public"."tenant_memberships_role_id_enum" NOT NULL`);
        await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "platform_role"`);
        await queryRunner.query(`DROP TYPE "public"."users_platform_role_enum"`);
        await queryRunner.query(`DROP TABLE "roles"`);
        await queryRunner.query(`DROP TABLE "role_permissions"`);
        await queryRunner.query(`DROP TABLE "permissions"`);
        await queryRunner.query(`ALTER TYPE "public"."tenant_memberships_role_id_enum" RENAME TO "tenant_memberships_role_enum"`);
        await queryRunner.query(`ALTER TABLE "tenant_memberships" RENAME COLUMN "role_id" TO "role"`);
    }

}
