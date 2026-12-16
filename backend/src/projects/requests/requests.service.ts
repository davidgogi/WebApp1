import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { AuditChange } from '../../audit/audit-log.entity.js';
import { AuditService, AuditSource } from '../../audit/audit.service.js';
import { AuthUser } from '../../auth/auth-user.js';
import { isAtLeast, UserRole } from '../../auth/user-role.enum.js';
import { AppModuleName } from '../../companies/app-module.enum.js';
import { EmployeeRole } from '../../hr/employees/employee-role.enum.js';
import { EmployeeStatus } from '../../hr/employees/employee-status.enum.js';
import { Employee } from '../../hr/employees/employee.entity.js';
import { CounterpartyStatus } from '../../counterparties/counterparty-status.enum.js';
import { Counterparty } from '../../counterparties/counterparty.entity.js';
import { ProjectClient, ProjectPerson, ProjectsService } from '../projects/projects.service.js';
import { ProjectTypeOption, ProjectTypesService } from '../types/project-types.service.js';
import { Language } from '../../common/i18n/translate.js';
import { ReasonKind } from '../reasons/request-reason.entity.js';
import { ReasonsService } from '../reasons/reasons.service.js';
import { CreateRequestDto, UpdateRequestDto } from './dto/request.dto.js';
import { ProjectRequest } from './project-request.entity.js';
import { RequestStatus } from './request-status.enum.js';

export interface RequestView {
  id: string;
  code: string;
  name: string;
  isInternal: boolean;
  client: ProjectClient | null;
  initiator: ProjectPerson | null;
  typeId: string | null;
  type: string | null;
  deadline: string | null;
  eventDate: string | null;
  status: RequestStatus;
  responsible: ProjectPerson;
  registrarName: string;
  guests: number | null;
  estimatedBudget?: number | null;
  location: string | null;
  description: string | null;
  project: { id: string; code: string; name: string } | null;
  submittedAt: Date | null;
  clarifyNote: string | null;
  clarifiedByName: string | null;
  clarifiedAt: Date | null;
  decidedByName: string | null;
  decidedAt: Date | null;
  decisionReason: string | null;
  decisionComment: string | null;
  statusChangedAt: Date;
  createdAt: Date;
  version: number;
}

export interface RequestOptions {
  clients: ProjectClient[];
  responsibles: ProjectPerson[];
  employees: ProjectPerson[];
  types: ProjectTypeOption[];
  nextCode: string;
  self: string | null;
}

export const REQUEST_STATUS_NAMES: Record<RequestStatus, string> = {
  [RequestStatus.DRAFT]: 'Draft',
  [RequestStatus.UNDER_REVIEW]: 'Under review',
  [RequestStatus.CLARIFYING]: 'To clarify',
  [RequestStatus.APPROVED]: 'Approved',
  [RequestStatus.REJECTED]: 'Rejected',
  [RequestStatus.LOST]: 'Lost',
};

export interface RequestHistoryEntry {
  id: string;
  createdAt: Date;
  actorName: string;
  source: AuditSource | null;
  action: string;
  summary: string;
  changes: AuditChange[];
}

type Mover = 'editor' | 'admin';

const MOVES: Record<RequestStatus, Partial<Record<RequestStatus, Mover>>> = {
  [RequestStatus.DRAFT]: {
    [RequestStatus.UNDER_REVIEW]: 'editor',
    [RequestStatus.REJECTED]: 'admin',
    [RequestStatus.LOST]: 'editor',
  },
  [RequestStatus.UNDER_REVIEW]: {
    [RequestStatus.CLARIFYING]: 'admin',
    [RequestStatus.REJECTED]: 'admin',
    [RequestStatus.LOST]: 'editor',
  },
  [RequestStatus.CLARIFYING]: {
    [RequestStatus.UNDER_REVIEW]: 'editor',
    [RequestStatus.REJECTED]: 'admin',
    [RequestStatus.LOST]: 'editor',
  },
  [RequestStatus.APPROVED]: {},
  [RequestStatus.REJECTED]: {},
  [RequestStatus.LOST]: {},
};

