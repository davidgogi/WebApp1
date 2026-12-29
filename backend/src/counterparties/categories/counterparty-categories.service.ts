import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AuditChange } from '../../audit/audit-log.entity.js';
import { AuditService } from '../../audit/audit.service.js';
import { AuthUser } from '../../auth/auth-user.js';
import { Language, translate } from '../../common/i18n/translate.js';
import { nameKey } from '../../common/name-key.js';
import { CounterpartyCategory, CounterpartyCategoryStatus } from './counterparty-category.entity.js';
import { CreateCounterpartyCategoryDto, UpdateCounterpartyCategoryDto } from './dto/counterparty-category.dto.js';

export interface CounterpartyCategoryView {
  id: string;
  name: string;
  status: CounterpartyCategoryStatus;
  counterpartyCount: number;
}

export interface CounterpartyCategoryHistoryEntry {
  id: string;
  createdAt: Date;
  actorName: string;
  kind: 'create' | 'rename' | 'activate' | 'deactivate' | 'delete';
  name: string;
  newName: string | null;
}

export const DEFAULT_COUNTERPARTY_CATEGORIES = [
  'Catering and food',
  'Venues and hotels',
  'Decoration and flowers',
  'Sound, light and stage',
  'Photo and video',
  'Artists and entertainment',
  'Printing and advertising',
  'Transport and logistics',
  'Equipment and furniture rental',
  'Goods and materials',
  'Finance and banking',
  'Public sector',
  'Other',
];

