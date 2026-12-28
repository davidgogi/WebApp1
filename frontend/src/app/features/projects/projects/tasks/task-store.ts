import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { daysBetween, today } from '../../../../core/dates';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { MyTasksService } from '../../../../shared/my-tasks/my-tasks.service';
import { Project, TaskStage } from '../project.model';
import { ProjectService } from '../project.service';
import {
  FieldNote,
  NewTask,
  SubtaskChange,
  TASK_STATUSES,
  Task,
  TaskBoardData,
  TaskChange,
  TaskDependency,
  TaskStatus,
  byDue,
  isOpen,
} from './task.model';
import { TaskService } from './task.service';

export type ToastKind = 'ok' | 'error' | 'info';

export interface ToastAction {
  label: string;
  run: () => void;
}

export interface Toast {
  id: number;
  text: string;
  kind: ToastKind;
  action?: ToastAction;
}

export interface TaskSeed {
  stageId: string | null;
  status: TaskStatus;
}

export type StageState = 'planned' | 'in_progress' | 'completed';

const TOAST_MS = 4000;
const UNDO_MS = 8000;
const CONFLICTS = new Set(['TASK_CHANGED', 'STAGE_CHANGED']);
export const NONE = 'none';

@Injectable()
export class TaskStore {
  private readonly service = inject(TaskService);
  private readonly i18n = inject(I18nService);
  private readonly myTasks = inject(MyTasksService);
  private readonly projects = inject(ProjectService);

  onProject: ((project: Project) => void) | null = null;
  conflictText = 'The record was changed by another user. The tasks were updated';

  readonly project = signal<Project | null>(null);
  readonly board = signal<TaskBoardData | null>(null);
  readonly loadError = signal('');
  readonly toasts = signal<Toast[]>([]);
  readonly view = signal<'table' | 'board'>('table');

  readonly search = signal('');
  readonly onlyMine = signal(false);
  readonly assignee = signal('');
  readonly priority = signal('');
  readonly stage = signal('');

  readonly selectedId = signal<string | null>(null);
  readonly seed = signal<TaskSeed | null>(null);
  readonly dragging = signal<string | null>(null);
  readonly waiting = signal<{ task: Task; change: TaskChange } | null>(null);
  readonly deleting = signal<Task | null>(null);
  readonly saving = signal(false);

  readonly tasks = computed(() => this.board()?.tasks ?? []);
  readonly people = computed(() => this.board()?.people ?? []);
  readonly stages = computed(() => this.project()?.taskStages ?? []);
  readonly canEdit = computed(() => this.board()?.canEdit ?? false);
  readonly closed = computed(() => this.board()?.closed ?? false);
  readonly canComment = computed(() => this.board()?.canComment ?? false);
  readonly selected = computed(() => this.tasks().find((task) => task.id === this.selectedId()) ?? null);
  readonly filtering = computed(
    () => !!(this.search().trim() || this.onlyMine() || this.assignee() || this.priority() || this.stage()),
  );
  private readonly byId = computed(() => new Map(this.tasks().map((task) => [task.id, task])));

  readonly shown = computed(() => {
    const words = this.search().trim().toLocaleLowerCase();
    const self = this.board()?.self;
    const assignee = this.assignee();
    const has = (task: Task, id: string) =>
      task.assignees.some((person) => person.id === id) || task.subtasks.some((subtask) => subtask.assignee?.id === id);
    return this.tasks()
      .filter(
        (task) =>
          (!words || task.name.toLocaleLowerCase().includes(words)) &&
          (!this.onlyMine() || (!!self && has(task, self))) &&
          (!assignee || (assignee === NONE ? !task.assignees.length : has(task, assignee))) &&
          (!this.priority() || (task.priority ?? NONE) === this.priority()) &&
          (!this.stage() || (task.stageId ?? NONE) === this.stage()),
      )
      .sort(byDue);
  });

  readonly sequence = computed(() => {
    const shown = this.shown();
    if (this.view() === 'board') {
      return TASK_STATUSES.flatMap((status) => shown.filter((task) => task.status === status));
    }
    const groups = [...this.stages().map((stage) => stage.id), null];
    return [
      ...groups.flatMap((id) => shown.filter((task) => task.status !== 'cancelled' && task.stageId === id)),
      ...shown.filter((task) => task.status === 'cancelled'),
    ];
  });

  private toastId = 0;
  private readonly queue: (() => void)[] = [];
  private sending = false;

  load(project: Project): void {
    this.project.set(project);
    const selected = this.selectedId();
    this.service.board(project.id).subscribe({
      next: (board) => {
        this.loadError.set('');
        this.board.set(board);
        if (selected && selected === this.selectedId() && !board.tasks.some((task) => task.id === selected)) {
          this.selectedId.set(null);
        }
      },
      error: (error: HttpErrorResponse) => this.loadError.set(this.messageOf(error)),
    });
  }

