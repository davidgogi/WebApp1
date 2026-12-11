import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, In, Repository } from 'typeorm';
import { AuditService } from '../../audit/audit.service.js';
import { AuthUser } from '../../auth/auth-user.js';
import { Credentials, UsersService } from '../../auth/users.service.js';
import { rankOf, UserRole } from '../../auth/user-role.enum.js';
import { User } from '../../auth/user.entity.js';
import { AppModuleName } from '../../companies/app-module.enum.js';
import { isUniqueViolation } from '../../common/is-unique-violation.js';
import { StoreEmployee } from '../../store/stores/store-employee.entity.js';
import { Store } from '../../store/stores/store.entity.js';
import { WarehouseEmployee } from '../../wms/warehouses/warehouse-employee.entity.js';
import { Warehouse } from '../../wms/warehouses/warehouse.entity.js';
import { Employee } from './employee.entity.js';
import { EmployeeRole } from './employee-role.enum.js';
import { EmployeeStatus } from './employee-status.enum.js';
import { CreateEmployeeDto } from './dto/create-employee.dto.js';
import { UpdateEmployeeDto } from './dto/update-employee.dto.js';

const USER_ROLES: Record<EmployeeRole, UserRole> = {
  [EmployeeRole.SYSTEM_ADMIN]: UserRole.SYSTEM_ADMIN,
  [EmployeeRole.ADMIN]: UserRole.MODULE_ADMIN,
  [EmployeeRole.MANAGER]: UserRole.MANAGER,
  [EmployeeRole.CASHIER]: UserRole.CASHIER,
  [EmployeeRole.VIEWER]: UserRole.VIEWER,
};

export interface Workplace {
  id: string;
  code: string | null;
  name: string;
  address: string;
}

export interface Workplaces {
  kind: 'store' | 'warehouse' | null;
  manages: Workplace[];
  worksIn: Workplace[];
}

@Injectable()
export class EmployeesService {
  constructor(
    @InjectRepository(Employee)
    private readonly employeesRepository: Repository<Employee>,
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
    private readonly users: UsersService,
    private readonly audit: AuditService,
  ) {}

  async findAll(actor: AuthUser): Promise<Employee[]> {
    const ids = await this.visibleIds(actor);
    if (ids && ids.length === 0) {
      return [];
    }

    const employees = await this.employeesRepository.find({
      where: { ...this.scope(actor), ...(ids ? { id: In(ids) } : {}) },
      order: { createdAt: 'DESC' },
    });

    return this.withUsernames(
      employees.filter((employee) => employee.role !== EmployeeRole.SYSTEM_ADMIN),
    );
  }

  async findOne(actor: AuthUser, id: string): Promise<Employee> {
    const ids = await this.visibleIds(actor);
    const employee =
      ids && !ids.includes(id)
        ? null
        : await this.employeesRepository.findOne({
            where: { ...this.scope(actor), id },
          });

    if (!employee || employee.role === EmployeeRole.SYSTEM_ADMIN) {
      throw new NotFoundException(`Employee ${id} not found`);
    }

    return employee;
  }

  async create(actor: AuthUser, dto: CreateEmployeeDto): Promise<Employee> {
    const { workplaceIds, ...fields } = dto;
    const { role, module } = this.resolveRoleAndModule(
      actor,
      dto.role ?? null,
      dto.module ?? null,
    );

    const link = await this.prepareWorkplaces(
      actor,
      module,
      role,
      workplaceIds ?? [],
    );
    const employee = this.employeesRepository.create({
      ...fields,
      role,
      module,
      companyId: actor.companyId!,
    });
    this.assertValidDates(employee);

    const saved: any = await this.save(employee);
    await link?.(saved);
    await this.audit.record(
      actor,
      'employee.create',
      `Added ${this.nameOf(saved)} (${saved.role ?? 'no role'})`,
    );

    return saved;
  }

