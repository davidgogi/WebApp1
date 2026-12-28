import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { AuditChange } from '../../audit/audit-log.entity.js';
import { AuditSource, AuditService } from '../../audit/audit.service.js';
import { AuthUser } from '../../auth/auth-user.js';
import { isAtLeast, UserRole } from '../../auth/user-role.enum.js';
import { AppModuleName } from '../../companies/app-module.enum.js';
import { EmployeeRole } from '../../hr/employees/employee-role.enum.js';
import { EmployeeStatus } from '../../hr/employees/employee-status.enum.js';
import { Employee } from '../../hr/employees/employee.entity.js';
import { CounterpartiesService } from '../../counterparties/counterparties.service.js';
import { CounterpartyStatus } from '../../counterparties/counterparty-status.enum.js';
import { Counterparty } from '../../counterparties/counterparty.entity.js';
import { CreateCounterpartyDto } from '../../counterparties/dto/counterparty.dto.js';
import { OrganizationType } from '../../counterparties/organization-type.enum.js';
import { AddMemberDto, CreateProjectDto, ProjectStageDto, UpdateProjectDto } from './dto/project.dto.js';
import { ProjectStage } from './project-stage.entity.js';
import { ProjectTemplatesService, TemplateChoice, TemplatePlan } from '../templates/project-templates.service.js';
import { resolveStages, StageNote, templateStageRules } from '../templates/stage-rules.js';
import { randomUUID } from 'node:crypto';
import { unassignFormerTeam } from '../tasks/former-team.js';
import { projectTeamPool } from '../team-pool.js';
import { ProjectAssistant } from './project-assistant.entity.js';
import { ProjectMember } from './project-member.entity.js';
import { ProjectPriority } from './project-priority.enum.js';
import { ProjectStatus } from './project-status.enum.js';
import { RequestStatus } from '../requests/request-status.enum.js';
import { Project } from './project.entity.js';
import { ProjectTypeOption, ProjectTypesService } from '../types/project-types.service.js';
import { Language } from '../../common/i18n/translate.js';

export interface ProjectClient {
  id: string;
  name: string;
  identificationCode: string;
  organizationType: OrganizationType;
  status: CounterpartyStatus;
}

export interface ProjectPerson {
  id: string;
  name: string;
  position?: string | null;
}

export interface ProjectMemberView {
  id: string;
  employeeId: string;
  name: string;
  role: string | null;
}

export interface ProjectStageView {
  id: string;
  name: string;
  startDate: string | null;
  endDate: string | null;
  ruled: boolean;
  startNote: StageNote | null;
  endNote: StageNote | null;
}

export interface ProjectTaskStageView {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  afterStageId: string | null;
  afterDays: number | null;
  durationDays: number | null;
  version: number;
}

export interface ProjectHistoryEntry {
  id: string;
  createdAt: Date;
  actorName: string;
  source: AuditSource | null;
  action: string;
  summary: string;
  changes: AuditChange[];
}

export interface ProjectView {
  id: string;
  code: string;
  name: string;
  typeId: string;
  type: string;
  request: { id: string; code: string } | null;
  isInternal: boolean;
  client: ProjectClient | null;
  initiator: ProjectPerson | null;
  manager: ProjectPerson;
  assistants: ProjectPerson[];
  members: ProjectMemberView[];
  stages: ProjectStageView[];
  taskStages: ProjectTaskStageView[];
  status: ProjectStatus;
  priority: ProjectPriority;
  startDate: string;
  endDate: string | null;
  eventDate: string | null;
  guests: number | null;
  estimatedBudget?: number | null;
  location: string | null;
  description: string | null;
  cancelReason: string | null;
  statusChangedAt: Date;
  createdAt: Date;
  createdByName: string;
  version: number;
  /** The manager, the assistant managers and admins. Team members only read. */
  canEdit: boolean;
}

export interface ProjectOptions {
  clients: ProjectClient[];
  managers: ProjectPerson[];
  employees: ProjectPerson[];
  team: ProjectPerson[];
  types: ProjectTypeOption[];
  templates: TemplateChoice[];
  memberRoles: string[];
  nextCode: string;
  self: string | null;
}

const STATUS_NAMES: Record<ProjectStatus, string> = {
  [ProjectStatus.PLANNED]: 'Planned',
  [ProjectStatus.IN_PROGRESS]: 'In progress',
  [ProjectStatus.COMPLETED]: 'Completed',
  [ProjectStatus.CANCELLED]: 'Cancelled',
};

const PRIORITY_NAMES: Record<ProjectPriority, string> = {
  [ProjectPriority.LOW]: 'Low',
  [ProjectPriority.MEDIUM]: 'Medium',
  [ProjectPriority.HIGH]: 'High',
};

