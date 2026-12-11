import { MigrationInterface, QueryRunner } from 'typeorm';

export class ProjectsModule1796800000000 implements MigrationInterface {
  name = 'ProjectsModule1796800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TYPE "public"."app_module" ADD VALUE IF NOT EXISTS 'projects'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`UPDATE "employees" SET "module" = NULL WHERE "module" = 'projects'`);
    await queryRunner.query(`UPDATE "users" SET "module" = NULL WHERE "module" = 'projects'`);
    await queryRunner.query(`UPDATE "companies" SET "modules" = array_remove("modules", 'projects'), "module_prices" = "module_prices" - 'projects'`);
    await queryRunner.query(`ALTER TYPE "public"."app_module" RENAME TO "app_module_old"`);
    await queryRunner.query(`CREATE TYPE "public"."app_module" AS ENUM('wms', 'store', 'restaurant')`);
    await queryRunner.query(`ALTER TABLE "employees" ALTER COLUMN "module" TYPE "public"."app_module" USING "module"::text::"public"."app_module"`);
    await queryRunner.query(`ALTER TABLE "users" ALTER COLUMN "module" TYPE "public"."app_module" USING "module"::text::"public"."app_module"`);
    await queryRunner.query(`DROP TYPE "public"."app_module_old"`);
  }
}