@Injectable()
export class CounterpartyCategoriesService {
  constructor(
    @InjectRepository(CounterpartyCategory)
    private readonly categoriesRepository: Repository<CounterpartyCategory>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  async list(actor: AuthUser, language: Language): Promise<CounterpartyCategoryView[]> {
    await this.ensureDefaults(actor, language);
    const categories = await this.categoriesRepository.find({ where: { companyId: actor.companyId! } });
    const usage = await this.usage(actor);
    return categories
      .map((category) => this.toView(category, usage.get(category.id)))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async create(
    actor: AuthUser,
    dto: CreateCounterpartyCategoryDto,
    language: Language,
  ): Promise<CounterpartyCategoryView> {
    await this.ensureDefaults(actor, language);
    const saved = await this.dataSource.transaction(async (manager) => {
      await this.lock(manager.query.bind(manager), actor);
      await this.assertNameFree(manager.getRepository(CounterpartyCategory), actor, dto.name);
      return manager.save(
        manager.create(CounterpartyCategory, {
          companyId: actor.companyId!,
          name: dto.name,
          status: CounterpartyCategoryStatus.ACTIVE,
        }),
      );
    });
    await this.record(actor, 'counterparty_category.create', `Added counterparty category "${saved.name}"`, saved.id, [
      { field: 'name', from: null, to: saved.name },
    ]);
    return this.toView(saved);
  }

  async update(actor: AuthUser, id: string, dto: UpdateCounterpartyCategoryDto): Promise<CounterpartyCategoryView> {
    let before = { name: '', status: CounterpartyCategoryStatus.ACTIVE };
    const saved = await this.dataSource.transaction(async (manager) => {
      await this.lock(manager.query.bind(manager), actor);
      const repository = manager.getRepository(CounterpartyCategory);
      const category = await this.find(repository, actor, id);
      before = { name: category.name, status: category.status };
      if (dto.name !== undefined && nameKey(dto.name) !== nameKey(category.name)) {
        await this.assertNameFree(repository, actor, dto.name);
      }
      if (dto.name !== undefined) category.name = dto.name;
      if (dto.status !== undefined) category.status = dto.status;
      return repository.save(category);
    });
    if (before.name !== saved.name) {
      await this.record(
        actor,
        'counterparty_category.update',
        `Renamed counterparty category "${before.name}" to "${saved.name}"`,
        id,
        [{ field: 'name', from: before.name, to: saved.name }],
      );
    }
    if (before.status !== saved.status) {
      await this.record(
        actor,
        'counterparty_category.status',
        `Set counterparty category "${saved.name}" ${saved.status}`,
        id,
        [
          { field: 'status', from: before.status, to: saved.status },
          { field: 'name', from: saved.name, to: saved.name },
        ],
      );
    }
    return this.toView(saved, (await this.usage(actor)).get(saved.id));
  }

  async remove(actor: AuthUser, id: string): Promise<void> {
    const category = await this.find(this.categoriesRepository, actor, id);
    if ((await this.usage(actor)).get(id)) {
      throw new ConflictException(
        `The category "${category.name}" is used, so it can't be deleted. Make it inactive instead`,
      );
    }
    await this.categoriesRepository.delete({ companyId: actor.companyId!, id });
    await this.record(actor, 'counterparty_category.delete', `Deleted counterparty category "${category.name}"`, id, [
      { field: 'name', from: category.name, to: null },
    ]);
  }

  async history(actor: AuthUser): Promise<CounterpartyCategoryHistoryEntry[]> {
    const entries = await this.audit.byPrefix(actor, 'counterparty_category');
    return entries.map((entry) => {
      const changes = entry.changes ?? [];
      const name = changes.find((change) => change.field === 'name');
      const status = changes.find((change) => change.field === 'status');
      const kind: CounterpartyCategoryHistoryEntry['kind'] =
        entry.action === 'counterparty_category.create'
          ? 'create'
          : entry.action === 'counterparty_category.delete'
            ? 'delete'
            : entry.action === 'counterparty_category.status'
              ? status?.to === CounterpartyCategoryStatus.ACTIVE
                ? 'activate'
                : 'deactivate'
              : 'rename';
      return {
        id: entry.id,
        createdAt: entry.createdAt,
        actorName: entry.actorName,
        kind,
        name: (kind === 'create' ? name?.to : name?.from) ?? '',
        newName: kind === 'rename' ? (name?.to ?? null) : null,
      };
    });
  }

  async usable(actor: AuthUser, id: string, current?: string | null): Promise<CounterpartyCategory> {
    const category = await this.categoriesRepository.findOne({ where: { companyId: actor.companyId!, id } });
    if (!category) {
      throw new BadRequestException('Choose the category');
    }
    if (category.status !== CounterpartyCategoryStatus.ACTIVE && category.id !== current) {
      throw new BadRequestException(`The category "${category.name}" is inactive`);
    }
    return category;
  }

  async all(actor: AuthUser): Promise<CounterpartyCategory[]> {
    return this.categoriesRepository.find({ where: { companyId: actor.companyId! }, order: { name: 'ASC' } });
  }

  async ensureDefaults(actor: AuthUser, language: Language): Promise<void> {
    if (await this.categoriesRepository.exists({ where: { companyId: actor.companyId! } })) {
      return;
    }
    await this.dataSource.transaction(async (manager) => {
      await this.lock(manager.query.bind(manager), actor);
      if (await manager.exists(CounterpartyCategory, { where: { companyId: actor.companyId! } })) {
        return;
      }
      await manager.save(
        DEFAULT_COUNTERPARTY_CATEGORIES.map((name) =>
          manager.create(CounterpartyCategory, { companyId: actor.companyId!, name: translate(name, language) }),
        ),
      );
    });
  }

  private lock(query: (sql: string, parameters: unknown[]) => Promise<unknown>, actor: AuthUser): Promise<unknown> {
    return query('SELECT pg_advisory_xact_lock(hashtext($1))', [`counterparty-categories:${actor.companyId}`]);
  }

  private async usage(actor: AuthUser): Promise<Map<string, number>> {
    const rows: { id: string; count: string }[] = await this.categoriesRepository.query(
      `SELECT category_id AS id, COUNT(*) AS count FROM counterparties
       WHERE company_id = $1 AND category_id IS NOT NULL GROUP BY category_id`,
      [actor.companyId],
    );
    return new Map(rows.map((row) => [row.id, Number(row.count)]));
  }

  private async assertNameFree(
    repository: Repository<CounterpartyCategory>,
    actor: AuthUser,
    name: string,
  ): Promise<void> {
    const categories = await repository.find({ where: { companyId: actor.companyId! } });
    if (categories.some((category) => nameKey(category.name) === nameKey(name))) {
      throw new ConflictException('Such a category already exists');
    }
  }

  private async find(
    repository: Repository<CounterpartyCategory>,
    actor: AuthUser,
    id: string,
  ): Promise<CounterpartyCategory> {
    const category = await repository.findOne({ where: { companyId: actor.companyId!, id } });
    if (!category) {
      throw new NotFoundException('Category not found');
    }
    return category;
  }

  private record(actor: AuthUser, action: string, summary: string, entityId: string, changes: AuditChange[]): Promise<void> {
    return this.audit.record(actor, action, summary, undefined, { entityId, source: 'form', changes });
  }

  private toView(category: CounterpartyCategory, count?: number): CounterpartyCategoryView {
    return { id: category.id, name: category.name, status: category.status, counterpartyCount: count ?? 0 };
  }
}
