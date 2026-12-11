import { MigrationInterface, QueryRunner } from "typeorm";

export class RequestForm1796976284465 implements MigrationInterface {
    name = 'RequestForm1796976284465'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "project_requests" ADD "is_internal" boolean NOT NULL DEFAULT false`);
        await queryRunner.query(`ALTER TABLE "project_requests" ADD "initiator_id" uuid`);
        await queryRunner.query(`ALTER TABLE "project_requests" ADD "guests" integer`);
        await queryRunner.query(`ALTER TABLE "project_requests" ADD "estimated_budget" numeric(14,2)`);
        await queryRunner.query(`ALTER TABLE "project_requests" ADD "location" character varying(200)`);
        await queryRunner.query(`ALTER TABLE "projects" ADD "request_id" uuid`);
        await queryRunner.query(`ALTER TABLE "project_requests" DROP CONSTRAINT "FK_d8c9cdceb5a12aefa7ca40812c8"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_d8c9cdceb5a12aefa7ca40812c"`);
        await queryRunner.query(`ALTER TABLE "project_requests" ALTER COLUMN "client_id" DROP NOT NULL`);
        await queryRunner.query(`ALTER TABLE "project_requests" ALTER COLUMN "type" DROP NOT NULL`);
        await queryRunner.query(`CREATE INDEX "IDX_d8c9cdceb5a12aefa7ca40812c" ON "project_requests"  ("company_id", "client_id") `);
        await queryRunner.query(`ALTER TABLE "projects" ADD CONSTRAINT "UQ_80ac4c7e70d66c0b4fde49cbc31" UNIQUE ("company_id", "request_id")`);
        await queryRunner.query(`ALTER TABLE "project_requests" ADD CONSTRAINT "FK_d8c9cdceb5a12aefa7ca40812c8" FOREIGN KEY ("client_id", "company_id") REFERENCES "counterparties"("id","company_id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_requests" ADD CONSTRAINT "FK_688f97147f11f9d02f4033f9db2" FOREIGN KEY ("initiator_id", "company_id") REFERENCES "employees"("id","company_id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "projects" ADD CONSTRAINT "FK_80ac4c7e70d66c0b4fde49cbc31" FOREIGN KEY ("request_id", "company_id") REFERENCES "project_requests"("id","company_id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "projects" DROP CONSTRAINT "FK_80ac4c7e70d66c0b4fde49cbc31"`);
        await queryRunner.query(`ALTER TABLE "project_requests" DROP CONSTRAINT "FK_688f97147f11f9d02f4033f9db2"`);
        await queryRunner.query(`ALTER TABLE "project_requests" DROP CONSTRAINT "FK_d8c9cdceb5a12aefa7ca40812c8"`);
        await queryRunner.query(`ALTER TABLE "projects" DROP CONSTRAINT "UQ_80ac4c7e70d66c0b4fde49cbc31"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_d8c9cdceb5a12aefa7ca40812c"`);
        await queryRunner.query(`ALTER TABLE "project_requests" ALTER COLUMN "type" SET NOT NULL`);
        await queryRunner.query(`ALTER TABLE "project_requests" ALTER COLUMN "client_id" SET NOT NULL`);
        await queryRunner.query(`CREATE INDEX "IDX_d8c9cdceb5a12aefa7ca40812c" ON "project_requests" USING btree ("client_id", "company_id") `);
        await queryRunner.query(`ALTER TABLE "project_requests" ADD CONSTRAINT "FK_d8c9cdceb5a12aefa7ca40812c8" FOREIGN KEY ("client_id", "company_id") REFERENCES "counterparties"("id","company_id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN "request_id"`);
        await queryRunner.query(`ALTER TABLE "project_requests" DROP COLUMN "location"`);
        await queryRunner.query(`ALTER TABLE "project_requests" DROP COLUMN "estimated_budget"`);
        await queryRunner.query(`ALTER TABLE "project_requests" DROP COLUMN "guests"`);
        await queryRunner.query(`ALTER TABLE "project_requests" DROP COLUMN "initiator_id"`);
        await queryRunner.query(`ALTER TABLE "project_requests" DROP COLUMN "is_internal"`);
    }

}
