import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AuditChange, AuditLog } from '../../audit/audit-log.entity.js';
import { AuditEntry, AuditService } from '../../audit/audit.service.js';
import { AuthUser } from '../../auth/auth-user.js';
import { EmployeeStatus } from '../../hr/employees/employee-status.enum.js';
import { Employee } from '../../hr/employees/employee.entity.js';
import { CLOSED_PROJECT_STATUSES, PROJECT_CLOSED } from '../projects/project-status.enum.js';
import { ProjectTaskStage } from '../projects/project-task-stage.entity.js';
import { Project } from '../projects/project.entity.js';
import { ProjectsService } from '../projects/projects.service.js';
import { personName } from '../team-pool.js';
import { CommentDto, CreateSubtaskDto, CreateTaskDto, DependencyDto, RestoreDto, UpdateSubtaskDto, UpdateTaskDto } from './dto/task.dto.js';
import { ProjectSubtask } from './project-subtask.entity.js';
import { ProjectTaskAssignee } from './project-task-assignee.entity.js';
import { ProjectTaskComment } from './project-task-comment.entity.js';
import { ProjectTaskDependency } from './project-task-dependency.entity.js';
import { ProjectTask } from './project-task.entity.js';
import { dependentsOf, isOpen, shiftTasks, ShiftTask, waitsOn } from './task-shift.js';
import { TaskPriority, TaskStatus } from './task-status.enum.js';

export interface TaskPerson {
  id: string;
  name: string;
}

export interface SubtaskView {
  id: string;
  name: string;
  done: boolean;
  assignee: TaskPerson | null;
  dueDate: string | null;
  priority: TaskPriority | null;
}

export interface TaskView {
  id: string;
  name: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority | null;
  startDate: string | null;
  dueDate: string | null;
  stageId: string | null;
  assignees: TaskPerson[];
  subtasks: SubtaskView[];
  waitsFor: string[];
  comments: number;
  createdByName: string;
  createdAt: Date;
  version: number;
}

export interface TaskBoard {
  tasks: TaskView[];
  people: TaskPerson[];
  self: string | null;
  canEdit: boolean;
  closed: boolean;
  canComment: boolean;
  taskId: string | null;
  moved: number;
}

export interface CommentView {
  id: string;
  authorName: string;
  text: string;
  createdAt: Date;
  editedAt: Date | null;
  canEdit: boolean;
  canDelete: boolean;
}

export interface MyTask {
  kind: 'task' | 'subtask';
  id: string;
  taskId: string;
  name: string;
  taskName: string;
  status: TaskStatus;
  priority: TaskPriority | null;
  dueDate: string | null;
  stage: string | null;
  projectId: string;
  projectCode: string;
  projectName: string;
}

interface Place {
  project: Project;
  team: Employee[];
  canEdit: boolean;
  onTeam: boolean;
  closed: boolean;
  editor: boolean;
}

interface Change {
  manager: EntityManager;
  tasks: ProjectTask[];
  log: AuditEntry[];
}

const STATUS_NAMES: Record<TaskStatus, string> = {
  [TaskStatus.TODO]: 'To do',
  [TaskStatus.IN_PROGRESS]: 'In progress',
  [TaskStatus.COMPLETED]: 'Completed',
  [TaskStatus.CANCELLED]: 'Cancelled',
};

const PRIORITY_NAMES: Record<TaskPriority, string> = {
  [TaskPriority.LOW]: 'Low',
  [TaskPriority.MEDIUM]: 'Medium',
  [TaskPriority.HIGH]: 'High',
};

const NOT_ALLOWED = 'Your role cannot do this';

function taskChanged(): ConflictException {
  return new ConflictException({
    statusCode: 409,
    code: 'TASK_CHANGED',
    message: 'The task was changed by another user. Refresh the page and try again',
  });
}

function stageChanged(): ConflictException {
  return new ConflictException({
    statusCode: 409,
    code: 'STAGE_CHANGED',
    message: 'The stage was changed by another user. Refresh the page and try again',
  });
}

