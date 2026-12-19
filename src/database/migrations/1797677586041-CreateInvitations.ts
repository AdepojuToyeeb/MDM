import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateInvitations1797677586041 implements MigrationInterface {
    name = 'CreateInvitations1797677586041'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."invitations_status_enum" AS ENUM('PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED')`);
        await queryRunner.query(`CREATE TABLE "invitations" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "tenant_id" uuid NOT NULL, "role_id" uuid NOT NULL, "email" character varying(254) NOT NULL, "token_hash" character varying(64) NOT NULL, "invited_by" uuid NOT NULL, "status" "public"."invitations_status_enum" NOT NULL DEFAULT 'PENDING', "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, "accepted_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "uq_invitations_token_hash" UNIQUE ("token_hash"), CONSTRAINT "chk_invitations_email_normalized" CHECK ("email" = lower(btrim("email"))), CONSTRAINT "PK_5dec98cfdfd562e4ad3648bbb07" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "idx_invitations_tenant_id_email" ON "invitations"  ("tenant_id", "email") `);
        await queryRunner.query(`ALTER TABLE "invitations" ADD CONSTRAINT "fk_invitations_tenant_id" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "invitations" ADD CONSTRAINT "fk_invitations_tenant_role" FOREIGN KEY ("role_id", "tenant_id") REFERENCES "roles"("id","tenant_id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "invitations" ADD CONSTRAINT "fk_invitations_invited_by" FOREIGN KEY ("invited_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "invitations" DROP CONSTRAINT "fk_invitations_invited_by"`);
        await queryRunner.query(`ALTER TABLE "invitations" DROP CONSTRAINT "fk_invitations_tenant_role"`);
        await queryRunner.query(`ALTER TABLE "invitations" DROP CONSTRAINT "fk_invitations_tenant_id"`);
        await queryRunner.query(`DROP INDEX "public"."idx_invitations_tenant_id_email"`);
        await queryRunner.query(`DROP TABLE "invitations"`);
        await queryRunner.query(`DROP TYPE "public"."invitations_status_enum"`);
    }

}
