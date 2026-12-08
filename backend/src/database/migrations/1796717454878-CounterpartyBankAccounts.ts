import { MigrationInterface, QueryRunner } from "typeorm";

export class CounterpartyBankAccounts1796717454878 implements MigrationInterface {
    name = 'CounterpartyBankAccounts1796717454878'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "counterparty_bank_accounts" ("company_id" uuid NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "counterparty_id" uuid NOT NULL, "bank_name" character varying, "iban" character varying NOT NULL, "currency" character varying(3) NOT NULL DEFAULT 'GEL', "note" character varying, "is_main" boolean NOT NULL DEFAULT false, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_5a2590e53e1104b9b242b2e4375" UNIQUE ("company_id", "counterparty_id", "iban"), CONSTRAINT "PK_e2184531f759ad012a7e4bf2cbb" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "counterparty_bank_accounts_one_main" ON "counterparty_bank_accounts"  ("company_id", "counterparty_id") WHERE "is_main"`);
        await queryRunner.query(`ALTER TABLE "counterparty_bank_accounts" ADD CONSTRAINT "FK_9016ba6e33a6e90d360e8f17a9c" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "counterparty_bank_accounts" ADD CONSTRAINT "FK_fdaa3195041f78e566a627930e2" FOREIGN KEY ("counterparty_id", "company_id") REFERENCES "counterparties"("id","company_id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "counterparty_bank_accounts" DROP CONSTRAINT "FK_fdaa3195041f78e566a627930e2"`);
        await queryRunner.query(`ALTER TABLE "counterparty_bank_accounts" DROP CONSTRAINT "FK_9016ba6e33a6e90d360e8f17a9c"`);
        await queryRunner.query(`DROP INDEX "public"."counterparty_bank_accounts_one_main"`);
        await queryRunner.query(`DROP TABLE "counterparty_bank_accounts"`);
    }

}
