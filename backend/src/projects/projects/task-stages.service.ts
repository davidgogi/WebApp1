import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuditChange } from '../../audit/audit-log.entity.js';
import { AuditService } from '../../audit/audit.service.js';
import { AuthUser } from '../../auth/auth-user.js';
import { ProjectTask } from '../tasks/project-task.entity.js';
import { addDays } from '../templates/stage-rules.js';
import { TaskStageDto } from './dto/project.dto.js';
import { CLOSED_PROJECT_STATUSES, PROJECT_CLOSED } from './project-status.enum.js';
import { ProjectTaskStage } from './project-task-stage.entity.js';
import { Project } from './project.entity.js';
import { ProjectsService, ProjectView } from './projects.service.js';

type Plan = Pick<ProjectTaskStage, 'id' | 'name' | 'startDate' | 'endDate' | 'afterStageId' | 'afterDays' | 'durationDays'>;

const DAY = 24 * 60 * 60 * 1000;

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY);
}

function orderedTaskStages<T extends { position: number; createdAt: Date }>(stages: T[]): T[] {
  return [...stages].sort((a, b) => a.position - b.position || a.createdAt.getTime() - b.createdAt.getTime());
}

/** A later stage moves only when the rule would put its start later than it is now, never earlier. */
export function pushDependents(stages: Plan[]): Plan[] {
  const ends = new Map<string, string>();
  return stages.map((stage) => {
    let next = stage;
    const previousEnd = stage.afterStageId ? ends.get(stage.afterStageId) : undefined;
    if (previousEnd !== undefined) {
      const earliest = addDays(previousEnd, stage.afterDays ?? 0);
      if (stage.startDate < earliest) {
        const shift = daysBetween(stage.startDate, earliest);
        next = {
          ...stage,
          startDate: earliest,
          endDate: stage.durationDays ? addDays(earliest, stage.durationDays - 1) : addDays(stage.endDate, shift),
        };
      }
    }
    ends.set(next.id, next.endDate);
    return next;
  });
}

