import { DatePipe } from '@angular/common';
import { DateInput } from '../../../../shared/date-input/date-input';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, HostListener, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ChevronDown, ChevronRight, Ellipsis, GripVertical, LucideAngularModule, TriangleAlert } from 'lucide-angular';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { Modal } from '../../../../shared/modal/modal';
import { Project, TaskStage, TaskStagePayload } from '../project.model';
import { ProjectService } from '../project.service';
import { TaskRows } from '../tasks/task-rows/task-rows';
import { Task } from '../tasks/task.model';
import { TaskStore } from '../tasks/task-store';

type StartMode = 'date' | 'after';
type EndMode = 'date' | 'duration';

const NO_STAGE = 'none';
const CANCELLED = 'cancelled';

function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function validDays(value: number | null, min: number): value is number {
  return value !== null && Number.isInteger(value) && value >= min && value <= 365;
}

@Component({
  selector: 'app-task-stages',
  imports: [DateInput, DatePipe, FormsModule, LucideAngularModule, Modal, TaskRows, TranslatePipe],
  templateUrl: './task-stages.html',
  styleUrl: './task-stages.css',
})
export class TaskStages {
  readonly project = input.required<Project>();
  readonly changed = output<Project>();

  private readonly projectService = inject(ProjectService);
  private readonly i18n = inject(I18nService);
  protected readonly store = inject(TaskStore);

  protected readonly GripIcon = GripVertical;
  protected readonly OpenIcon = ChevronDown;
  protected readonly ClosedIcon = ChevronRight;
  protected readonly MenuIcon = Ellipsis;
  protected readonly WarningIcon = TriangleAlert;
  protected readonly noStage = NO_STAGE;
  protected readonly cancelled = CANCELLED;

  protected readonly order = signal<string[] | null>(null);
  protected readonly stages = computed(() => {
    const list = this.project().taskStages;
    const order = this.order();
    if (!order) return list;
    const byId = new Map(list.map((stage) => [stage.id, stage]));
    return order.map((id) => byId.get(id)).filter((stage): stage is TaskStage => !!stage);
  });
  protected readonly collapsed = signal<ReadonlySet<string>>(new Set([CANCELLED]));
  protected readonly dropTarget = signal<string | null>(null);
  protected readonly groups = computed(() => {
    const groups = new Map<string, Task[]>([...this.stages().map((stage) => stage.id), NO_STAGE, CANCELLED].map((id) => [id, []]));
    for (const task of this.store.shown()) {
      groups.get(task.status === 'cancelled' ? CANCELLED : (task.stageId ?? NO_STAGE))?.push(task);
    }
    return groups;
  });
  protected readonly menuFor = signal<string | null>(null);
  protected readonly dragging = signal<string | null>(null);
  protected readonly dragBlocked = signal(false);

  protected readonly formOpen = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly name = signal('');
  protected readonly startMode = signal<StartMode>('date');
  protected readonly startDate = signal('');
  protected readonly afterStageId = signal('');
  protected readonly afterDays = signal<number | null>(1);
  protected readonly endMode = signal<EndMode>('duration');
  protected readonly endDate = signal('');
  protected readonly durationDays = signal<number | null>(1);
  protected readonly tried = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected readonly deleting = signal<TaskStage | null>(null);
  protected readonly deleteError = signal('');
  protected readonly moveTo = signal('');
  protected readonly deletingTasks = computed(() => {
    const stage = this.deleting();
    return stage ? this.store.tasks().filter((task) => task.stageId === stage.id).length : 0;
  });

  protected readonly readOnly = computed(() => !this.store.canEdit());

  protected readonly stagesAbove = computed(() => {
    const list = this.stages();
    const id = this.editingId();
    const index = id ? list.findIndex((stage) => stage.id === id) : list.length;
    return list.slice(0, index < 0 ? list.length : index);
  });

  protected readonly computedStart = computed(() => {
    if (this.startMode() === 'date') return this.startDate() || null;
    const previous = this.stagesAbove().find((stage) => stage.id === this.afterStageId());
    const days = this.afterDays();
    return previous && validDays(days, 0) ? addDays(previous.endDate, days) : null;
  });

  protected readonly computedEnd = computed(() => {
    if (this.endMode() === 'date') return this.endDate() || null;
    const start = this.computedStart();
    const days = this.durationDays();
    return start && validDays(days, 1) ? addDays(start, days - 1) : null;
  });

