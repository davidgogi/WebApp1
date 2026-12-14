import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Like, Repository } from 'typeorm';
import { AuditService } from '../../audit/audit.service.js';
import { AuthUser } from '../../auth/auth-user.js';
import { UserRole } from '../../auth/user-role.enum.js';
import { nameKey, nameKeySql } from '../../common/name-key.js';
import { AppModuleName } from '../../companies/app-module.enum.js';
import { Employee } from '../../hr/employees/employee.entity.js';
import { EmployeeRole } from '../../hr/employees/employee-role.enum.js';
import { EmployeeStatus } from '../../hr/employees/employee-status.enum.js';
import { ProductWarehouse } from '../stock/product-warehouse.entity.js';
import { StockService } from '../stock/stock.service.js';
import { Warehouse } from './warehouse.entity.js';
import { WarehouseType } from './warehouse-type.enum.js';
import { WarehouseStatus } from './warehouse-status.enum.js';
import { CreateWarehouseDto } from './dto/create-warehouse.dto.js';
import { UpdateWarehouseDto } from './dto/update-warehouse.dto.js';

const CODE_PREFIXES: Record<WarehouseType, string> = {
  [WarehouseType.MAIN]: 'WH-MAIN',
  [WarehouseType.SALES]: 'WH-SALE',
};

export type WarehouseOption = Pick<Warehouse, 'id' | 'code' | 'name' | 'type' | 'status' | 'branch'> & {
  mine: boolean;
};

export interface ManagerOption {
  id: string;
  name: string;
}

export type NewWarehouse = Pick<Warehouse, 'name' | 'type' | 'branch' | 'address' | 'status' | 'managerId'>;

@Injectable()
export class WarehousesService {
  constructor(
    @InjectRepository(Warehouse)
    private readonly warehousesRepository: Repository<Warehouse>,
    @InjectRepository(Employee)
    private readonly employeesRepository: Repository<Employee>,
    @InjectRepository(ProductWarehouse)
    private readonly productWarehousesRepository: Repository<ProductWarehouse>,
    private readonly stockService: StockService,
    private readonly audit: AuditService,
  ) {}

  async findAll(actor: AuthUser): Promise<Warehouse[]> {
    const warehouses = await this.warehousesRepository.find({
      where:
        actor.role === UserRole.MANAGER
          ? { companyId: actor.companyId!, managerId: actor.employeeId! }
          : { companyId: actor.companyId! },
      relations: { manager: true },
      order: { code: 'ASC' },
    });
    return this.withTotals(
      actor,
      warehouses.map((warehouse) => this.withoutPersonalData(warehouse)),
    );
  }

  async findOne(actor: AuthUser, id: string): Promise<Warehouse> {
    const warehouse = await this.warehousesRepository.findOne({
      where: { id, companyId: actor.companyId! },
      relations: { manager: true },
    });

    if (
      !warehouse ||
      (actor.role === UserRole.MANAGER && warehouse.managerId !== actor.employeeId)
    ) {
      throw new NotFoundException(`Warehouse ${id} not found`);
    }

    const [withTotals] = await this.withTotals(actor, [
      this.withoutPersonalData(warehouse),
    ]);
    return withTotals;
  }

  async options(actor: AuthUser): Promise<WarehouseOption[]> {
    const warehouses = await this.warehousesRepository.find({
      where: { companyId: actor.companyId! },
      order: { code: 'ASC' },
    });
    return warehouses.map(({ id, code, name, type, status, branch, managerId }) => ({
      id,
      code,
      name,
      type,
      status,
      branch,
      mine: actor.role !== UserRole.MANAGER || managerId === actor.employeeId,
    }));
  }

  async managerOptions(actor: AuthUser): Promise<ManagerOption[]> {
    const managers = await this.employeesRepository.find({
      where: {
        companyId: actor.companyId!,
        modules: { module: AppModuleName.WMS, role: EmployeeRole.MANAGER },
      },
      order: { firstName: 'ASC', lastName: 'ASC' },
    });
    return managers
      .filter((manager) => manager.status === EmployeeStatus.ACTIVE)
      .map((manager) => ({
        id: manager.id,
        name: `${manager.firstName} ${manager.lastName}`,
      }));
  }

