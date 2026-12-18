import { MigrationInterface, QueryRunner } from "typeorm";

export class ProjectTasks1797598100000 implements MigrationInterface {
    name = 'ProjectTasks1797598100000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "project_task_assignees" ("company_id" uuid NOT NULL, "task_id" uuid NOT NULL, "employee_id" uuid NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_02fd395bc01e9662ddf1ab157e9" PRIMARY KEY ("task_id", "employee_id"))`);
        await queryRunner.query(`CREATE TABLE "project_task_dependencies" ("company_id" uuid NOT NULL, "task_id" uuid NOT NULL, "waits_for_id" uuid NOT NULL, CONSTRAINT "PK_67e66f032057b99800be53ee8ce" PRIMARY KEY ("task_id", "waits_for_id"))`);
        await queryRunner.query(`CREATE TYPE "public"."project_task_status" AS ENUM('todo', 'in_progress', 'completed', 'cancelled')`);
        await queryRunner.query(`CREATE TYPE "public"."project_task_priority" AS ENUM('low', 'medium', 'high')`);
        await queryRunner.query(`CREATE TABLE "project_tasks" ("company_id" uuid NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "project_id" uuid NOT NULL, "stage_id" uuid, "name" character varying(200) NOT NULL, "description" text, "status" "public"."project_task_status" NOT NULL DEFAULT 'todo', "priority" "public"."project_task_priority", "start_date" date, "due_date" date, "created_by_name" character varying(200) NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_2c5113fe01554e9b769a7168c33" UNIQUE ("company_id", "id"), CONSTRAINT "PK_b1b6204912a6f44133df3a4518b" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "project_subtasks" ("company_id" uuid NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "task_id" uuid NOT NULL, "name" character varying(200) NOT NULL, "done" boolean NOT NULL DEFAULT false, "assignee_id" uuid, "due_date" date, "priority" "public"."project_task_priority", "position" integer NOT NULL DEFAULT '0', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_ebce912905afbfe590b3b935d08" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "project_task_comments" ("company_id" uuid NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "task_id" uuid NOT NULL, "author_id" uuid, "author_name" character varying(200) NOT NULL, "text" text NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "edited_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_277d322a3ce8a000af39a14bb06" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "project_task_assignees" ADD CONSTRAINT "FK_9adee25ffae6275d6516c094929" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_task_assignees" ADD CONSTRAINT "FK_07e678f999df84477d670a8c058" FOREIGN KEY ("task_id", "company_id") REFERENCES "project_tasks"("id","company_id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_task_assignees" ADD CONSTRAINT "FK_222e5175fe662e42d458c36d1ae" FOREIGN KEY ("employee_id", "company_id") REFERENCES "employees"("id","company_id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_task_dependencies" ADD CONSTRAINT "FK_aea6c154288083106712655125d" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_task_dependencies" ADD CONSTRAINT "FK_49a1b0f2bdcd79315923fb83470" FOREIGN KEY ("task_id", "company_id") REFERENCES "project_tasks"("id","company_id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_task_dependencies" ADD CONSTRAINT "FK_9a28f92be970295bf0c83ac08b8" FOREIGN KEY ("waits_for_id", "company_id") REFERENCES "project_tasks"("id","company_id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_tasks" ADD CONSTRAINT "FK_d1b92fcca804484d79a5154ba96" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_tasks" ADD CONSTRAINT "FK_75ebc38b9afa235a1df05b17bde" FOREIGN KEY ("project_id", "company_id") REFERENCES "projects"("id","company_id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_tasks" ADD CONSTRAINT "FK_bc1b96cb955aad90b22aef13d43" FOREIGN KEY ("stage_id", "company_id") REFERENCES "project_task_stages"("id","company_id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_subtasks" ADD CONSTRAINT "FK_4d850aa7818b97bcbe7a38f58f4" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_subtasks" ADD CONSTRAINT "FK_a571c98753b358b5e64e71e92bb" FOREIGN KEY ("task_id", "company_id") REFERENCES "project_tasks"("id","company_id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_subtasks" ADD CONSTRAINT "FK_25920088304df08c5425b443306" FOREIGN KEY ("assignee_id", "company_id") REFERENCES "employees"("id","company_id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_task_comments" ADD CONSTRAINT "FK_f7cf1044381198d70ad7b1c82d9" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_task_comments" ADD CONSTRAINT "FK_3693548ee6a7effb7dbf316ae36" FOREIGN KEY ("task_id", "company_id") REFERENCES "project_tasks"("id","company_id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "project_task_comments" DROP CONSTRAINT "FK_3693548ee6a7effb7dbf316ae36"`);
        await queryRunner.query(`ALTER TABLE "project_task_comments" DROP CONSTRAINT "FK_f7cf1044381198d70ad7b1c82d9"`);
        await queryRunner.query(`ALTER TABLE "project_subtasks" DROP CONSTRAINT "FK_25920088304df08c5425b443306"`);
        await queryRunner.query(`ALTER TABLE "project_subtasks" DROP CONSTRAINT "FK_a571c98753b358b5e64e71e92bb"`);
        await queryRunner.query(`ALTER TABLE "project_subtasks" DROP CONSTRAINT "FK_4d850aa7818b97bcbe7a38f58f4"`);
        await queryRunner.query(`ALTER TABLE "project_tasks" DROP CONSTRAINT "FK_bc1b96cb955aad90b22aef13d43"`);
        await queryRunner.query(`ALTER TABLE "project_tasks" DROP CONSTRAINT "FK_75ebc38b9afa235a1df05b17bde"`);
        await queryRunner.query(`ALTER TABLE "project_tasks" DROP CONSTRAINT "FK_d1b92fcca804484d79a5154ba96"`);
        await queryRunner.query(`ALTER TABLE "project_task_dependencies" DROP CONSTRAINT "FK_9a28f92be970295bf0c83ac08b8"`);
        await queryRunner.query(`ALTER TABLE "project_task_dependencies" DROP CONSTRAINT "FK_49a1b0f2bdcd79315923fb83470"`);
        await queryRunner.query(`ALTER TABLE "project_task_dependencies" DROP CONSTRAINT "FK_aea6c154288083106712655125d"`);
        await queryRunner.query(`ALTER TABLE "project_task_assignees" DROP CONSTRAINT "FK_222e5175fe662e42d458c36d1ae"`);
        await queryRunner.query(`ALTER TABLE "project_task_assignees" DROP CONSTRAINT "FK_07e678f999df84477d670a8c058"`);
        await queryRunner.query(`ALTER TABLE "project_task_assignees" DROP CONSTRAINT "FK_9adee25ffae6275d6516c094929"`);
        await queryRunner.query(`DROP TABLE "project_task_comments"`);
        await queryRunner.query(`DROP TABLE "project_subtasks"`);
        await queryRunner.query(`DROP TABLE "project_tasks"`);
        await queryRunner.query(`DROP TYPE "public"."project_task_priority"`);
        await queryRunner.query(`DROP TYPE "public"."project_task_status"`);
        await queryRunner.query(`DROP TABLE "project_task_dependencies"`);
        await queryRunner.query(`DROP TABLE "project_task_assignees"`);
    }

}
