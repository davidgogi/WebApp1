import { MigrationInterface, QueryRunner } from 'typeorm';

export class ProjectCancelReason1796930000000 implements MigrationInterface {
  name = 'ProjectCancelReason1796930000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "projects" ADD "cancel_reason" text`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN "cancel_reason"`);
  }
}
