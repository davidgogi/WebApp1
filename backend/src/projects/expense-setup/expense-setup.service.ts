import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In } from 'typeorm';
import { AuditChange } from '../../audit/audit-log.entity.js';
import { AuditService } from '../../audit/audit.service.js';
import { AuthUser } from '../../auth/auth-user.js';
import { nameKey } from '../../common/name-key.js';
import {
  CreateDocumentTypeDto,
  CreateExpenseCategoryDto,
  UpdateDocumentTypeDto,
  UpdateExpenseCategoryDto,
} from './dto/expense-setup.dto.js';
import {
  ExpenseSettingStatus,
  ProjectDocumentType,
  ProjectExpenseCategory,
  ProjectExpenseCategoryDocument,
} from './expense-setup.entity.js';

export interface DocumentTypeView {
  id: string;
  name: string;
  status: ExpenseSettingStatus;
  categoryCount: number;
  fileCount: number;
}

export interface ExpenseCategoryView {
  id: string;
  name: string;
  status: ExpenseSettingStatus;
  documentTypes: { id: string; name: string; status: ExpenseSettingStatus }[];
  budgetCount: number;
  expenseCount: number;
}

export interface ExpenseSetupHistoryEntry {
  id: string;
  createdAt: Date;
  actorName: string;
  action: string;
  changes: AuditChange[];
}

const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name);

