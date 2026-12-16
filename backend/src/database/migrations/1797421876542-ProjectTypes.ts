import { MigrationInterface, QueryRunner } from "typeorm";

export class ProjectTypes1797421876542 implements MigrationInterface {
    name = 'ProjectTypes1797421876542'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."project_type_status" AS ENUM('active', 'inactive')`);
        await queryRunner.query(`CREATE TABLE "project_types" ("company_id" uuid NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(100) NOT NULL, "status" "public"."project_type_status" NOT NULL DEFAULT 'active', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_b0e3d694c199b4838a7c9fbd1f6" UNIQUE ("company_id", "id"), CONSTRAINT "PK_a92511c5000b6b331876bbbce08" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "project_types" ADD CONSTRAINT "FK_aaa42e9d2fb9071b3bee3b799cc" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_types" ADD "old_key" character varying(100)`);
        await queryRunner.query(`CREATE TEMP TABLE "default_project_types" ("en" varchar, "ka" varchar, "ru" varchar)`);
        await queryRunner.query(`INSERT INTO "default_project_types" VALUES ('Corporate', 'კორპორატიული', 'Корпоратив'), ('Conference', 'კონფერენცია', 'Конференция'), ('Wedding', 'ქორწილი', 'Свадьба'), ('Festival', 'ფესტივალი', 'Фестиваль'), ('Concert', 'კონცერტი', 'Концерт'), ('Exhibition', 'გამოფენა', 'Выставка'), ('Birthday', 'დაბადების დღე', 'День рождения'), ('Training', 'ტრენინგი', 'Тренинг'), ('Team building', 'გუნდური ღონისძიება', 'Тимбилдинг')`);
        await queryRunner.query(`INSERT INTO "project_types" ("company_id", "name", "old_key")
  SELECT c."id", CASE COALESCE(l."language", 'en') WHEN 'ka' THEN d."ka" WHEN 'ru' THEN d."ru" ELSE d."en" END, lower(d."en")
  FROM "companies" c
  CROSS JOIN "default_project_types" d
  LEFT JOIN LATERAL (
    SELECT u."language" FROM "users" u JOIN "employees" e ON e."id" = u."employee_id" AND e."is_system_admin"
    WHERE u."company_id" = c."id" LIMIT 1
  ) l ON true
  WHERE c."id" IN (SELECT "company_id" FROM "projects" UNION SELECT "company_id" FROM "project_requests")`);
        await queryRunner.query(`INSERT INTO "project_types" ("company_id", "name", "old_key")
  SELECT DISTINCT ON (used."company_id", lower(used."name")) used."company_id", used."name", lower(used."name")
  FROM (
    SELECT "company_id", btrim("type") AS "name" FROM "projects"
    UNION ALL
    SELECT "company_id", btrim("type") FROM "project_requests" WHERE btrim(COALESCE("type", '')) <> ''
  ) used
  WHERE NOT EXISTS (
    SELECT 1 FROM "project_types" t
    WHERE t."company_id" = used."company_id" AND (t."old_key" = lower(used."name") OR lower(t."name") = lower(used."name"))
  )
  ORDER BY used."company_id", lower(used."name"), used."name"`);
        await queryRunner.query(`ALTER TABLE "projects" ADD "type_id" uuid`);
        await queryRunner.query(`ALTER TABLE "project_requests" ADD "type_id" uuid`);
        await queryRunner.query(`UPDATE "projects" p SET "type_id" = (
  SELECT t."id" FROM "project_types" t
  WHERE t."company_id" = p."company_id" AND (t."old_key" = lower(btrim(p."type")) OR lower(t."name") = lower(btrim(p."type")))
  ORDER BY (t."old_key" = lower(btrim(p."type"))) DESC LIMIT 1
)`);
        await queryRunner.query(`UPDATE "project_requests" r SET "type_id" = (
  SELECT t."id" FROM "project_types" t
  WHERE t."company_id" = r."company_id" AND (t."old_key" = lower(btrim(r."type")) OR lower(t."name") = lower(btrim(r."type")))
  ORDER BY (t."old_key" = lower(btrim(r."type"))) DESC LIMIT 1
) WHERE btrim(COALESCE(r."type", '')) <> ''`);
        await queryRunner.query(`DROP TABLE "default_project_types"`);
        await queryRunner.query(`ALTER TABLE "project_types" DROP COLUMN "old_key"`);
        await queryRunner.query(`ALTER TABLE "projects" ALTER COLUMN "type_id" SET NOT NULL`);
        await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN "type"`);
        await queryRunner.query(`ALTER TABLE "project_requests" DROP COLUMN "type"`);
        await queryRunner.query(`CREATE INDEX "IDX_63d3ac770243c08d6d1a70517a" ON "projects" ("company_id", "type_id")`);
        await queryRunner.query(`ALTER TABLE "project_requests" ADD CONSTRAINT "FK_77024556a371a9ad45cad38e205" FOREIGN KEY ("type_id", "company_id") REFERENCES "project_types"("id","company_id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "projects" ADD CONSTRAINT "FK_63d3ac770243c08d6d1a70517a9" FOREIGN KEY ("type_id", "company_id") REFERENCES "project_types"("id","company_id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "projects" DROP CONSTRAINT "FK_63d3ac770243c08d6d1a70517a9"`);
        await queryRunner.query(`ALTER TABLE "project_requests" DROP CONSTRAINT "FK_77024556a371a9ad45cad38e205"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_63d3ac770243c08d6d1a70517a"`);
        await queryRunner.query(`ALTER TABLE "projects" ADD "type" character varying(100)`);
        await queryRunner.query(`ALTER TABLE "project_requests" ADD "type" character varying(100)`);
        await queryRunner.query(`UPDATE "projects" p SET "type" = t."name" FROM "project_types" t WHERE t."company_id" = p."company_id" AND t."id" = p."type_id"`);
        await queryRunner.query(`UPDATE "project_requests" r SET "type" = t."name" FROM "project_types" t WHERE t."company_id" = r."company_id" AND t."id" = r."type_id"`);
        await queryRunner.query(`ALTER TABLE "projects" ALTER COLUMN "type" SET NOT NULL`);
        await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN "type_id"`);
        await queryRunner.query(`ALTER TABLE "project_requests" DROP COLUMN "type_id"`);
        await queryRunner.query(`DROP TABLE "project_types"`);
        await queryRunner.query(`DROP TYPE "public"."project_type_status"`);
    }

}
