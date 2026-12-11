import { MigrationInterface, QueryRunner } from "typeorm";

export class RequestReasons1796978952541 implements MigrationInterface {
    name = 'RequestReasons1796978952541'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."request_reason_kind" AS ENUM('rejection', 'loss')`);
        await queryRunner.query(`CREATE TYPE "public"."request_reason_status" AS ENUM('active', 'inactive')`);
        await queryRunner.query(`CREATE TABLE "request_reasons" ("company_id" uuid NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "kind" "public"."request_reason_kind" NOT NULL, "name" character varying(200) NOT NULL, "status" "public"."request_reason_status" NOT NULL DEFAULT 'active', "position" integer NOT NULL DEFAULT '0', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_ddbe2e4755bc4495114809ca611" UNIQUE ("company_id", "id"), CONSTRAINT "PK_401f9d36b966d5935a1674571a5" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "project_requests" ADD "decision_reason_id" uuid`);
        await queryRunner.query(`ALTER TABLE "project_requests" ADD "decision_reason" character varying(200)`);
        await queryRunner.query(`ALTER TABLE "project_requests" ADD "decision_comment" text`);
        await queryRunner.query(`ALTER TABLE "request_reasons" ADD CONSTRAINT "FK_589feaeb3d5aea2f12a5ef2b129" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_requests" ADD CONSTRAINT "FK_21c0c3fb840df9d7de33ec30f53" FOREIGN KEY ("decision_reason_id", "company_id") REFERENCES "request_reasons"("id","company_id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "project_requests" DROP CONSTRAINT "FK_21c0c3fb840df9d7de33ec30f53"`);
        await queryRunner.query(`ALTER TABLE "request_reasons" DROP CONSTRAINT "FK_589feaeb3d5aea2f12a5ef2b129"`);
        await queryRunner.query(`ALTER TABLE "project_requests" DROP COLUMN "decision_comment"`);
        await queryRunner.query(`ALTER TABLE "project_requests" DROP COLUMN "decision_reason"`);
        await queryRunner.query(`ALTER TABLE "project_requests" DROP COLUMN "decision_reason_id"`);
        await queryRunner.query(`DROP TABLE "request_reasons"`);
        await queryRunner.query(`DROP TYPE "public"."request_reason_status"`);
        await queryRunner.query(`DROP TYPE "public"."request_reason_kind"`);
    }

}