  async update(
    actor: AuthUser,
    id: string,
    dto: UpdateEmployeeDto,
  ): Promise<Employee> {
    const employee = await this.findOne(actor, id);
    this.assertCanChange(actor, employee);

    const { role, module, ...fields } = dto;
    Object.assign(employee, fields);
    if (role !== undefined || module !== undefined) {
      const resolved = this.resolveRoleAndModule(
        actor,
        role === undefined ? employee.role : role,
        module === undefined ? employee.module : module,
      );
      employee.role = resolved.role;
      employee.module = resolved.module;
    }
    this.assertValidDates(employee);
    const saved = await this.save(employee);
    await this.syncLogin(saved);
    await this.audit.record(
      actor,
      'employee.update',
      `Updated ${this.nameOf(saved)}`,
    );
    return saved;
  }

  async remove(actor: AuthUser, id: string): Promise<void> {
    const employee = await this.findOne(actor, id);
    this.assertCanChange(actor, employee);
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
    await this.employeesRepository.remove(employee);
    await this.audit.record(
      actor,
      'employee.delete',
      `Removed ${this.nameOf(employee)}`,
    );
  }

  async issueCredentials(actor: AuthUser, id: string): Promise<Credentials> {
    const employee = await this.findOne(actor, id);
    this.assertCanChange(actor, employee);

    if (!employee.role || !employee.module) {
      throw new BadRequestException(
        'People without a role have no access to the app, so no login.',
      );
    }
    const role = USER_ROLES[employee.role];
    if (employee.status === EmployeeStatus.FORMER) {
      throw new BadRequestException('This employee has left the company');
    }

    const existing = await this.users.findByEmployeeId(employee.id);
    if (existing) {
      const credentials = await this.users.resetPassword(existing);
      await this.audit.record(
        actor,
        'credentials.reset',
        `Reset the password of ${this.nameOf(employee)}`,
      );
      return credentials;
    }

    const credentials = await this.users.create({
      role,
      module: employee.module,
      companyId: actor.companyId!,
      companyName: actor.companyName!,
      displayName: this.nameOf(employee),
      employeeId: employee.id,
    });

    await this.audit.record(
      actor,
      'credentials.issue',
      `Issued a login for ${this.nameOf(employee)} (${role})`,
    );
    return credentials;
  }

  async workplaces(actor: AuthUser, id: string): Promise<Workplaces> {
    const employee = await this.findOne(actor, id);
    const companyId = actor.companyId!;
    const ownOnly = actor.role === UserRole.MANAGER ? actor.employeeId : null;
    const keep = (place: { managerId: string | null }) => !ownOnly || place.managerId === ownOnly;

    if (employee.module === AppModuleName.STORE) {
      const [managed, links] = await Promise.all([
        this.storesRepository.find({ where: { companyId, managerId: id }, order: { name: 'ASC' } }),
        this.storeEmployeesRepository.find({ where: { companyId, employeeId: id }, relations: { store: true } }),
      ]);
      return {
        kind: 'store',
        manages: managed.filter(keep).map((store) => ({ id: store.id, code: null, name: store.name, address: store.address })),
        worksIn: links
          .map((link) => link.store!)
          .filter(keep)
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((store) => ({ id: store.id, code: null, name: store.name, address: store.address })),
      };
    }
    if (employee.module === AppModuleName.WMS) {
      const [managed, links] = await Promise.all([
        this.warehousesRepository.find({ where: { companyId, managerId: id }, order: { code: 'ASC' } }),
        this.warehouseEmployeesRepository.find({ where: { companyId, employeeId: id }, relations: { warehouse: true } }),
      ]);
      return {
        kind: 'warehouse',
        manages: managed.filter(keep).map((w) => ({ id: w.id, code: w.code, name: w.name, address: w.address })),
        worksIn: links
          .map((link) => link.warehouse!)
          .filter(keep)
          .sort((a, b) => a.code.localeCompare(b.code))
          .map((w) => ({ id: w.id, code: w.code, name: w.name, address: w.address })),
      };
    }
    return { kind: null, manages: [], worksIn: [] };
  }