@Injectable()
export class ExpenseSetupService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  async documentTypes(actor: AuthUser): Promise<DocumentTypeView[]> {
    const types = await this.dataSource.manager.find(ProjectDocumentType, { where: { companyId: actor.companyId! } });
    const usage = await this.documentTypeUsage(this.dataSource.manager, actor);
    return types.map((type) => this.documentTypeView(type, usage.get(type.id))).sort(byName);
  }

  async createDocumentType(actor: AuthUser, dto: CreateDocumentTypeDto): Promise<DocumentTypeView> {
    const saved = await this.dataSource.transaction(async (manager) => {
      await this.lock(manager, actor);
      await this.assertNameFree(manager, ProjectDocumentType, actor, dto.name, 'Such a document type already exists');
      return manager.save(manager.create(ProjectDocumentType, { companyId: actor.companyId!, name: dto.name }));
    });
    await this.record(actor, 'project_document_type.create', `Added document type "${saved.name}"`, saved.id, [
      { field: 'name', from: null, to: saved.name },
    ]);
    return this.documentTypeView(saved);
  }

  async updateDocumentType(actor: AuthUser, id: string, dto: UpdateDocumentTypeDto): Promise<DocumentTypeView> {
    let before = { name: '', status: ExpenseSettingStatus.ACTIVE };
    const saved = await this.dataSource.transaction(async (manager) => {
      await this.lock(manager, actor);
      const type = await this.findDocumentType(manager, actor, id);
      before = { name: type.name, status: type.status };
      if (dto.name !== undefined && nameKey(dto.name) !== nameKey(type.name)) {
        await this.assertNameFree(manager, ProjectDocumentType, actor, dto.name, 'Such a document type already exists');
      }
      if (dto.name !== undefined) type.name = dto.name;
      if (dto.status !== undefined) type.status = dto.status;
      return manager.save(type);
    });
    await this.recordEdits(actor, 'project_document_type', 'document type', before, saved, []);
    return this.documentTypeView(saved, (await this.documentTypeUsage(this.dataSource.manager, actor)).get(id));
  }

  async removeDocumentType(actor: AuthUser, id: string): Promise<void> {
    const type = await this.dataSource.transaction(async (manager) => {
      await this.lock(manager, actor);
      const found = await this.findDocumentType(manager, actor, id);
      if ((await this.documentTypeUsage(manager, actor)).get(id)) {
        throw new ConflictException(
          `The document type "${found.name}" is used, so it can't be deleted. Use the "Active" switch to turn it off`,
        );
      }
      await manager.delete(ProjectDocumentType, { companyId: actor.companyId!, id });
      return found;
    });
    await this.record(actor, 'project_document_type.delete', `Deleted document type "${type.name}"`, id, [
      { field: 'name', from: type.name, to: null },
    ]);
  }

  async categories(actor: AuthUser): Promise<ExpenseCategoryView[]> {
    const categories = await this.dataSource.manager.find(ProjectExpenseCategory, {
      where: { companyId: actor.companyId! },
      relations: { documents: { documentType: true } },
    });
    return categories.map((category) => this.categoryView(category)).sort(byName);
  }

  async createCategory(actor: AuthUser, dto: CreateExpenseCategoryDto): Promise<ExpenseCategoryView> {
    const { saved, documents } = await this.dataSource.transaction(async (manager) => {
      await this.lock(manager, actor);
      await this.assertNameFree(manager, ProjectExpenseCategory, actor, dto.name, 'Such a category already exists');
      const documents = await this.usableDocumentTypes(manager, actor, dto.documentTypeIds ?? [], []);
      const saved = await manager.save(
        manager.create(ProjectExpenseCategory, { companyId: actor.companyId!, name: dto.name }),
      );
      await this.saveLinks(manager, actor, saved.id, documents);
      return { saved, documents };
    });
    await this.record(actor, 'project_expense_category.create', `Added expense category "${saved.name}"`, saved.id, [
      { field: 'name', from: null, to: saved.name },
      ...documents.map((document) => ({ field: 'document', from: null, to: document.name })),
    ]);
    return this.categoryView(await this.findCategory(this.dataSource.manager, actor, saved.id));
  }

  async updateCategory(actor: AuthUser, id: string, dto: UpdateExpenseCategoryDto): Promise<ExpenseCategoryView> {
    let before = { name: '', status: ExpenseSettingStatus.ACTIVE };
    let documentChanges: AuditChange[] = [];
    await this.dataSource.transaction(async (manager) => {
      await this.lock(manager, actor);
      const category = await this.findCategory(manager, actor, id);
      before = { name: category.name, status: category.status };
      if (dto.name !== undefined && nameKey(dto.name) !== nameKey(category.name)) {
        await this.assertNameFree(manager, ProjectExpenseCategory, actor, dto.name, 'Such a category already exists');
      }
      if (dto.documentTypeIds !== undefined) {
        const current = (category.documents ?? []).map((link) => link.documentType!);
        const next = await this.usableDocumentTypes(
          manager,
          actor,
          dto.documentTypeIds,
          current.map((type) => type.id),
        );
        documentChanges = [
          ...current
            .filter((type) => !next.some((entry) => entry.id === type.id))
            .map((type) => ({ field: 'document', from: type.name, to: null })),
          ...next
            .filter((type) => !current.some((entry) => entry.id === type.id))
            .map((type) => ({ field: 'document', from: null, to: type.name })),
        ];
        await manager.delete(ProjectExpenseCategoryDocument, { companyId: actor.companyId!, categoryId: id });
        await this.saveLinks(manager, actor, id, next);
      }
      if (dto.name !== undefined) category.name = dto.name;
      if (dto.status !== undefined) category.status = dto.status;
      delete category.documents;
      await manager.save(category);
    });
    const saved = await this.findCategory(this.dataSource.manager, actor, id);
    await this.recordEdits(actor, 'project_expense_category', 'expense category', before, saved, documentChanges);
    return this.categoryView(saved);
  }

  async removeCategory(actor: AuthUser, id: string): Promise<void> {
    const category = await this.dataSource.transaction(async (manager) => {
      await this.lock(manager, actor);
      const found = await this.findCategory(manager, actor, id);
      await manager.delete(ProjectExpenseCategory, { companyId: actor.companyId!, id });
      return found;
    });
    await this.record(actor, 'project_expense_category.delete', `Deleted expense category "${category.name}"`, id, [
      { field: 'name', from: category.name, to: null },
    ]);
  }

  async history(actor: AuthUser, prefix: 'project_document_type' | 'project_expense_category'): Promise<ExpenseSetupHistoryEntry[]> {
    const entries = await this.audit.byPrefix(actor, prefix);
    return entries.map(({ id, createdAt, actorName, action, changes }) => ({
      id,
      createdAt,
      actorName,
      action,
      changes: changes ?? [],
    }));
  }

  private async usableDocumentTypes(
    manager: EntityManager,
    actor: AuthUser,
    ids: string[],
    current: string[],
  ): Promise<ProjectDocumentType[]> {
    const unique = [...new Set(ids)];
    if (!unique.length) {
      return [];
    }
    const types = await manager.find(ProjectDocumentType, { where: { companyId: actor.companyId!, id: In(unique) } });
    if (types.length !== unique.length) {
      throw new BadRequestException('Choose the required documents from the list');
    }
    const inactive = types.find((type) => type.status !== ExpenseSettingStatus.ACTIVE && !current.includes(type.id));
    if (inactive) {
      throw new BadRequestException(`The document type "${inactive.name}" is inactive`);
    }
    return types.sort(byName);
  }

  private async saveLinks(
    manager: EntityManager,
    actor: AuthUser,
    categoryId: string,
    documents: ProjectDocumentType[],
  ): Promise<void> {
    if (documents.length) {
      await manager.save(
        documents.map((document) =>
          manager.create(ProjectExpenseCategoryDocument, {
            companyId: actor.companyId!,
            categoryId,
            documentTypeId: document.id,
          }),
        ),
      );
    }
  }

  private async recordEdits(
    actor: AuthUser,
    prefix: string,
    noun: string,
    before: { name: string; status: ExpenseSettingStatus },
    saved: { id: string; name: string; status: ExpenseSettingStatus },
    documentChanges: AuditChange[],
  ): Promise<void> {
    const nameLine = { field: 'name', from: before.name, to: saved.name };
    if (before.name !== saved.name || documentChanges.length) {
      await this.record(
        actor,
        `${prefix}.update`,
        before.name !== saved.name ? `Renamed ${noun} "${before.name}" to "${saved.name}"` : `Changed ${noun} "${saved.name}"`,
        saved.id,
        [nameLine, ...documentChanges],
      );
    }
    if (before.status !== saved.status) {
      await this.record(actor, `${prefix}.status`, `Set ${noun} "${saved.name}" ${saved.status}`, saved.id, [
        { field: 'status', from: before.status, to: saved.status },
        { field: 'name', from: saved.name, to: saved.name },
      ]);
    }
  }

  private lock(manager: EntityManager, actor: AuthUser): Promise<unknown> {
    return manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`expense-setup:${actor.companyId}`]);
  }

  private async documentTypeUsage(manager: EntityManager, actor: AuthUser): Promise<Map<string, number>> {
    const rows: { id: string; count: string }[] = await manager.query(
      `SELECT document_type_id AS id, COUNT(*) AS count FROM project_expense_category_documents
       WHERE company_id = $1 GROUP BY document_type_id`,
      [actor.companyId],
    );
    return new Map(rows.map((row) => [row.id, Number(row.count)]));
  }

  private async assertNameFree(
    manager: EntityManager,
    entity: typeof ProjectDocumentType | typeof ProjectExpenseCategory,
    actor: AuthUser,
    name: string,
    message: string,
  ): Promise<void> {
    const rows: { name: string }[] = await manager.find(entity, {
      select: { name: true },
      where: { companyId: actor.companyId! },
    });
    if (rows.some((row) => nameKey(row.name) === nameKey(name))) {
      throw new ConflictException(message);
    }
  }

  private async findDocumentType(manager: EntityManager, actor: AuthUser, id: string): Promise<ProjectDocumentType> {
    const type = await manager.findOne(ProjectDocumentType, { where: { companyId: actor.companyId!, id } });
    if (!type) {
      throw new NotFoundException('Document type not found');
    }
    return type;
  }

  private async findCategory(manager: EntityManager, actor: AuthUser, id: string): Promise<ProjectExpenseCategory> {
    const category = await manager.findOne(ProjectExpenseCategory, {
      where: { companyId: actor.companyId!, id },
      relations: { documents: { documentType: true } },
    });
    if (!category) {
      throw new NotFoundException('Category not found');
    }
    return category;
  }

  private record(actor: AuthUser, action: string, summary: string, entityId: string, changes: AuditChange[]): Promise<void> {
    return this.audit.record(actor, action, summary, undefined, { entityId, source: 'form', changes });
  }

  private documentTypeView(type: ProjectDocumentType, categoryCount?: number): DocumentTypeView {
    return { id: type.id, name: type.name, status: type.status, categoryCount: categoryCount ?? 0, fileCount: 0 };
  }

  private categoryView(category: ProjectExpenseCategory): ExpenseCategoryView {
    return {
      id: category.id,
      name: category.name,
      status: category.status,
      documentTypes: (category.documents ?? [])
        .map((link) => link.documentType!)
        .map(({ id, name, status }) => ({ id, name, status }))
        .sort(byName),
      budgetCount: 0,
      expenseCount: 0,
    };
  }
}
