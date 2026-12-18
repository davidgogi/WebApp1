import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { AuditService } from '../../audit/audit.service.js';
import { AuthUser } from '../../auth/auth-user.js';
import { Credentials, UsersService } from '../../auth/users.service.js';
import { primaryRole } from '../../auth/access.js';
import { MODULE_ROLES } from '../../auth/auth.service.js';
import { rankOf, UserRole } from '../../auth/user-role.enum.js';
import { User } from '../../auth/user.entity.js';
import { AppModuleName } from '../../companies/app-module.enum.js';
import { isUniqueViolation } from '../../common/is-unique-violation.js';
import { StoreEmployee } from '../../store/stores/store-employee.entity.js';
import { Store } from '../../store/stores/store.entity.js';
import { WarehouseEmployee } from '../../wms/warehouses/warehouse-employee.entity.js';
import { Warehouse } from '../../wms/warehouses/warehouse.entity.js';
import { Employee } from './employee.entity.js';
import { EmployeeModule } from './employee-module.entity.js';
import { EmployeeRole } from './employee-role.enum.js';
import { EmployeeStatus } from './employee-status.enum.js';
import { CreateEmployeeDto } from './dto/create-employee.dto.js';
import { UpdateEmployeeDto } from './dto/update-employee.dto.js';
import { EmployeeModuleDto, SetEmployeeModulesDto } from './dto/employee-modules.dto.js';

const MODULE_ORDER = Object.values(AppModuleName);

const MODULE_NAMES: Record<AppModuleName, string> = {
  [AppModuleName.WMS]: 'WMS',
  [AppModuleName.STORE]: 'Store',
  [AppModuleName.RESTAURANT]: 'Restaurant',
  [AppModuleName.PROJECTS]: 'Projects',
};

export interface Workplace {
  id: string;
  code: string | null;
  name: string;
  address: string;
}

export interface WorkplaceGroup {
  kind: 'store' | 'warehouse';
  manages: Workplace[];
  worksIn: Workplace[];
}

export interface Workplaces {
  groups: WorkplaceGroup[];
}

export interface EmployeeView extends Omit<Employee, 'modules' | 'computeStatus' | 'company' | 'isSystemAdmin'> {
  modules: { module: AppModuleName; role: EmployeeRole | null }[];
  alsoElsewhere: boolean;
  roleElsewhere: boolean;
}

@Injectable()
export class EmployeesService {
  constructor(
    @InjectRepository(Employee)
    private readonly employeesRepository: Repository<Employee>,
    @InjectRepository(EmployeeModule)
    private readonly membershipsRepository: Repository<EmployeeModule>,
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(Store)
    private readonly storesRepository: Repository<Store>,
    @InjectRepository(Warehouse)
    private readonly warehousesRepository: Repository<Warehouse>,
    @InjectRepository(StoreEmployee)
    private readonly storeEmployeesRepository: Repository<StoreEmployee>,
    @InjectRepository(WarehouseEmployee)
    private readonly warehouseEmployeesRepository: Repository<WarehouseEmployee>,
    private readonly dataSource: DataSource,
    private readonly users: UsersService,
    private readonly audit: AuditService,
  ) {}

  async findAll(actor: AuthUser): Promise<EmployeeView[]> {
    const ids = await this.visibleIds(actor);
    if (ids && ids.length === 0) {
      return [];
    }
    const employees = await this.employeesRepository.find({
      where: { companyId: actor.companyId!, isSystemAdmin: false, ...(ids ? { id: In(ids) } : {}) },
      relations: { modules: true },
      order: { createdAt: 'DESC' },
    });
    await this.withUsernames(employees);
    return employees.map((employee) => this.toView(actor, employee));
  }

  async findOne(actor: AuthUser, id: string): Promise<EmployeeView> {
    return this.toView(actor, await this.findEntity(actor, id));
  }