const RELATIONS = {
  request: true,
  projectType: true,
  stages: true,
  taskStages: true,
  client: true,
  initiator: true,
  manager: true,
  assistants: { employee: true },
  members: { employee: true },
};

@Injectable()
export class ProjectsService {
  constructor(
    @InjectRepository(Project)
    private readonly projectsRepository: Repository<Project>,
    @InjectRepository(Counterparty)
    private readonly counterpartiesRepository: Repository<Counterparty>,
    @InjectRepository(Employee)
    private readonly employeesRepository: Repository<Employee>,
    private readonly counterparties: CounterpartiesService,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
    private readonly types: ProjectTypesService,
    private readonly templates: ProjectTemplatesService,
  ) {}

  async list(actor: AuthUser, clientId?: string): Promise<ProjectView[]> {
    const ids = await this.visibleIds(actor);
    const projects = await this.projectsRepository.find({
      where: {
        companyId: actor.companyId!,
        ...(ids ? { id: In(ids) } : {}),
        ...(clientId ? { clientId } : {}),
      },
      relations: RELATIONS,
      order: { startDate: 'ASC', code: 'ASC' },
    });
    return projects.map((project) => this.toView(project, this.canEdit(actor, project)));
  }

  async get(actor: AuthUser, id: string): Promise<ProjectView> {
    const project = await this.findEntity(actor, id);
    return this.toView(project, this.canEdit(actor, project));
  }

  async options(actor: AuthUser, language: Language): Promise<ProjectOptions> {
    const clients = await this.counterpartiesRepository.find({
      where: { companyId: actor.companyId!, isClient: true, status: CounterpartyStatus.ACTIVE },
      order: { name: 'ASC' },
    });
    const employees = (
      await this.employeesRepository.find({
        where: { companyId: actor.companyId! },
        order: { firstName: 'ASC', lastName: 'ASC' },
      })
    ).filter((employee) => employee.status === EmployeeStatus.ACTIVE);
    return {
      clients: clients.map((client) => this.toClient(client)),
      managers: (await this.eligibleManagers(actor)).map((employee) => this.toPerson(employee)),
      employees: employees.map((employee) => this.toPerson(employee, true)),
      team: (await this.teamPool(actor)).map((employee) => this.toPerson(employee, true)),
      types: await this.types.options(actor, language),
      templates: await this.templates.choices(actor),
      memberRoles: (
        await this.projectsRepository.query(
          'SELECT DISTINCT role FROM project_members WHERE company_id = $1 ORDER BY role',
          [actor.companyId],
        )
      ).map((row: { role: string }) => row.role),
      nextCode: await this.nextCode(this.projectsRepository.manager, actor),
      self: actor.employeeId ?? null,
    };
  }

  createClient(actor: AuthUser, dto: CreateCounterpartyDto): Promise<Counterparty> {
    return this.counterparties.create(actor, {
      ...dto,
      isClient: true,
      isSupplier: false,
      status: CounterpartyStatus.ACTIVE,
      source: 'form',
    });
  }

  async create(actor: AuthUser, dto: CreateProjectDto): Promise<ProjectView> {
    const managerId = await this.resolveManager(actor, dto.managerId);
    const project = this.projectsRepository.create({
      companyId: actor.companyId!,
      name: dto.name,
      typeId: (await this.types.usable(actor, dto.typeId)).id,
      isInternal: dto.isInternal ?? false,
      clientId: dto.clientId ?? null,
      initiatorId: dto.initiatorId ?? null,
      managerId,
      status: dto.status ?? ProjectStatus.PLANNED,
      priority: dto.priority ?? ProjectPriority.MEDIUM,
      startDate: dto.startDate,
      endDate: dto.endDate ?? null,
      eventDate: dto.eventDate ?? null,
      guests: dto.guests ?? null,
      estimatedBudget: dto.estimatedBudget ?? null,
      location: dto.location ?? null,
      description: dto.description ?? null,
      cancelReason: dto.cancelReason ?? null,
      createdByName: actor.displayName,
    });
    await this.checkParty(actor, project, true, true);
    this.checkDates(project);
    this.applyCancelRule(project, true);
    const assistantIds = await this.checkAssistants(actor, dto.assistantIds ?? [], managerId);
    const plan = dto.templateId ? await this.templates.plan(actor, dto.templateId, project.typeId) : null;
    let request: { id: string; code: string; status: RequestStatus } | null = null;
    const id = await this.dataSource.transaction(async (manager) => {
      if (dto.requestId) {
        request = await this.lockRequest(manager, actor, dto.requestId);
        project.requestId = request.id;
      }
      project.code = dto.code ? await this.assertCodeFree(manager, actor, dto.code) : await this.nextCode(manager, actor);
      const saved = await manager.save(project);
      await this.saveAssistants(manager, actor, saved.id, assistantIds);
      if (plan) {
        await this.applyTemplate(manager, actor, saved, plan, [managerId, ...assistantIds]);
      }
      if (request) {
        await manager.query(
          `UPDATE project_requests SET status = 'approved', status_changed_at = now(), decided_by_name = $3,
             decided_at = now(), version = version + 1, updated_at = now()
           WHERE company_id = $1 AND id = $2`,
          [actor.companyId, request.id, actor.displayName],
        );
      }
      return saved.id;
    });
    const view = await this.get(actor, id);
    await this.audit.record(actor, 'project.create', `Created project ${view.code} ${view.name}${plan ? ` from template "${plan.name}"` : ''}`, undefined, {
      entityId: id,
      source: 'form',
    });
    const approved = request as { id: string; code: string; status: RequestStatus } | null;
    if (approved) {
      await this.audit.record(
        actor,
        'request.status',
        `Approved request ${approved.code}: project ${view.code} was made from it`,
        undefined,
        {
          entityId: approved.id,
          source: 'form',
          changes: [
            { field: 'status', from: 'Under review', to: 'Approved' },
            { field: 'project', from: null, to: view.code },
          ],
        },
      );
    }
    return view;
  }

