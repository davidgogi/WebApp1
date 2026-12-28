import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { AuditChange } from '../../audit/audit-log.entity.js';
import { AuditService } from '../../audit/audit.service.js';
import { AuthUser } from '../../auth/auth-user.js';
import { nameKey } from '../../common/name-key.js';
import { EmployeeStatus } from '../../hr/employees/employee-status.enum.js';
import { Employee } from '../../hr/employees/employee.entity.js';
import { personName, projectTeamPool } from '../team-pool.js';
import { SaveProjectTeamDto, TeamMemberDto, TeamStatusDto } from './dto/project-team.dto.js';
import { ProjectTeamMember } from './project-team-member.entity.js';
import { ProjectTeam, ProjectTeamStatus } from './project-team.entity.js';

export interface SetupPerson {
  employeeId: string;
  name: string;
  position: string | null;
  role: string | null;
  active: boolean;
}

export interface ProjectTeamView {
  id: string;
  name: string;
  status: ProjectTeamStatus;
  members: SetupPerson[];
  templateCount: number;
}

export interface SetupHistoryEntry {
  id: string;
  createdAt: Date;
  actorName: string;
  action: string;
  changes: AuditChange[];
}

export function memberChanges(
  before: { employeeId: string; name: string; role: string | null }[],
  after: { employeeId: string; name: string; role: string | null }[],
): AuditChange[] {
  const changes: AuditChange[] = [];
  const text = (person: { name: string; role: string | null }) => JSON.stringify({ name: person.name, role: person.role });
  for (const person of after) {
    const old = before.find((entry) => entry.employeeId === person.employeeId);
    if (!old) changes.push({ field: 'member', from: null, to: text(person) });
    else if ((old.role ?? null) !== (person.role ?? null)) changes.push({ field: 'member', from: text(old), to: text(person) });
  }
  for (const person of before) {
    if (!after.some((entry) => entry.employeeId === person.employeeId)) {
      changes.push({ field: 'member', from: text(person), to: null });
    }
  }
  return changes;
}

@Injectable()
export class ProjectTeamsService {
  constructor(
    @InjectRepository(ProjectTeam) private readonly teamsRepository: Repository<ProjectTeam>,
    @InjectRepository(Employee) private readonly employeesRepository: Repository<Employee>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  async list(actor: AuthUser): Promise<ProjectTeamView[]> {
    const teams = await this.teamsRepository.find({
      where: { companyId: actor.companyId! },
      relations: { members: { employee: true } },
    });
    const counts = await this.templateCounts(actor);
    return teams.map((team) => this.toView(team, counts.get(team.id) ?? 0)).sort((a, b) => a.name.localeCompare(b.name));
  }

  async get(actor: AuthUser, id: string): Promise<ProjectTeamView> {
    const team = await this.find(this.teamsRepository.manager, actor, id);
    return this.toView(team, (await this.templateCounts(actor)).get(id) ?? 0);
  }

  async create(actor: AuthUser, dto: SaveProjectTeamDto): Promise<ProjectTeamView> {
    const id = await this.dataSource.transaction(async (manager) => {
      await this.lock(manager, actor);
      await this.assertNameFree(manager, actor, dto.name);
      await this.checkMembers(actor, dto.members, []);
      const team = await manager.save(
        manager.create(ProjectTeam, { companyId: actor.companyId!, name: dto.name, status: dto.status ?? ProjectTeamStatus.ACTIVE }),
      );
      await this.saveMembers(manager, actor, team.id, dto.members);
      return team.id;
    });
    const view = await this.get(actor, id);
    await this.audit.record(actor, 'project_team.create', `Created project team "${view.name}"`, undefined, {
      entityId: id,
      source: 'form',
    });
    return view;
  }

  async update(actor: AuthUser, id: string, dto: SaveProjectTeamDto): Promise<ProjectTeamView> {
    const before = await this.get(actor, id);
    await this.dataSource.transaction(async (manager) => {
      await this.lock(manager, actor);
      const team = await this.find(manager, actor, id);
      if (nameKey(dto.name) !== nameKey(team.name)) {
        await this.assertNameFree(manager, actor, dto.name);
      }
      const kept = before.members.map((member) => member.employeeId);
      await this.checkMembers(actor, dto.members, kept);
      await this.assertNotInTemplates(manager, actor, id, dto.members.map((member) => member.employeeId).filter((employeeId) => !kept.includes(employeeId)));
      team.name = dto.name;
      if (dto.status) team.status = dto.status;
      const { members, ...columns } = team;
      void members;
      await manager.save(ProjectTeam, columns);
      await manager.delete(ProjectTeamMember, { companyId: actor.companyId!, teamId: id });
      await this.saveMembers(manager, actor, id, dto.members);
    });
    const after = await this.get(actor, id);
    const changes: AuditChange[] = [];
    if (before.name !== after.name) changes.push({ field: 'name', from: before.name, to: after.name });
    if (before.status !== after.status) changes.push({ field: 'status', from: before.status, to: after.status });
    changes.push(...memberChanges(before.members, after.members));
    if (changes.length) {
      await this.audit.record(actor, 'project_team.update', `Updated project team "${after.name}"`, undefined, {
        entityId: id,
        source: 'form',
        changes,
      });
    }
    return after;
  }

  async setStatus(actor: AuthUser, id: string, dto: TeamStatusDto): Promise<ProjectTeamView> {
    const team = await this.find(this.teamsRepository.manager, actor, id);
    if (team.status !== dto.status) {
      await this.teamsRepository.update({ companyId: actor.companyId!, id }, { status: dto.status });
      await this.audit.record(actor, 'project_team.update', `Set project team "${team.name}" ${dto.status}`, undefined, {
        entityId: id,
        source: 'form',
        changes: [{ field: 'status', from: team.status, to: dto.status }],
      });
    }
    return this.get(actor, id);
  }

  async remove(actor: AuthUser, id: string): Promise<void> {
    const team = await this.find(this.teamsRepository.manager, actor, id);
    await this.teamsRepository.delete({ companyId: actor.companyId!, id });
    await this.audit.record(actor, 'project_team.delete', `Deleted project team "${team.name}"`, undefined, {
      entityId: id,
      source: 'form',
    });
  }

  async history(actor: AuthUser, id: string): Promise<SetupHistoryEntry[]> {
    await this.find(this.teamsRepository.manager, actor, id);
    return (await this.audit.history(actor, id, 'project_team')).map((entry) => ({
      id: entry.id,
      createdAt: entry.createdAt,
      actorName: entry.actorName,
      action: entry.action,
      changes: entry.changes ?? [],
    }));
  }

  private async checkMembers(actor: AuthUser, members: TeamMemberDto[], kept: string[]): Promise<void> {
    const ids = members.map((member) => member.employeeId);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('An employee is on the list twice');
    }
    const added = ids.filter((id) => !kept.includes(id));
    const pool = await projectTeamPool(this.employeesRepository, actor.companyId!, added);
    if (pool.length !== added.length) {
      throw new BadRequestException('Choose an active employee who works in Projects or in no module');
    }
  }