export const OPEN_REQUEST_STATUSES = [RequestStatus.DRAFT, RequestStatus.UNDER_REVIEW, RequestStatus.CLARIFYING];

const RELATIONS = { projectType: true, client: true, initiator: true, responsible: true, decisionReasonRef: true };

@Injectable()
export class RequestsService {
  constructor(
    @InjectRepository(ProjectRequest)
    private readonly requestsRepository: Repository<ProjectRequest>,
    @InjectRepository(Counterparty)
    private readonly counterpartiesRepository: Repository<Counterparty>,
    @InjectRepository(Employee)
    private readonly employeesRepository: Repository<Employee>,
    private readonly projects: ProjectsService,
    private readonly reasonsService: ReasonsService,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
    private readonly types: ProjectTypesService,
  ) {}

  async list(actor: AuthUser): Promise<RequestView[]> {
    const query = this.requestsRepository
      .createQueryBuilder('request')
      .leftJoinAndSelect('request.projectType', 'projectType')
      .leftJoinAndSelect('request.client', 'client')
      .leftJoinAndSelect('request.initiator', 'initiator')
      .leftJoinAndSelect('request.responsible', 'responsible')
      .leftJoinAndSelect('request.decisionReasonRef', 'decisionReasonRef')
      .where('request.company_id = :companyId', { companyId: actor.companyId })
      .orderBy('request.created_at', 'DESC');
    if (!this.readsAll(actor)) {
      query.andWhere('(request.responsible_id = :me OR request.registrar_id = :me)', { me: this.employeeOf(actor) });
    }
    const requests = await query.getMany();
    const links = await this.projectLinks(actor, requests.map((request) => request.id));
    return requests.map((request) => this.toView(actor, request, links.get(request.id) ?? null));
  }

  async get(actor: AuthUser, id: string): Promise<RequestView> {
    const request = await this.findEntity(actor, id);
    const links = await this.projectLinks(actor, [id]);
    return this.toView(actor, request, links.get(id) ?? null);
  }

  async options(actor: AuthUser, language: Language): Promise<RequestOptions> {
    const base = await this.projects.options(actor, language);
    return {
      clients: base.clients,
      responsibles: (await this.responsiblePool(actor)).map((employee) => this.toPerson(employee, true)),
      employees: base.employees,
      types: base.types,
      nextCode: await this.nextCode(this.requestsRepository.manager, actor),
      self: base.self,
    };
  }

  async create(actor: AuthUser, dto: CreateRequestDto): Promise<RequestView> {
    const request = this.requestsRepository.create({
      companyId: actor.companyId!,
      name: dto.name,
      isInternal: dto.isInternal ?? false,
      clientId: dto.clientId ?? null,
      initiatorId: dto.initiatorId ?? null,
      typeId: dto.typeId ? (await this.types.usable(actor, dto.typeId)).id : null,
      deadline: dto.deadline ?? null,
      eventDate: dto.eventDate ?? null,
      status: dto.status ?? RequestStatus.DRAFT,
      responsibleId: await this.resolveResponsible(actor, dto.responsibleId),
      registrarId: actor.employeeId ?? null,
      registrarName: actor.displayName,
      guests: dto.guests ?? null,
      estimatedBudget: dto.estimatedBudget ?? null,
      location: dto.location ?? null,
      description: dto.description ?? null,
    });
    if (![RequestStatus.DRAFT, RequestStatus.UNDER_REVIEW].includes(request.status)) {
      throw new ConflictException('A new request starts as a draft or goes straight to review');
    }
    if (request.status === RequestStatus.UNDER_REVIEW) {
      request.submittedAt = new Date();
    }
    await this.checkParty(actor, request, true, true);
    this.checkComplete(request);
    const id = await this.dataSource.transaction(async (manager) => {
      request.code = dto.code ? await this.assertCodeFree(manager, actor, dto.code) : await this.nextCode(manager, actor);
      return (await manager.save(request)).id;
    });
    const view = await this.get(actor, id);
    await this.audit.record(actor, 'request.create', `Created request ${view.code} ${view.name}`, undefined, {
      entityId: id,
      source: 'form',
    });
    return view;
  }

