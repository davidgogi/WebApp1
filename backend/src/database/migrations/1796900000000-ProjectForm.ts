import { MigrationInterface, QueryRunner } from 'typeorm';

export class ProjectForm1796900000000 implements MigrationInterface {
  name = 'ProjectForm1796900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "projects" ADD "code" character varying(40)`);
    await queryRunner.query(`UPDATE "projects" SET "code" = 'PRJ-' || "year" || '-' || lpad("number"::text, 3, '0')`);
    await queryRunner.query(`ALTER TABLE "projects" ALTER COLUMN "code" SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "projects" ADD "start_date" date`);
    await queryRunner.query(`UPDATE "projects" SET "start_date" = "event_date" - 21`);
    await queryRunner.query(`ALTER TABLE "projects" ALTER COLUMN "start_date" SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "projects" DROP CONSTRAINT "UQ_eb271ec79d4cdf7c3d210cf1e81"`);
    await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN "year"`);
    await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN "number"`);
    await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN "amount"`);
    await queryRunner.query(`CREATE TABLE "project_assistants" ("company_id" uuid NOT NULL, "project_id" uuid NOT NULL, "employee_id" uuid NOT NULL, CONSTRAINT "PK_54764ae392490153969803eaa45" PRIMARY KEY ("project_id", "employee_id"))`);
    await queryRunner.query(`ALTER TABLE "projects" ADD "is_internal" boolean NOT NULL DEFAULT false`);
    await queryRunner.query(`ALTER TABLE "projects" ADD "initiator_id" uuid`);
    await queryRunner.query(`CREATE TYPE "public"."project_priority" AS ENUM('low', 'medium', 'high')`);
    await queryRunner.query(`ALTER TABLE "projects" ADD "priority" "public"."project_priority" NOT NULL DEFAULT 'medium'`);
    await queryRunner.query(`ALTER TABLE "projects" ADD "end_date" date`);
    await queryRunner.query(`ALTER TABLE "projects" ADD "guests" integer`);
    await queryRunner.query(`ALTER TABLE "projects" ADD "location" character varying(200)`);
    await queryRunner.query(`ALTER TABLE "projects" ADD "description" text`);
    await queryRunner.query(`ALTER TABLE "projects" DROP CONSTRAINT "FK_8cc2951ad4d8326468c852dfba7"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_8cc2951ad4d8326468c852dfba"`);
    await queryRunner.query(`ALTER TABLE "projects" ALTER COLUMN "client_id" DROP NOT NULL`);
    await queryRunner.query(`ALTER TABLE "projects" ALTER COLUMN "event_date" DROP NOT NULL`);
    await queryRunner.query(`CREATE INDEX "IDX_8cc2951ad4d8326468c852dfba" ON "projects"  ("company_id", "client_id") `);
    await queryRunner.query(`ALTER TABLE "projects" ADD CONSTRAINT "project_end_after_start" CHECK ("end_date" IS NULL OR "end_date" >= "start_date")`);
    await queryRunner.query(`ALTER TABLE "projects" ADD CONSTRAINT "project_client_or_initiator" CHECK (("is_internal" AND "initiator_id" IS NOT NULL AND "client_id" IS NULL) OR (NOT "is_internal" AND "client_id" IS NOT NULL AND "initiator_id" IS NULL))`);
    await queryRunner.query(`ALTER TABLE "projects" ADD CONSTRAINT "UQ_3ec7e48429acf7980340fa229fa" UNIQUE ("company_id", "code")`);
    await queryRunner.query(`ALTER TABLE "project_assistants" ADD CONSTRAINT "FK_85bd936201cda3050c045f8543c" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "project_assistants" ADD CONSTRAINT "FK_b2f4873fc74184c0824def29c73" FOREIGN KEY ("project_id", "company_id") REFERENCES "projects"("id","company_id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "project_assistants" ADD CONSTRAINT "FK_581234df847573ac6f99fce49fe" FOREIGN KEY ("employee_id", "company_id") REFERENCES "employees"("id","company_id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "projects" ADD CONSTRAINT "FK_8cc2951ad4d8326468c852dfba7" FOREIGN KEY ("client_id", "company_id") REFERENCES "counterparties"("id","company_id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "projects" ADD CONSTRAINT "FK_bb41727fb2bb14179bf5351f6d2" FOREIGN KEY ("initiator_id", "company_id") REFERENCES "employees"("id","company_id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "projects" WHERE "is_internal"`);
    await queryRunner.query(`ALTER TABLE "projects" DROP CONSTRAINT "FK_bb41727fb2bb14179bf5351f6d2"`);
    await queryRunner.query(`DROP TABLE "project_assistants"`);
    await queryRunner.query(`ALTER TABLE "projects" DROP CONSTRAINT "UQ_3ec7e48429acf7980340fa229fa"`);
    await queryRunner.query(`ALTER TABLE "projects" DROP CONSTRAINT "project_client_or_initiator"`);
    await queryRunner.query(`ALTER TABLE "projects" DROP CONSTRAINT "project_end_after_start"`);
    await queryRunner.query(`UPDATE "projects" SET "event_date" = "start_date" WHERE "event_date" IS NULL`);
    await queryRunner.query(`ALTER TABLE "projects" ALTER COLUMN "event_date" SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "projects" ALTER COLUMN "client_id" SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN "description"`);
    await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN "location"`);
    await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN "guests"`);
    await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN "end_date"`);
    await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN "priority"`);
    await queryRunner.query(`DROP TYPE "public"."project_priority"`);
    await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN "initiator_id"`);
    await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN "is_internal"`);
    await queryRunner.query(`ALTER TABLE "projects" ADD "amount" numeric(12,2) NOT NULL DEFAULT 0`);
    await queryRunner.query(`ALTER TABLE "projects" ADD "year" integer`);
    await queryRunner.query(`ALTER TABLE "projects" ADD "number" integer`);
    await queryRunner.query(`UPDATE "projects" SET "year" = EXTRACT(YEAR FROM "created_at"), "number" = sub.n FROM (SELECT id, row_number() OVER (PARTITION BY company_id ORDER BY created_at) AS n FROM "projects") sub WHERE sub.id = "projects".id`);
    await queryRunner.query(`ALTER TABLE "projects" ALTER COLUMN "year" SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "projects" ALTER COLUMN "number" SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN "start_date"`);
    await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN "code"`);
    await queryRunner.query(`ALTER TABLE "projects" ADD CONSTRAINT "UQ_eb271ec79d4cdf7c3d210cf1e81" UNIQUE ("company_id", "year", "number")`);
  }
}
