import { MigrationInterface, QueryRunner } from "typeorm";

export class ContactOptionalFields1798550000000 implements MigrationInterface {
    name = 'ContactOptionalFields1798550000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "counterparty_contacts" ALTER COLUMN "position" DROP NOT NULL`);
        await queryRunner.query(`ALTER TABLE "counterparty_contacts" ALTER COLUMN "email" DROP NOT NULL`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`UPDATE "counterparty_contacts" SET "email" = '' WHERE "email" IS NULL`);
        await queryRunner.query(`UPDATE "counterparty_contacts" SET "position" = '' WHERE "position" IS NULL`);
        await queryRunner.query(`ALTER TABLE "counterparty_contacts" ALTER COLUMN "email" SET NOT NULL`);
        await queryRunner.query(`ALTER TABLE "counterparty_contacts" ALTER COLUMN "position" SET NOT NULL`);
    }

}