  clearFilters(): void {
    this.search.set('');
    this.onlyMine.set(false);
    this.assignee.set('');
    this.priority.set('');
    this.stage.set('');
  }

  open(task: Task): void {
    this.seed.set(null);
    this.selectedId.set(task.id);
  }

  startNew(seed: Partial<TaskSeed> = {}): void {
    this.selectedId.set(null);
    this.seed.set({ stageId: null, status: 'todo', ...seed });
  }

  closePanel(): void {
    this.selectedId.set(null);
    this.seed.set(null);
  }

  task(id: string): Task | undefined {
    return this.byId().get(id);
  }

  stageOf(task: { stageId: string | null }): TaskStage | undefined {
    return this.stages().find((stage) => stage.id === task.stageId);
  }

  unfinishedBefore(task: Task): Task[] {
    return isOpen(task)
      ? task.waitsFor.map((id) => this.task(id)).filter((previous): previous is Task => !!previous && isOpen(previous))
      : [];
  }

  blockedBy(task: Task): Task[] {
    return this.tasks().filter((other) => other.waitsFor.includes(task.id));
  }

  waitsOn(task: Task, targetId: string): boolean {
    const seen = new Set<string>();
    const queue = [task.id];
    while (queue.length) {
      const id = queue.pop()!;
      if (id === targetId) return true;
      if (seen.has(id)) continue;
      seen.add(id);
      queue.push(...(this.task(id)?.waitsFor ?? []));
    }
    return false;
  }

  isMine(task: Task): boolean {
    const self = this.board()?.self;
    return this.canComment() && !!self && task.assignees.some((person) => person.id === self);
  }

  canSetStatus(task: Task): boolean {
    return !this.closed() && (this.canEdit() || this.isMine(task));
  }

  canTick(task: Task, assigneeId: string | undefined): boolean {
    const self = this.board()?.self;
    return this.canSetStatus(task) || (!this.closed() && this.canComment() && !!self && assigneeId === self);
  }

  progress(stageId: string): { done: number; total: number; state: StageState } {
    const tasks = this.tasks().filter((task) => task.stageId === stageId && task.status !== 'cancelled');
    const done = tasks.filter((task) => task.status === 'completed').length;
    const started = done > 0 || tasks.some((task) => task.status === 'in_progress');
    return {
      done,
      total: tasks.length,
      state: tasks.length && done === tasks.length ? 'completed' : started ? 'in_progress' : 'planned',
    };
  }

  overdue(date: string | null): FieldNote | null {
    const now = today();
    if (!date || date >= now) return null;
    const days = daysBetween(date, now);
    const text = this.i18n.t(days === 1 ? 'The deadline passed 1 day ago' : 'The deadline passed {days} days ago', { days });
    return { short: text, full: text, overdue: true };
  }

  notes(task: Task, field: 'startDate' | 'dueDate'): FieldNote[] {
    const date = task[field];
    if (!date || !isOpen(task)) return [];
    const notes: FieldNote[] = [];
    const add = (short: string, full: string, params: Record<string, string> = {}) =>
      notes.push({ short: this.i18n.t(short, params), full: this.i18n.t(full, params), overdue: false });
    const late = field === 'dueDate' ? this.overdue(date) : null;
    if (late) notes.push(late);
    const project = this.project();
    const stage = this.stageOf(task);
    const outside = (from: string, to: string | null) => date < from || (!!to && date > to);
    if (project && outside(project.startDate, project.endDate)) {
      add('Goes beyond the project dates', 'The task dates go beyond the project dates');
    } else if (stage && outside(stage.startDate, stage.endDate)) {
      add('Goes beyond the stage dates', 'The task dates go beyond the stage dates');
    }
    const previous = field === 'startDate' ? this.unfinishedBefore(task).find((other) => !!other.dueDate && date < other.dueDate) : undefined;
    if (previous) {
      add('Too early', 'The start is earlier than the due date of the task "{name}"', { name: previous.name });
    }
    return notes;
  }

  patch(task: Task, change: TaskChange, confirmed = false): void {
    if (!confirmed && change.status === 'completed' && task.status !== 'completed' && this.unfinishedBefore(task).length) {
      this.waiting.set({ task, change });
      return;
    }
    this.waiting.set(null);
    const { assigneeIds, ...columns } = change;
    void assigneeIds;
    this.board.update((board) =>
      board ? { ...board, tasks: board.tasks.map((entry) => (entry.id === task.id ? { ...entry, ...columns } : entry)) } : board,
    );
    const name = change.name ?? task.name;
    this.run(
      () => this.service.update(this.id(), task.id, { ...change, version: this.task(task.id)?.version ?? task.version }),
      (board) => this.reportMoved(name, board.moved),
    );
  }

