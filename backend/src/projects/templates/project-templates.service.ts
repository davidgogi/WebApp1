import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { AuditChange } from '../../audit/audit-log.entity.js';
import { AuditService } from '../../audit/audit.service.js';
import { AuthUser } from '../../auth/auth-user.js';
import { Language } from '../../common/i18n/translate.js';
import { nameKey } from '../../common/name-key.js';
import { Employee } from '../../hr/employees/employee.entity.js';
import { projectTeamPool } from '../team-pool.js';
import { ProjectTeam, ProjectTeamStatus } from '../teams/project-team.entity.js';
import { memberChanges, SetupHistoryEntry, SetupPerson, toSetupPerson } from '../teams/project-teams.service.js';
import { ProjectTypeStatus } from '../types/project-type.entity.js';
import { ProjectTypeOption, ProjectTypesService } from '../types/project-types.service.js';
import { SaveProjectTemplateDto, TemplateStatusDto } from './dto/project-template.dto.js';
import { ProjectTemplateMember } from './project-template-member.entity.js';
import { ProjectTemplateTeam } from './project-template-team.entity.js';
import { ProjectTemplate, ProjectTemplateStatus } from './project-template.entity.js';
import { normalizeStage, StageDate, stageProblem, templateNeeds, TemplateStage } from './stage-rules.js';

export interface TemplateTeamView {
  id: string;
  name: string;
  status: ProjectTeamStatus;
  members: SetupPerson[];
}

export interface ProjectTemplateView {
  id: string;
  name: string;
  typeId: string;
  type: string;
  typeStatus: ProjectTypeStatus;
  status: ProjectTemplateStatus;
  members: SetupPerson[];
  teams: TemplateTeamView[];
  stages: TemplateStage[];
  memberCount: number;
}

export interface TemplateOptions {
  types: ProjectTypeOption[];
  people: { id: string; name: string; position: string | null }[];
  teams: TemplateTeamView[];
  roles: string[];
}

export interface TemplateChoice {
  id: string;
  name: string;
  typeId: string;
  needs: { eventDate: boolean; endDate: boolean };
}

export interface TemplatePlan {
  name: string;
  stages: TemplateStage[];
  members: { employeeId: string; role: string | null }[];
}

const RELATIONS = {
  projectType: true,
  members: { employee: true },
  teams: { team: { members: { employee: true } } },
};

@Injectable()
export class ProjectTemplatesService {
  constructor(
    @InjectRepository(ProjectTemplate) private readonly templatesRepository: Repository<ProjectTemplate>,
    @InjectRepository(Employee) private readonly employeesRepository: Repository<Employee>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly types: ProjectTypesService,
    private readonly audit: AuditService,
  ) {}

  async list(actor: AuthUser): Promise<ProjectTemplateView[]> {
    const templates = await this.templatesRepository.find({ where: { companyId: actor.companyId! }, relations: RELATIONS });
    return templates.map((template) => this.toView(template)).sort((a, b) => a.name.localeCompare(b.name));
  }

  async get(actor: AuthUser, id: string): Promise<ProjectTemplateView> {
    return this.toView(await this.find(this.templatesRepository.manager, actor, id));
  }

  async options(actor: AuthUser, language: Language): Promise<TemplateOptions> {
    const people = await projectTeamPool(this.employeesRepository, actor.companyId!);
    const teams = await this.dataSource.getRepository(ProjectTeam).find({
      where: { companyId: actor.companyId!, status: ProjectTeamStatus.ACTIVE },
      relations: { members: { employee: true } },
    });
    const roles: { role: string }[] = await this.templatesRepository.query(
      `SELECT role FROM project_members WHERE company_id = $1 AND role IS NOT NULL
       UNION SELECT role FROM project_template_members WHERE company_id = $1 AND role IS NOT NULL
       UNION SELECT role FROM project_team_members WHERE company_id = $1 AND role IS NOT NULL ORDER BY role`,
      [actor.companyId],
    );
    return {
      types: await this.types.options(actor, language),
      people: people.map((employee) => {
        const person = toSetupPerson(employee, null);
        return { id: person.employeeId, name: person.name, position: person.position };
      }),
      teams: teams.map((team) => this.toTeam(team)).sort((a, b) => a.name.localeCompare(b.name)),
      roles: roles.map((row) => row.role),
    };
  }