  async resetPin(actor: AuthUser, id: string): Promise<void> {
    const employee = await this.findOne(actor, id);
    this.assertCanChange(actor, employee);
    const user = await this.users.findByEmployeeId(employee.id);
    if (!user || employee.module !== AppModuleName.STORE) {
      throw new BadRequestException('Only Store managers and cashiers with a login have a register PIN');
    }
    await this.usersRepository.update({ id: user.id, companyId: actor.companyId! }, { pinHash: null });
    await this.audit.record(
      actor,
      'pin.reset',
      `Reset the register PIN of ${this.nameOf(employee)}`,
    );
  }

  private scope(actor: AuthUser): FindOptionsWhere<Employee> {
    switch (actor.role) {
      case UserRole.MODULE_ADMIN:
        return { companyId: actor.companyId!, module: actor.module! };
      default:
        return { companyId: actor.companyId! };
    }
  }

  private async visibleIds(actor: AuthUser): Promise<string[] | null> {
    if (actor.role !== UserRole.MANAGER) {
      return null;
    }
    const companyId = actor.companyId!;
    const managerId = actor.employeeId!;
    const links =
      actor.module === AppModuleName.WMS
        ? await this.warehouseEmployeesRepository.find({
            where: { companyId, warehouse: { managerId } },
          })
        : await this.storeEmployeesRepository.find({
            where: { companyId, store: { managerId } },
          });
    return links.map((link) => link.employeeId);
  }

  private async prepareWorkplaces(
    actor: AuthUser,
    module: AppModuleName | null,
    role: EmployeeRole | null,
    ids: string[],
  ): Promise<((person: Employee) => Promise<void>) | null> {
    const uniqueIds = [...new Set(ids)];
    const isManager = actor.role === UserRole.MANAGER;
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

  private resolveRoleAndModule(
    actor: AuthUser,
    role: EmployeeRole | null,
    requested: AppModuleName | null,
  ): { role: EmployeeRole | null; module: AppModuleName | null } {
    if (role !== null && this.rankOfRole(role) >= rankOf(actor.role)) {
      throw new ForbiddenException(
        'You can only give roles below your own',
      );
    }
    const module =
      actor.role === UserRole.SYSTEM_ADMIN ? requested : actor.module;
    if (role !== null && !module) {
      throw new BadRequestException('Choose a module for this role');
    }
    if (module && !actor.companyModules.includes(module)) {
      throw new BadRequestException(
        `Your company has not bought the ${module.toUpperCase()} module`,
      );
    }
    if (role === EmployeeRole.CASHIER && module !== AppModuleName.STORE) {
      throw new BadRequestException('Cashiers belong to the Store module');
    }
    if (role === EmployeeRole.VIEWER && module !== AppModuleName.PROJECTS) {
      throw new BadRequestException('Viewers belong to the Projects module');
    }
    return { role, module };
  }

  private assertCanChange(actor: AuthUser, employee: Employee): void {
    if (
      employee.role !== null &&
      this.rankOfRole(employee.role) >= rankOf(actor.role)
    ) {
      throw new ForbiddenException(
        'You can only change people below your own role',
      );
    }
  }

  private rankOfRole(role: EmployeeRole): number {
    return rankOf(USER_ROLES[role]);
  }

  private async syncLogin(employee: Employee): Promise<void> {
    const user = await this.users.findByEmployeeId(employee.id);
    if (!user) {
      return;
    }
    if (!employee.role || !employee.module) {
      await this.usersRepository.remove(user);
      return;
    }
    user.role = USER_ROLES[employee.role];
    user.module = employee.module;
    user.displayName = this.nameOf(employee);
    await this.usersRepository.save(user);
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
