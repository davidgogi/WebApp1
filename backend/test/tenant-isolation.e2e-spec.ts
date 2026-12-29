import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomInt } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import ExcelJS from 'exceljs';
import { DataSource, type QueryRunner } from 'typeorm';

if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

const owner = {
  type: 'postgres' as const,
  host: process.env.DB_HOST ?? '127.0.0.1',
  port: Number(process.env.DB_PORT ?? 5432),
  username: process.env.DB_USERNAME ?? 'postgres',
  password: process.env.DB_PASSWORD ?? '',
};
const suffix = randomBytes(4).toString('hex');
const database = `webapp_e2e_${suffix}`;
const appRole = `webapp_e2e_${suffix}`;
const appPassword = randomBytes(16).toString('hex');
const superuserPassword = randomBytes(12).toString('hex');
const today = new Date().toISOString().slice(0, 10);

interface Tenant {
  label: string;
  secret: string;
  companyId: string;
  systemAdmin: string;
  wmsAdmin: string;
  employeeId: string;
  categoryId: string;
  groupId: string;
  supplierId: string;
  warehouseId: string;
  productId: string;
  receiptId: string;
  storeAdmin: string;
  storeManager: string;
  cashier: string;
  cashierEmployeeId: string;
  salesWarehouseId: string;
  storeId: string;
  sessionId: string;
  expenseCategoryId: string;
  expenseTypeId: string;
  bankAccountId: string;
  expenseId: string;
  saleId: string;
  saleLineId: string;
  clientId: string;
  projectManager: string;
  projectManagerId: string;
  projectId: string;
  requestId: string;
  reasonId: string;
  typeId: string;
  teamId: string;
  templateId: string;
  stageId: string;
  taskStageId: string;
  taskId: string;
  subtaskId: string;
  commentId: string;
}

interface Reply {
  status: number;
  body: any;
  text: string;
}

let server: ChildProcess | undefined;
let serverLog = '';
let baseUrl = '';
let a: Tenant;
let b: Tenant;

function digits(count: number): string {
  return Array.from({ length: count }, (_, i) =>
    String(i === 0 ? randomInt(1, 10) : randomInt(0, 10)),
  ).join('');
}

