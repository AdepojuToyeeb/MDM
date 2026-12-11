import { MigrationInterface, QueryRunner } from 'typeorm';

export class RenameTenantConstraints1797017861060 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
    ALTER TABLE "public"."tenants"
    RENAME CONSTRAINT "UQ_2310ecc5cb8be427097154b18fc"
    TO "uq_tenants_slug"
  `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
    ALTER TABLE "public"."tenants"
    RENAME CONSTRAINT "uq_tenants_slug"
    TO "UQ_2310ecc5cb8be427097154b18fc"
  `);
  }
}
