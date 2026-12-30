import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { AuditService, AuditSource } from '../audit/audit.service.js';
import { AuditLog } from '../audit/audit-log.entity.js';
import { AuthUser } from '../auth/auth-user.js';
import { isAtLeast, UserRole } from '../auth/user-role.enum.js';
import { isUniqueViolation } from '../common/is-unique-violation.js';
import { nameKey, nameKeySql } from '../common/name-key.js';
import { Product } from '../wms/products/product.entity.js';
import { Receipt } from '../wms/receipts/receipt.entity.js';
import { Project } from '../projects/projects/project.entity.js';
import {
  CreateCounterpartyDto,
  normalizeCode,
  CounterpartyContactDto,
  UpdateCounterpartyDto,
} from './dto/counterparty.dto.js';
import { CounterpartyContact } from './counterparty-contact.entity.js';
import { CounterpartyCategoriesService } from './categories/counterparty-categories.service.js';
import { Counterparty } from './counterparty.entity.js';
import { CounterpartyStatus } from './counterparty-status.enum.js';
import { LEGAL_FORMS_BY_TYPE } from './legal-form.enum.js';
import { nextDocumentNumber } from '../common/document-number.js';
import {
  MANAGER_HIDDEN_HISTORY_FIELDS,
  contactChanges,
  counterpartySnapshot,
  counterpartyTypeName,
  snapshotChanges,
} from './counterparty-history.js';
import { isValidIban, normalizeIban } from '../common/iban.js';

export type NewCounterparty = Pick<
  Counterparty,
  | 'name'
  | 'organizationType'
  | 'isSupplier'
  | 'isClient'
  | 'deferredPaymentDays'
  | 'legalForm'
  | 'actualAddress'
  | 'discountPercent'
  | 'creditLimit'
  | 'supplierPaymentDays'
  | 'deliveryDays'
  | 'bankAccount'
  | 'identificationCode'
  | 'vatPayer'
  | 'contactPerson'
  | 'phone'
  | 'email'
  | 'address'
  | 'categoryId'
  | 'note'
  | 'status'
>;

export type CounterpartyHistoryEntry = Pick<
  AuditLog,
  'id' | 'createdAt' | 'actorName' | 'action' | 'source' | 'changes'
>;

const STATUS_NAMES: Record<CounterpartyStatus, string> = {
  [CounterpartyStatus.ACTIVE]: 'Active',
  [CounterpartyStatus.INACTIVE]: 'Inactive',
};

type ContactFields = Pick<
  CounterpartyContact,
  'firstName' | 'lastName' | 'phone' | 'position' | 'email'
>;

const contactsKey = (contacts: (Omit<ContactFields, 'position' | 'email'> & { position?: string | null; email?: string | null })[]) =>
  JSON.stringify(
    contacts.map(({ firstName, lastName, phone, position, email }) => [
      firstName,
      lastName,
      phone,
      position ?? null,
      email ?? null,
    ]),
  );

const MANAGER_HIDDEN = [
  'deferredPaymentDays',
  'discountPercent',
  'creditLimit',
  'supplierPaymentDays',
  'deliveryDays',
  'bankAccount',
] as const;

@Injectable()
export class CounterpartiesService {
  constructor(
    @InjectRepository(Counterparty)
    private readonly counterpartiesRepository: Repository<Counterparty>,
    @InjectRepository(Product)
    private readonly productsRepository: Repository<Product>,
    @InjectRepository(Receipt)
    private readonly receiptsRepository: Repository<Receipt>,
    @InjectRepository(Project)
    private readonly projectsRepository: Repository<Project>,
    private readonly audit: AuditService,
    private readonly categories: CounterpartyCategoriesService,
  ) {}

  private forReader<T extends Counterparty>(actor: AuthUser, counterparty: T): T {
    if (isAtLeast(actor, UserRole.MODULE_ADMIN)) {
      return counterparty;
    }
    for (const field of MANAGER_HIDDEN) {
      delete (counterparty as Partial<Counterparty>)[field];
    }
    return counterparty;
  }