  async update(actor: AuthUser, id: string, dto: UpdateProjectDto): Promise<ProjectView> {
    const project = await this.findEditable(actor, id);
    const before = this.snapshot(this.toView(project, true));
    const statusBefore = project.status;
    const datesBefore = [project.startDate, project.endDate, project.eventDate].join('|');
    const movedStages: AuditChange[] = [];
    const clientBefore = project.clientId;
    const initiatorBefore = project.initiatorId;
    const managerChanged = dto.managerId !== undefined && dto.managerId !== project.managerId;
    if (managerChanged) {
      if (!this.isAdmin(actor)) {
        throw new ForbiddenException('Only an admin can give a project to another manager');
      }
      project.managerId = await this.resolveManager(actor, dto.managerId);
    }
    const keys = [
      'name',
      'isInternal',
      'clientId',
      'initiatorId',
      'status',
      'priority',
      'startDate',
      'endDate',
      'eventDate',
      'guests',
      'estimatedBudget',
      'location',
      'description',
      'cancelReason',
    ] as const;
    for (const key of keys) {
      if (dto[key] !== undefined) {
        Object.assign(project, { [key]: dto[key] });
      }
    }
    if (dto.isInternal === true && dto.clientId === undefined) {
      project.clientId = null;
    }
    if (dto.isInternal === false && dto.initiatorId === undefined) {
      project.initiatorId = null;
    }
    if (dto.typeId !== undefined && dto.typeId !== project.typeId) {
      project.projectType = await this.types.usable(actor, dto.typeId);
      project.typeId = project.projectType.id;
    }
    await this.checkParty(actor, project, project.clientId !== clientBefore, project.initiatorId !== initiatorBefore);
    const datesChanged = [project.startDate, project.endDate, project.eventDate].join('|') !== datesBefore;
    this.checkDates(project);
    this.applyCancelRule(project, project.status !== statusBefore || dto.cancelReason !== undefined);
    const assistantIds =
      dto.assistantIds !== undefined
        ? await this.checkAssistants(actor, dto.assistantIds, project.managerId, project.assistants)
        : undefined;
    if (project.status !== statusBefore) {
      project.statusChangedAt = new Date();
    }
    // Nobody is on a team twice: a member who becomes manager or assistant leaves the team list.
    const staff = new Set([
      project.managerId,
      ...(assistantIds ?? (project.assistants ?? []).map((assistant) => assistant.employeeId)),
    ]);
    const promoted = (project.members ?? []).filter((member) => staff.has(member.employeeId));
    await this.dataSource.transaction(async (manager) => {
      const [locked] = await manager.query(
        'SELECT version FROM projects WHERE company_id = $1 AND id = $2 FOR UPDATE',
        [actor.companyId, id],
      );
      if (!locked || (dto.version !== undefined && dto.version !== locked.version)) {
        throw new ConflictException({
          statusCode: 409,
          code: 'PROJECT_CHANGED',
          message: 'The project was changed by another user. Refresh the page and try again',
        });
      }
      project.version = locked.version + 1;
      if (dto.code !== undefined && dto.code !== null && dto.code !== project.code) {
        project.code = await this.assertCodeFree(manager, actor, dto.code, project.id);
      }
      const { client, initiator, manager: projectManager, assistants, request, members, projectType, stages, ...columns } = project;
      void request;
      void stages;
      void projectType;
      void members;
      void client;
      void initiator;
      void projectManager;
      void assistants;
      await manager.save(Project, columns);
      if (datesChanged && dto.moveStages) {
        const stages = this.orderedStages(project);
        const resolved = resolveStages(stages, { startDate: project.startDate, endDate: project.endDate, eventDate: project.eventDate });
        for (const [index, stage] of stages.entries()) {
          const next = resolved[index];
          if (next.startDate === stage.startDate && next.endDate === stage.endDate) continue;
          await manager.update(ProjectStage, { companyId: actor.companyId!, id: stage.id }, { startDate: next.startDate, endDate: next.endDate });
          movedStages.push({ field: 'stage', from: this.stageText(stage), to: this.stageText({ name: stage.name, ...next }) });
        }
      }
      if (assistantIds) {
        await manager.delete(ProjectAssistant, { companyId: actor.companyId!, projectId: id });
        await this.saveAssistants(manager, actor, id, assistantIds);
      } else if (managerChanged) {
        // The new manager may have been an assistant: nobody is both.
        await manager.delete(ProjectAssistant, {
          companyId: actor.companyId!,
          projectId: id,
          employeeId: project.managerId,
        });
      }
      if (promoted.length) {
        await manager.delete(ProjectMember, { companyId: actor.companyId!, id: In(promoted.map((member) => member.id)) });
      }
      if (assistantIds || managerChanged) {
        await unassignFormerTeam(manager, actor.companyId!, id);
      }
    });
    const view = await this.get(actor, id);
    const changes: AuditChange[] = [
      ...this.diff(before, this.snapshot(view)),
      ...promoted.map((member) => ({
        field: 'team',
        from: `${this.toPerson(member.employee!).name} (${member.role})`,
        to: null,
      })),
      ...movedStages,
    ];
    if (changes.length) {
      const onlyStatus = changes.length === 1 && changes[0].field === 'status';
      await this.audit.record(
        actor,
        onlyStatus ? 'project.status' : 'project.update',
        onlyStatus
          ? `Moved project ${view.code} from ${STATUS_NAMES[statusBefore]} to ${STATUS_NAMES[view.status]}`
          : `Updated project ${view.code} ${view.name}`,
        undefined,
        { entityId: id, source: 'form', changes },
      );
    }
    return view;
  }