  protected readonly problems = computed(() => {
    const problems: Partial<Record<'name' | 'startDate' | 'afterStage' | 'afterDays' | 'endDate' | 'duration', string>> = {};
    if (!this.name().trim()) problems.name = 'Enter the stage name';
    if (this.startMode() === 'date') {
      if (!this.startDate()) problems.startDate = 'Enter the start date';
    } else {
      if (!this.afterStageId()) problems.afterStage = 'Choose the stage';
      if (!validDays(this.afterDays(), 0)) problems.afterDays = 'Enter the days, from 0 to 365';
    }
    if (this.endMode() === 'date') {
      const start = this.computedStart();
      if (!this.endDate()) problems.endDate = 'Enter the end date';
      else if (start && this.endDate() < start) problems.endDate = "Stage end can't be earlier than start";
    } else if (!validDays(this.durationDays(), 1)) {
      problems.duration = 'Enter the duration, from 1 to 365 days';
    }
    return problems;
  });

  protected readonly dependents = computed(() => {
    const stage = this.deleting();
    return stage ? this.stages().filter((entry) => entry.afterStageId === stage.id) : [];
  });

  @HostListener('document:click')
  protected closeMenu(): void {
    this.menuFor.set(null);
  }

  protected readonly quoted = (stage: TaskStage) => `"${stage.name}"`;

  protected problem(field: keyof ReturnType<typeof this.problems>): string | undefined {
    return this.tried() ? this.problems()[field] : undefined;
  }