  async findAll(actor: AuthUser): Promise<Counterparty[]> {
    const counterparties = await this.counterpartiesRepository.find({
      where: { companyId: actor.companyId! },
      relations: { contacts: true, categoryRecord: true },
      order: { name: 'ASC', contacts: { createdAt: 'ASC' } },
    });
    const counts: { counterpartyId: string; count: string }[] =
      await this.productsRepository
        .createQueryBuilder('product')
        .select('product.supplier_id', 'counterpartyId')
        .addSelect('COUNT(*)', 'count')
        .where('product.company_id = :companyId', {
          companyId: actor.companyId,
        })
        .groupBy('product.supplier_id')
        .getRawMany();
    const receiptCounts: { counterpartyId: string; count: string }[] =
      await this.receiptsRepository
        .createQueryBuilder('receipt')
        .select('receipt.supplier_id', 'counterpartyId')
        .addSelect('COUNT(*)', 'count')
        .where('receipt.company_id = :companyId', {
          companyId: actor.companyId,
        })
        .andWhere('receipt.supplier_id IS NOT NULL')
        .groupBy('receipt.supplier_id')
        .getRawMany();
    const clientCounts: { counterpartyId: string; projects: number; requests: number }[] =
      await this.projectsRepository.query(
        `SELECT client_id AS "counterpartyId", sum(projects)::int AS projects, sum(requests)::int AS requests
           FROM (SELECT client_id, 1 AS projects, 0 AS requests FROM projects WHERE company_id = $1 AND client_id IS NOT NULL
                 UNION ALL
                 SELECT client_id, 0, 1 FROM project_requests WHERE company_id = $1 AND client_id IS NOT NULL) used
          GROUP BY client_id`,
        [actor.companyId],
      );
    const clientsById = new Map(clientCounts.map((row) => [row.counterpartyId, row]));
    const byId = new Map(
      counts.map((row) => [row.counterpartyId, Number(row.count)]),
    );
    const receiptsById = new Map(
      receiptCounts.map((row) => [row.counterpartyId, Number(row.count)]),
    );
    return counterparties.map((counterparty) =>
      this.forReader(
        actor,
        Object.assign(counterparty, {
          productCount: byId.get(counterparty.id) ?? 0,
          receiptCount: receiptsById.get(counterparty.id) ?? 0,
          projectCount: clientsById.get(counterparty.id)?.projects ?? 0,
          requestCount: clientsById.get(counterparty.id)?.requests ?? 0,
        }),
      ),
    );
  }

  async findOne(actor: AuthUser, id: string): Promise<Counterparty> {
    const counterparty = await this.counterpartiesRepository.findOne({
      where: { id, companyId: actor.companyId! },
      relations: { contacts: true, categoryRecord: true },
      order: { contacts: { createdAt: 'ASC' } },
    });
    if (!counterparty) {
      throw new NotFoundException(`Counterparty ${id} not found`);
    }
    return this.forReader(
      actor,
      Object.assign(counterparty, {
        productCount: await this.productCount(actor, id),
        receiptCount: await this.receiptCount(actor, id),
        projectCount: await this.projectCount(actor, id),
        requestCount: await this.requestCount(actor, id),
      }),
    );
  }

  supplierOptions(
    actor: AuthUser,
  ): Promise<Pick<Counterparty, 'id' | 'name' | 'identificationCode'>[]> {
    return this.counterpartiesRepository.find({
      select: { id: true, name: true, identificationCode: true },
      where: {
        companyId: actor.companyId!,
        status: CounterpartyStatus.ACTIVE,
        isSupplier: true,
      },
      order: { name: 'ASC' },
    });
  }

  async codeOwner(
    actor: AuthUser,
    code: string,
    exceptId?: string,
  ): Promise<{ id: string; name: string } | null> {
    const identificationCode = normalizeCode(code);
    if (!identificationCode) return null;
    const owner = await this.counterpartiesRepository.findOne({
      select: { id: true, name: true },
      where: { companyId: actor.companyId!, identificationCode },
    });
    return owner && owner.id !== exceptId ? { id: owner.id, name: owner.name } : null;
  }

  async history(actor: AuthUser, id: string): Promise<CounterpartyHistoryEntry[]> {
    await this.findEntity(actor, id);
    const entries = (await this.audit.history(actor, id, 'counterparty')).filter(
      (entry) =>
        isAtLeast(actor, UserRole.MODULE_ADMIN) ||
        !(entry.action.startsWith('counterparty.bank_account') || entry.action.startsWith('counterparty.document')),
    );
    const admin = isAtLeast(actor, UserRole.MODULE_ADMIN);
    return entries.flatMap(({ id, createdAt, actorName, action, source, changes }) => {
      const shown = admin ? changes : changes?.filter((change) => !MANAGER_HIDDEN_HISTORY_FIELDS.has(change.field));
      if (changes?.length && !shown?.length) {
        return [];
      }
      return [{ id, createdAt, actorName, action, source, changes: shown ?? null }];
    });
  }