  async update(actor: AuthUser, id: string, dto: UpdateRequestDto): Promise<RequestView> {
    const request = await this.findEntity(actor, id);
    const statusBefore = request.status;
    if (!OPEN_REQUEST_STATUSES.includes(statusBefore)) {
      throw new ConflictException("This request is closed, so it can't be changed");
    }
    const before = this.snapshot(this.toView(actor, request, null));
    const clientBefore = request.clientId;
    const initiatorBefore = request.initiatorId;
    if (dto.responsibleId !== undefined && dto.responsibleId !== request.responsibleId) {
      if (!this.isAdmin(actor)) {
        throw new ForbiddenException('Only an admin can give a request to another person');
      }
      request.responsibleId = await this.resolveResponsible(actor, dto.responsibleId);
    }
    const keys = [
      'name',
      'isInternal',
      'clientId',
      'initiatorId',
      'deadline',
      'eventDate',
      'status',
      'guests',
      'estimatedBudget',
      'location',
      'description',
    ] as const;
    for (const key of keys) {
      if (dto[key] !== undefined) {
        Object.assign(request, { [key]: dto[key] });
      }
    }
    if (dto.estimatedBudget !== undefined && !this.seesBudget(actor)) {
      throw new ForbiddenException('Your role cannot do this');
    }
    if (dto.typeId !== undefined && dto.typeId !== request.typeId) {
      request.projectType = dto.typeId ? await this.types.usable(actor, dto.typeId) : null;
      request.typeId = request.projectType?.id ?? null;
    }
    await this.applyMove(actor, request, statusBefore, dto);
    await this.checkParty(actor, request, request.clientId !== clientBefore, request.initiatorId !== initiatorBefore);
    this.checkComplete(request);
    if (request.status !== statusBefore) {
      request.statusChangedAt = new Date();
    }
    await this.dataSource.transaction(async (manager) => {
      await this.lockVersion(manager, actor, id, dto.version);
      request.version += 1;
      if (dto.code !== undefined && dto.code !== null && dto.code !== request.code) {
        request.code = await this.assertCodeFree(manager, actor, dto.code, request.id);
      }
      const { client, initiator, responsible, decisionReasonRef, projectType, ...columns } = request;
      void projectType;
      void client;
      void initiator;
      void responsible;
      void decisionReasonRef;
      await manager.save(ProjectRequest, columns);
    });
    const view = await this.get(actor, id);
    const changes = this.diff(before, this.snapshot(view));
    if (changes.length) {
      const statusMoved = view.status !== statusBefore;
      const onlyStatus =
        statusMoved && changes.every((change) => ['status', 'clarifyNote', 'decisionReason', 'decisionComment'].includes(change.field));
      await this.audit.record(
        actor,
        onlyStatus ? 'request.status' : 'request.update',
        onlyStatus
          ? `Moved request ${view.code} from ${REQUEST_STATUS_NAMES[statusBefore]} to ${REQUEST_STATUS_NAMES[view.status]}`
          : `Updated request ${view.code} ${view.name}`,
        undefined,
        { entityId: id, source: 'form', changes },
      );
    }
    return view;
  }