  async create(actor: AuthUser, dto: CreateWarehouseDto): Promise<Warehouse> {
    await this.assertNameFree(actor, dto.name);
    const warehouse = this.warehousesRepository.create({
      ...dto,
      managerId: await this.checkedManagerId(actor, dto.managerId),
      companyId: actor.companyId!,
    });
    this.applyBranchRule(warehouse);
    warehouse.code = await this.nextCode(actor.companyId!, dto.type);
    const saved = await this.warehousesRepository.save(warehouse);
    await this.audit.record(
      actor,
      'warehouse.create',
      `Created warehouse ${saved.code} ${saved.name}`,
    );
    return this.findOne(actor, saved.id);
  }

  async update(
    actor: AuthUser,
    id: string,
    dto: UpdateWarehouseDto,
  ): Promise<Warehouse> {
    const warehouse = await this.findEntity(actor, id);

    if (dto.name && nameKey(dto.name) !== nameKey(warehouse.name)) {
      await this.assertNameFree(actor, dto.name, id);
    }

    const changesType = !!dto.type && dto.type !== warehouse.type;
    if (changesType || (dto.status && dto.status !== WarehouseStatus.ACTIVE)) {
      const store = await this.storeUsing(actor, id);
      if (store) {
        throw new ConflictException(
          `${warehouse.code} is the sales warehouse of the store ${store}, so it must stay an active sales warehouse. Give the store another warehouse first.`,
        );
      }
    }
    if (changesType) {
      warehouse.code = await this.nextCode(actor.companyId!, dto.type!);
    }

    const { managerId, ...fields } = dto;
    Object.assign(
      warehouse,
      Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)),
    );
    this.applyBranchRule(warehouse);
    if (managerId !== undefined) {
      warehouse.managerId = await this.checkedManagerId(actor, managerId);
    }
    delete (warehouse as Partial<Warehouse>).manager;
    await this.warehousesRepository.save(warehouse);
    await this.audit.record(
      actor,
      'warehouse.update',
      `Updated warehouse ${warehouse.code} ${warehouse.name}`,
    );
    return this.findOne(actor, id);
  }

  async createMany(actor: AuthUser, rows: NewWarehouse[]): Promise<Warehouse[]> {
    const saved = await this.warehousesRepository.manager.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `warehouse-code:${actor.companyId}`,
      ]);
      const created: Warehouse[] = [];
      for (const row of rows) {
        const warehouse = manager.create(Warehouse, { ...row, companyId: actor.companyId! });
        this.applyBranchRule(warehouse);
        warehouse.code = await this.nextCode(actor.companyId!, row.type, manager);
        created.push(await manager.save(warehouse));
      }
      return created;
    });
    await this.audit.record(
      actor,
      'warehouse.import',
      `Imported ${saved.length} warehouses: ${saved.map((w) => w.code).join(', ')}`,
    );
    return saved;
  }

  async remove(actor: AuthUser, id: string): Promise<void> {
    const warehouse = await this.findEntity(actor, id);
    if (await this.stockService.hasHistory(actor, { warehouseId: id })) {
      throw new ConflictException(
        `${warehouse.code} has stock history, so it can't be deleted. Set it to Inactive instead.`,
      );
    }
    const store = await this.storeUsing(actor, id);
    if (store) {
      throw new ConflictException(`${warehouse.code} is the sales warehouse of the store ${store}, so it can't be deleted`);
    }
    await this.warehousesRepository.remove(warehouse);
    await this.audit.record(
      actor,
      'warehouse.delete',
      `Deleted warehouse ${warehouse.code} ${warehouse.name}`,
    );
  }

  private async storeUsing(actor: AuthUser, warehouseId: string): Promise<string | null> {
    const rows: { name: string }[] = await this.warehousesRepository.query(
      'SELECT name FROM stores WHERE company_id = $1 AND warehouse_id = $2',
      [actor.companyId, warehouseId],
    );
    return rows[0]?.name ?? null;
  }

  private async findEntity(actor: AuthUser, id: string): Promise<Warehouse> {
    const warehouse = await this.warehousesRepository.findOne({
      where: { id, companyId: actor.companyId! },
    });

    if (!warehouse) {
      throw new NotFoundException(`Warehouse ${id} not found`);
    }

    return warehouse;
  }

  private async assertNameFree(actor: AuthUser, name: string, exceptId?: string): Promise<void> {
    const query = this.warehousesRepository
      .createQueryBuilder('warehouse')
      .where('warehouse.company_id = :companyId', { companyId: actor.companyId })
      .andWhere(`${nameKeySql('warehouse.name')} = :key`, { key: nameKey(name) });
    if (exceptId) {
      query.andWhere('warehouse.id <> :exceptId', { exceptId });
    }
    const existing = await query.getOne();
    if (existing) {
      throw new ConflictException(
        `A warehouse named "${existing.name}" already exists (${existing.code})`,
      );
    }
  }

  private applyBranchRule(warehouse: Warehouse): void {
    if (warehouse.type === WarehouseType.MAIN) {
      warehouse.branch = null;
    } else if (!warehouse.branch) {
      throw new BadRequestException('A sales warehouse needs a branch');
    }
  }

  private async checkedManagerId(
    actor: AuthUser,
    managerId: string | null | undefined,
  ): Promise<string | null> {
    if (!managerId) {
      return null;
    }
    const manager = await this.employeesRepository.findOne({
      where: {
        id: managerId,
        companyId: actor.companyId!,
        modules: { module: AppModuleName.WMS, role: EmployeeRole.MANAGER },
      },
    });
    if (!manager) {
      throw new BadRequestException(
        'The manager must be an employee with the manager role in WMS',
      );
    }
    return manager.id;
  }

  private withoutPersonalData(warehouse: Warehouse): Warehouse {
    if (warehouse.manager) {
      const { id, firstName, lastName } = warehouse.manager;
      warehouse.manager = { id, firstName, lastName };
    }
    return warehouse;
  }

  private async withTotals(
    actor: AuthUser,
    warehouses: Warehouse[],
  ): Promise<Warehouse[]> {
    const rows: {
      warehouseId: string;
      productCount: string;
      stockPcs: string;
      stockKg: string;
      totalCost: string;
    }[] = warehouses.length
      ? await this.productWarehousesRepository
          .createQueryBuilder('pw')
          .innerJoin('pw.product', 'p')
          .select('pw.warehouse_id', 'warehouseId')
          .addSelect('COUNT(*)', 'productCount')
          .addSelect(`COALESCE(SUM(pw.quantity) FILTER (WHERE p.unit = 'pcs'), 0)`, 'stockPcs')
          .addSelect(`COALESCE(SUM(pw.quantity) FILTER (WHERE p.unit = 'kg'), 0)`, 'stockKg')
          .addSelect('COALESCE(SUM(pw.quantity * p.cost_price), 0)', 'totalCost')
          .where({
            companyId: actor.companyId!,
            warehouseId: In(warehouses.map((w) => w.id)),
          })
          .groupBy('pw.warehouse_id')
          .getRawMany()
      : [];
    const byWarehouse = new Map(rows.map((row) => [row.warehouseId, row]));

    return warehouses.map((warehouse) => {
      const row = byWarehouse.get(warehouse.id);
      warehouse.productCount = Number(row?.productCount ?? 0);
      warehouse.stockPcs = Number(row?.stockPcs ?? 0);
      warehouse.stockKg = Number(row?.stockKg ?? 0);
      warehouse.totalCost = Math.round(Number(row?.totalCost ?? 0) * 100) / 100;
      return warehouse;
    });
  }

  private async nextCode(
    companyId: string,
    type: WarehouseType,
    manager: EntityManager = this.warehousesRepository.manager,
  ): Promise<string> {
    const prefix = CODE_PREFIXES[type];
    const existing = await manager.find(Warehouse, {
      select: { code: true },
      where: { companyId, code: Like(`${prefix}-%`) },
    });
    const highest = Math.max(
      0,
      ...existing.map((w) => Number(w.code.slice(prefix.length + 1)) || 0),
    );
    return `${prefix}-${String(highest + 1).padStart(2, '0')}`;
  }
}