  async remove(actor: AuthUser, id: string): Promise<void> {
    const project = await this.findEntity(actor, id);
    // Its request is Approved for good, so it would be left without a project.
    if (project.requestId) {
      throw new ConflictException('This project came from a request. Cancel it instead');
    }
    await this.projectsRepository.delete({ companyId: actor.companyId!, id });
    await this.audit.record(actor, 'project.delete', `Deleted project ${project.code} ${project.name}`, undefined, {
      entityId: id,
      source: 'form',
    });
  }

  async history(actor: AuthUser, id: string): Promise<ProjectHistoryEntry[]> {
    const project = await this.findEntity(actor, id);
    const entries = await this.audit.history(actor, id, 'project');
    const hidden = this.canEdit(actor, project) ? [] : ['estimatedBudget'];
    return entries
      .map((entry) => ({
        entry,
        changes: (entry.changes ?? []).filter((change) => !hidden.includes(change.field)),
      }))
      .filter(({ entry, changes }) => changes.length || !(entry.changes ?? []).length)
      .map(({ entry, changes }) => ({
      id: entry.id,
      createdAt: entry.createdAt,
      actorName: entry.actorName,
      source: entry.source as AuditSource | null,
      action: entry.action,
        summary: entry.summary,
        changes,
      }));
  }

  async addMember(actor: AuthUser, id: string, dto: AddMemberDto): Promise<ProjectView> {
    const project = await this.findEditable(actor, id);
    const employee = (await this.teamPool(actor, dto.employeeId))[0];
    if (!employee) {
      throw new BadRequestException('Choose an active employee who works in Projects or in no module');
    }
    const name = this.toPerson(employee).name;
    const onTeam =
      project.managerId === employee.id ||
      (project.assistants ?? []).some((assistant) => assistant.employeeId === employee.id) ||
      (project.members ?? []).some((member) => member.employeeId === employee.id);
    if (onTeam) {
      throw new ConflictException(`${name} is already on the team`);
    }
    await this.dataSource.getRepository(ProjectMember).save({
      companyId: actor.companyId!,
      projectId: project.id,
      employeeId: employee.id,
      role: dto.role,
    });
    await this.audit.record(
      actor,
      'project.member_add',
      `Added ${name} to project ${project.code} as ${dto.role}`,
      undefined,
      { entityId: project.id, source: 'form', changes: [{ field: 'team', from: null, to: `${name} (${dto.role})` }] },
    );
    return this.get(actor, id);
  }

