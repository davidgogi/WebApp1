import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AuditChange } from '../../audit/audit-log.entity.js';
import { AuditService } from '../../audit/audit.service.js';
import { AuthUser } from '../../auth/auth-user.js';
import { Language, translate } from '../../common/i18n/translate.js';
import { nameKey } from '../../common/name-key.js';
import { CreateProjectTypeDto, UpdateProjectTypeDto } from './dto/project-type.dto.js';
import { ProjectType, ProjectTypeStatus } from './project-type.entity.js';

export interface ProjectTypeOption {
  id: string;
  name: string;
  status: ProjectTypeStatus;
}

export interface ProjectTypeView extends ProjectTypeOption {
  projectCount: number;
  requestCount: number;
  templateCount: number;
}

export interface ProjectTypeHistoryEntry {
  id: string;
  createdAt: Date;
  actorName: string;
  kind: 'create' | 'rename' | 'activate' | 'deactivate' | 'delete';
  name: string;
  newName: string | null;
}

interface Usage {
  projects: number;
  requests: number;
  templates: number;
}

export const DEFAULT_PROJECT_TYPES = [
  'Corporate',
  'Conference',
  'Wedding',
  'Festival',
  'Concert',
  'Exhibition',
  'Birthday',
  'Training',
  'Team building',
];

