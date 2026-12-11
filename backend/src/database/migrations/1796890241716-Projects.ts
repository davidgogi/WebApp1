import { MigrationInterface, QueryRunner } from "typeorm";

export class Projects1796890241716 implements MigrationInterface {
    name = 'Projects1796890241716'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."project_status" AS ENUM('planned', 'in_progress', 'completed', 'cancelled')`);
        await queryRunner.query(`CREATE TABLE "projects" ("company_id" uuid NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "year" integer NOT NULL, "number" integer NOT NULL, "name" character varying(200) NOT NULL, "client_id" uuid NOT NULL, "type" character varying(100) NOT NULL, "manager_id" uuid NOT NULL, "status" "public"."project_status" NOT NULL DEFAULT 'planned', "event_date" date NOT NULL, "amount" numeric(12,2) NOT NULL, "status_changed_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "created_by_name" character varying NOT NULL, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_eb271ec79d4cdf7c3d210cf1e81" UNIQUE ("company_id", "year", "number"), CONSTRAINT "UQ_d9435477f3f585ce2f7e0e68bbe" UNIQUE ("company_id", "id"), CONSTRAINT "PK_6271df0a7aed1d6c0691ce6ac50" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_e9e7b755ab4758b310073781bf" ON "projects"  ("company_id", "manager_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_8cc2951ad4d8326468c852dfba" ON "projects"  ("company_id", "client_id") `);
        await queryRunner.query(`ALTER TABLE "projects" ADD CONSTRAINT "FK_c8708288b8e6a060ed7b9e1a226" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "projects" ADD CONSTRAINT "FK_8cc2951ad4d8326468c852dfba7" FOREIGN KEY ("client_id", "company_id") REFERENCES "counterparties"("id","company_id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "projects" ADD CONSTRAINT "FK_e9e7b755ab4758b310073781bf5" FOREIGN KEY ("manager_id", "company_id") REFERENCES "employees"("id","company_id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "projects" DROP CONSTRAINT "FK_e9e7b755ab4758b310073781bf5"`);
        await queryRunner.query(`ALTER TABLE "projects" DROP CONSTRAINT "FK_8cc2951ad4d8326468c852dfba7"`);
        await queryRunner.query(`ALTER TABLE "projects" DROP CONSTRAINT "FK_c8708288b8e6a060ed7b9e1a226"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_8cc2951ad4d8326468c852dfba"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_e9e7b755ab4758b310073781bf"`);
        await queryRunner.query(`DROP TABLE "projects"`);
        await queryRunner.query(`DROP TYPE "public"."project_status"`);
    }

}
