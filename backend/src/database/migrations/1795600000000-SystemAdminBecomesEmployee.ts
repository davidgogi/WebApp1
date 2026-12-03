import { MigrationInterface, QueryRunner } from 'typeorm';

export class SystemAdminBecomesEmployee1795600000000 implements MigrationInterface {
  name = 'SystemAdminBecomesEmployee1795600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const admins: { id: string; company_id: string; display_name: string }[] = await queryRunner.query(
      `SELECT "id", "company_id", "display_name" FROM "users" WHERE "role" = 'system_admin' AND "employee_id" IS NULL`,
    );
    for (const admin of admins) {
      const name = admin.display_name.trim();
      const space = name.indexOf(' ');
      const firstName = space === -1 ? name : name.slice(0, space);
      const lastName = space === -1 ? '' : name.slice(space + 1).trim();
      const [employee]: { id: string }[] = await queryRunner.query(
        `INSERT INTO "employees" ("company_id", "first_name", "last_name", "role") VALUES ($1, $2, $3, 'system_admin') RETURNING "id"`,
        [admin.company_id, firstName, lastName],
      );
      await queryRunner.query(`UPDATE "users" SET "employee_id" = $1 WHERE "id" = $2`, [employee.id, admin.id]);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "users" SET "employee_id" = NULL WHERE "role" = 'system_admin' AND "employee_id" IN (SELECT "id" FROM "employees" WHERE "role" = 'system_admin')`,
    );
    await queryRunner.query(`DELETE FROM "employees" WHERE "role" = 'system_admin'`);
  }
}
