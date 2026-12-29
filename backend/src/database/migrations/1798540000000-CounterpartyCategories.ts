import { MigrationInterface, QueryRunner } from "typeorm";

export class CounterpartyCategories1798540000000 implements MigrationInterface {
    name = 'CounterpartyCategories1798540000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."counterparty_category_status" AS ENUM('active', 'inactive')`);
        await queryRunner.query(`CREATE TABLE "counterparty_categories" ("company_id" uuid NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(100) NOT NULL, "status" "public"."counterparty_category_status" NOT NULL DEFAULT 'active', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_11f6fe17a4297e9d83626f37952" UNIQUE ("company_id", "id"), CONSTRAINT "PK_c0e990f03d12616108b0959bb8a" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "counterparty_categories" ADD CONSTRAINT "FK_3a83285994eb5537fe11a1b78b5" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`CREATE TEMP TABLE "default_counterparty_categories" ("en" varchar, "ka" varchar, "ru" varchar)`);
        await queryRunner.query(`INSERT INTO "default_counterparty_categories" VALUES
  ('Catering and food', 'კეიტერინგი და კვება', 'Кейтеринг и питание'),
  ('Venues and hotels', 'საღონისძიებო სივრცეები და სასტუმროები', 'Площадки и отели'),
  ('Decoration and flowers', 'დეკორაცია და ყვავილები', 'Декор и цветы'),
  ('Sound, light and stage', 'ხმა, განათება და სცენა', 'Звук, свет и сцена'),
  ('Photo and video', 'ფოტო და ვიდეო', 'Фото и видео'),
  ('Artists and entertainment', 'არტისტები და გართობა', 'Артисты и развлечения'),
  ('Printing and advertising', 'ბეჭდვა და რეკლამა', 'Печать и реклама'),
  ('Transport and logistics', 'ტრანსპორტი და ლოჯისტიკა', 'Транспорт и логистика'),
  ('Equipment and furniture rental', 'აღჭურვილობისა და ავეჯის გაქირავება', 'Аренда оборудования и мебели'),
  ('Goods and materials', 'საქონელი და მასალები', 'Товары и материалы'),
  ('Finance and banking', 'ფინანსები და ბანკები', 'Финансы и банки'),
  ('Public sector', 'საჯარო სექტორი', 'Государственный сектор'),
  ('Other', 'სხვა', 'Другое')`);
        await queryRunner.query(`INSERT INTO "counterparty_categories" ("company_id", "name")
  SELECT c."id", CASE COALESCE(l."language", 'en') WHEN 'ka' THEN d."ka" WHEN 'ru' THEN d."ru" ELSE d."en" END
  FROM "companies" c
  CROSS JOIN "default_counterparty_categories" d
  LEFT JOIN LATERAL (
    SELECT u."language" FROM "users" u JOIN "employees" e ON e."id" = u."employee_id" AND e."is_system_admin"
    WHERE u."company_id" = c."id" LIMIT 1
  ) l ON true
  WHERE c."id" IN (SELECT "company_id" FROM "counterparties" WHERE btrim(COALESCE("category", '')) <> '')`);
        await queryRunner.query(`INSERT INTO "counterparty_categories" ("company_id", "name")
  SELECT DISTINCT ON (p."company_id", lower(btrim(p."category"))) p."company_id", left(btrim(p."category"), 100)
  FROM "counterparties" p
  WHERE btrim(COALESCE(p."category", '')) <> ''
    AND NOT EXISTS (
      SELECT 1 FROM "counterparty_categories" t
      WHERE t."company_id" = p."company_id" AND lower(t."name") = lower(btrim(p."category"))
    )
  ORDER BY p."company_id", lower(btrim(p."category")), btrim(p."category")`);
        await queryRunner.query(`ALTER TABLE "counterparties" ADD "category_id" uuid`);
        await queryRunner.query(`UPDATE "counterparties" p SET "category_id" = (
  SELECT t."id" FROM "counterparty_categories" t
  WHERE t."company_id" = p."company_id" AND lower(t."name") = lower(btrim(p."category"))
  LIMIT 1
) WHERE btrim(COALESCE(p."category", '')) <> ''`);
        await queryRunner.query(`DROP TABLE "default_counterparty_categories"`);
        await queryRunner.query(`ALTER TABLE "counterparties" DROP COLUMN "category"`);
        await queryRunner.query(`CREATE INDEX "IDX_cb5089c9617fc0100e7bd3363a" ON "counterparties" ("category_id") `);
        await queryRunner.query(`ALTER TABLE "counterparties" ADD CONSTRAINT "FK_b6030be4cef6e4d8c21af43ea9b" FOREIGN KEY ("category_id", "company_id") REFERENCES "counterparty_categories"("id","company_id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "counterparties" DROP CONSTRAINT "FK_b6030be4cef6e4d8c21af43ea9b"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_cb5089c9617fc0100e7bd3363a"`);
        await queryRunner.query(`ALTER TABLE "counterparties" ADD "category" character varying`);
        await queryRunner.query(`UPDATE "counterparties" p SET "category" = t."name" FROM "counterparty_categories" t WHERE t."company_id" = p."company_id" AND t."id" = p."category_id"`);
        await queryRunner.query(`ALTER TABLE "counterparties" DROP COLUMN "category_id"`);
        await queryRunner.query(`DROP TABLE "counterparty_categories"`);
        await queryRunner.query(`DROP TYPE "public"."counterparty_category_status"`);
    }

}