  async create(actor: AuthUser, dto: CreateEmployeeDto): Promise<EmployeeView> {
    const { workplaceIds, role: requestedRole, module: requestedModule, ...fields } = dto;
    const module = this.moduleForNewPerson(actor, requestedModule ?? null);
    const role = requestedRole ?? null;
    if (role && !module) {
      throw new BadRequestException('Choose a module for this role');
    }
    if (module) {
      this.assertRoleFits(actor, module, role);
    }
    const link = module ? await this.prepareWorkplaces(actor, module, role, workplaceIds ?? []) : null;
    if (!module && (workplaceIds ?? []).length > 0) {
      throw new BadRequestException('Only Store and WMS people work in stores or warehouses');
    }
    const employee = this.employeesRepository.create({
      ...fields,
      isSystemAdmin: false,
      companyId: actor.companyId!,
    });
    this.assertValidDates(employee);

    const saved = await this.save(employee);
    if (module) {
      await this.membershipsRepository.save({ companyId: saved.companyId, employeeId: saved.id, module, role });
    }
    await link?.(saved);
    await this.audit.record(
      actor,
      'employee.create',
      `Added ${this.nameOf(saved)} (${role ?? 'no role'}${module ? `, ${MODULE_NAMES[module]}` : ''})`,
    );
    return this.findOne(actor, saved.id);
  }

  async update(actor: AuthUser, id: string, dto: UpdateEmployeeDto): Promise<EmployeeView> {
    const employee = await this.findEntity(actor, id);
    this.assertCanChange(actor, employee);
    const { modules, ...rest } = employee;
    void modules;
    const sent = Object.fromEntries(
      Object.entries(dto).filter(([, value]) => value !== undefined),
    ) as UpdateEmployeeDto;
    const changed = this.employeesRepository.create({ ...rest, ...sent });
    this.assertValidDates(changed);
    const fields = (Object.keys(sent) as (keyof UpdateEmployeeDto)[]).filter(
      (field) => (sent[field] ?? null) !== (employee[field] ?? null),
    );
    if (fields.length === 0) {
      return this.findOne(actor, id);
    }
    await this.save(changed);
    await this.syncLogin(await this.findEntity(actor, id));
    await this.audit.record(
      actor,
      'employee.update',
      `Updated ${this.nameOf(changed)}: ${fields.join(', ')}`,
      undefined,
      {
        entityId: id,
        source: 'form',
        changes: fields.map((field) => ({ field, from: employee[field] ?? null, to: sent[field] ?? null })),
      },
    );
    return this.findOne(actor, id);
  }

