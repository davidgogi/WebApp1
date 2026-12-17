import { MigrationInterface, QueryRunner } from "typeorm";

export class ProjectTemplates1797426443399 implements MigrationInterface {
    name = 'ProjectTemplates1797426443399'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "project_stages" ("company_id" uuid NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "project_id" uuid NOT NULL, "name" character varying(100) NOT NULL, "start_date" date, "end_date" date, "position" integer NOT NULL DEFAULT '0', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_af9e9a2457cbe12330d374bcdcf" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."project_team_status" AS ENUM('active', 'inactive')`);
        await queryRunner.query(`CREATE TABLE "project_teams" ("company_id" uuid NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(100) NOT NULL, "status" "public"."project_team_status" NOT NULL DEFAULT 'active', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_aa3d240405b804de67a4a203e82" UNIQUE ("company_id", "id"), CONSTRAINT "PK_01a9679008fec32d42fe331ff10" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "project_team_members" ("company_id" uuid NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "team_id" uuid NOT NULL, "employee_id" uuid NOT NULL, "role" character varying(100), "position" integer NOT NULL DEFAULT '0', CONSTRAINT "UQ_270acc95d58281155957f13719c" UNIQUE ("company_id", "team_id", "employee_id"), CONSTRAINT "PK_005000583312b398393c8296d18" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "project_template_teams" ("company_id" uuid NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "template_id" uuid NOT NULL, "team_id" uuid NOT NULL, "position" integer NOT NULL DEFAULT '0', CONSTRAINT "UQ_aba3bf8ee16eb88d2728d805586" UNIQUE ("company_id", "template_id", "team_id"), CONSTRAINT "PK_4de5ef5e8dea595bb8a6ab97e33" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."project_template_status" AS ENUM('active', 'inactive')`);
        await queryRunner.query(`CREATE TABLE "project_templates" ("company_id" uuid NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(150) NOT NULL, "type_id" uuid NOT NULL, "status" "public"."project_template_status" NOT NULL DEFAULT 'active', "stages" jsonb NOT NULL DEFAULT '[]', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_2d993a03489b5c765a60ab18930" UNIQUE ("company_id", "id"), CONSTRAINT "PK_8ad4477f22e9b6e0880f1053449" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_28862ace5e33514636e8c48965" ON "project_templates"  ("company_id", "type_id") `);
        await queryRunner.query(`CREATE TABLE "project_template_members" ("company_id" uuid NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "template_id" uuid NOT NULL, "employee_id" uuid NOT NULL, "role" character varying(100), "position" integer NOT NULL DEFAULT '0', CONSTRAINT "UQ_db9d12dac226dcc58911c252357" UNIQUE ("company_id", "template_id", "employee_id"), CONSTRAINT "PK_b3d6fb5b7c00b2cd657a5a4f663" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "project_members" ALTER COLUMN "role" DROP NOT NULL`);
        await queryRunner.query(`ALTER TABLE "project_stages" ADD CONSTRAINT "FK_495e4ac699166a18b83bdcba956" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_stages" ADD CONSTRAINT "FK_ffbfb2564e7397856dec92ccd17" FOREIGN KEY ("project_id", "company_id") REFERENCES "projects"("id","company_id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_teams" ADD CONSTRAINT "FK_90a3b9467a8d10260a9acfe0ac2" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_team_members" ADD CONSTRAINT "FK_50a8a3ec71d65123ae0424bd05b" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_team_members" ADD CONSTRAINT "FK_d00b1c0f552da20a1b36e3c2c66" FOREIGN KEY ("team_id", "company_id") REFERENCES "project_teams"("id","company_id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_team_members" ADD CONSTRAINT "FK_3f94e33367256290a0a9ba1819a" FOREIGN KEY ("employee_id", "company_id") REFERENCES "employees"("id","company_id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_template_teams" ADD CONSTRAINT "FK_8e1ee42591943f050aaea7c0fc0" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_template_teams" ADD CONSTRAINT "FK_f279ad920fb29c1d6217690fc0e" FOREIGN KEY ("template_id", "company_id") REFERENCES "project_templates"("id","company_id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_template_teams" ADD CONSTRAINT "FK_90506132b11efcebce437854481" FOREIGN KEY ("team_id", "company_id") REFERENCES "project_teams"("id","company_id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_templates" ADD CONSTRAINT "FK_102c30d86ca3a8fcc1ac1971fac" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_templates" ADD CONSTRAINT "FK_28862ace5e33514636e8c489652" FOREIGN KEY ("type_id", "company_id") REFERENCES "project_types"("id","company_id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_template_members" ADD CONSTRAINT "FK_37a737592858e14d53d9e10807d" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_template_members" ADD CONSTRAINT "FK_4f4092e80fd8219607f774192ae" FOREIGN KEY ("template_id", "company_id") REFERENCES "project_templates"("id","company_id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_template_members" ADD CONSTRAINT "FK_2cdb8aa5057f0711624273fe8e8" FOREIGN KEY ("employee_id", "company_id") REFERENCES "employees"("id","company_id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "project_template_members" DROP CONSTRAINT "FK_2cdb8aa5057f0711624273fe8e8"`);
        await queryRunner.query(`ALTER TABLE "project_template_members" DROP CONSTRAINT "FK_4f4092e80fd8219607f774192ae"`);
        await queryRunner.query(`ALTER TABLE "project_template_members" DROP CONSTRAINT "FK_37a737592858e14d53d9e10807d"`);
        await queryRunner.query(`ALTER TABLE "project_templates" DROP CONSTRAINT "FK_28862ace5e33514636e8c489652"`);
        await queryRunner.query(`ALTER TABLE "project_templates" DROP CONSTRAINT "FK_102c30d86ca3a8fcc1ac1971fac"`);
        await queryRunner.query(`ALTER TABLE "project_template_teams" DROP CONSTRAINT "FK_90506132b11efcebce437854481"`);
        await queryRunner.query(`ALTER TABLE "project_template_teams" DROP CONSTRAINT "FK_f279ad920fb29c1d6217690fc0e"`);
        await queryRunner.query(`ALTER TABLE "project_template_teams" DROP CONSTRAINT "FK_8e1ee42591943f050aaea7c0fc0"`);
        await queryRunner.query(`ALTER TABLE "project_team_members" DROP CONSTRAINT "FK_3f94e33367256290a0a9ba1819a"`);
        await queryRunner.query(`ALTER TABLE "project_team_members" DROP CONSTRAINT "FK_d00b1c0f552da20a1b36e3c2c66"`);
        await queryRunner.query(`ALTER TABLE "project_team_members" DROP CONSTRAINT "FK_50a8a3ec71d65123ae0424bd05b"`);
        await queryRunner.query(`ALTER TABLE "project_teams" DROP CONSTRAINT "FK_90a3b9467a8d10260a9acfe0ac2"`);
        await queryRunner.query(`ALTER TABLE "project_stages" DROP CONSTRAINT "FK_ffbfb2564e7397856dec92ccd17"`);
        await queryRunner.query(`ALTER TABLE "project_stages" DROP CONSTRAINT "FK_495e4ac699166a18b83bdcba956"`);
        await queryRunner.query(`UPDATE "project_members" SET "role" = '—' WHERE "role" IS NULL`);
        await queryRunner.query(`ALTER TABLE "project_members" ALTER COLUMN "role" SET NOT NULL`);
        await queryRunner.query(`DROP TABLE "project_template_members"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_28862ace5e33514636e8c48965"`);
        await queryRunner.query(`DROP TABLE "project_templates"`);
        await queryRunner.query(`DROP TYPE "public"."project_template_status"`);
        await queryRunner.query(`DROP TABLE "project_template_teams"`);
        await queryRunner.query(`DROP TABLE "project_team_members"`);
        await queryRunner.query(`DROP TABLE "project_teams"`);
        await queryRunner.query(`DROP TYPE "public"."project_team_status"`);
        await queryRunner.query(`DROP TABLE "project_stages"`);
    }

}
