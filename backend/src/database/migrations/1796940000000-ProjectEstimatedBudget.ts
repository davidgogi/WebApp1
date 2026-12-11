import { MigrationInterface, QueryRunner } from 'typeorm';

export class ProjectEstimatedBudget1796940000000 implements MigrationInterface {
  name = 'ProjectEstimatedBudget1796940000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "projects" ADD "estimated_budget" numeric(14,2)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN "estimated_budget"`);
  }
}