  async setModules(
    actor: AuthUser,
    id: string,
    dto: SetEmployeeModulesDto,
  ): Promise<{ employee: EmployeeView; credentials: Credentials | null }> {
    const employee = await this.findEntity(actor, id);
    const wanted = new Map<AppModuleName, EmployeeModuleDto>();
    for (const entry of dto.modules) {
      if (wanted.has(entry.module)) {
        throw new BadRequestException(`${MODULE_NAMES[entry.module]} is listed twice`);
      }
      this.assertRoleFits(actor, entry.module, entry.role ?? null);
      wanted.set(entry.module, entry);
    }
    const current = new Map((employee.modules ?? []).map((membership) => [membership.module, membership]));
    const name = this.nameOf(employee);
    for (const module of new Set([...current.keys(), ...wanted.keys()])) {
      const before = current.get(module)?.role ?? null;
      const after = wanted.has(module) ? (wanted.get(module)!.role ?? null) : undefined;
      if (after === undefined || after !== before) {
        await this.assertRoleChangeAllowed(actor, employee, module, after ?? null, !wanted.has(module));
      }
    }
    const links: ((person: Employee) => Promise<void>)[] = [];
    for (const [module, entry] of wanted) {
      const placesKind = module === AppModuleName.STORE || module === AppModuleName.WMS;
      if (entry.workplaceIds !== undefined || (entry.role === EmployeeRole.CASHIER && !current.has(module))) {
        if (!placesKind && (entry.workplaceIds ?? []).length > 0) {
          throw new BadRequestException('Only Store and WMS people work in stores or warehouses');
        }
        if (placesKind) {
          const link = await this.prepareWorkplaces(actor, module, entry.role ?? null, entry.workplaceIds ?? []);
          links.push(async (person) => {
            await this.clearWorkplaces(this.dataSource.manager, person, module);
            await link?.(person);
          });
        }
      }
    }

    await this.dataSource.transaction(async (manager) => {
      for (const module of current.keys()) {
        if (!wanted.has(module)) {
          await manager.delete(EmployeeModule, { companyId: employee.companyId, employeeId: employee.id, module });
          await this.clearWorkplaces(manager, employee, module);
        }
      }
      for (const [module, entry] of wanted) {
        await manager.save(EmployeeModule, {
          companyId: employee.companyId,
          employeeId: employee.id,
          module,
          role: entry.role ?? null,
        });
      }
    });
    for (const link of links) {
      await link(employee);
    }

    const after = await this.findEntity(actor, id);
    await this.syncLogin(after);
    const summary = (after.modules ?? [])
      .map((membership) => `${MODULE_NAMES[membership.module]} (${membership.role ?? 'no role'})`)
      .join(', ');
    await this.audit.record(actor, 'employee.modules', `Changed the modules of ${name}: ${summary || 'none'}`);

    let credentials: Credentials | null = null;
    const hasRole = (after.modules ?? []).some((membership) => membership.role);
    if (hasRole && after.status === EmployeeStatus.ACTIVE && !(await this.users.findByEmployeeId(after.id))) {
      credentials = await this.issueCredentials(actor, id);
    }
    return { employee: await this.findOne(actor, id), credentials };
  }

  async remove(actor: AuthUser, id: string): Promise<void> {
    const employee = await this.findEntity(actor, id);
    this.assertCanChange(actor, employee, true);
    const [{ count }] = await this.employeesRepository.query(
      `SELECT count(*)::int AS count FROM projects WHERE company_id = $1 AND (manager_id = $2 OR initiator_id = $2
         OR id IN (SELECT project_id FROM project_assistants WHERE company_id = $1 AND employee_id = $2))`,
      [actor.companyId, employee.id],
    );
    if (count > 0) {
      throw new ConflictException(
        `${this.nameOf(employee)} is on ${count} ${count === 1 ? 'project' : 'projects'} as manager, assistant manager or initiator. Change those projects first.`,
      );
    }
    const [{ count: requests }] = await this.employeesRepository.query(
      'SELECT count(*)::int AS count FROM project_requests WHERE company_id = $1 AND (responsible_id = $2 OR initiator_id = $2)',
      [actor.companyId, employee.id],
    );
    if (requests > 0) {
      throw new ConflictException(
        `${this.nameOf(employee)} is the responsible person or initiator on ${requests} ${requests === 1 ? 'request' : 'requests'}. Change those requests first.`,
      );
    }
    const { modules, ...row } = employee;
    void modules;
    await this.employeesRepository.query('UPDATE project_subtasks SET assignee_id = NULL WHERE company_id = $1 AND assignee_id = $2', [
      actor.companyId,
      id,
    ]);
    await this.employeesRepository.remove(this.employeesRepository.create(row));
    await this.audit.record(actor, 'employee.delete', `Removed ${this.nameOf(employee)}`);
  }

  async issueCredentials(actor: AuthUser, id: string): Promise<Credentials> {
    const employee = await this.findEntity(actor, id);
    this.assertCanChange(actor, employee);

    const primary = primaryRole(this.rolesOf(employee));
    if (!primary) {
      throw new BadRequestException('People without a role have no access to the app, so no login.');
    }
    if (employee.status === EmployeeStatus.FORMER) {
      throw new BadRequestException('This employee has left the company');
    }

    const existing = await this.users.findByEmployeeId(employee.id);
    if (existing) {
      const credentials = await this.users.resetPassword(existing);
      await this.audit.record(actor, 'credentials.reset', `Reset the password of ${this.nameOf(employee)}`);
      return credentials;
    }

    const credentials = await this.users.create({
      role: primary.role,
      module: primary.module,
      companyId: actor.companyId!,
      companyName: actor.companyName!,
      displayName: this.nameOf(employee),
      employeeId: employee.id,
    });
    await this.audit.record(
      actor,
      'credentials.issue',
      `Issued a login for ${this.nameOf(employee)} (${primary.role})`,
    );
    return credentials;
  }

