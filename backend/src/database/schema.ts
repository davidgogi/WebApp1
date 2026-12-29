import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DataSource } from 'typeorm';
import { PostgresDataSourceOptions } from 'typeorm/driver/postgres/PostgresDataSourceOptions.js';
import { addMissingCompanyIds } from './company-id-backfill.js';
import { SuppliersBecomePartners1794225600000 } from './migrations/1794225600000-SuppliersBecomePartners.js';
import { ProductGroupsBecomeRecords1794312000000 } from './migrations/1794312000000-ProductGroupsBecomeRecords.js';
import { SuperuserBecomesPlatformAdmin1794398400000 } from './migrations/1794398400000-SuperuserBecomesPlatformAdmin.js';
import { PartnersBecomeCounterparties1794657600000 } from './migrations/1794657600000-PartnersBecomeCounterparties.js';
import { CounterpartyDetails1795000000000 } from './migrations/1795000000000-CounterpartyDetails.js';
import { SystemAdminBecomesEmployee1795600000000 } from './migrations/1795600000000-SystemAdminBecomesEmployee.js';
import { EmployeeModules1797240000000 } from './migrations/1797240000000-EmployeeModules.js';
import { ProjectTypes1797421876542 } from './migrations/1797421876542-ProjectTypes.js';
import { CounterpartyCategories1798540000000 } from './migrations/1798540000000-CounterpartyCategories.js';

const compiledRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

export function schemaOptions(
  owner: PostgresDataSourceOptions,
): PostgresDataSourceOptions {
  return {
    ...owner,
    entities: [join(compiledRoot, '**', '*.entity.js')],
    migrations: [join(compiledRoot, 'database', 'migrations', '*.js')],
    synchronize: false,
    migrationsRun: false,
  };
}

async function builtBySynchronize(dataSource: DataSource): Promise<boolean> {
  const runner = dataSource.createQueryRunner();
  try {
    if (!(await runner.hasTable('companies'))) {
      return false;
    }
    if (!(await runner.hasTable('migrations'))) {
      return true;
    }
    const done = await dataSource.query<unknown[]>(
      'SELECT 1 FROM migrations LIMIT 1',
    );
    return done.length === 0;
  } finally {
    await runner.release();
  }
}

async function runDataMigrations(dataSource: DataSource): Promise<void> {
  const runner = dataSource.createQueryRunner();
  try {
    const pending = [
      (await runner.hasTable('suppliers'))
        ? new SuppliersBecomePartners1794225600000()
        : null,
      (await runner.hasColumn('products', 'product_group'))
        ? new ProductGroupsBecomeRecords1794312000000()
        : null,
      (await runner.hasTable('users')) &&
      !(await runner.hasTable('platform_admins'))
        ? new SuperuserBecomesPlatformAdmin1794398400000()
        : null,
      (await runner.hasTable('suppliers')) ||
      (await runner.hasTable('partners'))
        ? new PartnersBecomeCounterparties1794657600000()
        : null,
      ((await runner.hasTable('suppliers')) ||
        (await runner.hasTable('partners')) ||
        (await runner.hasTable('counterparties'))) &&
      !(await runner.hasColumn('counterparties', 'number'))
        ? new CounterpartyDetails1795000000000()
        : null,
      (await runner.hasTable('employees')) &&
      (await runner.hasColumn('users', 'employee_id'))
        ? new SystemAdminBecomesEmployee1795600000000()
        : null,
      (await runner.hasColumn('employees', 'module')) && !(await runner.hasTable('employee_modules'))
        ? new EmployeeModules1797240000000()
        : null,
      (await runner.hasColumn('projects', 'type')) && !(await runner.hasTable('project_types'))
        ? new ProjectTypes1797421876542()
        : null,
      (await runner.hasColumn('counterparties', 'category')) && !(await runner.hasTable('counterparty_categories'))
        ? new CounterpartyCategories1798540000000()
        : null,
    ].filter((migration) => migration !== null);
    for (const migration of pending) {
      await runner.startTransaction();
      await migration.up(runner);
      await runner.commitTransaction();
    }
  } catch (error) {
    if (runner.isTransactionActive) {
      await runner.rollbackTransaction();
    }
    throw error;
  } finally {
    await runner.release();
  }
}

export async function migrateDatabase(
  owner: PostgresDataSourceOptions,
): Promise<void> {
  const dataSource = new DataSource(schemaOptions(owner));
  await dataSource.initialize();
  try {
    if (await builtBySynchronize(dataSource)) {
      console.log(
        'Database was built by synchronize: bringing it up to date and marking the migrations as done',
      );
      await addMissingCompanyIds(owner);
      await runDataMigrations(dataSource);
      await dataSource.synchronize();
      await dataSource.runMigrations({ fake: true });
    }
    const done = await dataSource.runMigrations();
    for (const migration of done) {
      console.log(`Migration ran: ${migration.name}`);
    }
  } finally {
    await dataSource.destroy();
  }
}