  async removeMember(actor: AuthUser, id: string, memberId: string): Promise<ProjectView> {
    const project = await this.findEditable(actor, id);
    const member = (project.members ?? []).find((entry) => entry.id === memberId);
    if (!member) {
      throw new NotFoundException(`Team member ${memberId} not found`);
    }
    await this.dataSource.transaction(async (manager) => {
      await manager.delete(ProjectMember, { companyId: actor.companyId!, id: member.id });
      await unassignFormerTeam(manager, actor.companyId!, project.id);
    });
    const name = member.employee ? this.toPerson(member.employee).name : '';
    await this.audit.record(
      actor,
      'project.member_remove',
      `Removed ${name} from project ${project.code}`,
      undefined,
      { entityId: project.id, source: 'form', changes: [{ field: 'team', from: member.role ? `${name} (${member.role})` : name, to: null }] },
    );
    return this.get(actor, id);
  }

  async addStage(actor: AuthUser, id: string, dto: ProjectStageDto): Promise<ProjectView> {
    const project = await this.findEditable(actor, id);
    this.checkStageDates(dto);
    const last = Math.max(0, ...(project.stages ?? []).map((stage) => stage.position));
    await this.dataSource.getRepository(ProjectStage).save({
      companyId: actor.companyId!,
      projectId: project.id,
      name: dto.name,
      startDate: dto.startDate ?? null,
      endDate: dto.endDate ?? null,
      position: last + 1,
    });
    await this.recordStage(actor, project, 'project.stage_add', `Added stage ${dto.name} to project ${project.code}`, null, this.stageText(dto));
    return this.get(actor, id);
  }

  async updateStage(actor: AuthUser, id: string, stageId: string, dto: ProjectStageDto): Promise<ProjectView> {
    const project = await this.findEditable(actor, id);
    const stage = this.findStage(project, stageId);
    this.checkStageDates(dto);
    const before = this.stageText(stage);
    const after = this.stageText({ name: dto.name, startDate: dto.startDate ?? null, endDate: dto.endDate ?? null });
    if (before !== after) {
      const startDate = dto.startDate ?? null;
      const endDate = dto.endDate ?? null;
      await this.dataSource.getRepository(ProjectStage).update(
        { companyId: actor.companyId!, id: stage.id },
        {
          name: dto.name,
          startDate,
          endDate,
          ...(startDate !== stage.startDate ? { startRule: null } : {}),
          ...(endDate !== stage.endDate ? { endRule: null } : {}),
        },
      );
      await this.recordStage(actor, project, 'project.stage_update', `Changed stage ${dto.name} of project ${project.code}`, before, after);
    }
    return this.get(actor, id);
  }

  async removeStage(actor: AuthUser, id: string, stageId: string): Promise<ProjectView> {
    const project = await this.findEditable(actor, id);
    const stage = this.findStage(project, stageId);
    await this.dataSource.transaction(async (manager) => {
      for (const other of project.stages ?? []) {
        const loose = (rule: ProjectStage['startRule']) => rule?.stageId === stage.id;
        if (other.id !== stage.id && (loose(other.startRule) || loose(other.endRule))) {
          await manager.update(
            ProjectStage,
            { companyId: actor.companyId!, id: other.id },
            { ...(loose(other.startRule) ? { startRule: null } : {}), ...(loose(other.endRule) ? { endRule: null } : {}) },
          );
        }
      }
      await manager.delete(ProjectStage, { companyId: actor.companyId!, id: stage.id });
    });
    await this.recordStage(actor, project, 'project.stage_remove', `Removed stage ${stage.name} from project ${project.code}`, this.stageText(stage), null);
    return this.get(actor, id);
  }

  private findStage(project: Project, stageId: string): ProjectStage {
    const stage = (project.stages ?? []).find((entry) => entry.id === stageId);
    if (!stage) {
      throw new NotFoundException('Stage not found');
    }
    return stage;
  }

  private checkStageDates(dto: ProjectStageDto): void {
    if (dto.startDate && dto.endDate && dto.endDate < dto.startDate) {
      throw new BadRequestException("Stage end can't be earlier than start");
    }
  }

  private stageText(stage: { name: string; startDate?: string | null; endDate?: string | null }): string {
    const date = (value?: string | null) => (value ? value.split('-').reverse().join('.') : '—');
    return `${stage.name} (${date(stage.startDate)} – ${date(stage.endDate)})`;
  }

  private recordStage(actor: AuthUser, project: Project, action: string, summary: string, from: string | null, to: string | null): Promise<void> {
    return this.audit.record(actor, action, summary, undefined, {
      entityId: project.id,
      source: 'form',
      changes: [{ field: 'stage', from, to }],
    });
  }

