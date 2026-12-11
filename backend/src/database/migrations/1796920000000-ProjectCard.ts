import { MigrationInterface, QueryRunner } from 'typeorm';

export class ProjectCard1796920000000 implements MigrationInterface {
  name = 'ProjectCard1796920000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "project_members" ("company_id" uuid NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "project_id" uuid NOT NULL, "employee_id" uuid NOT NULL, "role" character varying(100) NOT NULL, "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_64083d0018152ca115636896c02" UNIQUE ("company_id", "project_id", "employee_id"), CONSTRAINT "PK_0b2f46f804be4aea9234c78bcc9" PRIMARY KEY ("id"))`);
    await queryRunner.query(`ALTER TABLE "audit_log" ADD "changes" jsonb`);
    await queryRunner.query(`ALTER TYPE "public"."employees_role_enum" ADD VALUE 'viewer'`);
    await queryRunner.query(`ALTER TYPE "public"."user_role" ADD VALUE 'viewer'`);
    await queryRunner.query(`ALTER TABLE "project_members" ADD CONSTRAINT "FK_9b947fc8c91ed40e45b6fc3c002" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "project_members" ADD CONSTRAINT "FK_41fc3b87a55eb84fef9ab6763c6" FOREIGN KEY ("project_id", "company_id") REFERENCES "projects"("id","company_id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "project_members" ADD CONSTRAINT "FK_b8fba2b8354c8a3d83d5bb16943" FOREIGN KEY ("employee_id", "company_id") REFERENCES "employees"("id","company_id") ON DELETE CASCADE ON UPDATE NO ACTION`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "project_members"`);
    await queryRunner.query(`ALTER TABLE "audit_log" DROP COLUMN "changes"`);
  }
}
