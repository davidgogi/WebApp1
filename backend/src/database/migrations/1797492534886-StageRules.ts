import { MigrationInterface, QueryRunner } from "typeorm";

export class StageRules1797492534886 implements MigrationInterface {
    name = 'StageRules1797492534886'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "project_stages" ADD "start_rule" jsonb`);
        await queryRunner.query(`ALTER TABLE "project_stages" ADD "end_rule" jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "project_stages" DROP COLUMN "end_rule"`);
        await queryRunner.query(`ALTER TABLE "project_stages" DROP COLUMN "start_rule"`);
    }

}