  async choices(actor: AuthUser): Promise<TemplateChoice[]> {
    const templates = await this.templatesRepository.find({
      where: { companyId: actor.companyId!, status: ProjectTemplateStatus.ACTIVE },
      order: { name: 'ASC' },
    });
    return templates.map((template) => ({ id: template.id, name: template.name, typeId: template.typeId, needs: templateNeeds(template.stages) }));
  }

  async plan(actor: AuthUser, id: string, typeId: string): Promise<TemplatePlan> {
    const template = await this.templatesRepository.findOne({ where: { companyId: actor.companyId!, id }, relations: RELATIONS });
    if (!template || template.status !== ProjectTemplateStatus.ACTIVE) {
      throw new BadRequestException('Choose an active template');
    }
    if (template.typeId !== typeId) {
      throw new BadRequestException("The template doesn't belong to the chosen project type");
    }
    const members: TemplatePlan['members'] = [];
    const add = (employeeId: string, role: string | null) => {
      if (!members.some((member) => member.employeeId === employeeId)) members.push({ employeeId, role });
    };
    for (const member of [...(template.members ?? [])].sort((a, b) => a.position - b.position)) {
      add(member.employeeId, member.role);
    }
    for (const link of [...(template.teams ?? [])].sort((a, b) => a.position - b.position)) {
      if (link.team?.status !== ProjectTeamStatus.ACTIVE) continue;
      for (const member of [...(link.team.members ?? [])].sort((a, b) => a.position - b.position)) {
        add(member.employeeId, member.role);
      }
    }
    return { name: template.name, stages: template.stages ?? [], members };
  }

  async create(actor: AuthUser, dto: SaveProjectTemplateDto): Promise<ProjectTemplateView> {
    const stages = this.checkStages(dto);
    await this.types.usable(actor, dto.typeId);
    const id = await this.dataSource.transaction(async (manager) => {
      await this.lock(manager, actor);
      await this.assertNameFree(manager, actor, dto.name);
      await this.checkPeople(manager, actor, dto, [], []);
      const template = await manager.save(
        manager.create(ProjectTemplate, {
          companyId: actor.companyId!,
          name: dto.name,
          typeId: dto.typeId,
          status: dto.status ?? ProjectTemplateStatus.ACTIVE,
          stages,
        }),
      );
      await this.saveLinks(manager, actor, template.id, dto);
      return template.id;
    });
    const view = await this.get(actor, id);
    await this.audit.record(actor, 'project_template.create', `Created project template "${view.name}"`, undefined, {
      entityId: id,
      source: 'form',
    });
    return view;
  }

  async update(actor: AuthUser, id: string, dto: SaveProjectTemplateDto): Promise<ProjectTemplateView> {
    const stages = this.checkStages(dto);
    const before = await this.get(actor, id);
    await this.types.usable(actor, dto.typeId, before.typeId);
    await this.dataSource.transaction(async (manager) => {
      await this.lock(manager, actor);
      if (nameKey(dto.name) !== nameKey(before.name)) {
        await this.assertNameFree(manager, actor, dto.name);
      }
      await this.checkPeople(
        manager,
        actor,
        dto,
        before.members.map((member) => member.employeeId),
        before.teams.map((team) => team.id),
      );
      await manager.update(
        ProjectTemplate,
        { companyId: actor.companyId!, id },
        { name: dto.name, typeId: dto.typeId, status: dto.status ?? before.status, stages },
      );
      await manager.delete(ProjectTemplateMember, { companyId: actor.companyId!, templateId: id });
      await manager.delete(ProjectTemplateTeam, { companyId: actor.companyId!, templateId: id });
      await this.saveLinks(manager, actor, id, dto);
    });
    const after = await this.get(actor, id);
    const changes = this.diff(before, after);
    if (changes.length) {
      await this.audit.record(actor, 'project_template.update', `Updated project template "${after.name}"`, undefined, {
        entityId: id,
        source: 'form',
        changes,
      });
    }
    return after;
  }