  async workplaces(actor: AuthUser, id: string): Promise<Workplaces> {
    const employee = await this.findEntity(actor, id);
    const companyId = actor.companyId!;
    const ownOnly = this.isSystemAdmin(actor) ? null : actor.employeeId;
    const visible = new Set(this.visibleModules(actor, employee));
    const groups: WorkplaceGroup[] = [];

    if (visible.has(AppModuleName.STORE)) {
      const keep = (place: { managerId: string | null }) =>
        !ownOnly || actor.roles[AppModuleName.STORE] === UserRole.MODULE_ADMIN || place.managerId === ownOnly;
      const [managed, links] = await Promise.all([
        this.storesRepository.find({ where: { companyId, managerId: id }, order: { name: 'ASC' } }),
        this.storeEmployeesRepository.find({ where: { companyId, employeeId: id }, relations: { store: true } }),
      ]);
      groups.push({
        kind: 'store',
        manages: managed.filter(keep).map((store) => ({ id: store.id, code: null, name: store.name, address: store.address })),
        worksIn: links
          .map((link) => link.store!)
          .filter(keep)
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((store) => ({ id: store.id, code: null, name: store.name, address: store.address })),
      });
    }
    if (visible.has(AppModuleName.WMS)) {
      const keep = (place: { managerId: string | null }) =>
        !ownOnly || actor.roles[AppModuleName.WMS] === UserRole.MODULE_ADMIN || place.managerId === ownOnly;
      const [managed, links] = await Promise.all([
        this.warehousesRepository.find({ where: { companyId, managerId: id }, order: { code: 'ASC' } }),
        this.warehouseEmployeesRepository.find({ where: { companyId, employeeId: id }, relations: { warehouse: true } }),
      ]);
      groups.push({
        kind: 'warehouse',
        manages: managed.filter(keep).map((w) => ({ id: w.id, code: w.code, name: w.name, address: w.address })),
        worksIn: links
          .map((link) => link.warehouse!)
          .filter(keep)
          .sort((a, b) => a.code.localeCompare(b.code))
          .map((w) => ({ id: w.id, code: w.code, name: w.name, address: w.address })),
      });
    }
    return { groups };
  }

  async resetPin(actor: AuthUser, id: string): Promise<void> {
    const employee = await this.findEntity(actor, id);
    this.assertCanChange(actor, employee);
    const user = await this.users.findByEmployeeId(employee.id);
    const storeRole = (employee.modules ?? []).find((membership) => membership.module === AppModuleName.STORE)?.role;
    if (!user || !storeRole) {
      throw new BadRequestException('Only Store managers and cashiers with a login have a register PIN');
    }
    await this.usersRepository.update({ id: user.id, companyId: actor.companyId! }, { pinHash: null });
    await this.audit.record(actor, 'pin.reset', `Reset the register PIN of ${this.nameOf(employee)}`);
  }

  private async findEntity(actor: AuthUser, id: string): Promise<Employee> {
    const ids = await this.visibleIds(actor);
    const employee =
      ids && !ids.includes(id)
        ? null
        : await this.employeesRepository.findOne({
            where: { companyId: actor.companyId!, id },
            relations: { modules: true },
          });
    if (!employee || employee.isSystemAdmin) {
      throw new NotFoundException(`Employee ${id} not found`);
    }
    await this.withUsernames([employee]);
    return employee;
  }