  private async assertNotInTemplates(manager: EntityManager, actor: AuthUser, teamId: string, added: string[]): Promise<void> {
    if (!added.length) return;
    const [clash]: { template: string; first_name: string; last_name: string }[] = await manager.query(
      `SELECT t.name AS template, e.first_name, e.last_name
         FROM project_template_teams l
         JOIN project_templates t ON t.company_id = l.company_id AND t.id = l.template_id
         JOIN project_template_members m ON m.company_id = l.company_id AND m.template_id = l.template_id
         JOIN employees e ON e.company_id = m.company_id AND e.id = m.employee_id
        WHERE l.company_id = $1 AND l.team_id = $2 AND m.employee_id = ANY($3::uuid[])
        ORDER BY t.name LIMIT 1`,
      [actor.companyId, teamId, added],
    );
    if (clash) {
      throw new BadRequestException(
        `${clash.first_name} ${clash.last_name} is already added individually to the template ${clash.template}. Remove them there first`,
      );
    }
  }

  private async saveMembers(manager: EntityManager, actor: AuthUser, teamId: string, members: TeamMemberDto[]): Promise<void> {
    if (!members.length) return;
    await manager.save(
      members.map((member, index) =>
        manager.create(ProjectTeamMember, {
          companyId: actor.companyId!,
          teamId,
          employeeId: member.employeeId,
          role: member.role ?? null,
          position: index + 1,
        }),
      ),
    );
  }

  private lock(manager: EntityManager, actor: AuthUser): Promise<unknown> {
    return manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`project-teams:${actor.companyId}`]);
  }

  private async assertNameFree(manager: EntityManager, actor: AuthUser, name: string): Promise<void> {
    const teams = await manager.find(ProjectTeam, { where: { companyId: actor.companyId! } });
    if (teams.some((team) => nameKey(team.name) === nameKey(name))) {
      throw new ConflictException('Such a team already exists');
    }
  }

  private async find(manager: EntityManager, actor: AuthUser, id: string): Promise<ProjectTeam> {
    const team = await manager.findOne(ProjectTeam, {
      where: { companyId: actor.companyId!, id },
      relations: { members: { employee: true } },
    });
    if (!team) {
      throw new NotFoundException('Project team not found');
    }
    return team;
  }

  private async templateCounts(actor: AuthUser): Promise<Map<string, number>> {
    const rows: { id: string; count: string }[] = await this.teamsRepository.query(
      'SELECT team_id AS id, COUNT(*) AS count FROM project_template_teams WHERE company_id = $1 GROUP BY team_id',
      [actor.companyId],
    );
    return new Map(rows.map((row) => [row.id, Number(row.count)]));
  }

  private toView(team: ProjectTeam, templateCount: number): ProjectTeamView {
    return {
      id: team.id,
      name: team.name,
      status: team.status,
      members: (team.members ?? [])
        .filter((member) => member.employee)
        .sort((a, b) => a.position - b.position)
        .map((member) => toSetupPerson(member.employee!, member.role)),
      templateCount,
    };
  }
}

export function toSetupPerson(employee: Employee, role: string | null): SetupPerson {
  return {
    employeeId: employee.id,
    name: personName(employee),
    position: employee.position ?? null,
    role,
    active: employee.status === EmployeeStatus.ACTIVE,
  };
}