  async setStatus(actor: AuthUser, id: string, dto: TemplateStatusDto): Promise<ProjectTemplateView> {
    const template = await this.find(this.templatesRepository.manager, actor, id);
    if (template.status !== dto.status) {
      await this.templatesRepository.update({ companyId: actor.companyId!, id }, { status: dto.status });
      await this.audit.record(actor, 'project_template.update', `Set project template "${template.name}" ${dto.status}`, undefined, {
        entityId: id,
        source: 'form',
        changes: [{ field: 'status', from: template.status, to: dto.status }],
      });
    }
    return this.get(actor, id);
  }

  async remove(actor: AuthUser, id: string): Promise<void> {
    const template = await this.find(this.templatesRepository.manager, actor, id);
    await this.templatesRepository.delete({ companyId: actor.companyId!, id });
    await this.audit.record(actor, 'project_template.delete', `Deleted project template "${template.name}"`, undefined, {
      entityId: id,
      source: 'form',
    });
  }

  async history(actor: AuthUser, id: string): Promise<SetupHistoryEntry[]> {
    await this.find(this.templatesRepository.manager, actor, id);
    return (await this.audit.history(actor, id, 'project_template')).map((entry) => ({
      id: entry.id,
      createdAt: entry.createdAt,
      actorName: entry.actorName,
      action: entry.action,
      changes: entry.changes ?? [],
    }));
  }

  private checkStages(dto: SaveProjectTemplateDto): TemplateStage[] {
    const stages = dto.stages.map((stage) =>
      normalizeStage({
        name: stage.name,
        start: { rule: stage.start.rule, days: stage.start.days ?? null, stage: stage.start.stage ?? null },
        end: { rule: stage.end.rule, days: stage.end.days ?? null, stage: stage.end.stage ?? null },
      }),
    );
    const problem = stageProblem(stages);
    if (problem) {
      throw new BadRequestException(problem);
    }
    return stages;
  }