  private toView(actor: AuthUser, employee: Employee): EmployeeView {
    const { modules, isSystemAdmin, ...fields } = employee;
    void isSystemAdmin;
    const visible = new Set(this.visibleModules(actor, employee));
    const shown = (modules ?? [])
      .filter((membership) => visible.has(membership.module))
      .sort((a, b) => MODULE_ORDER.indexOf(a.module) - MODULE_ORDER.indexOf(b.module))
      .map((membership) => ({ module: membership.module, role: membership.role }));
    return {
      ...(fields as Omit<EmployeeView, 'modules' | 'alsoElsewhere' | 'roleElsewhere'>),
      status: employee.status,
      modules: shown,
      alsoElsewhere: shown.length < (modules ?? []).length,
      roleElsewhere: (modules ?? []).some((membership) => membership.role && !visible.has(membership.module)),
    };
  }

  private isSystemAdmin(actor: AuthUser): boolean {
    return actor.role === UserRole.SYSTEM_ADMIN;
  }

  private rankIn(actor: AuthUser, module: AppModuleName): number {
    if (this.isSystemAdmin(actor)) {
      return rankOf(UserRole.SYSTEM_ADMIN);
    }
    const role = actor.roles[module];
    return role ? rankOf(role) : 0;
  }

  private hrModules(actor: AuthUser): AppModuleName[] {
    if (this.isSystemAdmin(actor)) {
      return [...actor.companyModules];
    }
    return MODULE_ORDER.filter((module) => {
      const role = actor.roles[module];
      return (
        role === UserRole.MODULE_ADMIN ||
        (role === UserRole.MANAGER && (module === AppModuleName.STORE || module === AppModuleName.WMS))
      );
    });
  }

  private visibleModules(actor: AuthUser, employee: Employee): AppModuleName[] {
    const all = (employee.modules ?? []).map((membership) => membership.module);
    if (this.isSystemAdmin(actor)) {
      return all;
    }
    const mine = new Set(this.hrModules(actor));
    return all.filter((module) => mine.has(module));
  }

  private async visibleIds(actor: AuthUser): Promise<string[] | null> {
    if (this.isSystemAdmin(actor)) {
      return null;
    }
    const companyId = actor.companyId!;
    const ids = new Set<string>();
    const adminOf = MODULE_ORDER.filter((module) => actor.roles[module] === UserRole.MODULE_ADMIN);
    if (adminOf.length > 0) {
      const rows = await this.membershipsRepository.find({ where: { companyId, module: In(adminOf) } });
      rows.forEach((row) => ids.add(row.employeeId));
    }
    const managerId = actor.employeeId!;
    if (actor.roles[AppModuleName.WMS] === UserRole.MANAGER) {
      const links = await this.warehouseEmployeesRepository.find({ where: { companyId, warehouse: { managerId } } });
      links.forEach((link) => ids.add(link.employeeId));
    }
    if (actor.roles[AppModuleName.STORE] === UserRole.MANAGER) {
      const links = await this.storeEmployeesRepository.find({ where: { companyId, store: { managerId } } });
      links.forEach((link) => ids.add(link.employeeId));
    }
    return [...ids];
  }

  private moduleForNewPerson(actor: AuthUser, requested: AppModuleName | null): AppModuleName | null {
    if (this.isSystemAdmin(actor)) {
      return requested;
    }
    const allowed = this.hrModules(actor);
    if (requested) {
      if (!allowed.includes(requested)) {
        throw new ForbiddenException('You can only add people to your own modules');
      }
      return requested;
    }
    if (allowed.length === 1) {
      return allowed[0];
    }
    throw new BadRequestException('Choose a module for this person');
  }

  private assertRoleFits(actor: AuthUser, module: AppModuleName, role: EmployeeRole | null): void {
    if (!actor.companyModules.includes(module)) {
      throw new BadRequestException(`Your company has not bought the ${module.toUpperCase()} module`);
    }
    if (role !== null && rankOf(MODULE_ROLES[role]) >= this.rankIn(actor, module)) {
      throw new ForbiddenException('You can only give roles below your own');
    }
    if (role === EmployeeRole.CASHIER && module !== AppModuleName.STORE) {
      throw new BadRequestException('Cashiers belong to the Store module');
    }
    if (role === EmployeeRole.VIEWER && module !== AppModuleName.PROJECTS) {
      throw new BadRequestException('Viewers belong to the Projects module');
    }
  }

