import { MigrationInterface, QueryRunner } from "typeorm";

export class ProjectRequests1796975492998 implements MigrationInterface {
    name = 'ProjectRequests1796975492998'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."request_status" AS ENUM('draft', 'under_review', 'clarifying', 'approved', 'rejected', 'lost')`);
        await queryRunner.query(`CREATE TABLE "project_requests" ("company_id" uuid NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "code" character varying(40) NOT NULL, "name" character varying(200) NOT NULL, "client_id" uuid NOT NULL, "type" character varying(100) NOT NULL, "deadline" date, "event_date" date, "status" "public"."request_status" NOT NULL DEFAULT 'draft', "responsible_id" uuid NOT NULL, "registrar_id" uuid, "registrar_name" character varying NOT NULL, "description" text, "status_changed_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "created_at" TIMESTAMP NOT NULL DEFAULT now(), "version" integer NOT NULL DEFAULT '1', "updated_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_e459a5b0a79a13dc8eac8e94dac" UNIQUE ("company_id", "code"), CONSTRAINT "UQ_e8753ca352a1216e07f2c144569" UNIQUE ("company_id", "id"), CONSTRAINT "PK_823e3ef5750d70abfbb943ee4ff" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_9e7338f2f8dfc618f999ef9d6a" ON "project_requests"  ("company_id", "responsible_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_d8c9cdceb5a12aefa7ca40812c" ON "project_requests"  ("company_id", "client_id") `);
        await queryRunner.query(`ALTER TABLE "project_requests" ADD CONSTRAINT "FK_a72ceda2a78dd0f1d625c47c859" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_requests" ADD CONSTRAINT "FK_d8c9cdceb5a12aefa7ca40812c8" FOREIGN KEY ("client_id", "company_id") REFERENCES "counterparties"("id","company_id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_requests" ADD CONSTRAINT "FK_9e7338f2f8dfc618f999ef9d6a1" FOREIGN KEY ("responsible_id", "company_id") REFERENCES "employees"("id","company_id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "project_requests" DROP CONSTRAINT "FK_9e7338f2f8dfc618f999ef9d6a1"`);
        await queryRunner.query(`ALTER TABLE "project_requests" DROP CONSTRAINT "FK_d8c9cdceb5a12aefa7ca40812c8"`);
        await queryRunner.query(`ALTER TABLE "project_requests" DROP CONSTRAINT "FK_a72ceda2a78dd0f1d625c47c859"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_d8c9cdceb5a12aefa7ca40812c"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_9e7338f2f8dfc618f999ef9d6a"`);
        await queryRunner.query(`DROP TABLE "project_requests"`);
        await queryRunner.query(`DROP TYPE "public"."request_status"`);
    }

}