  async create(actor: AuthUser, dto: CreateCounterpartyDto): Promise<Counterparty> {
    const { contacts = [], source = 'form', note, ...fields } = dto;
    await this.assertNameFree(actor, fields.name);
    const counterparty = this.counterpartiesRepository.create({
      ...fields,
      note: note || null,
      companyId: actor.companyId!,
    });
    this.assertHasCounterpartyType(counterparty);
    this.applyDetailRules(counterparty, dto.legalForm !== undefined);
    const category = fields.categoryId ? await this.categories.usable(actor, fields.categoryId) : null;
    const saved = await this.save(counterparty, actor, contacts);
    saved.category = category?.name ?? null;
    await this.audit.record(
      actor,
      'counterparty.create',
      `Created counterparty ${saved.name}`,
      undefined,
      { entityId: saved.id, source },
    );
    return Object.assign(saved, { productCount: 0, receiptCount: 0, projectCount: 0, requestCount: 0 });
  }

  async createMany(actor: AuthUser, rows: NewCounterparty[]): Promise<Counterparty[]> {
    const saved = await this.counterpartiesRepository.manager.transaction(
      async (manager) => {
        const created: Counterparty[] = [];
        let number = await nextDocumentNumber(
          manager,
          Counterparty,
          actor.companyId!,
          'counterparty',
        );
        for (const row of rows) {
          try {
            const counterparty = await manager.save(
              manager.create(Counterparty, {
                ...row,
                number: number++,
                companyId: actor.companyId!,
              }),
            );
            counterparty.setCode();
            created.push(counterparty);
          } catch (error) {
            if (isUniqueViolation(error)) {
              throw new ConflictException(
                `Identification code ${row.identificationCode} is already used by another counterparty`,
              );
            }
            throw error;
          }
        }
        return created;
      },
    );
    await this.audit.record(
      actor,
      'counterparty.import',
      `Imported ${saved.length} counterparties`,
      undefined,
      { source: 'import' },
    );
    await this.audit.recordMany(
      actor,
      saved.map((counterparty) => ({
        action: 'counterparty.import',
        summary: `Imported counterparty ${counterparty.name}`,
        entityId: counterparty.id,
        source: 'import',
      })),
    );
    return saved;
  }

