import { MigrationInterface, QueryRunner } from 'typeorm';

export class ProjectExpenseSetup1798560000000 implements MigrationInterface {
  name = 'ProjectExpenseSetup1798560000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE "public"."expense_setting_status" AS ENUM('active', 'inactive')`);
    await queryRunner.query(`CREATE TABLE "project_document_types" ("company_id" uuid NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(100) NOT NULL, "status" "public"."expense_setting_status" NOT NULL DEFAULT 'active', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_3a35ba4a7a8be8b79b4a5dbef15" UNIQUE ("company_id", "id"), CONSTRAINT "PK_898e36d8fbcdd47c2ec947631c5" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE TABLE "project_expense_categories" ("company_id" uuid NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(100) NOT NULL, "status" "public"."expense_setting_status" NOT NULL DEFAULT 'active', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_0637804ee3791337b94aa4040bb" UNIQUE ("company_id", "id"), CONSTRAINT "PK_3e0bffebf6baea57b3ad75996e3" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE TABLE "project_expense_category_documents" ("company_id" uuid NOT NULL, "category_id" uuid NOT NULL, "document_type_id" uuid NOT NULL, CONSTRAINT "PK_1569889496f22da01fa6a30d0cf" PRIMARY KEY ("category_id", "document_type_id"))`);
    await queryRunner.query(`ALTER TABLE "project_document_types" ADD CONSTRAINT "FK_d3f760b2ad9770bc36fe94b2a34" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "project_expense_categories" ADD CONSTRAINT "FK_713b9f43c256b321df7cf656f80" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "project_expense_category_documents" ADD CONSTRAINT "FK_7ad9a942f1e2d4799929468882d" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "project_expense_category_documents" ADD CONSTRAINT "FK_cb244c5d019c71610d23468f3b5" FOREIGN KEY ("category_id", "company_id") REFERENCES "project_expense_categories"("id","company_id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "project_expense_category_documents" ADD CONSTRAINT "FK_48f9fd5206c38bc2a967a800814" FOREIGN KEY ("document_type_id", "company_id") REFERENCES "project_document_types"("id","company_id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "project_expense_category_documents" DROP CONSTRAINT "FK_48f9fd5206c38bc2a967a800814"`);
    await queryRunner.query(`ALTER TABLE "project_expense_category_documents" DROP CONSTRAINT "FK_cb244c5d019c71610d23468f3b5"`);
    await queryRunner.query(`ALTER TABLE "project_expense_category_documents" DROP CONSTRAINT "FK_7ad9a942f1e2d4799929468882d"`);
    await queryRunner.query(`ALTER TABLE "project_expense_categories" DROP CONSTRAINT "FK_713b9f43c256b321df7cf656f80"`);
    await queryRunner.query(`ALTER TABLE "project_document_types" DROP CONSTRAINT "FK_d3f760b2ad9770bc36fe94b2a34"`);
    await queryRunner.query(`DROP TABLE "project_expense_category_documents"`);
    await queryRunner.query(`DROP TABLE "project_expense_categories"`);
    await queryRunner.query(`DROP TABLE "project_document_types"`);
    await queryRunner.query(`DROP TYPE "public"."expense_setting_status"`);
  }
}