  private async applyTemplate(manager: EntityManager, actor: AuthUser, project: Project, plan: TemplatePlan, staff: string[]): Promise<void> {
    const wanted = plan.members.filter((member) => !staff.includes(member.employeeId));
    const pool = new Set(
      (await projectTeamPool(this.employeesRepository, actor.companyId!, wanted.map((member) => member.employeeId))).map((employee) => employee.id),
    );
    const members = wanted.filter((member) => pool.has(member.employeeId));
    if (members.length) {
      await manager.save(
        members.map((member) =>
          manager.create(ProjectMember, { companyId: actor.companyId!, projectId: project.id, employeeId: member.employeeId, role: member.role }),
        ),
      );
    }
    const ids = plan.stages.map(() => randomUUID());
    const rules = templateStageRules(plan.stages, ids);
    const ruled = rules.map((rule, index) => ({ id: ids[index], startDate: null, endDate: null, ...rule }));
    const resolved = resolveStages(ruled, { startDate: project.startDate, endDate: project.endDate, eventDate: project.eventDate });
    if (resolved.length) {
      await manager.save(
        resolved.map((stage, index) =>
          manager.create(ProjectStage, {
            id: stage.id,
            companyId: actor.companyId!,
            projectId: project.id,
            name: plan.stages[index].name,
            startDate: stage.startDate,
            endDate: stage.endDate,
            ...rules[index],
            position: index + 1,
          }),
        ),
      );
    }
  }

  private snapshot(view: ProjectView): Record<string, string | null> {
    return {
      code: view.code,
      name: view.name,
      type: view.type,
      isInternal: view.isInternal ? 'Yes' : 'No',
      client: view.client?.name ?? null,
      initiator: view.initiator?.name ?? null,
      manager: view.manager.name,
      assistants: view.assistants.map((person) => person.name).join(', ') || null,
      status: STATUS_NAMES[view.status],
      priority: PRIORITY_NAMES[view.priority],
      startDate: view.startDate,
      endDate: view.endDate,
      eventDate: view.eventDate,
      guests: view.guests === null ? null : String(view.guests),
      estimatedBudget:
        view.estimatedBudget === null || view.estimatedBudget === undefined ? null : view.estimatedBudget.toFixed(2),
      location: view.location,
      description: view.description,
      cancelReason: view.cancelReason,
    };
  }

  private diff(before: Record<string, string | null>, after: Record<string, string | null>): AuditChange[] {
    return Object.keys(after)
      .filter((field) => (before[field] ?? null) !== (after[field] ?? null))
      .map((field) => ({ field, from: before[field] ?? null, to: after[field] ?? null }));
  }

  private async lockRequest(
    manager: EntityManager,
    actor: AuthUser,
    requestId: string,
  ): Promise<{ id: string; code: string; status: RequestStatus }> {
    const [request] = await manager.query(
      `SELECT id, code, status, responsible_id, registrar_id FROM project_requests
       WHERE company_id = $1 AND id = $2 FOR UPDATE`,
      [actor.companyId, requestId],
    );
    const visible =
      !!request &&
      (this.isAdmin(actor) || request.responsible_id === actor.employeeId || request.registrar_id === actor.employeeId);
    if (!visible) {
      throw new NotFoundException(`Request ${requestId} not found`);
    }
    if (!this.isAdmin(actor)) {
      throw new ForbiddenException('Only an admin can review a request');
    }
    const [taken] = await manager.query('SELECT code FROM projects WHERE company_id = $1 AND request_id = $2', [
      actor.companyId,
      requestId,
    ]);
    if (taken) {
      throw new ConflictException(`Project ${taken.code} was already made from request ${request.code}`);
    }
    if (request.status !== RequestStatus.UNDER_REVIEW) {
      throw new ConflictException(`Only a request under review can be approved; ${request.code} is not under review`);
    }
    return { id: request.id, code: request.code, status: request.status };
  }

  private applyCancelRule(project: Project, check: boolean): void {
    if (project.status !== ProjectStatus.CANCELLED) {
      project.cancelReason = null;
    } else if (check && !project.cancelReason?.trim()) {
      throw new BadRequestException('Enter the cancellation reason');
    }
  }

  private readsAll(actor: AuthUser): boolean {
    return this.isAdmin(actor) || actor.role === UserRole.VIEWER;
  }

  isAdmin(actor: AuthUser): boolean {
    return isAtLeast(actor, UserRole.MODULE_ADMIN);
  }

  private runs(actor: AuthUser, project: Project): boolean {
    return (
      project.managerId === actor.employeeId ||
      (project.assistants ?? []).some((assistant) => assistant.employeeId === actor.employeeId)
    );
  }

  /** Also decides who sees the estimated budget. */
  canEdit(actor: AuthUser, project: Project): boolean {
    return this.isAdmin(actor) || (isAtLeast(actor, UserRole.MANAGER) && this.runs(actor, project));
  }