  private assertCanChange(actor: AuthUser, employee: Employee, removing = false): void {
    if (this.isSystemAdmin(actor)) {
      return;
    }
    const mine = new Set(this.hrModules(actor));
    for (const membership of employee.modules ?? []) {
      if (!mine.has(membership.module)) {
        if (membership.role || removing) {
          throw new ForbiddenException(
            `${this.nameOf(employee)} also works in ${MODULE_NAMES[membership.module]}. Only the system admin can change them.`,
          );
        }
        continue;
      }
      if (membership.role && rankOf(MODULE_ROLES[membership.role]) >= this.rankIn(actor, membership.module)) {
        throw new ForbiddenException('You can only change people below your own role');
      }
    }
  }

  private async assertRoleChangeAllowed(
    actor: AuthUser,
    employee: Employee,
    module: AppModuleName,
    role: EmployeeRole | null,
    leaving: boolean,
  ): Promise<void> {
    const companyId = actor.companyId!;
    const name = this.nameOf(employee);
    if (module === AppModuleName.WMS && role !== EmployeeRole.MANAGER) {
      const count = await this.warehousesRepository.countBy({ companyId, managerId: employee.id });
      if (count > 0) {
        throw new ConflictException(
          `${name} manages ${count} ${count === 1 ? 'warehouse' : 'warehouses'}. Choose another manager for them first.`,
        );
      }
    }
    if (module === AppModuleName.STORE && role !== EmployeeRole.MANAGER) {
      const count = await this.storesRepository.countBy({ companyId, managerId: employee.id });
      if (count > 0) {
        throw new ConflictException(
          `${name} manages ${count} ${count === 1 ? 'store' : 'stores'}. Choose another manager for them first.`,
        );
      }
    }
    if (module === AppModuleName.STORE && (leaving || role === null)) {
      const [{ count }] = await this.employeesRepository.query(
        'SELECT count(*)::int AS count FROM register_sessions WHERE company_id = $1 AND cashier_id = $2 AND closed_at IS NULL',
        [companyId, employee.id],
      );
      if (count > 0) {
        throw new ConflictException(`${name} has an open cash register. Close it first.`);
      }
    }
    if (module === AppModuleName.PROJECTS && role !== EmployeeRole.ADMIN && role !== EmployeeRole.MANAGER) {
      const [{ count }] = await this.employeesRepository.query(
        `SELECT (SELECT count(*) FROM projects WHERE company_id = $1 AND manager_id = $2)
              + (SELECT count(*) FROM project_assistants WHERE company_id = $1 AND employee_id = $2)
              + (SELECT count(*) FROM project_requests WHERE company_id = $1 AND responsible_id = $2) AS count`,
        [companyId, employee.id],
      );
      if (Number(count) > 0) {
        throw new ConflictException(
          `${name} runs projects or requests as manager, assistant manager or responsible person. Hand them over first.`,
        );
      }
    }
  }

  private async clearWorkplaces(manager: EntityManager, employee: Employee, module: AppModuleName): Promise<void> {
    if (module === AppModuleName.STORE) {
      await manager.delete(StoreEmployee, { companyId: employee.companyId, employeeId: employee.id });
    }
    if (module === AppModuleName.WMS) {
      await manager.delete(WarehouseEmployee, { companyId: employee.companyId, employeeId: employee.id });
    }
  }

  private rolesOf(employee: Employee) {
    const roles: Partial<Record<AppModuleName, UserRole>> = {};
    for (const membership of employee.modules ?? []) {
      if (membership.role) {
        roles[membership.module] = MODULE_ROLES[membership.role];
      }
    }
    return roles;
  }

