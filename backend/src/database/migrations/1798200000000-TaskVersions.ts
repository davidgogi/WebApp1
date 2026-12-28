import { MigrationInterface, QueryRunner } from "typeorm";

export class TaskVersions1798200000000 implements MigrationInterface {
    name = 'TaskVersions1798200000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "project_task_stages" ADD "version" integer NOT NULL DEFAULT '1'`);
        await queryRunner.query(`ALTER TABLE "project_tasks" ADD "version" integer NOT NULL DEFAULT '1'`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "project_tasks" DROP COLUMN "version"`);
        await queryRunner.query(`ALTER TABLE "project_task_stages" DROP COLUMN "version"`);
    }
}