@Injectable()
export class TasksService {
  constructor(
    private readonly projects: ProjectsService,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  async board(actor: AuthUser, projectId: string): Promise<TaskBoard> {
    return this.toBoard(actor, await this.place(actor, projectId));
  }

  async create(actor: AuthUser, projectId: string, dto: CreateTaskDto): Promise<TaskBoard> {
    const place = await this.editable(actor, projectId);
    this.checkDates(dto.startDate ?? null, dto.dueDate ?? null);
    this.checkPeople(place, dto.assigneeIds ?? []);
    this.checkPeople(place, (dto.subtasks ?? []).flatMap((subtask) => (subtask.assigneeId ? [subtask.assigneeId] : [])));
    let id = '';
    const moved = await this.change(actor, place, async (change) => {
      await this.checkStage(change.manager, place, dto.stageId ?? null);
      const saved = await change.manager.save(
        change.manager.create(ProjectTask, {
          companyId: actor.companyId!,
          projectId: place.project.id,
          name: dto.name,
          description: dto.description ?? null,
          status: dto.status ?? TaskStatus.TODO,
          priority: dto.priority ?? null,
          startDate: dto.startDate ?? null,
          dueDate: dto.dueDate ?? null,
          stageId: dto.stageId ?? null,
          createdByName: actor.displayName,
        }),
      );
      id = saved.id;
      await this.saveAssignees(change.manager, actor, id, dto.assigneeIds ?? []);
      if (dto.subtasks?.length) {
        await change.manager.insert(
          ProjectSubtask,
          dto.subtasks.map((subtask, index) => this.subtaskColumns(actor, id, subtask, index + 1)),
        );
      }
      change.tasks = [...change.tasks, { ...saved, assignees: [], subtasks: [], waitsFor: [] }];
      const blocked: string[] = [];
      for (const dependency of dto.dependencies ?? []) {
        const pair = await this.link(actor, change, id, dependency);
        if (dependency.kind === 'blocks') blocked.push(pair.task.id);
      }
      change.log.push({ action: 'project_task.create', summary: `Added task ${dto.name} to project ${place.project.code}`, entityId: id });
      return blocked;
    });
    return { ...(await this.board(actor, projectId)), taskId: id, moved };
  }

  async update(actor: AuthUser, projectId: string, taskId: string, dto: UpdateTaskDto): Promise<TaskBoard> {
    const place = await this.place(actor, projectId);
    const moved = await this.change(actor, place, async (change) => {
      const task = this.find(change.tasks, taskId);
      if (place.closed) {
        throw new ConflictException(PROJECT_CLOSED);
      }
      if (!place.canEdit) {
        const given = Object.entries(dto)
          .filter(([key, value]) => value !== undefined && key !== 'version')
          .map(([key]) => key);
        if (!place.onTeam || !this.isAssigned(actor, task) || given.some((key) => key !== 'status')) {
          throw new ForbiddenException(NOT_ALLOWED);
        }
      }
      if (dto.version !== undefined && dto.version !== task.version) {
        throw taskChanged();
      }
      const next = {
        name: dto.name ?? task.name,
        description: dto.description === undefined ? task.description : dto.description,
        status: dto.status ?? task.status,
        priority: dto.priority === undefined ? task.priority : dto.priority,
        startDate: dto.startDate === undefined ? task.startDate : dto.startDate,
        dueDate: dto.dueDate === undefined ? task.dueDate : dto.dueDate,
        stageId: dto.stageId === undefined ? task.stageId : dto.stageId,
      };
      this.checkDates(next.startDate, next.dueDate);
      if (next.startDate !== task.startDate || next.dueDate !== task.dueDate) {
        this.checkPredecessors(change.tasks, { ...task, ...next });
      }
      if (next.stageId !== task.stageId) {
        await this.checkStage(change.manager, place, next.stageId);
      }
      const assigned = (task.assignees ?? []).map((entry) => entry.employeeId);
      const wanted = dto.assigneeIds ? [...new Set(dto.assigneeIds)] : assigned;
      this.checkPeople(place, wanted.filter((id) => !assigned.includes(id)));
      const stages = new Map((place.project.taskStages ?? []).map((stage) => [stage.id, stage.name]));
      const names = new Map([
        ...place.team.map((employee) => [employee.id, personName(employee)] as const),
        ...(task.assignees ?? []).map((entry) => [entry.employeeId, personName(entry.employee!)] as const),
      ]);
      const people = (ids: string[]) => ids.map((id) => names.get(id) ?? '').sort().join(', ') || null;
      const changes = this.diff(
        { ...this.snapshot(task, stages), assignees: people(assigned) },
        { ...this.snapshot(next, stages), assignees: people(wanted) },
      );
      if (!changes.length) {
        return [];
      }
      await change.manager.update(ProjectTask, { companyId: actor.companyId!, id: task.id }, { ...next, version: () => 'version + 1' });
      if (people(assigned) !== people(wanted) || wanted.length !== assigned.length || wanted.some((id) => !assigned.includes(id))) {
        await change.manager.delete(ProjectTaskAssignee, { companyId: actor.companyId!, taskId: task.id });
        await this.saveAssignees(change.manager, actor, task.id, wanted);
      }
      change.tasks = change.tasks.map((entry) => (entry.id === task.id ? { ...entry, ...next } : entry));
      const onlyStatus = changes.length === 1 && changes[0].field === 'status';
      change.log.push({
        action: onlyStatus ? 'project_task.status' : 'project_task.update',
        summary: onlyStatus
          ? `Moved task ${next.name} of project ${place.project.code} from ${STATUS_NAMES[task.status]} to ${STATUS_NAMES[next.status]}`
          : `Updated task ${next.name} of project ${place.project.code}`,
        entityId: task.id,
        changes,
      });
      const later = !!next.dueDate && (!task.dueDate || next.dueDate > task.dueDate);
      return later ? dependentsOf(this.shiftable(change.tasks), task.id) : [];
    });
    return { ...(await this.board(actor, projectId)), moved };
  }

  async remove(actor: AuthUser, projectId: string, taskId: string): Promise<TaskBoard> {
    const place = await this.editable(actor, projectId);
    await this.change(actor, place, async (change) => {
      const task = this.find(change.tasks, taskId);
      await change.manager.delete(ProjectTask, { companyId: actor.companyId!, id: task.id });
      change.log.push({
        action: 'project.task_delete',
        summary: `Deleted task ${task.name} from project ${place.project.code}`,
        entityId: place.project.id,
        changes: [{ field: 'task', from: task.name, to: null }],
      });
      return [];
    });
    return this.board(actor, projectId);
  }

  async addSubtask(actor: AuthUser, projectId: string, taskId: string, dto: CreateSubtaskDto): Promise<TaskBoard> {
    const place = await this.editable(actor, projectId);
    this.checkPeople(place, dto.assigneeId ? [dto.assigneeId] : []);
    await this.change(actor, place, async (change) => {
      const task = this.find(change.tasks, taskId);
      const last = Math.max(0, ...(task.subtasks ?? []).map((subtask) => subtask.position));
      await change.manager.insert(ProjectSubtask, this.subtaskColumns(actor, task.id, dto, last + 1));
      change.log.push(this.entry('subtask', `Added subtask ${dto.name} to task ${task.name}`, task.id, null, dto.name));
      return [];
    });
    return this.board(actor, projectId);
  }

  async updateSubtask(actor: AuthUser, projectId: string, taskId: string, subtaskId: string, dto: UpdateSubtaskDto): Promise<TaskBoard> {
    const place = await this.place(actor, projectId);
    await this.change(actor, place, async (change) => {
      const task = this.find(change.tasks, taskId);
      const subtask = this.findSubtask(task, subtaskId);
      if (place.closed) {
        throw new ConflictException(PROJECT_CLOSED);
      }
      if (!place.canEdit) {
        const given = Object.entries(dto).filter(([, value]) => value !== undefined).map(([key]) => key);
        const own = this.isAssigned(actor, task) || (!!actor.employeeId && subtask.assigneeId === actor.employeeId);
        if (!place.onTeam || !own || given.some((key) => key !== 'done')) {
          throw new ForbiddenException(NOT_ALLOWED);
        }
      }
      if (dto.assigneeId && dto.assigneeId !== subtask.assigneeId) {
        this.checkPeople(place, [dto.assigneeId]);
      }
      const next = {
        name: dto.name ?? subtask.name,
        done: dto.done ?? subtask.done,
        assigneeId: dto.assigneeId === undefined ? subtask.assigneeId : dto.assigneeId,
        dueDate: dto.dueDate === undefined ? subtask.dueDate : dto.dueDate,
        priority: dto.priority === undefined ? subtask.priority : dto.priority,
      };
      const names = new Map(place.team.map((employee) => [employee.id, personName(employee)]));
      if (subtask.assignee) names.set(subtask.assignee.id, personName(subtask.assignee));
      const from = this.subtaskText(subtask, names);
      const to = this.subtaskText(next, names);
      const changes: AuditChange[] = [];
      if (from !== to) changes.push({ field: 'subtask', from, to });
      if (next.priority !== subtask.priority) {
        const label = (priority: TaskPriority | null) => (priority ? PRIORITY_NAMES[priority] : null);
        changes.push({ field: 'subtaskPriority', from: label(subtask.priority), to: label(next.priority) });
      }
      if (!changes.length) {
        return [];
      }
      await change.manager.update(ProjectSubtask, { companyId: actor.companyId!, id: subtask.id }, next);
      change.log.push({
        action: 'project_task.subtask',
        summary: `Changed subtask ${next.name} of task ${task.name}`,
        entityId: task.id,
        changes,
      });
      return [];
    });
    return this.board(actor, projectId);
  }

  async removeSubtask(actor: AuthUser, projectId: string, taskId: string, subtaskId: string): Promise<TaskBoard> {
    const place = await this.editable(actor, projectId);
    await this.change(actor, place, async (change) => {
      const task = this.find(change.tasks, taskId);
      const subtask = this.findSubtask(task, subtaskId);
      await change.manager.delete(ProjectSubtask, { companyId: actor.companyId!, id: subtask.id });
      change.log.push(this.entry('subtask', `Removed subtask ${subtask.name} from task ${task.name}`, task.id, subtask.name, null));
      return [];
    });
    return this.board(actor, projectId);
  }

  async addDependency(actor: AuthUser, projectId: string, taskId: string, dto: DependencyDto): Promise<TaskBoard> {
    const place = await this.editable(actor, projectId);
    const moved = await this.change(actor, place, async (change) => {
      this.find(change.tasks, taskId);
      const { task, previous } = await this.link(actor, change, taskId, dto);
      change.log.push(...this.dependencyEntries(task, previous, true));
      return [task.id];
    });
    return { ...(await this.board(actor, projectId)), moved };
  }

  async removeDependency(actor: AuthUser, projectId: string, taskId: string, otherId: string): Promise<TaskBoard> {
    const place = await this.editable(actor, projectId);
    await this.change(actor, place, async (change) => {
      const one = this.find(change.tasks, taskId);
      const other = this.find(change.tasks, otherId);
      const waits = (task: ProjectTask, previous: ProjectTask) => (task.waitsFor ?? []).some((entry) => entry.waitsForId === previous.id);
      const pair = waits(one, other) ? { task: one, previous: other } : waits(other, one) ? { task: other, previous: one } : null;
      if (!pair) {
        throw new NotFoundException('Dependency not found');
      }
      await change.manager.delete(ProjectTaskDependency, {
        companyId: actor.companyId!,
        taskId: pair.task.id,
        waitsForId: pair.previous.id,
      });
      change.log.push(...this.dependencyEntries(pair.task, pair.previous, false));
      return [];
    });
    return this.board(actor, projectId);
  }

  async restore(actor: AuthUser, projectId: string, dto: RestoreDto): Promise<TaskBoard> {
    const place = await this.editable(actor, projectId);
    await this.change(actor, place, async (change) => {
      for (const entry of dto.tasks) {
        const task = this.find(change.tasks, entry.id);
        if (task.version !== entry.version) {
          throw taskChanged();
        }
        const next = { startDate: entry.startDate ?? null, dueDate: entry.dueDate ?? null };
        this.checkDates(next.startDate, next.dueDate);
        const changes = this.diff({ startDate: task.startDate, dueDate: task.dueDate }, next);
        if (!changes.length) continue;
        await change.manager.update(ProjectTask, { companyId: actor.companyId!, id: task.id }, { ...next, version: () => 'version + 1' });
        change.tasks = change.tasks.map((other) => (other.id === task.id ? { ...other, ...next } : other));
        change.log.push({
          action: 'project_task.update',
          summary: `Undid a date change of task ${task.name} of project ${place.project.code}`,
          entityId: task.id,
          changes,
        });
      }
      for (const entry of dto.subtasks) {
        const task = this.find(change.tasks, entry.taskId);
        const subtask = this.findSubtask(task, entry.id);
        const dueDate = entry.dueDate ?? null;
        if (dueDate === subtask.dueDate) continue;
        const names = new Map(place.team.map((employee) => [employee.id, personName(employee)]));
        if (subtask.assignee) names.set(subtask.assignee.id, personName(subtask.assignee));
        await change.manager.update(ProjectSubtask, { companyId: actor.companyId!, id: subtask.id }, { dueDate });
        change.log.push({
          action: 'project_task.subtask',
          summary: `Undid a date change of subtask ${subtask.name} of task ${task.name}`,
          entityId: task.id,
          changes: [{ field: 'subtask', from: this.subtaskText(subtask, names), to: this.subtaskText({ ...subtask, dueDate }, names) }],
        });
      }
      if (dto.stages.length) {
        const stages = await change.manager.find(ProjectTaskStage, { where: { companyId: actor.companyId!, projectId: place.project.id } });
        const changes: AuditChange[] = [];
        const text = (stage: { name: string; startDate: string; endDate: string }) =>
          `${stage.name} (${stage.startDate.split('-').reverse().join('.')} – ${stage.endDate.split('-').reverse().join('.')})`;
        for (const entry of dto.stages) {
          const stage = stages.find((other) => other.id === entry.id);
          if (!stage) {
            throw new NotFoundException('Stage not found');
          }
          if (stage.version !== entry.version) {
            throw stageChanged();
          }
          if (entry.endDate < entry.startDate) {
            throw new BadRequestException("Stage end can't be earlier than start");
          }
          if (entry.afterStageId && !stages.some((other) => other.id === entry.afterStageId)) {
            throw new NotFoundException('Stage not found');
          }
          const next = {
            startDate: entry.startDate,
            endDate: entry.endDate,
            afterStageId: entry.afterStageId ?? null,
            afterDays: entry.afterStageId ? (entry.afterDays ?? 0) : null,
            durationDays: entry.durationDays ?? null,
          };
          await change.manager.update(ProjectTaskStage, { companyId: actor.companyId!, id: stage.id }, { ...next, version: () => 'version + 1' });
          if (text(stage) !== text({ ...stage, ...next })) {
            changes.push({ field: 'taskStage', from: text(stage), to: text({ ...stage, ...next }) });
          }
        }
        if (changes.length) {
          change.log.push({
            action: 'project.task_stage_update',
            summary: `Undid a stage date change in project ${place.project.code}`,
            entityId: place.project.id,
            changes,
          });
        }
      }
      return [];
    });
    return this.board(actor, projectId);
  }

  async comments(actor: AuthUser, projectId: string, taskId: string): Promise<CommentView[]> {
    const place = await this.place(actor, projectId);
    await this.taskOf(actor, projectId, taskId);
    return this.commentViews(actor, place, taskId);
  }

  async addComment(actor: AuthUser, projectId: string, taskId: string, dto: CommentDto): Promise<CommentView[]> {
    const place = await this.commenting(actor, projectId);
    await this.taskOf(actor, projectId, taskId);
    await this.dataSource.getRepository(ProjectTaskComment).insert({
      companyId: actor.companyId!,
      taskId,
      authorId: actor.employeeId,
      authorName: actor.displayName,
      text: dto.text,
    });
    return this.commentViews(actor, place, taskId);
  }

  async updateComment(actor: AuthUser, projectId: string, taskId: string, commentId: string, dto: CommentDto): Promise<CommentView[]> {
    const place = await this.commenting(actor, projectId);
    await this.taskOf(actor, projectId, taskId);
    const comment = await this.findComment(actor, taskId, commentId);
    if (!this.isAuthor(actor, comment)) {
      throw new ForbiddenException(NOT_ALLOWED);
    }
    if (comment.text !== dto.text) {
      await this.dataSource
        .getRepository(ProjectTaskComment)
        .update({ companyId: actor.companyId!, id: comment.id }, { text: dto.text, editedAt: new Date() });
    }
    return this.commentViews(actor, place, taskId);
  }

  async removeComment(actor: AuthUser, projectId: string, taskId: string, commentId: string): Promise<CommentView[]> {
    const place = await this.commenting(actor, projectId);
    const task = await this.taskOf(actor, projectId, taskId);
    const comment = await this.findComment(actor, taskId, commentId);
    if (!this.isAuthor(actor, comment) && !this.projects.isAdmin(actor)) {
      throw new ForbiddenException(NOT_ALLOWED);
    }
    await this.dataSource.getRepository(ProjectTaskComment).delete({ companyId: actor.companyId!, id: comment.id });
    await this.audit.recordMany(actor, [
      {
        ...this.entry('comment', `Deleted a comment by ${comment.authorName} on task ${task.name}`, task.id, comment.authorName, null),
        source: 'form',
      },
    ]);
    return this.commentViews(actor, place, taskId);
  }

  async history(actor: AuthUser, projectId: string, taskId: string): Promise<AuditLog[]> {
    await this.place(actor, projectId);
    await this.taskOf(actor, projectId, taskId);
    const entries = await this.audit.history(actor, taskId, 'project_task');
    return entries.map((entry) => ({ ...entry, changes: entry.changes ?? [] }));
  }

  mine(actor: AuthUser): Promise<MyTask[]> {
    if (!actor.employeeId) {
      return Promise.resolve([]);
    }
    const columns = `t.status, p.id AS "projectId", p.code AS "projectCode", p.name AS "projectName", s.name AS stage`;
    const joins = `JOIN projects p ON p.company_id = t.company_id AND p.id = t.project_id AND p.status IN ('planned', 'in_progress')
      LEFT JOIN project_task_stages s ON s.company_id = t.company_id AND s.id = t.stage_id`;
    return this.dataSource.query(
      `SELECT * FROM (
         SELECT 'task' AS kind, t.id, t.id AS "taskId", t.name, t.name AS "taskName", t.priority,
                to_char(t.due_date, 'YYYY-MM-DD') AS "dueDate", ${columns}
         FROM project_tasks t
         JOIN project_task_assignees a ON a.company_id = t.company_id AND a.task_id = t.id AND a.employee_id = $2
         ${joins}
         WHERE t.company_id = $1 AND t.status IN ('todo', 'in_progress')
         UNION ALL
         SELECT 'subtask', u.id, t.id, u.name, t.name, u.priority, to_char(u.due_date, 'YYYY-MM-DD'), ${columns}
         FROM project_subtasks u
         JOIN project_tasks t ON t.company_id = u.company_id AND t.id = u.task_id
         ${joins}
         WHERE u.company_id = $1 AND u.assignee_id = $2 AND NOT u.done AND t.status IN ('todo', 'in_progress')
       ) mine
       ORDER BY "dueDate" ASC NULLS LAST, priority DESC NULLS LAST, name`,
      [actor.companyId, actor.employeeId],
    );
  }

  private async change(actor: AuthUser, place: Place, work: (change: Change) => Promise<string[]>): Promise<number> {
    const log: AuditEntry[] = [];
    const moved = await this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT id FROM projects WHERE company_id = $1 AND id = $2 FOR UPDATE', [actor.companyId, place.project.id]);
      const change: Change = { manager, tasks: await this.load(manager, actor, place.project.id), log };
      const check = await work(change);
      const before = new Map(change.tasks.map((task) => [task.id, task]));
      const shifted = shiftTasks(this.shiftable(change.tasks), check);
      for (const { id, startDate, dueDate } of shifted) {
        const task = before.get(id)!;
        await manager.update(ProjectTask, { companyId: actor.companyId!, id }, { startDate, dueDate, version: () => 'version + 1' });
        log.push({
          action: 'project_task.move',
          summary: `Moved the dates of task ${task.name} of project ${place.project.code}: it waits for a task that is due later`,
          entityId: id,
          changes: this.diff({ startDate: task.startDate, dueDate: task.dueDate }, { startDate, dueDate }),
        });
      }
      return shifted.length;
    });
    await this.audit.recordMany(actor, log.map((entry) => ({ ...entry, source: 'form' as const })));
    return moved;
  }

  private load(manager: EntityManager, actor: AuthUser, projectId: string): Promise<ProjectTask[]> {
    return manager.find(ProjectTask, {
      where: { companyId: actor.companyId!, projectId },
      relations: { assignees: { employee: true }, subtasks: { assignee: true }, waitsFor: true },
      relationLoadStrategy: 'query',
      order: { createdAt: 'ASC' },
    });
  }

  private async place(actor: AuthUser, projectId: string): Promise<Place> {
    const project = await this.projects.findEntity(actor, projectId);
    const team = [
      project.manager,
      ...(project.assistants ?? []).map((assistant) => assistant.employee),
      ...(project.members ?? []).map((member) => member.employee),
    ].filter((employee): employee is Employee => !!employee);
    const closed = CLOSED_PROJECT_STATUSES.includes(project.status);
    const editor = this.projects.canEdit(actor, project);
    return {
      project,
      team,
      editor,
      canEdit: editor && !closed,
      onTeam: !!actor.employeeId && team.some((employee) => employee.id === actor.employeeId),
      closed,
    };
  }

  private async editable(actor: AuthUser, projectId: string): Promise<Place> {
    const place = await this.place(actor, projectId);
    if (place.closed && place.editor) {
      throw new ConflictException(PROJECT_CLOSED);
    }
    if (!place.canEdit) {
      throw new ForbiddenException(NOT_ALLOWED);
    }
    return place;
  }

  private async commenting(actor: AuthUser, projectId: string): Promise<Place> {
    const place = await this.place(actor, projectId);
    if (!place.editor && !place.onTeam) {
      throw new ForbiddenException(NOT_ALLOWED);
    }
    return place;
  }

  private async taskOf(actor: AuthUser, projectId: string, taskId: string): Promise<ProjectTask> {
    const task = await this.dataSource.getRepository(ProjectTask).findOneBy({ companyId: actor.companyId!, projectId, id: taskId });
    if (!task) {
      throw new NotFoundException('Task not found');
    }
    return task;
  }

  private find(tasks: ProjectTask[], taskId: string): ProjectTask {
    const task = tasks.find((entry) => entry.id === taskId);
    if (!task) {
      throw new NotFoundException('Task not found');
    }
    return task;
  }

  private findSubtask(task: ProjectTask, subtaskId: string): ProjectSubtask {
    const subtask = (task.subtasks ?? []).find((entry) => entry.id === subtaskId);
    if (!subtask) {
      throw new NotFoundException('Subtask not found');
    }
    return subtask;
  }

  private async findComment(actor: AuthUser, taskId: string, id: string): Promise<ProjectTaskComment> {
    const comment = await this.dataSource.getRepository(ProjectTaskComment).findOneBy({ companyId: actor.companyId!, taskId, id });
    if (!comment) {
      throw new NotFoundException('Comment not found');
    }
    return comment;
  }

  private isAuthor(actor: AuthUser, comment: ProjectTaskComment): boolean {
    return !!actor.employeeId && comment.authorId === actor.employeeId;
  }

  private isAssigned(actor: AuthUser, task: ProjectTask): boolean {
    return !!actor.employeeId && (task.assignees ?? []).some((entry) => entry.employeeId === actor.employeeId);
  }

  private checkDates(startDate: string | null, dueDate: string | null): void {
    if (startDate && dueDate && dueDate < startDate) {
      throw new BadRequestException("The due date can't be earlier than the start");
    }
  }

  private checkPredecessors(tasks: ProjectTask[], task: ProjectTask): void {
    const anchor = task.startDate ?? task.dueDate;
    if (!anchor || !isOpen(task)) return;
    const blocking = (task.waitsFor ?? [])
      .map((entry) => tasks.find((other) => other.id === entry.waitsForId))
      .filter((other): other is ProjectTask => !!other && isOpen(other) && !!other.dueDate && anchor < other.dueDate)
      .sort((a, b) => b.dueDate!.localeCompare(a.dueDate!))[0];
    if (blocking) {
      throw new BadRequestException(
        `The task can't start before ${blocking.name} is due (${blocking.dueDate!.split('-').reverse().join('.')})`,
      );
    }
  }

  private checkPeople(place: Place, ids: string[]): void {
    const active = new Set(place.team.filter((employee) => employee.status === EmployeeStatus.ACTIVE).map((employee) => employee.id));
    if (ids.some((id) => !active.has(id))) {
      throw new BadRequestException('Only active members of the project team can be assigned');
    }
  }

  private async checkStage(manager: EntityManager, place: Place, stageId: string | null): Promise<void> {
    if (
      stageId &&
      !(await manager.existsBy(ProjectTaskStage, { companyId: place.project.companyId, projectId: place.project.id, id: stageId }))
    ) {
      throw new NotFoundException('Stage not found');
    }
  }

  private async saveAssignees(manager: EntityManager, actor: AuthUser, taskId: string, ids: string[]): Promise<void> {
    if (ids.length) {
      await manager.insert(
        ProjectTaskAssignee,
        [...new Set(ids)].map((employeeId) => ({ companyId: actor.companyId!, taskId, employeeId })),
      );
    }
  }

  private async link(actor: AuthUser, change: Change, taskId: string, dto: DependencyDto): Promise<{ task: ProjectTask; previous: ProjectTask }> {
    const [waiting, first] = dto.kind === 'waits_for' ? [taskId, dto.taskId] : [dto.taskId, taskId];
    const task = this.find(change.tasks, waiting);
    const previous = this.find(change.tasks, first);
    if ((task.waitsFor ?? []).some((entry) => entry.waitsForId === previous.id)) {
      throw new ConflictException('These tasks are already linked');
    }
    if (waitsOn(this.shiftable(change.tasks), previous.id, task.id)) {
      throw new ConflictException('Tasks would wait for each other in a circle');
    }
    const row = change.manager.create(ProjectTaskDependency, { companyId: actor.companyId!, taskId: task.id, waitsForId: previous.id });
    await change.manager.insert(ProjectTaskDependency, row);
    change.tasks = change.tasks.map((entry) => (entry.id === task.id ? { ...entry, waitsFor: [...(entry.waitsFor ?? []), row] } : entry));
    return { task, previous };
  }

  private dependencyEntries(task: ProjectTask, previous: ProjectTask, added: boolean): AuditEntry[] {
    const line = (field: string, name: string): AuditChange => ({ field, from: added ? null : name, to: added ? name : null });
    const summary = `Task ${task.name} ${added ? 'now waits' : 'no longer waits'} for ${previous.name}`;
    return [
      { action: 'project_task.dependency', summary, entityId: task.id, changes: [line('waitsFor', previous.name)] },
      { action: 'project_task.dependency', summary, entityId: previous.id, changes: [line('blocks', task.name)] },
    ];
  }

  private entry(kind: 'subtask' | 'comment', summary: string, entityId: string, from: string | null, to: string | null): AuditEntry {
    return { action: `project_task.${kind}`, summary, entityId, changes: [{ field: kind, from, to }] };
  }

  private subtaskColumns(actor: AuthUser, taskId: string, dto: CreateSubtaskDto, position: number) {
    return {
      companyId: actor.companyId!,
      taskId,
      name: dto.name,
      done: dto.done ?? false,
      assigneeId: dto.assigneeId ?? null,
      dueDate: dto.dueDate ?? null,
      priority: dto.priority ?? null,
      position,
    };
  }

  private subtaskText(
    subtask: Pick<ProjectSubtask, 'name' | 'done' | 'assigneeId' | 'dueDate'>,
    names: Map<string, string>,
  ): string {
    const details = [
      subtask.assigneeId ? names.get(subtask.assigneeId) : null,
      subtask.dueDate ? subtask.dueDate.split('-').reverse().join('.') : null,
    ].filter(Boolean);
    return `${subtask.done ? '☑' : '☐'} ${subtask.name}${details.length ? ` (${details.join(', ')})` : ''}`;
  }

  private snapshot(
    task: Pick<ProjectTask, 'name' | 'description' | 'status' | 'priority' | 'startDate' | 'dueDate' | 'stageId'>,
    stages: Map<string, string>,
  ): Record<string, string | null> {
    return {
      name: task.name,
      description: task.description,
      status: STATUS_NAMES[task.status],
      priority: task.priority ? PRIORITY_NAMES[task.priority] : null,
      startDate: task.startDate,
      dueDate: task.dueDate,
      stage: task.stageId ? (stages.get(task.stageId) ?? null) : null,
    };
  }

  private diff(before: Record<string, string | null>, after: Record<string, string | null>): AuditChange[] {
    return Object.keys(after)
      .filter((field) => before[field] !== after[field])
      .map((field) => ({ field, from: before[field], to: after[field] }));
  }

  private shiftable(tasks: ProjectTask[]): ShiftTask[] {
    return tasks.map(({ id, status, startDate, dueDate, waitsFor }) => ({
      id,
      status,
      startDate,
      dueDate,
      waitsFor: (waitsFor ?? []).map((entry) => entry.waitsForId),
    }));
  }

  private async commentViews(actor: AuthUser, place: Place, taskId: string): Promise<CommentView[]> {
    const comments = await this.dataSource
      .getRepository(ProjectTaskComment)
      .find({ where: { companyId: actor.companyId!, taskId }, order: { createdAt: 'ASC' } });
    const writes = place.editor || place.onTeam;
    return comments.map((comment) => ({
      id: comment.id,
      authorName: comment.authorName,
      text: comment.text,
      createdAt: comment.createdAt,
      editedAt: comment.editedAt,
      canEdit: writes && this.isAuthor(actor, comment),
      canDelete: writes && (this.isAuthor(actor, comment) || this.projects.isAdmin(actor)),
    }));
  }

  private async toBoard(actor: AuthUser, place: Place): Promise<TaskBoard> {
    const projectId = place.project.id;
    const tasks = await this.load(this.dataSource.manager, actor, projectId);
    const counts: { task_id: string; count: number }[] = await this.dataSource.query(
      `SELECT c.task_id, count(*)::int AS count FROM project_task_comments c
       JOIN project_tasks t ON t.company_id = c.company_id AND t.id = c.task_id
       WHERE c.company_id = $1 AND t.project_id = $2 GROUP BY c.task_id`,
      [actor.companyId, projectId],
    );
    const comments = new Map(counts.map((row) => [row.task_id, row.count]));
    const person = (employee: Employee): TaskPerson => ({ id: employee.id, name: personName(employee) });
    const byName = (a: TaskPerson, b: TaskPerson) => a.name.localeCompare(b.name);
    return {
      tasks: tasks.map((task) => ({
        id: task.id,
        name: task.name,
        description: task.description,
        status: task.status,
        priority: task.priority,
        startDate: task.startDate,
        dueDate: task.dueDate,
        stageId: task.stageId,
        assignees: (task.assignees ?? []).map((entry) => person(entry.employee!)).sort(byName),
        subtasks: [...(task.subtasks ?? [])]
          .sort((a, b) => a.position - b.position || a.createdAt.getTime() - b.createdAt.getTime())
          .map((subtask) => ({
            id: subtask.id,
            name: subtask.name,
            done: subtask.done,
            assignee: subtask.assignee ? person(subtask.assignee) : null,
            dueDate: subtask.dueDate,
            priority: subtask.priority,
          })),
        waitsFor: (task.waitsFor ?? []).map((entry) => entry.waitsForId),
        comments: comments.get(task.id) ?? 0,
        createdByName: task.createdByName,
        createdAt: task.createdAt,
        version: task.version,
      })),
      people: place.team.filter((employee) => employee.status === EmployeeStatus.ACTIVE).map(person).sort(byName),
      self: actor.employeeId,
      canEdit: place.canEdit,
      closed: place.closed,
      canComment: place.editor || place.onTeam,
      taskId: null,
      moved: 0,
    };
  }
}
