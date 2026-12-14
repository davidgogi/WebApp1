import { MigrationInterface, QueryRunner } from 'typeorm';

export class EmployeeModules1797240000000 implements MigrationInterface {
  name = 'EmployeeModules1797240000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE "public"."employee_role" AS ENUM('admin', 'manager', 'cashier', 'viewer')`);
    await queryRunner.query(
      `CREATE TABLE "employee_modules" ("company_id" uuid NOT NULL, "employee_id" uuid NOT NULL, "module" "public"."app_module" NOT NULL, "role" "public"."employee_role", CONSTRAINT "PK_4b7c29742c5acdd85b382d82323" PRIMARY KEY ("employee_id", "module"))`,
    );
    await queryRunner.query(`ALTER TABLE "employees" ADD "is_system_admin" boolean NOT NULL DEFAULT false`);
    await queryRunner.query(`UPDATE "employees" SET "is_system_admin" = true WHERE "role" = 'system_admin'`);
    await queryRunner.query(
      `INSERT INTO "employee_modules" ("company_id", "employee_id", "module", "role")
       SELECT "company_id", "id", "module", "role"::text::"public"."employee_role"
       FROM "employees" WHERE "module" IS NOT NULL AND ("role" IS NULL OR "role" <> 'system_admin')`,
    );
    await queryRunner.query(
      `ALTER TABLE "employee_modules" ADD CONSTRAINT "FK_e571ad4b9fd063580e90b4bd8aa" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "employee_modules" ADD CONSTRAINT "FK_60e67b736c8aef96254974ae08f" FOREIGN KEY ("employee_id", "company_id") REFERENCES "employees"("id","company_id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(`ALTER TABLE "employees" DROP COLUMN "role"`);
    await queryRunner.query(`DROP TYPE "public"."employees_role_enum"`);
    await queryRunner.query(`ALTER TABLE "employees" DROP COLUMN "module"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "role"`);
    await queryRunner.query(`DROP TYPE "public"."user_role"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "module"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."user_role" AS ENUM('superuser', 'system_admin', 'module_admin', 'manager', 'cashier', 'viewer')`,
    );
    await queryRunner.query(`ALTER TABLE "users" ADD "module" "public"."app_module"`);
    await queryRunner.query(`ALTER TABLE "users" ADD "role" "public"."user_role"`);
    await queryRunner.query(
      `CREATE TYPE "public"."employees_role_enum" AS ENUM('admin', 'manager', 'cashier', 'system_admin', 'viewer')`,
    );
    await queryRunner.query(`ALTER TABLE "employees" ADD "role" "public"."employees_role_enum"`);
    await queryRunner.query(`ALTER TABLE "employees" ADD "module" "public"."app_module"`);
    await queryRunner.query(`UPDATE "employees" SET "role" = 'system_admin' WHERE "is_system_admin"`);
    await queryRunner.query(
      `UPDATE "employees" e SET "module" = m."module", "role" = m."role"::text::"public"."employees_role_enum"
       FROM (SELECT DISTINCT ON ("employee_id") * FROM "employee_modules"
             ORDER BY "employee_id", array_position(ARRAY['admin','manager','cashier','viewer']::text[], "role"::text) NULLS LAST) m
       WHERE m."employee_id" = e."id"`,
    );
    await queryRunner.query(
      `UPDATE "users" u SET "module" = e."module",
         "role" = (CASE WHEN e."role" = 'system_admin' THEN 'system_admin' WHEN e."role" = 'admin' THEN 'module_admin' ELSE e."role"::text END)::"public"."user_role"
       FROM "employees" e WHERE e."id" = u."employee_id"`,
    );
    await queryRunner.query(`DELETE FROM "users" WHERE "role" IS NULL`);
    await queryRunner.query(`ALTER TABLE "users" ALTER COLUMN "role" SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "employee_modules" DROP CONSTRAINT "FK_60e67b736c8aef96254974ae08f"`);
    await queryRunner.query(`ALTER TABLE "employee_modules" DROP CONSTRAINT "FK_e571ad4b9fd063580e90b4bd8aa"`);
    await queryRunner.query(`ALTER TABLE "employees" DROP COLUMN "is_system_admin"`);
    await queryRunner.query(`DROP TABLE "employee_modules"`);
    await queryRunner.query(`DROP TYPE "public"."employee_role"`);
  }
}