  async findEditable(actor: AuthUser, id: string): Promise<Project> {
    const project = await this.findEntity(actor, id);
    if (!this.canEdit(actor, project)) {
      throw new ForbiddenException('Your role cannot do this');
    }
    return project;
  }

  private async visibleIds(actor: AuthUser): Promise<string[] | null> {
    if (this.readsAll(actor)) {
      return null;
    }
    if (!actor.employeeId) {
      throw new ForbiddenException('Your role cannot do this');
    }
    const rows: { id: string }[] = await this.projectsRepository.query(
      `SELECT id FROM projects WHERE company_id = $1 AND manager_id = $2
       UNION SELECT project_id FROM project_assistants WHERE company_id = $1 AND employee_id = $2
       UNION SELECT project_id FROM project_members WHERE company_id = $1 AND employee_id = $2`,
      [actor.companyId, actor.employeeId],
    );
    return rows.map((row) => row.id);
  }

  async findEntity(actor: AuthUser, id: string): Promise<Project> {
    const project = await this.projectsRepository.findOne({
      where: { companyId: actor.companyId!, id },
      relations: RELATIONS,
    });
    const visible =
      !!project &&
      (this.readsAll(actor) ||
        this.runs(actor, project) ||
        (project.members ?? []).some((member) => member.employeeId === actor.employeeId));
    if (!project || !visible) {
      throw new NotFoundException(`Project ${id} not found`);
    }
    return project;
  }