function counterpartyDetails() {
  return {
    organizationType: 'company',
    identificationCode: digits(9),
    vatPayer: false,
    contactPerson: 'Nino',
    phone: '+995 555 12 34 56',
    email: 'test@example.com',
    address: 'Tbilisi',
    status: 'active',
  };
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

async function ownerQuery(sql: string): Promise<void> {
  const connection = new DataSource({ ...owner, database: 'postgres' });
  await connection.initialize();
  try {
    await connection.query(sql);
  } finally {
    await connection.destroy();
  }
}

async function call(
  method: string,
  path: string,
  token?: string,
  body?: unknown,
): Promise<Reply> {
  const response = await fetch(baseUrl + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  const json = text.startsWith('{') || text.startsWith('[');
  return {
    status: response.status,
    body: json ? JSON.parse(text) : text,
    text,
  };
}

async function ok(
  method: string,
  path: string,
  token?: string,
  body?: unknown,
): Promise<any> {
  const reply = await call(method, path, token, body);
  if (reply.status >= 300) {
    throw new Error(
      `${method} ${path} answered ${reply.status}: ${reply.text}`,
    );
  }
  return reply.body;
}

async function login(username: string, password: string): Promise<string> {
  const session = await ok('POST', '/auth/login', undefined, {
    username,
    password,
  });
  return session.token;
}

async function startServer(): Promise<void> {
  const port = await freePort();
  baseUrl = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['dist/main.js'], {
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(port),
      DB_DATABASE: database,
      DB_APP_USERNAME: appRole,
      DB_APP_PASSWORD: appPassword,
      SUPERUSER_USERNAME: 'superuser',
      SUPERUSER_PASSWORD: superuserPassword,
      AUTH_SECRET: randomBytes(32).toString('hex'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout?.on('data', (chunk) => (serverLog += chunk));
  server.stderr?.on('data', (chunk) => (serverLog += chunk));

  for (let attempt = 0; attempt < 120; attempt++) {
    if (server.exitCode !== null) {
      break;
    }
    const healthy = await fetch(`${baseUrl}/health`).then(
      (health) => health.ok,
      () => false,
    );
    if (healthy) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`The backend did not start:\n${serverLog}`);
}

async function buildTenant(label: string, superuser: string): Promise<Tenant> {
  const secret = `${label} secret ${suffix}`;
  const { company, credentials } = await ok(
    'POST',
    '/superadmin/companies',
    superuser,
    {
      name: `E2E ${label} ${suffix}`,
      legalName: `E2E ${label} ${suffix} LLC`,
      legalForm: 'llc',
      identificationCode: digits(9),
      vatPayer: false,
      legalAddress: 'Tbilisi',
      contactEmail: `${label.toLowerCase()}-${suffix}@example.com`,
      contactPhone: '+995555000000',
      adminFirstName: label,
      adminLastName: 'Admin',
      modules: ['wms', 'store', 'projects'],
      modulePrices: { wms: 0, store: 0, projects: 0 },
      subscriptionStart: today,
    },
  );
  const systemAdmin = await login(credentials.username, credentials.password);

  const employee = await ok('POST', '/hr/employees', systemAdmin, {
    firstName: secret,
    lastName: 'Person',
    personalId: digits(11),
    email: `${label.toLowerCase()}-admin-${suffix}@example.com`,
    phone: '+995555111111',
    birthDate: '1990-01-01',
    hireDate: '2020-01-01',
    position: 'WMS admin',
    role: 'admin',
    module: 'wms',
  });
  const wmsLogin = await ok(
    'POST',
    `/hr/employees/${employee.id}/credentials`,
    systemAdmin,
  );
  const wmsAdmin = await login(wmsLogin.username, wmsLogin.password);

  const category = await ok('POST', '/wms/categories', wmsAdmin, {
    name: `${secret} category`,
  });
  const group = await ok(
    'POST',
    `/wms/categories/${category.id}/groups`,
    wmsAdmin,
    { name: `${secret} group` },
  );
  const supplier = await ok('POST', '/counterparties', wmsAdmin, {
    ...counterpartyDetails(),
    name: `${secret} supplier`,
    isSupplier: true,
    isClient: false,
    contacts: [
      {
        firstName: `${secret} contact`,
        lastName: 'Beridze',
        phone: '+995 555 12 34 56',
        position: 'Sales manager',
        email: 'contact@example.com',
      },
    ],
  });
  const warehouse = await ok('POST', '/wms/warehouses', wmsAdmin, {
    name: `${secret} warehouse`,
    type: 'main',
    address: 'Tbilisi',
  });
  const product = await ok('POST', '/wms/products', wmsAdmin, {
    name: `${secret} product`,
    barcode: `E2E-${label}-${suffix}`,
    categoryId: category.id,
    groupId: group.id,
    supplierId: supplier.id,
    status: 'active',
    usage: 'sale',
    posStatus: 'pos',
    unit: 'pcs',
    costPrice: 1,
    salePrice: 2,
  });
  const receipt = await ok('POST', '/wms/receipts', wmsAdmin, {
    warehouseId: warehouse.id,
    supplierId: supplier.id,
    date: today,
    lines: [{ productId: product.id, quantity: 1, unitCost: 1 }],
  });

  const salesWarehouse = await ok('POST', '/wms/warehouses', wmsAdmin, {
    name: `${secret} sales warehouse`,
    type: 'sales',
    branch: 'Vake',
    address: 'Tbilisi',
  });
  const stockReceipt = await ok('POST', '/wms/receipts', wmsAdmin, {
    warehouseId: salesWarehouse.id,
    supplierId: supplier.id,
    date: today,
    lines: [{ productId: product.id, quantity: 10, unitCost: 1 }],
  });
  await ok('POST', `/wms/receipts/${stockReceipt.id}/post`, wmsAdmin);

  const person = (firstName: string, extra: Record<string, unknown>) => ({
    firstName,
    lastName: 'Person',
    personalId: digits(11),
    email: `${label.toLowerCase()}-${digits(6)}@example.com`,
    phone: '+995555111111',
    birthDate: '1990-01-01',
    hireDate: '2020-01-01',
    position: 'Store',
    ...extra,
  });
  const withLogin = async (token: string, data: Record<string, unknown>) => {
    const added = await ok('POST', '/hr/employees', token, data);
    const access = await ok('POST', `/hr/employees/${added.id}/credentials`, token);
    return { id: added.id as string, token: await login(access.username, access.password) };
  };
  const storeAdmin = await withLogin(systemAdmin, person(`${secret} store admin`, { role: 'admin', module: 'store' }));
  const store = await ok('POST', '/store/stores', storeAdmin.token, {
    name: `${secret} store`,
    address: 'Tbilisi',
    registers: 2,
    warehouseId: salesWarehouse.id,
  });
  const storeManager = await withLogin(storeAdmin.token, person(`${secret} manager`, { role: 'manager', module: 'store' }));
  await ok('PATCH', `/store/stores/${store.id}`, storeAdmin.token, { managerId: storeManager.id });
  const cashier = await withLogin(
    storeManager.token,
    person(`${secret} cashier`, { role: 'cashier', module: 'store', workplaceIds: [store.id] }),
  );
  await ok('PUT', '/store/cash-register/pin', cashier.token, { newPin: '1234' });
  await ok('PUT', '/store/cash-register/pin', storeManager.token, { newPin: '1234' });
  const session = await ok('POST', '/store/cash-register/sessions', cashier.token, {
    storeId: store.id,
    registerNo: 1,
    openingCash: 10,
    pin: '1234',
  });
  const sale = await ok('POST', '/store/pos/sales', cashier.token, {
    items: [{ productId: product.id, quantity: 1 }],
    paymentMethod: 'cash',
  });
  const [expenseCategory] = await ok('POST', '/store/expenses/categories', storeAdmin.token, {
    name: `${secret} expense category`,
  });
  const [withType] = await ok('POST', `/store/expenses/categories/${expenseCategory.id}/types`, storeAdmin.token, {
    name: `${secret} expense type`,
  });
  const [bankAccount] = await ok('POST', '/store/expenses/bank-accounts', storeAdmin.token, {
    name: `${secret} bank`,
    openingBalance: 100,
  });
  const [expense] = await ok('POST', '/store/expenses', cashier.token, {
    lines: [{ typeId: withType.types[0].id, source: 'cash', amount: 1, purpose: `${secret} purpose` }],
  });
  const client = await ok('POST', '/counterparties', systemAdmin, {
    ...counterpartyDetails(),
    name: `${secret} client`,
    isSupplier: false,
    isClient: true,
  });
  const projectManager = await withLogin(
    systemAdmin,
    person(`${secret} project manager`, { role: 'manager', module: 'projects' }),
  );
  const projectType = await ok('POST', '/projects/types', systemAdmin, { name: `${secret} type` });
  const designer = await ok('POST', '/hr/employees', systemAdmin, person(`${secret} designer`, { module: 'projects' }));
  const team = await ok('POST', '/projects/teams', systemAdmin, {
    name: `${secret} team`,
    members: [{ employeeId: designer.id, role: `${secret} role` }],
  });
  const template = await ok('POST', '/projects/templates', systemAdmin, {
    name: `${secret} template`,
    typeId: projectType.id,
    members: [],
    teamIds: [team.id],
    stages: [{ name: `${secret} stage`, start: { rule: 'project_start' }, end: { rule: 'event_day' } }],
  });
  const project = await ok('POST', '/projects/projects', systemAdmin, {
    name: `${secret} project`,
    clientId: client.id,
    typeId: projectType.id,
    managerId: projectManager.id,
    startDate: today,
    eventDate: today,
    templateId: template.id,
  });
  const withTaskStage = await ok('POST', `/projects/projects/${project.id}/task-stages`, systemAdmin, {
    name: `${secret} task stage`,
    startDate: today,
    durationDays: 2,
  });
  const board = await ok('POST', `/projects/projects/${project.id}/tasks`, systemAdmin, {
    name: `${secret} task`,
    stageId: withTaskStage.taskStages[0].id,
    assigneeIds: [projectManager.id],
    subtasks: [{ name: `${secret} subtask` }],
  });
  const comments = await ok('POST', `/projects/projects/${project.id}/tasks/${board.taskId}/comments`, systemAdmin, {
    text: `${secret} comment`,
  });
  const request = await ok('POST', '/projects/requests', systemAdmin, {
    name: `${secret} request`,
    clientId: client.id,
    typeId: projectType.id,
    responsibleId: projectManager.id,
  });
  const reason = await ok('POST', '/projects/reasons', systemAdmin, { kind: 'rejection', name: `${secret} reason` });

  return {
    label,
    secret,
    clientId: client.id,
    projectManager: projectManager.token,
    projectManagerId: projectManager.id,
    projectId: project.id,
    requestId: request.id,
    reasonId: reason.id,
    typeId: projectType.id,
    teamId: team.id,
    templateId: template.id,
    stageId: project.stages[0].id,
    taskStageId: withTaskStage.taskStages[0].id,
    taskId: board.taskId,
    subtaskId: board.tasks[0].subtasks[0].id,
    commentId: comments[0].id,
    companyId: company.id,
    systemAdmin,
    wmsAdmin,
    employeeId: employee.id,
    categoryId: category.id,
    groupId: group.id,
    supplierId: supplier.id,
    warehouseId: warehouse.id,
    productId: product.id,
    receiptId: receipt.id,
    storeAdmin: storeAdmin.token,
    storeManager: storeManager.token,
    cashier: cashier.token,
    cashierEmployeeId: cashier.id,
    salesWarehouseId: salesWarehouse.id,
    storeId: store.id,
    sessionId: session.id,
    expenseCategoryId: expenseCategory.id,
    expenseTypeId: withType.types[0].id,
    bankAccountId: bankAccount.id,
    expenseId: expense.id,
    saleId: sale.id,
    saleLineId: sale.lines[0].id,
  };
}

function expectRefused(reply: Reply, other: Tenant): void {
  expect(reply.status).toBeGreaterThanOrEqual(400);
  expect(reply.status).toBeLessThan(500);
  expect(reply.text).not.toContain(other.secret);
}

async function asAppRole<T>(
  work: (runner: QueryRunner) => Promise<T>,
): Promise<T> {
  const connection = new DataSource({
    ...owner,
    database,
    username: appRole,
    password: appPassword,
  });
  await connection.initialize();
  const runner = connection.createQueryRunner();
  await runner.connect();
  try {
    return await work(runner);
  } finally {
    await runner.release();
    await connection.destroy();
  }
}

beforeAll(async () => {
  await ownerQuery(`CREATE DATABASE "${database}"`);
  await startServer();
  const superuser = (
    await ok('POST', '/auth/superadmin-login', undefined, {
      username: 'superuser',
      password: superuserPassword,
    })
  ).token;
  a = await buildTenant('A', superuser);
  b = await buildTenant('B', superuser);
});

afterAll(async () => {
  if (server && server.exitCode === null) {
    const stopped = new Promise((resolve) => server!.once('exit', resolve));
    server.kill();
    await stopped;
  }
  await ownerQuery(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
  await ownerQuery(`DROP ROLE IF EXISTS "${appRole}"`);
});

describe('tenant isolation', () => {
  const wmsLists = [
    '/wms/warehouses',
    '/wms/products',
    '/wms/categories',
    '/counterparties',
    '/wms/receipts',
  ];

  it('each company sees its own rows', async () => {
    for (const path of wmsLists) {
      expect((await call('GET', path, a.wmsAdmin)).text, path).toContain(
        a.secret,
      );
    }
    expect((await call('GET', '/hr/employees', a.systemAdmin)).text).toContain(
      a.secret,
    );
  });

  it('lists never contain the other company', async () => {
    for (const path of wmsLists) {
      const reply = await call('GET', path, a.wmsAdmin);
      expect(reply.status, path).toBe(200);
      expect(reply.text, path).not.toContain(b.secret);
    }
    for (const path of ['/hr/employees', '/audit', ...wmsLists]) {
      const reply = await call('GET', path, a.systemAdmin);
      expect(reply.status, path).toBe(200);
      expect(reply.text, path).not.toContain(b.secret);
    }
  });

  it("the other company's rows cannot be opened by id", async () => {
    expectRefused(
      await call('GET', `/wms/warehouses/${b.warehouseId}`, a.wmsAdmin),
      b,
    );
    expectRefused(
      await call('GET', `/wms/products/${b.productId}`, a.wmsAdmin),
      b,
    );
    expectRefused(
      await call('GET', `/wms/receipts/${b.receiptId}`, a.wmsAdmin),
      b,
    );
    expectRefused(
      await call('GET', `/hr/employees/${b.employeeId}`, a.systemAdmin),
      b,
    );
    expectRefused(
      await call(
        'GET',
        `/counterparties/${b.supplierId}/history`,
        a.wmsAdmin,
      ),
      b,
    );
    const ownHistory = await call(
      'GET',
      `/counterparties/${b.supplierId}/history`,
      b.wmsAdmin,
    );
    expect(ownHistory.status).toBe(200);
    expect(ownHistory.body.map((entry: { action: string }) => entry.action)).toContain(
      'counterparty.create',
    );
  });

  it("the other company's rows cannot be changed", async () => {
    expectRefused(
      await call('PATCH', `/wms/categories/${b.categoryId}/groups/${b.groupId}`, a.wmsAdmin, { name: `hacked by ${a.label}` }),
      b,
    );
    expectRefused(
      await call('PATCH', `/wms/categories/${a.categoryId}/groups/${b.groupId}`, a.wmsAdmin, { name: `hacked by ${a.label}` }),
      b,
    );
    const hacked = { name: `hacked by ${a.label}` };
    expectRefused(
      await call(
        'PATCH',
        `/wms/warehouses/${b.warehouseId}`,
        a.wmsAdmin,
        hacked,
      ),
      b,
    );
    expectRefused(
      await call('PATCH', `/wms/products/${b.productId}`, a.wmsAdmin, hacked),
      b,
    );
    expectRefused(
      await call(
        'PATCH',
        `/wms/categories/${b.categoryId}`,
        a.wmsAdmin,
        hacked,
      ),
      b,
    );
    expectRefused(
      await call('PATCH', `/counterparties/${b.supplierId}`, a.wmsAdmin, hacked),
      b,
    );
    expectRefused(
      await call('PATCH', `/wms/receipts/${b.receiptId}`, a.wmsAdmin, {
        warehouseId: a.warehouseId,
        supplierId: a.supplierId,
        date: today,
        lines: [{ productId: a.productId, quantity: 5, unitCost: 1 }],
      }),
      b,
    );
    expectRefused(
      await call('PATCH', `/hr/employees/${b.employeeId}`, a.systemAdmin, {
        position: 'hacked',
      }),
      b,
    );

    for (const path of wmsLists) {
      const text = (await call('GET', path, b.wmsAdmin)).text;
      expect(text, path).toContain(b.secret);
      expect(text, path).not.toContain('hacked');
    }
    expect(
      (await call('GET', `/hr/employees/${b.employeeId}`, b.systemAdmin)).body
        .position,
    ).toBe('WMS admin');
  });

  it("the other company's rows cannot be deleted", async () => {
    expectRefused(
      await call('DELETE', `/wms/categories/${b.categoryId}/groups/${b.groupId}?noGroup=true`, a.wmsAdmin),
      b,
    );
    expectRefused(
      await call('DELETE', `/wms/categories/${a.categoryId}/groups/${b.groupId}?noGroup=true`, a.wmsAdmin),
      b,
    );
    expect((await call('GET', '/wms/categories', b.wmsAdmin)).text).toContain(b.groupId);
    expectRefused(
      await call('DELETE', `/wms/receipts/${b.receiptId}`, a.wmsAdmin),
      b,
    );
    expectRefused(
      await call('DELETE', `/wms/products/${b.productId}`, a.wmsAdmin),
      b,
    );
    expectRefused(
      await call('DELETE', `/wms/warehouses/${b.warehouseId}`, a.wmsAdmin),
      b,
    );
    expectRefused(
      await call('DELETE', `/wms/categories/${b.categoryId}`, a.wmsAdmin),
      b,
    );
    expectRefused(
      await call('DELETE', `/counterparties/${b.supplierId}`, a.wmsAdmin),
      b,
    );
    expectRefused(
      await call('DELETE', `/hr/employees/${b.employeeId}`, a.systemAdmin),
      b,
    );

    expect(
      (await call('GET', `/wms/warehouses/${b.warehouseId}`, b.wmsAdmin))
        .status,
    ).toBe(200);
    expect(
      (await call('GET', `/wms/products/${b.productId}`, b.wmsAdmin)).status,
    ).toBe(200);
    expect(
      (await call('GET', `/wms/receipts/${b.receiptId}`, b.wmsAdmin)).status,
    ).toBe(200);
    expect(
      (await call('GET', `/hr/employees/${b.employeeId}`, b.systemAdmin))
        .status,
    ).toBe(200);
    expect((await call('GET', '/wms/categories', b.wmsAdmin)).text).toContain(
      b.categoryId,
    );
    expect((await call('GET', '/counterparties', b.wmsAdmin)).text).toContain(
      b.supplierId,
    );
  });

  it("a counterparties import isn't affected by the other company's counterparties", async () => {
    const name = `${b.secret} imported`;
    const code = digits(9);
    await ok('POST', '/counterparties', b.wmsAdmin, {
      ...counterpartyDetails(),
      name,
      isSupplier: true,
      isClient: false,
      identificationCode: code,
    });
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Counterparties');
    sheet.addRow([
      'Counterparty name',
      'Counterparty type',
      'Counterparty role',
      'Category',
      'Identification code',
      'VAT status',
      'Contact person',
      'Phone',
      'Email',
      'Address',
      'Status',
    ]);
    sheet.addRow([
      name,
      'Company',
      'Client',
      '',
      code,
      'Not a VAT payer',
      'Nino',
      '+995 555 12 34 56',
      'test@example.com',
      'Tbilisi',
      'Active',
    ]);
    const form = new FormData();
    form.append(
      'file',
      new Blob([(await workbook.xlsx.writeBuffer()) as ArrayBuffer]),
      'counterparties.xlsx',
    );
    const response = await fetch(`${baseUrl}/counterparties/import/check`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${a.wmsAdmin}` },
      body: form,
    });
    const report = await response.json();
    expect(report.errors).toEqual([]);
    expect(report.validRows).toBe(1);
  });

  it("the other company's counterparty categories cannot be seen or used", async () => {
    const category = await ok('POST', '/counterparty-categories', b.wmsAdmin, {
      name: `${b.secret} category`,
    });
    const list = await call('GET', '/counterparty-categories', a.wmsAdmin);
    expect(list.status).toBe(200);
    expect(list.text).not.toContain(category.id);
    expect(list.text).not.toContain(b.secret);
    expect(
      (await call('PATCH', `/counterparty-categories/${category.id}`, a.wmsAdmin, { name: 'hacked' })).status,
    ).toBe(404);
    expect((await call('DELETE', `/counterparty-categories/${category.id}`, a.wmsAdmin)).status).toBe(404);
    expect(
      (
        await call('POST', '/counterparties', a.wmsAdmin, {
          ...counterpartyDetails(),
          name: `${a.secret} with foreign category`,
          isSupplier: true,
          isClient: false,
          categoryId: category.id,
        })
      ).status,
    ).toBe(400);
    expect(
      (await call('PATCH', `/counterparties/${a.supplierId}`, a.wmsAdmin, { categoryId: category.id })).status,
    ).toBe(400);
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Counterparties');
    sheet.addRow(['Counterparty name', 'Counterparty type', 'Counterparty role', 'Category', 'Identification code', 'VAT status', 'Status']);
    sheet.addRow([`${a.secret} imported`, 'Company', 'Client', `${b.secret} category`, digits(9), 'Not a VAT payer', 'Active']);
    const form = new FormData();
    form.append('file', new Blob([(await workbook.xlsx.writeBuffer()) as ArrayBuffer]), 'counterparties.xlsx');
    const report = await (
      await fetch(`${baseUrl}/counterparties/import/check`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${a.wmsAdmin}` },
        body: form,
      })
    ).json();
    expect(report.validRows).toBe(0);
    expect(JSON.stringify(report.errors)).toContain('Unknown category');
    expect((await call('GET', '/counterparty-categories', b.wmsAdmin)).text).toContain(category.id);
  });

  it("the other company's counterparty documents cannot be reached", async () => {
    const form = new FormData();
    form.append(
      'file',
      new Blob([`${a.secret} contract`], { type: 'application/pdf' }),
      'contract.pdf',
    );
    form.append('type', 'contract');
    const upload = await fetch(
      `${baseUrl}/counterparties/${a.supplierId}/documents`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${a.wmsAdmin}` },
        body: form,
      },
    );
    expect(upload.status).toBe(201);
    const document = (await upload.json()) as { id: string };
    const base = `/counterparties/${a.supplierId}/documents`;
    const file = `${base}/${document.id}/file`;

    expect((await call('GET', file, a.wmsAdmin)).text).toContain(a.secret);
    expect((await call('GET', base, b.wmsAdmin)).status).toBe(404);
    expect((await call('GET', file, b.wmsAdmin)).status).toBe(404);
    expect(
      (await call('GET', `/counterparties/${b.supplierId}/documents/${document.id}/file`, b.wmsAdmin)).status,
    ).toBe(404);
    expect((await call('DELETE', `${base}/${document.id}`, b.wmsAdmin)).status).toBe(404);
    const intruder = new FormData();
    intruder.append('file', new Blob(['x']), 'x.pdf');
    intruder.append('type', 'other');
    const foreignUpload = await fetch(`${baseUrl}${base}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${b.wmsAdmin}` },
      body: intruder,
    });
    expect(foreignUpload.status).toBe(404);
    expect((await call('GET', base, a.wmsAdmin)).text).not.toContain('x.pdf');
  });

  it("nobody can issue a login for the other company's people", async () => {
    expectRefused(
      await call(
        'POST',
        `/hr/employees/${b.employeeId}/credentials`,
        a.systemAdmin,
      ),
      b,
    );
  });

  it("nobody can change the modules of the other company's people or link theirs to the other company's places", async () => {
    expectRefused(
      await call('PUT', `/hr/employees/${b.cashierEmployeeId}/modules`, a.systemAdmin, {
        modules: [{ module: 'projects', role: 'manager' }],
      }),
      b,
    );
    expectRefused(
      await call('PUT', `/hr/employees/${a.cashierEmployeeId}/modules`, a.systemAdmin, {
        modules: [{ module: 'store', role: 'cashier', workplaceIds: [b.storeId] }],
      }),
      b,
    );
    const modulesOfB = (await call('GET', `/hr/employees/${b.cashierEmployeeId}`, b.systemAdmin)).body as {
      modules: { module: string; role: string | null }[];
    };
    expect(modulesOfB.modules).toEqual([{ module: 'store', role: 'cashier' }]);
  });

  it("the other company's ids cannot be used in your own data", async () => {
    expectRefused(
      await call('POST', `/wms/categories/${b.categoryId}/groups`, a.wmsAdmin, { name: 'planted' }),
      b,
    );
    expectRefused(
      await call('DELETE', `/wms/categories/${a.categoryId}?moveToCategoryId=${b.categoryId}`, a.wmsAdmin),
      b,
    );
    expectRefused(
      await call('PATCH', `/wms/products/${a.productId}`, a.wmsAdmin, { groupId: b.groupId }),
      b,
    );
    expect((await call('GET', `/wms/products/${a.productId}`, a.wmsAdmin)).body.groupId).toBe(a.groupId);
    const product = {
      name: `${a.secret} borrowed`,
      barcode: `E2E-borrow-${suffix}`,
      categoryId: a.categoryId,
      supplierId: a.supplierId,
      status: 'active',
      usage: 'sale',
      posStatus: 'pos',
      unit: 'pcs',
      costPrice: 1,
      salePrice: 2,
    };
    expectRefused(
      await call('POST', '/wms/products', a.wmsAdmin, {
        ...product,
        categoryId: b.categoryId,
      }),
      b,
    );
    expectRefused(
      await call('POST', '/wms/products', a.wmsAdmin, {
        ...product,
        supplierId: b.supplierId,
      }),
      b,
    );

    const receipt = {
      warehouseId: a.warehouseId,
      supplierId: a.supplierId,
      date: today,
      lines: [{ productId: a.productId, quantity: 1, unitCost: 1 }],
    };
    expectRefused(
      await call('POST', '/wms/receipts', a.wmsAdmin, {
        ...receipt,
        warehouseId: b.warehouseId,
      }),
      b,
    );
    expectRefused(
      await call('POST', '/wms/receipts', a.wmsAdmin, {
        ...receipt,
        supplierId: b.supplierId,
      }),
      b,
    );
    expectRefused(
      await call('POST', '/wms/receipts', a.wmsAdmin, {
        ...receipt,
        lines: [{ productId: b.productId, quantity: 1, unitCost: 1 }],
      }),
      b,
    );
    expectRefused(
      await call('POST', '/wms/warehouses', a.wmsAdmin, {
        name: `${a.secret} borrowed warehouse`,
        type: 'main',
        address: 'Tbilisi',
        managerId: b.employeeId,
      }),
      b,
    );
  });

  it("the other company's store, registers and sales stay out of reach", async () => {
    const storeLists = ['/store/stores', '/store/cash-register/sessions', '/store/sales', '/store/reports/daily'];
    for (const path of storeLists) {
      const own = await call('GET', path, a.storeAdmin);
      expect(own.status, path).toBe(200);
      expect(own.text, path).toContain(a.secret);
      expect(own.text, path).not.toContain(b.secret);
      const admin = await call('GET', path, a.systemAdmin);
      expect(admin.status, path).toBe(200);
      expect(admin.text, path).not.toContain(b.secret);
    }
    expect((await call('GET', '/store/stores/options', a.storeAdmin)).text).not.toContain(b.secret);

    expectRefused(await call('GET', `/store/cash-register/sessions/${b.sessionId}`, a.systemAdmin), b);
    expectRefused(await call('GET', `/store/sales/${b.saleId}`, a.systemAdmin), b);
    expectRefused(await call('GET', `/store/reports/cash-movement/${b.sessionId}/export`, a.systemAdmin), b);
    expectRefused(await call('GET', `/store/cash-register/registers?storeId=${b.storeId}`, a.cashier), b);

    expectRefused(await call('PATCH', `/store/stores/${b.storeId}`, a.storeAdmin, { name: `hacked by ${a.label}` }), b);
    expectRefused(await call('DELETE', `/store/stores/${b.storeId}`, a.storeAdmin), b);
    expectRefused(await call('PATCH', `/store/cash-register/sessions/${b.sessionId}/comment`, a.storeAdmin, { comment: 'hacked' }), b);
    expectRefused(await call('POST', `/store/cash-register/sessions/${b.sessionId}/coverages`, a.storeAdmin, { amount: 1 }), b);
    expectRefused(await call('POST', `/store/cash-register/sessions/${b.sessionId}/cash-moves`, a.cashier, { kind: 'in', amount: 1, note: 'x' }), b);
    expectRefused(await call('POST', `/store/cash-register/sessions/${b.sessionId}/close`, a.storeManager, { countedCash: 0, note: 'x', pin: '1234' }), b);
    expectRefused(await call('POST', `/hr/employees/${b.cashierEmployeeId}/pin-reset`, a.storeManager), b);

    expectRefused(
      await call('POST', '/store/stores', a.storeAdmin, { name: `${a.secret} borrowed`, address: 'x', registers: 1, warehouseId: b.salesWarehouseId }),
      b,
    );
    expectRefused(await call('PATCH', `/store/stores/${a.storeId}`, a.storeAdmin, { warehouseId: b.salesWarehouseId }), b);
    expectRefused(
      await call('POST', '/store/pos/sales', a.cashier, { items: [{ productId: b.productId, quantity: 1 }], paymentMethod: 'card' }),
      b,
    );
    await ok('POST', '/store/cash-register/sessions', a.storeManager, { storeId: a.storeId, registerNo: 2, openingCash: 0, pin: '1234' });
    expectRefused(await call('POST', `/store/sales/${b.saleId}/returns`, a.storeManager, { lines: [{ lineId: b.saleLineId, quantity: 1 }] }), b);
    expectRefused(await call('POST', `/store/sales/${a.saleId}/returns`, a.storeManager, { lines: [{ lineId: b.saleLineId, quantity: 1 }] }), b);

    const bSale = await call('GET', `/store/sales/${b.saleId}`, b.storeAdmin);
    expect(bSale.status).toBe(200);
    expect(bSale.body.returns).toEqual([]);
    expect((await call('GET', '/store/stores', b.storeAdmin)).text).not.toContain('hacked');
  });

  it("the other company's expenses and transactions stay out of reach", async () => {
    const lists = ['/store/transactions', '/store/transactions/operations', '/store/expenses/workspace'];
    for (const path of lists) {
      const own = await call('GET', path, a.storeAdmin);
      expect(own.status, path).toBe(200);
      expect(own.text, path).toContain(a.secret);
      expect(own.text, path).not.toContain(b.secret);
      const admin = await call('GET', path, a.systemAdmin);
      expect(admin.status, path).toBe(200);
      expect(admin.text, path).not.toContain(b.secret);
    }

    expectRefused(await call('POST', `/store/expenses/${b.expenseId}/void`, a.storeAdmin, { reason: 'hacked' }), b);
    expectRefused(await call('PATCH', `/store/expenses/categories/${b.expenseCategoryId}`, a.storeAdmin, { name: 'hacked' }), b);
    expectRefused(await call('DELETE', `/store/expenses/categories/${b.expenseCategoryId}`, a.storeAdmin), b);
    expectRefused(await call('POST', `/store/expenses/categories/${b.expenseCategoryId}/types`, a.storeAdmin, { name: 'hacked' }), b);
    expectRefused(await call('PATCH', `/store/expenses/types/${b.expenseTypeId}`, a.storeAdmin, { name: 'hacked' }), b);
    expectRefused(await call('PATCH', `/store/expenses/types/${a.expenseTypeId}`, a.storeAdmin, { categoryId: b.expenseCategoryId }), b);
    expectRefused(await call('DELETE', `/store/expenses/types/${b.expenseTypeId}`, a.storeAdmin), b);
    expectRefused(await call('PATCH', `/store/expenses/bank-accounts/${b.bankAccountId}`, a.storeAdmin, { name: 'hacked' }), b);
    expectRefused(await call('DELETE', `/store/expenses/bank-accounts/${b.bankAccountId}`, a.storeAdmin), b);

    const line = { source: 'cash', amount: 1, purpose: 'hacked' };
    expectRefused(await call('POST', '/store/expenses', a.cashier, { lines: [{ ...line, typeId: b.expenseTypeId }] }), b);
    const bank = { source: 'bank', amount: 1, purpose: 'hacked', typeId: a.expenseTypeId };
    expectRefused(
      await call('POST', '/store/expenses', a.storeManager, { lines: [{ ...bank, bankAccountId: b.bankAccountId, storeId: a.storeId }] }),
      b,
    );
    expectRefused(
      await call('POST', '/store/expenses', a.storeManager, { lines: [{ ...bank, bankAccountId: a.bankAccountId, storeId: b.storeId }] }),
      b,
    );

    const bTransactions = await call('GET', '/store/transactions', b.storeAdmin);
    expect(bTransactions.status).toBe(200);
    const bExpense = bTransactions.body.find((row: { id: string }) => row.id === b.expenseId);
    expect(bExpense.status).toBe('active');
    expect(bTransactions.text).not.toContain('hacked');
    expect((await call('GET', '/store/expenses/workspace', b.storeAdmin)).text).not.toContain('hacked');
  });

  it("the other company's tasks stay out of reach", async () => {
    const own = `/projects/projects/${a.projectId}/tasks`;
    const other = `/projects/projects/${b.projectId}/tasks`;

    const mine = await call('GET', '/projects/my-tasks', a.projectManager);
    expect(mine.status).toBe(200);
    expect(mine.text).toContain(`${a.secret} task`);
    expect(mine.text).not.toContain(b.secret);

    for (const token of [a.systemAdmin, a.projectManager]) {
      expectRefused(await call('GET', other, token), b);
      expectRefused(await call('POST', other, token, { name: 'hacked' }), b);

      for (const base of [own, other]) {
        const task = `${base}/${b.taskId}`;
        expectRefused(await call('PATCH', task, token, { name: 'hacked', status: 'completed' }), b);
        expectRefused(await call('DELETE', task, token), b);
        expectRefused(await call('GET', `${task}/history`, token), b);
        expectRefused(await call('POST', `${task}/subtasks`, token, { name: 'hacked' }), b);
        expectRefused(await call('PATCH', `${task}/subtasks/${b.subtaskId}`, token, { name: 'hacked' }), b);
        expectRefused(await call('DELETE', `${task}/subtasks/${b.subtaskId}`, token), b);
        expectRefused(await call('POST', `${task}/dependencies`, token, { taskId: a.taskId, kind: 'blocks' }), b);
        expectRefused(await call('GET', `${task}/comments`, token), b);
        expectRefused(await call('POST', `${task}/comments`, token, { text: 'hacked' }), b);
        expectRefused(await call('PATCH', `${task}/comments/${b.commentId}`, token, { text: 'hacked' }), b);
        expectRefused(await call('DELETE', `${task}/comments/${b.commentId}`, token), b);
        const restore = (body: object) => call('POST', `${base}/restore`, token, { tasks: [], subtasks: [], stages: [], ...body });
        expectRefused(await restore({ tasks: [{ id: b.taskId, version: 1, startDate: today, dueDate: today }] }), b);
        expectRefused(await restore({ subtasks: [{ id: b.subtaskId, taskId: b.taskId, dueDate: today }] }), b);
        const stage = { version: 1, startDate: today, endDate: today, afterStageId: null, afterDays: null, durationDays: null };
        expectRefused(await restore({ stages: [{ ...stage, id: b.taskStageId }] }), b);
        expectRefused(await restore({ stages: [{ ...stage, id: a.taskStageId, afterStageId: b.taskStageId, afterDays: 0 }] }), b);
      }

      const task = `${own}/${a.taskId}`;
      expectRefused(await call('POST', own, token, { name: 'hacked', stageId: b.taskStageId }), b);
      expectRefused(await call('POST', own, token, { name: 'hacked', assigneeIds: [b.projectManagerId] }), b);
      expectRefused(
        await call('POST', own, token, { name: 'hacked', dependencies: [{ taskId: b.taskId, kind: 'waits_for' }] }),
        b,
      );
      expectRefused(await call('PATCH', task, token, { stageId: b.taskStageId }), b);
      expectRefused(await call('PATCH', task, token, { assigneeIds: [b.projectManagerId] }), b);
      expectRefused(await call('POST', `${task}/dependencies`, token, { taskId: b.taskId, kind: 'waits_for' }), b);
      expectRefused(await call('POST', `${task}/subtasks`, token, { name: 'hacked', assigneeId: b.projectManagerId }), b);
      expectRefused(await call('PATCH', `${task}/subtasks/${b.subtaskId}`, token, { done: true }), b);
      expectRefused(await call('DELETE', `${task}/subtasks/${b.subtaskId}`, token), b);
      expectRefused(await call('PATCH', `${task}/comments/${b.commentId}`, token, { text: 'hacked' }), b);
      expectRefused(await call('DELETE', `${task}/comments/${b.commentId}`, token), b);
      expectRefused(
        await call('DELETE', `/projects/projects/${a.projectId}/task-stages/${a.taskStageId}?moveToStageId=${b.taskStageId}`, token),
        b,
      );
    }

    const intact = await call('GET', other, b.systemAdmin);
    expect(intact.status).toBe(200);
    expect(intact.text).not.toContain('hacked');
    expect(intact.body.tasks).toHaveLength(1);
    expect(intact.body.tasks[0].subtasks).toHaveLength(1);
    const kept = await call('GET', `${other}/${b.taskId}/comments`, b.systemAdmin);
    expect(kept.body.map((comment: { text: string }) => comment.text)).toEqual([`${b.secret} comment`]);
    expect((await call('GET', own, a.systemAdmin)).body.tasks).toHaveLength(1);
  });

  it("the other company's projects stay out of reach", async () => {
    for (const token of [a.systemAdmin, a.projectManager]) {
      for (const path of ['/projects/projects', '/projects/projects/options']) {
        const own = await call('GET', path, token);
        expect(own.status, path).toBe(200);
        expect(own.text, path).not.toContain(b.secret);
      }
    }
    expect((await call('GET', '/projects/projects', a.systemAdmin)).text).toContain(a.secret);
    expect((await call('GET', `/projects/projects?clientId=${b.clientId}`, a.systemAdmin)).body).toEqual([]);

    expectRefused(await call('GET', `/projects/projects/${b.projectId}`, a.systemAdmin), b);
    expectRefused(await call('PATCH', `/projects/projects/${b.projectId}`, a.systemAdmin, { name: 'hacked' }), b);
    expectRefused(await call('PATCH', `/projects/projects/${b.projectId}`, a.projectManager, { status: 'cancelled' }), b);
    expectRefused(await call('DELETE', `/projects/projects/${b.projectId}`, a.systemAdmin), b);

    const project = { name: 'hacked', typeId: a.typeId, startDate: today };
    expectRefused(
      await call('POST', '/projects/projects', a.systemAdmin, { ...project, clientId: b.clientId, managerId: a.projectManagerId }),
      b,
    );
    expectRefused(
      await call('POST', '/projects/projects', a.systemAdmin, { ...project, clientId: a.clientId, managerId: b.projectManagerId }),
      b,
    );
    expectRefused(await call('PATCH', `/projects/projects/${a.projectId}`, a.systemAdmin, { clientId: b.clientId }), b);
    expectRefused(await call('PATCH', `/projects/projects/${a.projectId}`, a.systemAdmin, { managerId: b.projectManagerId }), b);
    expectRefused(
      await call('PATCH', `/projects/projects/${a.projectId}`, a.systemAdmin, { assistantIds: [b.projectManagerId] }),
      b,
    );
    expectRefused(
      await call('POST', '/projects/projects', a.systemAdmin, {
        ...project,
        isInternal: true,
        initiatorId: b.employeeId,
        managerId: a.projectManagerId,
      }),
      b,
    );
    expect((await call('GET', '/projects/projects/options', a.systemAdmin)).text).not.toContain(b.secret);
    expectRefused(await call('GET', `/projects/projects/${b.projectId}/history`, a.systemAdmin), b);
    expectRefused(
      await call('POST', `/projects/projects/${b.projectId}/members`, a.systemAdmin, { employeeId: a.projectManagerId, role: 'x' }),
      b,
    );
    expectRefused(
      await call('POST', `/projects/projects/${a.projectId}/members`, a.systemAdmin, { employeeId: b.employeeId, role: 'x' }),
      b,
    );

    expectRefused(
      await call('POST', '/projects/projects', a.systemAdmin, {
        ...project,
        typeId: b.typeId,
        clientId: a.clientId,
        managerId: a.projectManagerId,
      }),
      b,
    );
    expectRefused(await call('PATCH', `/projects/projects/${a.projectId}`, a.systemAdmin, { typeId: b.typeId }), b);
    expectRefused(await call('PATCH', `/projects/requests/${a.requestId}`, a.systemAdmin, { typeId: b.typeId }), b);
    for (const path of ['/projects/types', '/projects/types/history']) {
      const own = await call('GET', path, a.systemAdmin);
      expect(own.status, path).toBe(200);
      expect(own.text, path).not.toContain(b.secret);
    }
    expect((await call('GET', '/projects/types', a.systemAdmin)).text).toContain(a.secret);
    expectRefused(await call('PATCH', `/projects/types/${b.typeId}`, a.systemAdmin, { name: 'hacked' }), b);
    expectRefused(await call('PATCH', `/projects/types/${b.typeId}`, a.systemAdmin, { status: 'inactive' }), b);
    expectRefused(await call('DELETE', `/projects/types/${b.typeId}`, a.systemAdmin), b);
    const bTypes = await call('GET', '/projects/types', b.systemAdmin);
    expect(bTypes.text).toContain(`${b.secret} type`);
    expect(bTypes.text).not.toContain('hacked');
    expect((bTypes.body as { id: string; status: string }[]).find((type) => type.id === b.typeId)?.status).toBe('active');

    const bProject = await call('GET', `/projects/projects/${b.projectId}`, b.systemAdmin);
    expect(bProject.status).toBe(200);
    expect(bProject.body.status).toBe('planned');
    expect(bProject.text).not.toContain('hacked');
  });

  it("the other company's templates, teams and stages stay out of reach", async () => {
    const own = await call('GET', `/projects/projects/${a.projectId}`, a.systemAdmin);
    expect(own.body.stages.map((stage: { name: string }) => stage.name)).toEqual([`${a.secret} stage`]);
    expect(own.text).toContain(`${a.secret} role`);

    for (const token of [a.systemAdmin, a.projectManager]) {
      for (const path of ['/projects/templates', '/projects/teams', '/projects/projects/options']) {
        const list = await call('GET', path, token);
        expect(list.status, path).toBe(200);
        expect(list.text, path).not.toContain(b.secret);
      }
      for (const path of [
        `/projects/templates/${b.templateId}`,
        `/projects/templates/${b.templateId}/history`,
        `/projects/teams/${b.teamId}`,
        `/projects/teams/${b.teamId}/history`,
      ]) {
        expectRefused(await call('GET', path, token), b);
      }
    }
    expect((await call('GET', '/projects/templates/options', a.systemAdmin)).text).not.toContain(b.secret);

    const template = {
      name: 'hacked',
      typeId: a.typeId,
      members: [],
      teamIds: [],
      stages: [],
    };
    expectRefused(await call('PUT', `/projects/templates/${b.templateId}`, a.systemAdmin, template), b);
    expectRefused(await call('PATCH', `/projects/templates/${b.templateId}/status`, a.systemAdmin, { status: 'inactive' }), b);
    expectRefused(await call('DELETE', `/projects/templates/${b.templateId}`, a.systemAdmin), b);
    expectRefused(await call('POST', '/projects/templates', a.systemAdmin, { ...template, typeId: b.typeId }), b);
    expectRefused(await call('POST', '/projects/templates', a.systemAdmin, { ...template, teamIds: [b.teamId] }), b);
    expectRefused(
      await call('POST', '/projects/templates', a.systemAdmin, { ...template, members: [{ employeeId: b.employeeId }] }),
      b,
    );

    const team = { name: 'hacked', members: [] };
    expectRefused(await call('PUT', `/projects/teams/${b.teamId}`, a.systemAdmin, team), b);
    expectRefused(await call('PATCH', `/projects/teams/${b.teamId}/status`, a.systemAdmin, { status: 'inactive' }), b);
    expectRefused(await call('DELETE', `/projects/teams/${b.teamId}`, a.systemAdmin), b);
    expectRefused(await call('POST', '/projects/teams', a.systemAdmin, { ...team, members: [{ employeeId: b.employeeId }] }), b);

    expectRefused(
      await call('POST', '/projects/projects', a.systemAdmin, {
        name: 'hacked',
        typeId: a.typeId,
        clientId: a.clientId,
        managerId: a.projectManagerId,
        startDate: today,
        templateId: b.templateId,
      }),
      b,
    );
    expectRefused(await call('POST', `/projects/projects/${b.projectId}/stages`, a.systemAdmin, { name: 'hacked' }), b);
    expectRefused(
      await call('PATCH', `/projects/projects/${b.projectId}/stages/${b.stageId}`, a.systemAdmin, { name: 'hacked' }),
      b,
    );
    expectRefused(
      await call('PATCH', `/projects/projects/${a.projectId}/stages/${b.stageId}`, a.systemAdmin, { name: 'hacked' }),
      b,
    );
    expectRefused(await call('DELETE', `/projects/projects/${a.projectId}/stages/${b.stageId}`, a.systemAdmin), b);
    expectRefused(await call('DELETE', `/projects/projects/${b.projectId}/stages/${b.stageId}`, a.projectManager), b);

    expectRefused(
      await call('POST', `/projects/projects/${b.projectId}/task-stages`, a.systemAdmin, { name: 'hacked', startDate: today, durationDays: 1 }),
      b,
    );
    expectRefused(
      await call('POST', `/projects/projects/${a.projectId}/task-stages`, a.systemAdmin, {
        name: 'hacked',
        afterStageId: b.taskStageId,
        afterDays: 1,
        durationDays: 1,
      }),
      b,
    );
    expectRefused(
      await call('PATCH', `/projects/projects/${b.projectId}/task-stages/${b.taskStageId}`, a.systemAdmin, {
        name: 'hacked',
        startDate: today,
        durationDays: 1,
      }),
      b,
    );
    expectRefused(
      await call('PATCH', `/projects/projects/${a.projectId}/task-stages/${b.taskStageId}`, a.systemAdmin, {
        name: 'hacked',
        startDate: today,
        durationDays: 1,
      }),
      b,
    );
    expectRefused(await call('PUT', `/projects/projects/${b.projectId}/task-stages/order`, a.systemAdmin, { ids: [b.taskStageId] }), b);
    expectRefused(await call('DELETE', `/projects/projects/${a.projectId}/task-stages/${b.taskStageId}`, a.systemAdmin), b);
    expectRefused(await call('DELETE', `/projects/projects/${b.projectId}/task-stages/${b.taskStageId}`, a.projectManager), b);

    const bTemplate = await call('GET', `/projects/templates/${b.templateId}`, b.systemAdmin);
    expect(bTemplate.status).toBe(200);
    expect(bTemplate.body.status).toBe('active');
    expect(bTemplate.text).toContain(`${b.secret} team`);
    expect(bTemplate.text).not.toContain('hacked');
    const bTeam = await call('GET', `/projects/teams/${b.teamId}`, b.systemAdmin);
    expect(bTeam.status).toBe(200);
    expect(bTeam.body.status).toBe('active');
    expect(bTeam.text).not.toContain('hacked');
    const bProject = await call('GET', `/projects/projects/${b.projectId}`, b.systemAdmin);
    expect(bProject.body.stages.map((stage: { name: string }) => stage.name)).toEqual([`${b.secret} stage`]);
    expect(bProject.body.taskStages.map((stage: { name: string }) => stage.name)).toEqual([`${b.secret} task stage`]);
  });

  it("the other company's expense categories and document types stay out of reach", async () => {
    const type = await ok('POST', '/projects/document-types', b.systemAdmin, { name: `${b.secret} document` });
    const category = await ok('POST', '/projects/expense-categories', b.systemAdmin, {
      name: `${b.secret} expense`,
      documentTypeIds: [type.id],
    });
    for (const token of [a.systemAdmin, a.projectManager]) {
      for (const path of [
        '/projects/document-types',
        '/projects/expense-categories',
        '/projects/document-types/history',
        '/projects/expense-categories/history',
      ]) {
        const list = await call('GET', path, token);
        expect(list.status, path).toBe(200);
        expect(list.text, path).not.toContain(b.secret);
      }
    }
    expect((await call('PATCH', `/projects/document-types/${type.id}`, a.systemAdmin, { name: 'hacked' })).status).toBe(404);
    expect((await call('DELETE', `/projects/document-types/${type.id}`, a.systemAdmin)).status).toBe(404);
    expect((await call('PATCH', `/projects/expense-categories/${category.id}`, a.systemAdmin, { name: 'hacked' })).status).toBe(404);
    expect((await call('DELETE', `/projects/expense-categories/${category.id}`, a.systemAdmin)).status).toBe(404);
    expect(
      (await call('POST', '/projects/expense-categories', a.systemAdmin, { name: `${a.secret} expense`, documentTypeIds: [type.id] }))
        .status,
    ).toBe(400);
    expect((await call('GET', '/projects/expense-categories', b.systemAdmin)).text).toContain(category.id);
  });

  it("the other company's requests stay out of reach", async () => {
    for (const token of [a.systemAdmin, a.projectManager]) {
      for (const path of ['/projects/requests', '/projects/requests/options']) {
        const own = await call('GET', path, token);
        expect(own.status, path).toBe(200);
        expect(own.text, path).not.toContain(b.secret);
      }
    }
    expect((await call('GET', '/projects/requests', a.systemAdmin)).text).toContain(a.secret);
    expectRefused(await call('GET', `/projects/requests/${b.requestId}`, a.systemAdmin), b);
    expectRefused(await call('PATCH', `/projects/requests/${b.requestId}`, a.systemAdmin, { name: 'hacked' }), b);
    expectRefused(await call('PATCH', `/projects/requests/${b.requestId}`, a.projectManager, { status: 'lost' }), b);
    expectRefused(await call('DELETE', `/projects/requests/${b.requestId}`, a.systemAdmin), b);
    const request = { name: 'hacked', typeId: a.typeId };
    expectRefused(
      await call('POST', '/projects/requests', a.systemAdmin, { ...request, clientId: b.clientId, responsibleId: a.projectManagerId }),
      b,
    );
    expectRefused(
      await call('POST', '/projects/requests', a.systemAdmin, { ...request, clientId: a.clientId, responsibleId: b.projectManagerId }),
      b,
    );
    expectRefused(await call('PATCH', `/projects/requests/${a.requestId}`, a.systemAdmin, { clientId: b.clientId }), b);
    expectRefused(
      await call('PATCH', `/projects/requests/${a.requestId}`, a.systemAdmin, { responsibleId: b.projectManagerId }),
      b,
    );
    expectRefused(
      await call('POST', '/projects/requests', a.systemAdmin, { name: 'hacked', isInternal: true, initiatorId: b.employeeId }),
      b,
    );
    expectRefused(
      await call('POST', '/projects/projects', a.systemAdmin, {
        name: 'hacked',
        typeId: a.typeId,
        startDate: today,
        clientId: a.clientId,
        managerId: a.projectManagerId,
        requestId: b.requestId,
      }),
      b,
    );
    for (const token of [a.systemAdmin, a.projectManager]) {
      const reasons = await call('GET', '/projects/reasons', token);
      expect(reasons.status).toBe(200);
      expect(reasons.text).not.toContain(b.secret);
    }
    expectRefused(await call('PATCH', `/projects/reasons/${b.reasonId}`, a.systemAdmin, { name: 'hacked' }), b);
    expectRefused(await call('DELETE', `/projects/reasons/${b.reasonId}`, a.systemAdmin), b);
    expectRefused(await call('PUT', '/projects/reasons/order', a.systemAdmin, { kind: 'rejection', ids: [b.reasonId] }), b);
    expectRefused(
      await call('PATCH', `/projects/requests/${a.requestId}`, a.systemAdmin, { status: 'rejected', reasonId: b.reasonId }),
      b,
    );
    const bReasons = await call('GET', '/projects/reasons', b.systemAdmin);
    expect(bReasons.text).toContain(`${b.secret} reason`);
    expect(bReasons.text).not.toContain('hacked');
    const bRequest = await call('GET', `/projects/requests/${b.requestId}`, b.systemAdmin);
    expect(bRequest.status).toBe(200);
    expect(bRequest.body.status).toBe('draft');
    expect(bRequest.text).not.toContain('hacked');
  });

  it("the database shows the app role only the current company's rows", async () => {
    await asAppRole(async (runner) => {
      const count = async (sql: string, parameters: unknown[] = []) =>
        Number((await runner.query(sql, parameters))[0].count);

      expect(await count('SELECT count(*) FROM warehouses')).toBe(0);

      await runner.query(`SELECT set_config('app.company_id', $1, false)`, [
        a.companyId,
      ]);
      expect(await count('SELECT count(*) FROM warehouses')).toBeGreaterThan(0);
      expect(
        await count('SELECT count(*) FROM warehouses WHERE company_id <> $1', [
          a.companyId,
        ]),
      ).toBe(0);
      expect(
        await count('SELECT count(*) FROM products WHERE id = $1', [
          b.productId,
        ]),
      ).toBe(0);
      expect(await count('SELECT count(*) FROM product_groups WHERE id = $1', [b.groupId])).toBe(0);
      expect(await count('SELECT count(*) FROM sales WHERE id = $1', [b.saleId])).toBe(0);
      expect(await count('SELECT count(*) FROM register_sessions WHERE id = $1', [b.sessionId])).toBe(0);
      expect(await count('SELECT count(*) FROM stores WHERE id = $1', [b.storeId])).toBe(0);
      expect(await count('SELECT count(*) FROM employee_modules WHERE employee_id = $1', [b.cashierEmployeeId])).toBe(0);
      expect(await count('SELECT count(*) FROM projects WHERE id = $1', [b.projectId])).toBe(0);
      expect(await count('SELECT count(*) FROM project_requests WHERE id = $1', [b.requestId])).toBe(0);
      expect(await count('SELECT count(*) FROM request_reasons WHERE id = $1', [b.reasonId])).toBe(0);
      expect(await count('SELECT count(*) FROM project_types WHERE id = $1', [b.typeId])).toBe(0);
      expect(await count('SELECT count(*) FROM project_templates WHERE id = $1', [b.templateId])).toBe(0);
      expect(await count('SELECT count(*) FROM project_teams WHERE id = $1', [b.teamId])).toBe(0);
      expect(await count('SELECT count(*) FROM project_stages WHERE id = $1', [b.stageId])).toBe(0);
      expect(await count('SELECT count(*) FROM project_task_stages WHERE id = $1', [b.taskStageId])).toBe(0);
      expect(await count('SELECT count(*) FROM project_tasks WHERE id = $1', [b.taskId])).toBe(0);
      expect(await count('SELECT count(*) FROM project_subtasks WHERE id = $1', [b.subtaskId])).toBe(0);
      expect(await count('SELECT count(*) FROM project_task_assignees WHERE task_id = $1', [b.taskId])).toBe(0);
      expect(await count('SELECT count(*) FROM project_task_comments WHERE id = $1', [b.commentId])).toBe(0);
      expect(await count('SELECT count(*) FROM project_team_members WHERE team_id = $1', [b.teamId])).toBe(0);
      expect(await count('SELECT count(*) FROM project_template_teams WHERE template_id = $1', [b.templateId])).toBe(0);
      expect(
        await count('SELECT count(*) FROM employees WHERE id = $1', [
          b.employeeId,
        ]),
      ).toBe(0);

      const updated = await runner.query(
        `UPDATE warehouses SET name = 'hacked' WHERE id = $1 RETURNING id`,
        [b.warehouseId],
      );
      expect(updated).toEqual([[], 0]);

      await expect(
        runner.query(
          `INSERT INTO product_categories (company_id, name) VALUES ($1, 'planted')`,
          [b.companyId],
        ),
      ).rejects.toThrow(/row-level security/);
    });
  });

  it('the database refuses links between two companies', async () => {
    const connection = new DataSource({ ...owner, database });
    await connection.initialize();
    try {
      await expect(
        connection.query(
          `INSERT INTO warehouse_employees (company_id, warehouse_id, employee_id) VALUES ($1, $2, $3)`,
          [a.companyId, b.warehouseId, a.employeeId],
        ),
      ).rejects.toThrow(/foreign key/);
      await expect(
        connection.query(`UPDATE products SET group_id = $1 WHERE id = $2`, [b.groupId, a.productId]),
      ).rejects.toThrow(/foreign key/);
      await expect(
        connection.query(`UPDATE stores SET warehouse_id = $1 WHERE id = $2`, [b.salesWarehouseId, a.storeId]),
      ).rejects.toThrow(/foreign key/);
      await expect(
        connection.query(`UPDATE sales SET session_id = $1 WHERE id = $2`, [b.sessionId, a.saleId]),
      ).rejects.toThrow(/foreign key/);
      await expect(
        connection.query(`UPDATE projects SET client_id = $1 WHERE id = $2`, [b.clientId, a.projectId]),
      ).rejects.toThrow(/foreign key/);
      await expect(
        connection.query(`UPDATE project_requests SET client_id = $1 WHERE id = $2`, [b.clientId, a.requestId]),
      ).rejects.toThrow(/foreign key/);
      await expect(
        connection.query(`UPDATE projects SET request_id = $1 WHERE id = $2`, [b.requestId, a.projectId]),
      ).rejects.toThrow(/foreign key/);
      await expect(
        connection.query(`UPDATE project_requests SET decision_reason_id = $1 WHERE id = $2`, [b.reasonId, a.requestId]),
      ).rejects.toThrow(/foreign key/);
      await expect(
        connection.query(`UPDATE projects SET manager_id = $1 WHERE id = $2`, [b.projectManagerId, a.projectId]),
      ).rejects.toThrow(/foreign key/);
    } finally {
      await connection.destroy();
    }
  });
});
