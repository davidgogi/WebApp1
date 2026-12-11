import { MigrationInterface, QueryRunner } from "typeorm";

export class RequestReview1796977981449 implements MigrationInterface {
    name = 'RequestReview1796977981449'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "project_requests" ADD "submitted_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "project_requests" ADD "clarify_note" text`);
        await queryRunner.query(`ALTER TABLE "project_requests" ADD "clarified_by_name" character varying`);
        await queryRunner.query(`ALTER TABLE "project_requests" ADD "clarified_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "project_requests" ADD "decided_by_name" character varying`);
        await queryRunner.query(`ALTER TABLE "project_requests" ADD "decided_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`UPDATE "project_requests" SET "submitted_at" = "status_changed_at" WHERE "status" IN ('under_review', 'clarifying')`);
        await queryRunner.query(`UPDATE "project_requests" SET "decided_at" = "status_changed_at" WHERE "status" IN ('approved', 'rejected', 'lost')`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "project_requests" DROP COLUMN "decided_at"`);
        await queryRunner.query(`ALTER TABLE "project_requests" DROP COLUMN "decided_by_name"`);
        await queryRunner.query(`ALTER TABLE "project_requests" DROP COLUMN "clarified_at"`);
        await queryRunner.query(`ALTER TABLE "project_requests" DROP COLUMN "clarified_by_name"`);
        await queryRunner.query(`ALTER TABLE "project_requests" DROP COLUMN "clarify_note"`);
        await queryRunner.query(`ALTER TABLE "project_requests" DROP COLUMN "submitted_at"`);
    }

}