  private async nextCode(manager: EntityManager, actor: AuthUser): Promise<string> {
    const year = new Date().getFullYear();
    await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`project:${actor.companyId}`]);
    const [row] = await manager.query(
      `SELECT COALESCE(MAX(substring(code from $2)::int), 0) AS max FROM projects WHERE company_id = $1 AND code ~ $3`,
      [actor.companyId, `^PRJ-${year}-(\\d{1,9})$`, `^PRJ-${year}-\\d{1,9}$`],
    );
    return `PRJ-${year}-${String(Number(row.max) + 1).padStart(3, '0')}`;
  }

  private async assertCodeFree(manager: EntityManager, actor: AuthUser, code: string, exceptId?: string): Promise<string> {
    await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`project:${actor.companyId}`]);
    const taken = await manager
      .createQueryBuilder(Project, 'project')
      .where('project.company_id = :companyId', { companyId: actor.companyId })
      .andWhere('lower(project.code) = lower(:code)', { code })
      .getOne();
    if (taken && taken.id !== exceptId) {
      throw new ConflictException(`The code ${code} is already used by another project`);
    }
    return code;
  }

  private async resolveManager(actor: AuthUser, managerId: string | undefined): Promise<string> {
    if (!this.isAdmin(actor)) {
      if (!actor.employeeId) {
        throw new ForbiddenException('Your role cannot do this');
      }
      if (managerId !== undefined && managerId !== actor.employeeId) {
        throw new ForbiddenException('Only an admin can give a project to another manager');
      }
      return actor.employeeId;
    }
    if (!managerId) {
      throw new BadRequestException('Choose a manager');
    }
    if (!(await this.eligibleManagers(actor)).some((employee) => employee.id === managerId)) {
      throw new ConflictException('The manager must be an active Projects manager or admin');
    }
    return managerId;
  }

  private async checkAssistants(
    actor: AuthUser,
    ids: string[],
    managerId: string,
    current: ProjectAssistant[] = [],
  ): Promise<string[]> {
    const wanted = [...new Set(ids)].filter((id) => id !== managerId);
    const kept = new Set(current.map((assistant) => assistant.employeeId));
    const eligible = new Set((await this.eligibleManagers(actor)).map((employee) => employee.id));
    if (wanted.some((id) => !eligible.has(id) && !kept.has(id))) {
      throw new ConflictException('Assistant managers must be active Projects managers or admins');
    }
    return wanted;
  }

  private async saveAssistants(manager: EntityManager, actor: AuthUser, projectId: string, ids: string[]): Promise<void> {
    if (ids.length) {
      await manager.insert(
        ProjectAssistant,
        ids.map((employeeId) => ({ companyId: actor.companyId!, projectId, employeeId })),
      );
    }
  }

  private async checkParty(actor: AuthUser, project: Project, clientChanged: boolean, initiatorChanged: boolean): Promise<void> {
    if (project.isInternal) {
      project.clientId = null;
      if (!project.initiatorId) {
        throw new BadRequestException('Choose the initiator');
      }
      if (initiatorChanged) {
        const initiator = await this.employeesRepository.findOneBy({
          companyId: actor.companyId!,
          id: project.initiatorId,
        });
        if (!initiator || initiator.status !== EmployeeStatus.ACTIVE) {
          throw new ConflictException('The initiator must be an active employee');
        }
      }
      return;
    }
    project.initiatorId = null;
    if (!project.clientId) {
      throw new BadRequestException('Choose a client');
    }
    if (clientChanged) {
      const client = await this.counterpartiesRepository.findOneBy({ companyId: actor.companyId!, id: project.clientId });
      if (!client) {
        throw new NotFoundException(`Counterparty ${project.clientId} not found`);
      }
      if (!client.isClient) {
        throw new ConflictException(`${client.name} is not a client`);
      }
      if (client.status !== CounterpartyStatus.ACTIVE) {
        throw new ConflictException(`${client.name} is inactive and can't be picked`);
      }
    }
  }

  private checkDates(project: Project): void {
    if (project.endDate && project.endDate < project.startDate) {
      throw new BadRequestException("The end date can't be earlier than the start date");
    }
  }

  private teamPool(actor: AuthUser, id?: string): Promise<Employee[]> {
    return projectTeamPool(this.employeesRepository, actor.companyId!, id ? [id] : undefined);
  }

  async eligibleManagers(actor: AuthUser): Promise<Employee[]> {
    const employees = await this.employeesRepository.find({
      where: [
        { companyId: actor.companyId!, modules: { module: AppModuleName.PROJECTS, role: In([EmployeeRole.ADMIN, EmployeeRole.MANAGER]) } },
        { companyId: actor.companyId!, isSystemAdmin: true },
      ],
      order: { firstName: 'ASC', lastName: 'ASC' },
    });
    return employees.filter((employee) => employee.status === EmployeeStatus.ACTIVE);
  }

  private toClient(client: Counterparty): ProjectClient {
    return {
      id: client.id,
      name: client.name,
      identificationCode: client.identificationCode ?? '',
      organizationType: client.organizationType,
      status: client.status,
    };
  }

  private toPerson(employee: Employee, withPosition = false): ProjectPerson {
    const name = [employee.firstName, employee.lastName].filter(Boolean).join(' ');
    return withPosition ? { id: employee.id, name, position: employee.position } : { id: employee.id, name };
  }

  private orderedStages(project: Project): ProjectStage[] {
    return [...(project.stages ?? [])].sort((a, b) => a.position - b.position || a.createdAt.getTime() - b.createdAt.getTime());
  }

  private stageViews(project: Project): ProjectStageView[] {
    const stages = this.orderedStages(project);
    const notes = new Map(
      resolveStages(stages, { startDate: project.startDate, endDate: project.endDate, eventDate: project.eventDate }).map((entry) => [entry.id, entry]),
    );
    return stages.map((stage) => ({
      id: stage.id,
      name: stage.name,
      startDate: stage.startDate,
      endDate: stage.endDate,
      ruled: Boolean(stage.startRule || stage.endRule),
      startNote: stage.startDate || !stage.startRule ? null : (notes.get(stage.id)?.startNote ?? null),
      endNote: stage.endDate || !stage.endRule ? null : (notes.get(stage.id)?.endNote ?? null),
    }));
  }

  private toView(project: Project, canEdit: boolean): ProjectView {
    return {
      id: project.id,
      code: project.code,
      name: project.name,
      typeId: project.typeId,
      type: project.projectType?.name ?? '',
      request: project.request ? { id: project.request.id, code: project.request.code } : null,
      isInternal: project.isInternal,
      client: project.client ? this.toClient(project.client) : null,
      initiator: project.initiator ? this.toPerson(project.initiator, true) : null,
      manager: this.toPerson(project.manager!),
      assistants: (project.assistants ?? [])
        .filter((assistant) => assistant.employee)
        .map((assistant) => this.toPerson(assistant.employee!))
        .sort((a, b) => a.name.localeCompare(b.name)),
      members: (project.members ?? [])
        .filter((member) => member.employee)
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
        .map((member) => ({
          id: member.id,
          employeeId: member.employeeId,
          name: this.toPerson(member.employee!).name,
          role: member.role,
        })),
      stages: this.stageViews(project),
      taskStages: [...(project.taskStages ?? [])]
        .sort((a, b) => a.position - b.position || a.createdAt.getTime() - b.createdAt.getTime())
        .map(({ id, name, startDate, endDate, afterStageId, afterDays, durationDays, version }) => ({
          id,
          version,
          name,
          startDate,
          endDate,
          afterStageId,
          afterDays,
          durationDays,
        })),
      status: project.status,
      priority: project.priority,
      startDate: project.startDate,
      endDate: project.endDate,
      eventDate: project.eventDate,
      guests: project.guests,
      ...(canEdit ? { estimatedBudget: project.estimatedBudget } : {}),
      location: project.location,
      description: project.description,
      cancelReason: project.cancelReason,
      statusChangedAt: project.statusChangedAt,
      version: project.version,
      createdAt: project.createdAt,
      createdByName: project.createdByName,
      canEdit,
    };
  }
}