  private async syncLogin(employee: Employee): Promise<void> {
    const user = await this.users.findByEmployeeId(employee.id);
    if (!user) {
      return;
    }
    if (!primaryRole(this.rolesOf(employee))) {
      await this.usersRepository.remove(user);
      return;
    }
    user.displayName = this.nameOf(employee);
    await this.usersRepository.save(user);
  }

  private async prepareWorkplaces(
    actor: AuthUser,
    module: AppModuleName,
    role: EmployeeRole | null,
    ids: string[],
  ): Promise<((person: Employee) => Promise<void>) | null> {
    const uniqueIds = [...new Set(ids)];
    const isManager = this.rankIn(actor, module) === rankOf(UserRole.MANAGER);
    const kind =
      module === AppModuleName.WMS
        ? 'warehouse'
        : module === AppModuleName.STORE
          ? 'store'
          : null;
    if (!kind) {
      if (uniqueIds.length > 0) {
        throw new BadRequestException(
          'Only Store and WMS people work in stores or warehouses',
        );
      }
      return null;
    }
    if (
      uniqueIds.length === 0 &&
      (isManager || role === EmployeeRole.CASHIER)
    ) {
      throw new BadRequestException(
        `Choose the ${kind}(s) this person works in`,
      );
    }
    if (uniqueIds.length === 0) {
      return null;
    }
    const where = {
      id: In(uniqueIds),
      companyId: actor.companyId!,
      ...(isManager ? { managerId: actor.employeeId! } : {}),
    };

    if (kind === 'warehouse') {
      const warehouses = await this.warehousesRepository.find({ where });
      if (warehouses.length !== uniqueIds.length) {
        throw new BadRequestException(
          isManager
            ? 'You can only pick warehouses that you manage'
            : 'Pick warehouses of your company',
        );
      }

      return async (person) => {
        await this.warehouseEmployeesRepository.save(
          warehouses.map((warehouse) => ({
            companyId: person.companyId,
            warehouseId: warehouse.id,
            employeeId: person.id,
          })),
        );
      };
    }

    const stores = await this.storesRepository.find({ where });
    if (stores.length !== uniqueIds.length) {
      throw new BadRequestException(
        isManager
          ? 'You can only pick stores that you manage'
          : 'Pick stores of your company',
      );
    }
    return async (person) => {
      await this.storeEmployeesRepository.save(
        stores.map((store) => ({
          companyId: person.companyId,
          storeId: store.id,
          employeeId: person.id,
        })),
      );
    };
  }

  private async withUsernames(employees: Employee[]): Promise<Employee[]> {
    if (employees.length === 0) {
      return employees;
    }
    const users = await this.usersRepository.find({
      where: { employeeId: In(employees.map((e) => e.id)) },
      select: { employeeId: true, username: true },
    });
    const byEmployee = new Map(users.map((u) => [u.employeeId, u.username]));
    for (const employee of employees) {
      employee.username = byEmployee.get(employee.id) ?? null;
    }
    return employees;
  }

  private nameOf(employee: Employee): string {
    return `${employee.firstName} ${employee.lastName}`;
  }

  private async save(employee: Employee): Promise<Employee> {
    try {
      return await this.employeesRepository.save(employee);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          `An employee with personal ID ${employee.personalId} already exists`,
        );
      }
      throw error;
    }
  }

  private assertValidDates(employee: Employee): void {
    const today = new Date().toISOString().slice(0, 10);

    if (employee.birthDate && employee.birthDate >= today) {
      throw new BadRequestException('Date of birth must be in the past');
    }
    if (
      employee.birthDate &&
      employee.hireDate &&
      employee.hireDate < employee.birthDate
    ) {
      throw new BadRequestException(
        'Hire date cannot be before the date of birth',
      );
    }
    if (
      employee.hireDate &&
      employee.endDate &&
      employee.endDate < employee.hireDate
    ) {
      throw new BadRequestException('End date cannot be before the hire date');
    }
  }
}

