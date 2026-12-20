import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateAuditLogs1797729630856 implements MigrationInterface {
    name = 'CreateAuditLogs1797729630856'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "audit_logs" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "tenant_id" uuid, "actor_id" uuid, "actor_type" character varying(30) NOT NULL, "action" character varying(100) NOT NULL, "resource_type" character varying(50) NOT NULL, "resource_id" uuid, "metadata" jsonb NOT NULL DEFAULT '{}'::jsonb, "request_id" character varying(128), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_1bb179d048bbc581caa3b013439" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "idx_audit_logs_created_at_id" ON "audit_logs"  ("created_at", "id") `);
        await queryRunner.query(`CREATE INDEX "idx_audit_logs_tenant_created_at_id" ON "audit_logs"  ("tenant_id", "created_at", "id") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."idx_audit_logs_tenant_created_at_id"`);
        await queryRunner.query(`DROP INDEX "public"."idx_audit_logs_created_at_id"`);
        await queryRunner.query(`DROP TABLE "audit_logs"`);
    }

}