  async history(actor: AuthUser, id: string): Promise<RequestHistoryEntry[]> {
    await this.findEntity(actor, id);
    const hidden = this.seesBudget(actor) ? [] : ['estimatedBudget'];
    const entries = await this.audit.history(actor, id, 'request');
    return entries
      .map((entry) => ({ entry, changes: (entry.changes ?? []).filter((change) => !hidden.includes(change.field)) }))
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

  async remove(actor: AuthUser, id: string): Promise<void> {
    const request = await this.findEntity(actor, id);
    if (request.status !== RequestStatus.DRAFT) {
      throw new ConflictException('Only a draft can be deleted');
    }
    await this.requestsRepository.delete({ companyId: actor.companyId!, id });
    await this.audit.record(actor, 'request.delete', `Deleted request ${request.code} ${request.name}`, undefined, {
      entityId: id,
      source: 'form',
    });
  }

  private async applyMove(actor: AuthUser, request: ProjectRequest, before: RequestStatus, dto: UpdateRequestDto): Promise<void> {
    const note = dto.clarifyNote;
    const target = request.status;
    if (target === before) {
      return;
    }
    if (target === RequestStatus.APPROVED) {
      throw new ConflictException('Approve a request by creating its project');
    }
    const mover = MOVES[before][target];
    if (!mover) {
      throw new ConflictException(
        `A request can't go from ${REQUEST_STATUS_NAMES[before]} to ${REQUEST_STATUS_NAMES[target]}`,
      );
    }
    if (mover === 'admin' && !this.isAdmin(actor)) {
      throw new ForbiddenException('Only an admin can review a request');
    }
    const now = new Date();
    if (target === RequestStatus.CLARIFYING) {
      if (!note?.trim()) {
        throw new BadRequestException('Write what needs to be clarified');
      }
      request.clarifyNote = note.trim();
      request.clarifiedByName = actor.displayName;
      request.clarifiedAt = now;
    }
    if (target === RequestStatus.UNDER_REVIEW) {
      request.submittedAt = now;
    }
    if (target === RequestStatus.REJECTED || target === RequestStatus.LOST) {
      const comment = dto.decisionComment?.trim() || null;
      if (!dto.reasonId) {
        throw new BadRequestException('Choose the reason');
      }
      if (dto.reasonId === 'other') {
        if (!comment) {
          throw new BadRequestException('Write a comment when the reason is Other');
        }
        request.decisionReasonId = null;
        request.decisionReason = 'Other';
      } else {
        const kind = target === RequestStatus.REJECTED ? ReasonKind.REJECTION : ReasonKind.LOSS;
        const reason = await this.reasonsService.usable(actor, dto.reasonId, kind);
        request.decisionReasonId = reason.id;
        request.decisionReason = reason.name;
      }
      request.decisionComment = comment;
      request.decidedByName = actor.displayName;
      request.decidedAt = now;
    }
  }

  private snapshot(view: RequestView): Record<string, string | null> {
    return {
      code: view.code,
      name: view.name,
      type: view.type,
      isInternal: view.isInternal ? 'Yes' : 'No',
      client: view.client?.name ?? null,
      initiator: view.initiator?.name ?? null,
      responsible: view.responsible.name,
      status: REQUEST_STATUS_NAMES[view.status],
      clarifyNote: view.status === RequestStatus.CLARIFYING ? view.clarifyNote : null,
      decisionReason: view.decisionReason,
      decisionComment: view.decisionComment,
      deadline: view.deadline,
      eventDate: view.eventDate,
      guests: view.guests === null ? null : String(view.guests),
      estimatedBudget:
        view.estimatedBudget === null || view.estimatedBudget === undefined ? null : view.estimatedBudget.toFixed(2),
      location: view.location,
      description: view.description,
    };
  }

  private diff(before: Record<string, string | null>, after: Record<string, string | null>): AuditChange[] {
    return Object.keys(after)
      .filter((field) => (before[field] ?? null) !== (after[field] ?? null))
      .map((field) => ({ field, from: before[field] ?? null, to: after[field] ?? null }));
  }

  private checkComplete(request: ProjectRequest): void {
    if (![RequestStatus.UNDER_REVIEW, RequestStatus.CLARIFYING].includes(request.status)) {
      return;
    }
    if (!request.typeId) {
      throw new BadRequestException('Choose the type');
    }
    if (request.isInternal ? !request.initiatorId : !request.clientId) {
      throw new BadRequestException(request.isInternal ? 'Choose the initiator' : 'Choose a client');
    }
  }

  private async lockVersion(manager: EntityManager, actor: AuthUser, id: string, version?: number): Promise<void> {
    const [locked] = await manager.query(
      'SELECT version FROM project_requests WHERE company_id = $1 AND id = $2 FOR UPDATE',
      [actor.companyId, id],
    );
    if (!locked || (version !== undefined && version !== locked.version)) {
      throw new ConflictException({
        statusCode: 409,
        code: 'REQUEST_CHANGED',
        message: 'The request was changed by another user. Refresh the page and try again',
      });
    }
  }

  private isAdmin(actor: AuthUser): boolean {
    return isAtLeast(actor, UserRole.MODULE_ADMIN);
  }

  private seesBudget(actor: AuthUser): boolean {
    return isAtLeast(actor, UserRole.MANAGER);
  }

  private readsAll(actor: AuthUser): boolean {
    return this.isAdmin(actor) || actor.role === UserRole.VIEWER;
  }

  private employeeOf(actor: AuthUser): string {
    if (!actor.employeeId) {
      throw new ForbiddenException('Your role cannot do this');
    }
    return actor.employeeId;
  }

  private async projectLinks(actor: AuthUser, ids: string[]): Promise<Map<string, { id: string; code: string; name: string }>> {
    if (!ids.length) {
      return new Map();
    }
    const rows: { id: string; code: string; name: string; request_id: string }[] = await this.requestsRepository.query(
      'SELECT id, code, name, request_id FROM projects WHERE company_id = $1 AND request_id = ANY($2)',
      [actor.companyId, ids],
    );
    return new Map(rows.map((row) => [row.request_id, { id: row.id, code: row.code, name: row.name }]));
  }

  private async findEntity(actor: AuthUser, id: string): Promise<ProjectRequest> {
    const request = await this.requestsRepository.findOne({
      where: { companyId: actor.companyId!, id },
      relations: RELATIONS,
    });
    const visible =
      !!request &&
      (this.readsAll(actor) ||
        request.responsibleId === actor.employeeId ||
        (!!actor.employeeId && request.registrarId === actor.employeeId));
    if (!request || !visible) {
      throw new NotFoundException(`Request ${id} not found`);
    }
    return request;
  }

  private async responsiblePool(actor: AuthUser): Promise<Employee[]> {
    const employees = await this.employeesRepository.find({
      where: [
        { companyId: actor.companyId!, modules: { module: AppModuleName.PROJECTS, role: In([EmployeeRole.ADMIN, EmployeeRole.MANAGER]) } },
        { companyId: actor.companyId!, isSystemAdmin: true },
      ],
      order: { firstName: 'ASC', lastName: 'ASC' },
    });
    return employees.filter((employee) => employee.status === EmployeeStatus.ACTIVE);
  }

  private async resolveResponsible(actor: AuthUser, responsibleId: string | undefined): Promise<string> {
    if (!this.isAdmin(actor)) {
      const self = this.employeeOf(actor);
      if (responsibleId !== undefined && responsibleId !== self) {
        throw new ForbiddenException('Only an admin can give a request to another person');
      }
      return self;
    }
    const wanted = responsibleId ?? actor.employeeId;
    if (!wanted) {
      throw new BadRequestException('Choose the responsible person');
    }
    if (!(await this.responsiblePool(actor)).some((employee) => employee.id === wanted)) {
      throw new ConflictException('The responsible person must be an active employee with access to Projects');
    }
    return wanted;
  }

  private async checkParty(
    actor: AuthUser,
    request: ProjectRequest,
    clientChanged: boolean,
    initiatorChanged: boolean,
  ): Promise<void> {
    if (request.isInternal) {
      request.clientId = null;
      if (request.initiatorId && initiatorChanged) {
        const initiator = await this.employeesRepository.findOneBy({ companyId: actor.companyId!, id: request.initiatorId });
        if (!initiator || initiator.status !== EmployeeStatus.ACTIVE) {
          throw new ConflictException('The initiator must be an active employee');
        }
      }
      return;
    }
    request.initiatorId = null;
    if (request.clientId && clientChanged) {
      const client = await this.counterpartiesRepository.findOneBy({ companyId: actor.companyId!, id: request.clientId });
      if (!client) {
        throw new NotFoundException(`Counterparty ${request.clientId} not found`);
      }
      if (!client.isClient) {
        throw new ConflictException(`${client.name} is not a client`);
      }
      if (client.status !== CounterpartyStatus.ACTIVE) {
        throw new ConflictException(`${client.name} is inactive and can't be picked`);
      }
    }
  }

  private async nextCode(manager: EntityManager, actor: AuthUser): Promise<string> {
    const year = new Date().getFullYear();
    await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`request:${actor.companyId}`]);
    const [row] = await manager.query(
      `SELECT COALESCE(MAX(substring(code from $2)::int), 0) AS max FROM project_requests WHERE company_id = $1 AND code ~ $3`,
      [actor.companyId, `^REQ-${year}-(\\d{1,9})$`, `^REQ-${year}-\\d{1,9}$`],
    );
    return `REQ-${year}-${String(Number(row.max) + 1).padStart(3, '0')}`;
  }

  private async assertCodeFree(manager: EntityManager, actor: AuthUser, code: string, exceptId?: string): Promise<string> {
    await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`request:${actor.companyId}`]);
    const taken = await manager
      .createQueryBuilder(ProjectRequest, 'request')
      .where('request.company_id = :companyId', { companyId: actor.companyId })
      .andWhere('lower(request.code) = lower(:code)', { code })
      .getOne();
    if (taken && taken.id !== exceptId) {
      throw new ConflictException(`The code ${code} is already used by another request`);
    }
    return code;
  }

  private toPerson(employee: Employee, withPosition = false): ProjectPerson {
    const name = [employee.firstName, employee.lastName].filter(Boolean).join(' ');
    return withPosition ? { id: employee.id, name, position: employee.position } : { id: employee.id, name };
  }

  private toView(actor: AuthUser, request: ProjectRequest, project: { id: string; code: string; name: string } | null): RequestView {
    const client = request.client;
    return {
      id: request.id,
      code: request.code,
      name: request.name,
      isInternal: request.isInternal,
      client: client
        ? {
            id: client.id,
            name: client.name,
            identificationCode: client.identificationCode ?? '',
            organizationType: client.organizationType,
            status: client.status,
          }
        : null,
      initiator: request.initiator ? this.toPerson(request.initiator, true) : null,
      typeId: request.typeId,
      type: request.projectType?.name ?? null,
      deadline: request.deadline,
      eventDate: request.eventDate,
      status: request.status,
      responsible: this.toPerson(request.responsible!, true),
      registrarName: request.registrarName,
      guests: request.guests,
      ...(this.seesBudget(actor) ? { estimatedBudget: request.estimatedBudget } : {}),
      location: request.location,
      description: request.description,
      project,
      submittedAt: request.submittedAt,
      clarifyNote: request.clarifyNote,
      clarifiedByName: request.clarifiedByName,
      clarifiedAt: request.clarifiedAt,
      decidedByName: request.decidedByName,
      decidedAt: request.decidedAt,
      decisionReason: request.decisionReasonRef?.name ?? request.decisionReason,
      decisionComment: request.decisionComment,
      statusChangedAt: request.statusChangedAt,
      createdAt: request.createdAt,
      version: request.version,
    };
  }
}