  protected toggle(id: string): void {
    this.collapsed.update((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  protected tasksOf(id: string): Task[] {
    return this.groups().get(id) ?? [];
  }

  protected visible(id: string): boolean {
    return !this.store.filtering() || this.tasksOf(id).length > 0;
  }

  protected taskOver(event: DragEvent, id: string): void {
    if (!this.store.dragging()) return;
    event.preventDefault();
    this.dropTarget.set(id);
  }

  protected taskDrop(event: DragEvent, id: string): void {
    const task = this.store.task(this.store.dragging() ?? '');
    this.dropTarget.set(null);
    if (!task) return;
    event.preventDefault();
    this.store.dragging.set(null);
    const stageId = id === NO_STAGE ? null : id;
    if (task.stageId !== stageId) this.store.patch(task, { stageId });
  }

  protected openMenu(event: MouseEvent, stage: TaskStage): void {
    event.stopPropagation();
    this.menuFor.set(this.menuFor() === stage.id ? null : stage.id);
  }

  protected previous(stage: TaskStage): TaskStage | undefined {
    return stage.afterStageId ? this.stages().find((entry) => entry.id === stage.afterStageId) : undefined;
  }

  protected laterThanRule(stage: TaskStage): boolean {
    const previous = this.previous(stage);
    return !!previous && stage.startDate > addDays(previous.endDate, stage.afterDays ?? 0);
  }

  protected outside(stage: TaskStage): boolean {
    const { startDate, endDate } = this.project();
    return stage.startDate < startDate || (!!endDate && stage.endDate > endDate);
  }

  startAdd(): void {
    const last = this.stages().at(-1);
    this.open(null, '', last ? 'after' : 'date', '', last?.id ?? '', 1, 'duration', '', 1);
  }

  protected openStage(stage: TaskStage): void {
    this.menuFor.set(null);
    this.open(
      stage.id,
      stage.name,
      stage.afterStageId ? 'after' : 'date',
      stage.startDate,
      stage.afterStageId ?? '',
      stage.afterDays ?? 1,
      stage.durationDays ? 'duration' : 'date',
      stage.endDate,
      stage.durationDays ?? 1,
    );
  }

  protected setStartMode(mode: StartMode): void {
    if (mode === 'date' && !this.startDate()) this.startDate.set(this.computedStart() ?? '');
    if (mode === 'after' && !this.afterStageId()) this.afterStageId.set(this.stagesAbove().at(-1)?.id ?? '');
    this.startMode.set(mode);
  }

  protected setEndMode(mode: EndMode): void {
    if (mode === 'date' && !this.endDate()) this.endDate.set(this.computedEnd() ?? '');
    this.endMode.set(mode);
  }

  protected closeForm(): void {
    this.formOpen.set(false);
  }

  protected save(): void {
    this.tried.set(true);
    if (this.readOnly() || Object.keys(this.problems()).length) return;
    const after = this.startMode() === 'after';
    const duration = this.endMode() === 'duration';
    const id = this.editingId();
    const payload: TaskStagePayload = {
      ...(id ? { version: this.project().taskStages.find((stage) => stage.id === id)?.version } : {}),
      name: this.name().trim(),
      startDate: after ? null : this.startDate(),
      afterStageId: after ? this.afterStageId() : null,
      afterDays: after ? this.afterDays() : null,
      endDate: duration ? null : this.endDate(),
      durationDays: duration ? this.durationDays() : null,
    };
    const project = this.project();
    const before = new Map(project.taskStages.map((stage) => [stage.id, stage]));
    this.busy.set(true);
    this.error.set('');
    (id ? this.projectService.updateTaskStage(project.id, id, payload) : this.projectService.addTaskStage(project.id, payload)).subscribe({
      next: (saved) => {
        this.busy.set(false);
        this.formOpen.set(false);
        const moved = saved.taskStages.filter((stage) => {
          const old = before.get(stage.id);
          return stage.id !== id && !!old && (old.startDate !== stage.startDate || old.endDate !== stage.endDate);
        }).length;
        this.toast(
          moved
            ? this.i18n.t('Stage "{name}" saved. Dependent stages moved: {count}', { name: payload.name, count: moved })
            : this.i18n.t('Stage "{name}" saved', { name: payload.name }),
        );
        this.changed.emit(saved);
      },
      error: (error: HttpErrorResponse) => {
        this.busy.set(false);
        if (error.status === 409 && error.error?.code === 'STAGE_CHANGED') {
          this.formOpen.set(false);
          this.store.failed(error);
          return;
        }
        this.error.set(this.messageOf(error));
      },
    });
  }

  protected askDelete(stage: TaskStage): void {
    this.menuFor.set(null);
    this.deleteError.set('');
    this.moveTo.set('');
    this.deleting.set(stage);
  }

  protected confirmDelete(): void {
    const stage = this.deleting();
    if (!stage) return;
    this.busy.set(true);
    this.projectService.removeTaskStage(this.project().id, stage.id, this.moveTo()).subscribe({
      next: (saved) => {
        this.busy.set(false);
        this.deleting.set(null);
        this.toast(this.i18n.t('Stage "{name}" deleted', { name: stage.name }));
        this.changed.emit(saved);
      },
      error: (error: HttpErrorResponse) => {
        this.busy.set(false);
        this.deleteError.set(this.messageOf(error));
      },
    });
  }

  protected dragStart(event: DragEvent, stage: TaskStage): void {
    this.dragging.set(stage.id);
    this.order.set(this.stages().map((entry) => entry.id));
    event.dataTransfer?.setData('text/plain', stage.id);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }

  protected dragOver(event: DragEvent, target: TaskStage): void {
    const id = this.dragging();
    if (!id) return;
    event.preventDefault();
    if (id === target.id) return;
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const below = event.clientY > box.top + box.height / 2;
    const list = this.stages();
    const moving = list.find((stage) => stage.id === id)!;
    const order = list.filter((stage) => stage.id !== id);
    order.splice(order.findIndex((stage) => stage.id === target.id) + (below ? 1 : 0), 0, moving);
    if (order.every((stage, index) => stage === list[index])) return;
    if (this.brokenLinks(order) > this.brokenLinks(list)) {
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'none';
      this.dragBlocked.set(true);
      return;
    }
    this.dragBlocked.set(false);
    this.order.set(order.map((stage) => stage.id));
  }

  protected dragEnd(): void {
    const order = this.order();
    const project = this.project();
    this.dragging.set(null);
    this.dragBlocked.set(false);
    if (!order || order.every((id, index) => project.taskStages[index]?.id === id)) {
      this.order.set(null);
      return;
    }
    this.projectService.orderTaskStages(project.id, order).subscribe({
      next: (saved) => {
        this.order.set(null);
        this.changed.emit(saved);
      },
      error: (error: HttpErrorResponse) => {
        this.order.set(null);
        this.toast(this.i18n.t(this.messageOf(error)), true);
      },
    });
  }

  private brokenLinks(order: TaskStage[]): number {
    const position = new Map(order.map((stage, index) => [stage.id, index]));
    return order.filter((stage, index) => {
      const above = stage.afterStageId ? position.get(stage.afterStageId) : undefined;
      return above !== undefined && above >= index;
    }).length;
  }

  private open(
    id: string | null,
    name: string,
    startMode: StartMode,
    startDate: string,
    afterStageId: string,
    afterDays: number,
    endMode: EndMode,
    endDate: string,
    durationDays: number,
  ): void {
    this.editingId.set(id);
    this.name.set(name);
    this.startMode.set(startMode);
    this.startDate.set(startDate);
    this.afterStageId.set(afterStageId);
    this.afterDays.set(afterDays);
    this.endMode.set(endMode);
    this.endDate.set(endDate);
    this.durationDays.set(durationDays);
    this.tried.set(false);
    this.error.set('');
    this.formOpen.set(true);
    setTimeout(() => document.getElementById('taskStageName')?.focus());
  }

  private toast(text: string, error = false): void {
    this.store.toast(text, error);
  }

  private messageOf(error: HttpErrorResponse): string {
    const message = error.error?.message;
    return Array.isArray(message) ? message.join(', ') : typeof message === 'string' ? message : "The change couldn't be saved. Try again";
  }
}