@Injectable()
export class TaskStagesService {
  constructor(
    private readonly projects: ProjectsService,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  async add(actor: AuthUser, projectId: string, dto: TaskStageDto): Promise<ProjectView> {
    const project = await this.editable(actor, projectId);
    const stages = orderedTaskStages(project.taskStages ?? []);
    const plan = this.plan(dto, stages, null);
    const last = Math.max(0, ...stages.map((stage) => stage.position));
    await this.dataSource.getRepository(ProjectTaskStage).save({
      companyId: actor.companyId!,
      projectId: project.id,
      ...this.columns(plan),
      position: last + 1,
    });
    await this.record(actor, project, 'project.task_stage_add', `Added task stage ${plan.name} to project ${project.code}`, [
      { field: 'taskStage', from: null, to: this.text(plan) },
    ]);
    return this.projects.get(actor, projectId);
  }

  async update(actor: AuthUser, projectId: string, stageId: string, dto: TaskStageDto): Promise<ProjectView> {
    const project = await this.editable(actor, projectId);
    const stages = orderedTaskStages(project.taskStages ?? []);
    const stage = this.find(stages, stageId);
    const plan = this.plan(dto, stages, stage);
    const planned = pushDependents(stages.map((entry) => (entry.id === stage.id ? plan : entry)));
    const changes: AuditChange[] = [];
    await this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT id FROM projects WHERE company_id = $1 AND id = $2 FOR UPDATE', [actor.companyId, project.id]);
      const fresh = await manager.find(ProjectTaskStage, { where: { companyId: actor.companyId!, projectId: project.id } });
      const versions = new Map(fresh.map((entry) => [entry.id, entry.version]));
      if (
        (dto.version !== undefined && versions.get(stage.id) !== dto.version) ||
        stages.some((entry) => versions.get(entry.id) !== entry.version)
      ) {
        throw new ConflictException({
          statusCode: 409,
          code: 'STAGE_CHANGED',
          message: 'The stage was changed by another user. Refresh the page and try again',
        });
      }
      for (const [index, next] of planned.entries()) {
        const before = stages[index];
        const changed =
          next.name !== before.name ||
          next.startDate !== before.startDate ||
          next.endDate !== before.endDate ||
          next.afterStageId !== before.afterStageId ||
          next.afterDays !== before.afterDays ||
          next.durationDays !== before.durationDays;
        if (!changed) continue;
        await manager.update(ProjectTaskStage, { companyId: actor.companyId!, id: before.id }, { ...this.columns(next), version: () => 'version + 1' });
        const from = this.text(before);
        const to = this.text(next);
        if (from !== to) changes.push({ field: 'taskStage', from, to });
      }
    });
    if (changes.length) {
      await this.record(actor, project, 'project.task_stage_update', `Changed task stage ${plan.name} of project ${project.code}`, changes);
    }
    return this.projects.get(actor, projectId);
  }

  async remove(actor: AuthUser, projectId: string, stageId: string, moveToStageId?: string): Promise<ProjectView> {
    const project = await this.editable(actor, projectId);
    const stages = project.taskStages ?? [];
    const stage = this.find(stages, stageId);
    const target = moveToStageId ? this.find(stages, moveToStageId) : null;
    if (target?.id === stage.id) {
      throw new BadRequestException('Choose another stage for the tasks');
    }
    await this.dataSource.transaction(async (manager) => {
      await manager.update(
        ProjectTaskStage,
        { companyId: actor.companyId!, projectId: project.id, afterStageId: stage.id },
        { afterStageId: null, afterDays: null },
      );
      await manager.update(
        ProjectTask,
        { companyId: actor.companyId!, projectId: project.id, stageId: stage.id },
        { stageId: target?.id ?? null },
      );
      await manager.delete(ProjectTaskStage, { companyId: actor.companyId!, id: stage.id });
    });
    await this.record(actor, project, 'project.task_stage_remove', `Removed task stage ${stage.name} from project ${project.code}`, [
      { field: 'taskStage', from: this.text(stage), to: null },
    ]);
    return this.projects.get(actor, projectId);
  }

  async order(actor: AuthUser, projectId: string, ids: string[]): Promise<ProjectView> {
    const project = await this.editable(actor, projectId);
    const stages = orderedTaskStages(project.taskStages ?? []);
    const byId = new Map(stages.map((stage) => [stage.id, stage]));
    if (ids.length !== stages.length || new Set(ids).size !== ids.length || ids.some((id) => !byId.has(id))) {
      throw new BadRequestException('The list of stages changed. Reload the page');
    }
    const seen = new Set<string>();
    for (const id of ids) {
      const after = byId.get(id)!.afterStageId;
      if (after && !seen.has(after)) {
        throw new BadRequestException("A stage can't move above the stage it comes after");
      }
      seen.add(id);
    }
    const before = stages.map((stage) => stage.name).join(', ');
    const after = ids.map((id) => byId.get(id)!.name).join(', ');
    if (before === after && ids.every((id, index) => stages[index].id === id)) {
      return this.projects.get(actor, projectId);
    }
    await this.dataSource.transaction(async (manager) => {
      for (const [index, id] of ids.entries()) {
        await manager.update(ProjectTaskStage, { companyId: actor.companyId!, id }, { position: index + 1 });
      }
    });
    await this.record(actor, project, 'project.task_stage_order', `Reordered the task stages of project ${project.code}`, [
      { field: 'taskStageOrder', from: before, to: after },
    ]);
    return this.projects.get(actor, projectId);
  }

  private async editable(actor: AuthUser, projectId: string): Promise<Project> {
    const project = await this.projects.findEditable(actor, projectId);
    if (CLOSED_PROJECT_STATUSES.includes(project.status)) {
      throw new ConflictException(PROJECT_CLOSED);
    }
    return project;
  }

  private plan(dto: TaskStageDto, stages: ProjectTaskStage[], stage: ProjectTaskStage | null): Plan {
    let startDate: string;
    let afterStageId: string | null = null;
    let afterDays: number | null = null;
    if (dto.afterStageId) {
      const index = stage ? stages.findIndex((entry) => entry.id === stage.id) : stages.length;
      const previous = stages.slice(0, index).find((entry) => entry.id === dto.afterStageId);
      if (!previous) {
        throw new BadRequestException('Choose one of the stages above');
      }
      if (dto.afterDays === undefined || dto.afterDays === null) {
        throw new BadRequestException('Enter the days, from 0 to 365');
      }
      afterStageId = previous.id;
      afterDays = dto.afterDays;
      startDate = addDays(previous.endDate, afterDays);
    } else if (dto.startDate) {
      startDate = dto.startDate;
    } else {
      throw new BadRequestException('Enter the start date');
    }
    let endDate: string;
    let durationDays: number | null = null;
    if (dto.durationDays) {
      durationDays = dto.durationDays;
      endDate = addDays(startDate, durationDays - 1);
    } else if (dto.endDate) {
      endDate = dto.endDate;
      if (endDate < startDate) {
        throw new BadRequestException("Stage end can't be earlier than start");
      }
    } else {
      throw new BadRequestException('Enter the end date');
    }
    return { id: stage?.id ?? '', name: dto.name, startDate, endDate, afterStageId, afterDays, durationDays };
  }

  private columns(plan: Plan): Omit<Plan, 'id'> {
    const { id, ...columns } = plan;
    void id;
    return columns;
  }

  private find(stages: ProjectTaskStage[], stageId: string): ProjectTaskStage {
    const stage = stages.find((entry) => entry.id === stageId);
    if (!stage) {
      throw new NotFoundException('Stage not found');
    }
    return stage;
  }

  private text(stage: { name: string; startDate: string; endDate: string }): string {
    const date = (value: string) => value.split('-').reverse().join('.');
    return `${stage.name} (${date(stage.startDate)} – ${date(stage.endDate)})`;
  }

  private record(actor: AuthUser, project: Project, action: string, summary: string, changes: AuditChange[]): Promise<void> {
    return this.audit.record(actor, action, summary, undefined, { entityId: project.id, source: 'form', changes });
  }
}