  private async checkPeople(
    manager: EntityManager,
    actor: AuthUser,
    dto: SaveProjectTemplateDto,
    keptMembers: string[],
    keptTeams: string[],
  ): Promise<void> {
    const ids = dto.members.map((member) => member.employeeId);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('An employee is on the list twice');
    }
    const added = ids.filter((id) => !keptMembers.includes(id));
    if ((await projectTeamPool(this.employeesRepository, actor.companyId!, added)).length !== added.length) {
      throw new BadRequestException('Choose an active employee who works in Projects or in no module');
    }
    if (new Set(dto.teamIds).size !== dto.teamIds.length) {
      throw new BadRequestException('A team is on the list twice');
    }
    const newTeams = dto.teamIds.filter((id) => !keptTeams.includes(id));
    if (newTeams.length) {
      const teams = await manager.find(ProjectTeam, {
        where: { companyId: actor.companyId!, id: In(newTeams), status: ProjectTeamStatus.ACTIVE },
      });
      if (teams.length !== newTeams.length) {
        throw new BadRequestException('Choose an active team');
      }
    }
    if (dto.teamIds.length && ids.length) {
      const chosen = await manager.find(ProjectTeam, {
        where: { companyId: actor.companyId!, id: In(dto.teamIds) },
        relations: { members: { employee: true } },
      });
      for (const team of chosen) {
        const clash = (team.members ?? []).find((member) => ids.includes(member.employeeId));
        if (clash) {
          const name = clash.employee ? `${clash.employee.firstName} ${clash.employee.lastName}` : '';
          throw new BadRequestException(`${name} is already in the team ${team.name}`);
        }
      }
    }
  }

  private async saveLinks(manager: EntityManager, actor: AuthUser, templateId: string, dto: SaveProjectTemplateDto): Promise<void> {
    if (dto.members.length) {
      await manager.save(
        dto.members.map((member, index) =>
          manager.create(ProjectTemplateMember, {
            companyId: actor.companyId!,
            templateId,
            employeeId: member.employeeId,
            role: member.role ?? null,
            position: index + 1,
          }),
        ),
      );
    }
    if (dto.teamIds.length) {
      await manager.save(
        dto.teamIds.map((teamId, index) =>
          manager.create(ProjectTemplateTeam, { companyId: actor.companyId!, templateId, teamId, position: index + 1 }),
        ),
      );
    }
  }

  private diff(before: ProjectTemplateView, after: ProjectTemplateView): AuditChange[] {
    const changes: AuditChange[] = [];
    if (before.name !== after.name) changes.push({ field: 'name', from: before.name, to: after.name });
    if (before.type !== after.type) changes.push({ field: 'type', from: before.type, to: after.type });
    if (before.status !== after.status) changes.push({ field: 'status', from: before.status, to: after.status });
    changes.push(...memberChanges(before.members, after.members));
    for (const team of after.teams) {
      if (!before.teams.some((entry) => entry.id === team.id)) changes.push({ field: 'team', from: null, to: team.name });
    }
    for (const team of before.teams) {
      if (!after.teams.some((entry) => entry.id === team.id)) changes.push({ field: 'team', from: team.name, to: null });
    }
    const describe = (stages: TemplateStage[]) =>
      stages.map((stage) => {
        const date = (value: StageDate) => ({
          rule: value.rule,
          days: value.days,
          stage: value.stage === null ? null : (stages[value.stage]?.name ?? null),
        });
        return { name: stage.name, start: date(stage.start), end: date(stage.end) };
      });
    const old = describe(before.stages);
    const now = describe(after.stages);
    for (const stage of now) {
      const previous = old.find((entry) => entry.name === stage.name);
      if (!previous) {
        changes.push({ field: 'stage', from: null, to: JSON.stringify(stage) });
      } else {
        for (const side of ['start', 'end'] as const) {
          if (JSON.stringify(previous[side]) !== JSON.stringify(stage[side])) {
            changes.push({
              field: `stage.${side}`,
              from: JSON.stringify({ name: stage.name, ...previous[side] }),
              to: JSON.stringify({ name: stage.name, ...stage[side] }),
            });
          }
        }
      }
    }
    for (const stage of old) {
      if (!now.some((entry) => entry.name === stage.name)) changes.push({ field: 'stage', from: JSON.stringify(stage), to: null });
    }
    const kept = (list: { name: string }[], other: { name: string }[]) =>
      list.filter((stage) => other.some((entry) => entry.name === stage.name)).map((stage) => stage.name);
    const oldOrder = kept(old, now);
    const newOrder = kept(now, old);
    if (oldOrder.join('\u0000') !== newOrder.join('\u0000')) {
      changes.push({ field: 'stageOrder', from: oldOrder.join(', '), to: newOrder.join(', ') });
    }
    return changes;
  }

  private lock(manager: EntityManager, actor: AuthUser): Promise<unknown> {
    return manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`project-templates:${actor.companyId}`]);
  }

  private async assertNameFree(manager: EntityManager, actor: AuthUser, name: string): Promise<void> {
    const templates = await manager.find(ProjectTemplate, { where: { companyId: actor.companyId! } });
    if (templates.some((template) => nameKey(template.name) === nameKey(name))) {
      throw new ConflictException('Such a template already exists');
    }
  }

  private async find(manager: EntityManager, actor: AuthUser, id: string): Promise<ProjectTemplate> {
    const template = await manager.findOne(ProjectTemplate, { where: { companyId: actor.companyId!, id }, relations: RELATIONS });
    if (!template) {
      throw new NotFoundException('Project template not found');
    }
    return template;
  }

  private toTeam(team: ProjectTeam): TemplateTeamView {
    return {
      id: team.id,
      name: team.name,
      status: team.status,
      members: (team.members ?? [])
        .filter((member) => member.employee)
        .sort((a, b) => a.position - b.position)
        .map((member) => toSetupPerson(member.employee!, member.role)),
    };
  }

  private toView(template: ProjectTemplate): ProjectTemplateView {
    const members = (template.members ?? [])
      .filter((member) => member.employee)
      .sort((a, b) => a.position - b.position)
      .map((member) => toSetupPerson(member.employee!, member.role));
    const teams = (template.teams ?? [])
      .filter((link) => link.team)
      .sort((a, b) => a.position - b.position)
      .map((link) => this.toTeam(link.team!));
    const everyone = new Set([...members, ...teams.flatMap((team) => team.members)].map((person) => person.employeeId));
    return {
      id: template.id,
      name: template.name,
      typeId: template.typeId,
      type: template.projectType?.name ?? '',
      typeStatus: template.projectType?.status ?? ProjectTypeStatus.ACTIVE,
      status: template.status,
      members,
      teams,
      stages: template.stages ?? [],
      memberCount: everyone.size,
    };
  }
}