@Injectable()
export class ProjectTypesService {
  constructor(
    @InjectRepository(ProjectType) private readonly typesRepository: Repository<ProjectType>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  async list(actor: AuthUser, language: Language): Promise<ProjectTypeView[]> {
    await this.ensureDefaults(actor, language);
    const types = await this.typesRepository.find({ where: { companyId: actor.companyId! } });
    const usage = await this.usage(actor);
    return types
      .map((type) => this.toView(type, usage.get(type.id)))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async options(actor: AuthUser, language: Language): Promise<ProjectTypeOption[]> {
    await this.ensureDefaults(actor, language);
    const types = await this.typesRepository.find({
      where: { companyId: actor.companyId!, status: ProjectTypeStatus.ACTIVE },
    });
    return types.map((type) => this.toOption(type)).sort((a, b) => a.name.localeCompare(b.name));
  }

  async create(actor: AuthUser, dto: CreateProjectTypeDto, language: Language): Promise<ProjectTypeView> {
    await this.ensureDefaults(actor, language);
    const saved = await this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`project-types:${actor.companyId}`]);
      await this.assertNameFree(manager.getRepository(ProjectType), actor, dto.name);
      return manager.save(
        manager.create(ProjectType, { companyId: actor.companyId!, name: dto.name, status: ProjectTypeStatus.ACTIVE }),
      );
    });
    await this.record(actor, 'project_type.create', `Added project type "${saved.name}"`, saved.id, [
      { field: 'name', from: null, to: saved.name },
    ]);
    return this.toView(saved);
  }

  async update(actor: AuthUser, id: string, dto: UpdateProjectTypeDto): Promise<ProjectTypeView> {
    let before = { name: '', status: ProjectTypeStatus.ACTIVE };
    const saved = await this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`project-types:${actor.companyId}`]);
      const repository = manager.getRepository(ProjectType);
      const type = await this.find(repository, actor, id);
      before = { name: type.name, status: type.status };
      if (dto.name !== undefined && nameKey(dto.name) !== nameKey(type.name)) {
        await this.assertNameFree(repository, actor, dto.name);
      }
      if (dto.name !== undefined) type.name = dto.name;
      if (dto.status !== undefined) type.status = dto.status;
      return repository.save(type);
    });
    if (before.name !== saved.name) {
      await this.record(actor, 'project_type.update', `Renamed project type "${before.name}" to "${saved.name}"`, id, [
        { field: 'name', from: before.name, to: saved.name },
      ]);
    }
    if (before.status !== saved.status) {
      await this.record(actor, 'project_type.status', `Set project type "${saved.name}" ${saved.status}`, id, [
        { field: 'status', from: before.status, to: saved.status },
        { field: 'name', from: saved.name, to: saved.name },
      ]);
    }
    return this.toView(saved, (await this.usage(actor)).get(saved.id));
  }

  async remove(actor: AuthUser, id: string): Promise<void> {
    const type = await this.find(this.typesRepository, actor, id);
    const used = (await this.usage(actor)).get(id);
    if (used && (used.projects || used.requests || used.templates)) {
      throw new ConflictException(`The type "${type.name}" is used, so it can't be deleted. Make it inactive instead`);
    }
    await this.typesRepository.delete({ companyId: actor.companyId!, id });
    await this.record(actor, 'project_type.delete', `Deleted project type "${type.name}"`, id, [
      { field: 'name', from: type.name, to: null },
    ]);
  }

  async history(actor: AuthUser): Promise<ProjectTypeHistoryEntry[]> {
    const entries = await this.audit.byPrefix(actor, 'project_type');
    return entries.map((entry) => {
      const changes = entry.changes ?? [];
      const name = changes.find((change) => change.field === 'name');
      const status = changes.find((change) => change.field === 'status');
      const kind: ProjectTypeHistoryEntry['kind'] =
        entry.action === 'project_type.create'
          ? 'create'
          : entry.action === 'project_type.delete'
            ? 'delete'
            : entry.action === 'project_type.status'
              ? status?.to === ProjectTypeStatus.ACTIVE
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

  async usable(actor: AuthUser, id: string, current?: string | null): Promise<ProjectType> {
    const type = await this.typesRepository.findOne({ where: { companyId: actor.companyId!, id } });
    if (!type) {
      throw new BadRequestException('Choose the project type');
    }
    if (type.status !== ProjectTypeStatus.ACTIVE && type.id !== current) {
      throw new BadRequestException(`The project type "${type.name}" is inactive`);
    }
    return type;
  }

  private async ensureDefaults(actor: AuthUser, language: Language): Promise<void> {
    if (await this.typesRepository.exists({ where: { companyId: actor.companyId! } })) {
      return;
    }
    await this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`project-types:${actor.companyId}`]);
      if (await manager.exists(ProjectType, { where: { companyId: actor.companyId! } })) {
        return;
      }
      await manager.save(
        DEFAULT_PROJECT_TYPES.map((name) =>
          manager.create(ProjectType, { companyId: actor.companyId!, name: translate(name, language) }),
        ),
      );
    });
  }

  private async usage(actor: AuthUser): Promise<Map<string, Usage>> {
    const rows: { id: string; projects: string; requests: string; templates: string }[] = await this.typesRepository.query(
      `SELECT type_id AS id, SUM(projects) AS projects, SUM(requests) AS requests, SUM(templates) AS templates FROM (
         SELECT type_id, COUNT(*) AS projects, 0 AS requests, 0 AS templates FROM projects WHERE company_id = $1 GROUP BY type_id
         UNION ALL
         SELECT type_id, 0, COUNT(*), 0 FROM project_requests WHERE company_id = $1 AND type_id IS NOT NULL GROUP BY type_id
         UNION ALL
         SELECT type_id, 0, 0, COUNT(*) FROM project_templates WHERE company_id = $1 GROUP BY type_id
       ) used GROUP BY type_id`,
      [actor.companyId],
    );
    return new Map(
      rows.map((row) => [row.id, { projects: Number(row.projects), requests: Number(row.requests), templates: Number(row.templates) }]),
    );
  }

  private async assertNameFree(repository: Repository<ProjectType>, actor: AuthUser, name: string): Promise<void> {
    const types = await repository.find({ where: { companyId: actor.companyId! } });
    if (types.some((type) => nameKey(type.name) === nameKey(name))) {
      throw new ConflictException('Such a type already exists');
    }
  }

  private async find(repository: Repository<ProjectType>, actor: AuthUser, id: string): Promise<ProjectType> {
    const type = await repository.findOne({ where: { companyId: actor.companyId!, id } });
    if (!type) {
      throw new NotFoundException('Project type not found');
    }
    return type;
  }

  private record(actor: AuthUser, action: string, summary: string, entityId: string, changes: AuditChange[]): Promise<void> {
    return this.audit.record(actor, action, summary, undefined, { entityId, source: 'form', changes });
  }

  private toOption(type: ProjectType): ProjectTypeOption {
    return { id: type.id, name: type.name, status: type.status };
  }

  private toView(type: ProjectType, used?: Usage): ProjectTypeView {
    return {
      ...this.toOption(type),
      projectCount: used?.projects ?? 0,
      requestCount: used?.requests ?? 0,
      templateCount: used?.templates ?? 0,
    };
  }
}