  async update(
    actor: AuthUser,
    id: string,
    dto: UpdateCounterpartyDto,
    source: AuditSource = 'form',
  ): Promise<Counterparty> {
    const { contacts, ...given } = dto;
    const counterparty = await this.findEntity(actor, id);
    const categoryNames = new Map((await this.categories.all(actor)).map((entry) => [entry.id, entry.name]));
    const before = counterpartySnapshot(
      counterparty,
      counterparty.categoryId ? (categoryNames.get(counterparty.categoryId) ?? null) : null,
    );
    const fields = {
      ...given,
      ...(given.note !== undefined && { note: given.note || null }),
    };

    if (fields.name && nameKey(fields.name) !== nameKey(counterparty.name)) {
      await this.assertNameFree(actor, fields.name, id);
    }
    const category =
      fields.categoryId === undefined
        ? undefined
        : fields.categoryId
          ? await this.categories.usable(actor, fields.categoryId, counterparty.categoryId)
          : null;

    const sent = Object.entries(fields).filter(
      ([, value]) => value !== undefined,
    ) as [keyof Counterparty, unknown][];
    const contactsBefore =
      contacts === undefined
        ? []
        : await this.counterpartiesRepository.manager.find(CounterpartyContact, {
            where: { companyId: actor.companyId!, counterpartyId: id },
            order: { createdAt: 'ASC' },
          });
    const contactLines =
      contacts !== undefined && contactsKey(contacts) !== contactsKey(contactsBefore)
        ? contactChanges(contactsBefore, contacts)
        : [];

    Object.assign(counterparty, Object.fromEntries(sent));

    this.assertHasCounterpartyType(counterparty);
    this.applyDetailRules(counterparty, given.legalForm !== undefined);
    const productCount = await this.productCount(actor, id);
    const receiptCount = await this.receiptCount(actor, id);
    if (!counterparty.isSupplier && productCount + receiptCount > 0) {
      throw new ConflictException(
        `${counterparty.name} is the supplier on products or receipts, so it must stay a supplier`,
      );
    }
    const projectCount = await this.projectCount(actor, id);
    const requestCount = await this.requestCount(actor, id);
    if (!counterparty.isClient && projectCount > 0) {
      throw new ConflictException(`${counterparty.name} is the client on projects, so it must stay a client`);
    }
    if (!counterparty.isClient && requestCount > 0) {
      throw new ConflictException(`${counterparty.name} is the client on requests, so it must stay a client`);
    }
    const saved = await this.save(counterparty, actor, contacts);
    saved.category =
      category === undefined
        ? (saved.categoryId ? (categoryNames.get(saved.categoryId) ?? null) : null)
        : (category?.name ?? null);
    const changes = [...snapshotChanges(before, counterpartySnapshot(saved, saved.category)), ...contactLines];
    if (changes.length) {
      const onlyStatus = changes.every((change) => change.field === 'status');
      await this.audit.record(
        actor,
        onlyStatus ? 'counterparty.status' : 'counterparty.update',
        onlyStatus
          ? `Set counterparty ${saved.name} to ${STATUS_NAMES[saved.status]}`
          : `Updated counterparty ${saved.name}`,
        undefined,
        { entityId: saved.id, source, changes },
      );
    }
    return Object.assign(saved, { productCount, receiptCount, projectCount, requestCount });
  }

  async remove(actor: AuthUser, id: string): Promise<void> {
    const counterparty = await this.findEntity(actor, id);
    const count = await this.productCount(actor, id);
    if (count > 0) {
      throw new ConflictException(
        `${counterparty.name} supplies ${count} ${count === 1 ? 'product' : 'products'}, so it can't be deleted. Move them to another supplier or set it to Inactive.`,
      );
    }
    const projects = await this.projectCount(actor, id);
    if (projects > 0) {
      throw new ConflictException(
        `${counterparty.name} is the client on ${projects} ${projects === 1 ? 'project' : 'projects'}, so it can't be deleted. Set it to Inactive instead.`,
      );
    }
    const requests = await this.requestCount(actor, id);
    if (requests > 0) {
      throw new ConflictException(
        `${counterparty.name} is the client on ${requests} ${requests === 1 ? 'request' : 'requests'}, so it can't be deleted. Set it to Inactive instead.`,
      );
    }
    if ((await this.receiptCount(actor, id)) > 0) {
      throw new ConflictException(
        `${counterparty.name} is on receipts, so it can't be deleted. Set it to Inactive instead.`,
      );
    }
    await this.counterpartiesRepository.remove(counterparty);
    await this.audit.record(
      actor,
      'counterparty.delete',
      `Deleted counterparty ${counterparty.name}`,
      undefined,
      { entityId: id, source: 'form' },
    );
  }

  async markAsSupplier(actor: AuthUser, counterparty: Counterparty): Promise<void> {
    if (counterparty.isSupplier) {
      return;
    }
    const typeBefore = counterpartyTypeName(counterparty);
    counterparty.isSupplier = true;
    await this.counterpartiesRepository.save(counterparty);
    await this.audit.record(
      actor,
      'counterparty.supplier',
      `Marked ${counterparty.name} as a supplier (first receipt from it)`,
      undefined,
      {
        entityId: counterparty.id,
        source: 'rs',
        changes: [{ field: 'counterpartyType', from: typeBefore, to: counterpartyTypeName(counterparty) }],
      },
    );
  }