  create(task: NewTask, done: () => void, failed: (message: string) => void): void {
    this.saving.set(true);
    this.service.create(this.id(), task).subscribe({
      next: (board) => {
        this.saving.set(false);
        this.accept(board);
        this.toast(this.i18n.t('Task "{name}" added', { name: task.name }));
        if (board.moved) this.reportMoved(task.name, board.moved);
        done();
      },
      error: (error: HttpErrorResponse) => {
        this.saving.set(false);
        failed(this.messageOf(error));
      },
    });
  }

  remove(task: Task): void {
    this.saving.set(true);
    this.run(() => this.service.remove(this.id(), task.id), () => {
      this.deleting.set(null);
      if (this.selectedId() === task.id) this.selectedId.set(null);
      this.toast(this.i18n.t('Task "{name}" deleted', { name: task.name }));
    });
  }

  addSubtask(task: Task, name: string): void {
    this.run(() => this.service.addSubtask(this.id(), task.id, name));
  }

  updateSubtask(task: Task, subtaskId: string, change: SubtaskChange): void {
    this.run(() => this.service.updateSubtask(this.id(), task.id, subtaskId, change));
  }

  removeSubtask(task: Task, subtaskId: string): void {
    this.run(() => this.service.removeSubtask(this.id(), task.id, subtaskId));
  }

  addDependency(task: Task, dependency: TaskDependency): void {
    this.run(() => this.service.addDependency(this.id(), task.id, dependency), (board) => this.reportMoved(task.name, board.moved));
  }

  removeDependency(task: Task, otherId: string): void {
    this.run(() => this.service.removeDependency(this.id(), task.id, otherId));
  }

  setComments(taskId: string, comments: number): void {
    this.board.update((board) =>
      board ? { ...board, tasks: board.tasks.map((task) => (task.id === taskId ? { ...task, comments } : task)) } : board,
    );
  }

  toast(text: string, error = false): void {
    this.notify(text, error ? 'error' : 'ok');
  }

  notify(text: string, kind: ToastKind, action?: ToastAction): void {
    const id = ++this.toastId;
    this.toasts.update((list) => [...list, { id, text, kind, action }]);
    setTimeout(() => this.dismiss(id), action ? UNDO_MS : TOAST_MS);
  }

  act(toast: Toast): void {
    this.dismiss(toast.id);
    toast.action?.run();
  }

  send(request: () => Observable<TaskBoardData>, done?: (board: TaskBoardData) => void, failed?: () => void): void {
    this.run(request, done, failed);
  }

  reloadProject(): void {
    const project = this.project();
    if (!project) return;
    this.projects.get(project.id).subscribe({
      next: (fresh) => (this.onProject ? this.onProject(fresh) : this.load(fresh)),
      error: () => this.load(project),
    });
  }

  failed(error: HttpErrorResponse): void {
    const code = error.error?.code;
    if (error.status === 409 && CONFLICTS.has(code)) {
      this.notify(this.i18n.t(this.conflictText), 'info');
      if (code === 'STAGE_CHANGED') {
        this.reloadProject();
        return;
      }
    } else if (error.status === 404) {
      this.notify(this.i18n.t('The task was deleted'), 'info');
    } else {
      this.toast(this.messageOf(error), true);
    }
    this.load(this.project()!);
  }

  dismiss(id: number): void {
    this.toasts.update((list) => list.filter((toast) => toast.id !== id));
  }

  messageOf(error: HttpErrorResponse): string {
    const message = error.error?.message;
    return this.i18n.t(
      Array.isArray(message) ? message.join(', ') : typeof message === 'string' ? message : "The change couldn't be saved. Try again",
    );
  }

  private id(): string {
    return this.project()!.id;
  }

  private reportMoved(name: string, count: number): void {
    if (count) {
      this.toast(this.i18n.t('Task "{name}" saved. Dependent tasks moved: {count}', { name, count }));
    }
  }

  private accept(board: TaskBoardData): void {
    this.board.set(board);
    this.myTasks.refresh();
  }

  private run(request: () => Observable<TaskBoardData>, done?: (board: TaskBoardData) => void, failed?: () => void): void {
    this.queue.push(() =>
      request().subscribe({
        next: (board) => {
          this.saving.set(false);
          this.accept(board);
          done?.(board);
          this.next();
        },
        error: (error: HttpErrorResponse) => {
          this.saving.set(false);
          failed?.();
          this.failed(error);
          this.next();
        },
      }),
    );
    if (!this.sending) this.next();
  }

  private next(): void {
    const job = this.queue.shift();
    this.sending = !!job;
    job?.();
  }
}
