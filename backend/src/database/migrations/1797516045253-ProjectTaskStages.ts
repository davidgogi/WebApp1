import { MigrationInterface, QueryRunner } from "typeorm";

export class ProjectTaskStages1797516045253 implements MigrationInterface {
    name = 'ProjectTaskStages1797516045253'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "project_task_stages" ("company_id" uuid NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "project_id" uuid NOT NULL, "name" character varying(100) NOT NULL, "start_date" date NOT NULL, "end_date" date NOT NULL, "after_stage_id" uuid, "after_days" integer, "duration_days" integer, "position" integer NOT NULL DEFAULT '0', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_24399851852baed6d0f626aba80" UNIQUE ("company_id", "id"), CONSTRAINT "PK_d7922b3ac1ec7a9676df978772f" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "project_task_stages" ADD CONSTRAINT "FK_5e33a9553f08a5b01f83b1b6d64" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_task_stages" ADD CONSTRAINT "FK_a57ee1d261853cdfcbf7ba58fda" FOREIGN KEY ("project_id", "company_id") REFERENCES "projects"("id","company_id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "project_task_stages" DROP CONSTRAINT "FK_a57ee1d261853cdfcbf7ba58fda"`);
        await queryRunner.query(`ALTER TABLE "project_task_stages" DROP CONSTRAINT "FK_5e33a9553f08a5b01f83b1b6d64"`);
        await queryRunner.query(`DROP TABLE "project_task_stages"`);
    }

}