  private applyDetailRules(counterparty: Counterparty, legalFormSent: boolean): void {
    const forms = LEGAL_FORMS_BY_TYPE[counterparty.organizationType];
    if (counterparty.legalForm && !forms.includes(counterparty.legalForm)) {
      if (legalFormSent) {
        throw new BadRequestException(
          "This legal form doesn't fit the counterparty type",
        );
      }
      counterparty.legalForm = null;
    }
    counterparty.actualAddress = counterparty.actualAddress || null;
    if (counterparty.bankAccount) {
      const iban = normalizeIban(counterparty.bankAccount);
      if (!isValidIban(iban)) {
        throw new BadRequestException(
          'The bank account must be a valid IBAN, e.g. GE29NB0000000101904917',
        );
      }
      counterparty.bankAccount = iban;
    } else {
      counterparty.bankAccount = null;
    }
    if (!counterparty.isClient) {
      counterparty.deferredPaymentDays = null;
      counterparty.discountPercent = null;
      counterparty.creditLimit = null;
    }
    if (!counterparty.isSupplier) {
      counterparty.supplierPaymentDays = null;
      counterparty.deliveryDays = null;
      counterparty.bankAccount = null;
    }
  }

  private assertHasCounterpartyType(counterparty: Counterparty): void {
    if (!counterparty.isSupplier && !counterparty.isClient) {
      throw new BadRequestException('Choose at least one: Supplier or Client');
    }
  }

  private async save(
    counterparty: Counterparty,
    actor: AuthUser,
    contacts?: CounterpartyContactDto[],
  ): Promise<Counterparty> {
    try {
      return await this.counterpartiesRepository.manager.transaction(
        async (manager) => {
          if (counterparty.number === undefined) {
            counterparty.number = await nextDocumentNumber(
              manager,
              Counterparty,
              actor.companyId!,
              'counterparty',
            );
          }
          const saved = await manager.save(counterparty);
          saved.setCode();
          saved.contacts = await this.saveContacts(
            manager,
            actor,
            saved.id,
            contacts,
          );
          return saved;
        },
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          `Identification code ${counterparty.identificationCode} is already used by another counterparty`,
        );
      }
      throw error;
    }
  }

  private async saveContacts(
    manager: EntityManager,
    actor: AuthUser,
    counterpartyId: string,
    contacts?: CounterpartyContactDto[],
  ): Promise<CounterpartyContact[]> {
    const where = { companyId: actor.companyId!, counterpartyId };
    if (contacts === undefined) {
      return manager.find(CounterpartyContact, {
        where,
        order: { createdAt: 'ASC' },
      });
    }
    await manager.delete(CounterpartyContact, where);
    const saved: CounterpartyContact[] = [];
    for (const contact of contacts) {
      saved.push(
        await manager.save(manager.create(CounterpartyContact, { ...contact, ...where })),
      );
    }
    return saved;
  }

  private productCount(actor: AuthUser, counterpartyId: string): Promise<number> {
    return this.productsRepository.countBy({
      companyId: actor.companyId!,
      supplierId: counterpartyId,
    });
  }

  private projectCount(actor: AuthUser, counterpartyId: string): Promise<number> {
    return this.projectsRepository.countBy({
      companyId: actor.companyId!,
      clientId: counterpartyId,
    });
  }

  private async requestCount(actor: AuthUser, counterpartyId: string): Promise<number> {
    const [{ count }] = await this.projectsRepository.query(
      'SELECT count(*)::int AS count FROM project_requests WHERE company_id = $1 AND client_id = $2',
      [actor.companyId, counterpartyId],
    );
    return count;
  }

  private receiptCount(actor: AuthUser, counterpartyId: string): Promise<number> {
    return this.receiptsRepository.countBy({
      companyId: actor.companyId!,
      supplierId: counterpartyId,
    });
  }

  private async findEntity(actor: AuthUser, id: string): Promise<Counterparty> {
    const counterparty = await this.counterpartiesRepository.findOneBy({
      id,
      companyId: actor.companyId!,
    });
    if (!counterparty) {
      throw new NotFoundException(`Counterparty ${id} not found`);
    }
    return counterparty;
  }

  private async assertNameFree(
    actor: AuthUser,
    name: string,
    exceptId?: string,
  ): Promise<void> {
    const query = this.counterpartiesRepository
      .createQueryBuilder('counterparty')
      .where('counterparty.company_id = :companyId', { companyId: actor.companyId })
      .andWhere(`${nameKeySql('counterparty.name')} = :key`, {
        key: nameKey(name),
      });
    if (exceptId) {
      query.andWhere('counterparty.id <> :exceptId', { exceptId });
    }
    const existing = await query.getOne();
    if (existing) {
      throw new ConflictException(
        `A counterparty named "${existing.name}" already exists`,
      );
    }
  }
}
