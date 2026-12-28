import { HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, HostListener, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { Hourglass, LucideAngularModule, TriangleAlert } from 'lucide-angular';
import { today } from '../../../../../core/dates';
import { I18nService } from '../../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../../core/i18n/t.pipe';
import { Project, TaskStage, TaskStagePayload } from '../../project.model';
import { ProjectService } from '../../project.service';
import { Subtask, Task, TaskBoardData, TaskRestore, isOpen } from '../task.model';
import { TaskService } from '../task.service';
import { TaskStore } from '../task-store';
import { TimelineTable } from '../timeline-table/timeline-table';

export type TimelineScale = 'day' | 'week' | 'month';

type DragKind = 'move' | 'start' | 'end' | 'subtask' | 'stage' | 'link' | 'place';

interface Drag {
  kind: DragKind;
  id: string;
  taskId: string;
  x0: number;
  delta: number;
  moved: boolean;
  from: number;
  to: number;
  px: number;
  py: number;
  target: string | null;
}

export type TimelineRow =
  | { kind: 'stage'; key: string; stage: TaskStage; count: number; open: boolean }
  | { kind: 'group'; key: string; title: string; count: number; open: boolean }
  | { kind: 'task'; key: string; task: Task; open: boolean }
  | { kind: 'subtask'; key: string; task: Task; subtask: Subtask }
  | { kind: 'add'; key: string; stageId: string | null };

interface Cell {
  x: number;
  width: number;
  label: string;
  sub?: string;
  weekend?: boolean;
}

interface Box {
  x: number;
  width: number;
}

interface Arrow {
  key: string;
  path: string;
  task?: Task;
  previous?: Task;
}

interface LinkMenu {
  x: number;
  y: number;
  task: Task;
  previous: Task;
}

const DAY_PX: Record<TimelineScale, number> = { day: 34, week: 16, month: 4 };
const MIN_DAYS: Record<TimelineScale, number> = { day: 42, week: 98, month: 365 };
const ROW = 34;
const DAY_MS = 86_400_000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const NO_STAGE = 'none';
const CANCELLED = 'cancelled';

const num = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
const iso = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);
const utc = (day: number) => new Date(day * DAY_MS);
const shown = (date: string) => date.split('-').reverse().join('.');

@Component({
  selector: 'app-task-timeline',
  imports: [LucideAngularModule, TimelineTable, TranslatePipe],
  templateUrl: './task-timeline.html',
  styleUrl: './task-timeline.css',
})
export class TaskTimeline {
  readonly scale = input<TimelineScale>('week');

  protected readonly store = inject(TaskStore);
  private readonly service = inject(TaskService);
  private readonly projects = inject(ProjectService);
  private readonly i18n = inject(I18nService);
  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  private readonly chart = viewChild<ElementRef<HTMLElement>>('chart');

  protected readonly WarningIcon = TriangleAlert;
  protected readonly WaitIcon = Hourglass;
  protected readonly rowHeight = ROW;
  protected readonly date = (value: string | null) => (value ? shown(value) : '—');

  protected readonly expanded = signal<ReadonlySet<string>>(new Set());
  protected readonly collapsed = signal<ReadonlySet<string>>(new Set([CANCELLED]));
  protected readonly drag = signal<Drag | null>(null);
  protected readonly hover = signal<{ key: string; day: number } | null>(null);
  protected readonly menu = signal<LinkMenu | null>(null);
  private scrolledFor = '';

  protected readonly editable = computed(() => this.store.canEdit());
  protected readonly px = computed(() => DAY_PX[this.scale()]);

  protected readonly rows = computed<TimelineRow[]>(() => {
    const tasks = this.store.shown();
    const filtering = this.store.filtering();
    const adding = this.editable() && !filtering;
    const expanded = this.expanded();
    const collapsed = this.collapsed();
    const rows: TimelineRow[] = [];
    const add = (list: Task[]) => {
      for (const task of list) {
        const open = expanded.has(task.id) && task.subtasks.length > 0;
        rows.push({ kind: 'task', key: task.id, task, open });
        if (open) task.subtasks.forEach((subtask) => rows.push({ kind: 'subtask', key: subtask.id, task, subtask }));
      }
    };
    for (const stage of this.store.stages()) {
      const list = tasks.filter((task) => task.status !== 'cancelled' && task.stageId === stage.id);
      if (filtering && !list.length) continue;
      const open = !collapsed.has(stage.id);
      rows.push({ kind: 'stage', key: stage.id, stage, count: list.length, open });
      if (!open) continue;
      add(list);
      if (adding) rows.push({ kind: 'add', key: `add-${stage.id}`, stageId: stage.id });
    }
    const loose = tasks.filter((task) => task.status !== 'cancelled' && !task.stageId);
    if (loose.length) {
      const open = !collapsed.has(NO_STAGE);
      rows.push({ kind: 'group', key: NO_STAGE, title: 'No stage', count: loose.length, open });
      if (open) {
        add(loose);
        if (adding) rows.push({ kind: 'add', key: `add-${NO_STAGE}`, stageId: null });
      }
    }
    const cancelled = tasks.filter((task) => task.status === 'cancelled');
    if (cancelled.length) {
      const open = !collapsed.has(CANCELLED);
      rows.push({ kind: 'group', key: CANCELLED, title: 'Cancelled', count: cancelled.length, open });
      if (open) add(cancelled);
    }
    return rows;
  });

  private readonly rowIndex = computed(() => new Map(this.rows().map((row, index) => [row.key, index])));

  protected readonly now = today();

  protected readonly inProject = computed(() => {
    const project = this.store.project();
    return !!project && this.now >= project.startDate && (!project.endDate || this.now <= project.endDate);
  });

  protected readonly note = computed(() => {
    const project = this.store.project();
    if (!project || this.inProject()) return '';
    return this.now < project.startDate
      ? "The project hasn't started yet. The timeline opens at the project start, and today's line isn't shown."
      : "The project has ended. The timeline opens at the project start, and today's line isn't shown.";
  });

  protected readonly range = computed(() => {
    const project = this.store.project();
    const scale = this.scale();
    const dates: string[] = [];
    if (project) dates.push(...[project.startDate, project.endDate, project.eventDate].filter((date): date is string => !!date));
    for (const stage of this.store.stages()) dates.push(stage.startDate, stage.endDate);
    for (const task of this.store.tasks()) {
      for (const date of [task.startDate, task.dueDate, ...task.subtasks.map((subtask) => subtask.dueDate)]) if (date) dates.push(date);
    }
    if (this.inProject() || !dates.length) dates.push(this.now);
    const days = dates.map(num);
    let from = Math.min(...days) - (scale === 'month' ? 30 : 7);
    let to = Math.max(...days) + (scale === 'month' ? 60 : 21);
    to = Math.max(to, from + MIN_DAYS[scale]);
    if (scale === 'month') {
      const first = utc(from);
      from = Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 1) / DAY_MS;
      const last = utc(to);
      to = Date.UTC(last.getUTCFullYear(), last.getUTCMonth() + 1, 1) / DAY_MS - 1;
    } else {
      from -= (utc(from).getUTCDay() + 6) % 7;
      to += 6 - ((utc(to).getUTCDay() + 6) % 7);
    }
    return { from, days: to - from + 1 };
  });

  protected readonly width = computed(() => this.range().days * this.px());

  protected readonly header = computed(() => {
    const { from, days } = this.range();
    const px = this.px();
    const scale = this.scale();
    const top: Cell[] = [];
    const bottom: Cell[] = [];
    const month = (date: Date) => this.i18n.t(MONTHS[date.getUTCMonth()]);
    for (let index = 0; index < days; index++) {
      const date = utc(from + index);
      const x = index * px;
      const topKey = scale === 'month' ? `${date.getUTCFullYear()}` : `${month(date)} ${date.getUTCFullYear()}`;
      if (top.at(-1)?.label === topKey) top.at(-1)!.width += px;
      else top.push({ x, width: px, label: topKey });
      if (scale === 'day') {
        const weekday = date.getUTCDay();
        bottom.push({ x, width: px, label: `${date.getUTCDate()}`, sub: this.i18n.t(WEEKDAYS[weekday]), weekend: weekday === 0 || weekday === 6 });
      } else if (scale === 'week') {
        if (index % 7 === 0) bottom.push({ x, width: 7 * px, label: `${date.getUTCDate()} - ${utc(from + index + 6).getUTCDate()}` });
      } else if (date.getUTCDate() === 1) {
        bottom.push({ x, width: px, label: month(date).slice(0, 3) });
      } else {
        bottom.at(-1)!.width += px;
      }
    }
    return { top, bottom };
  });

  protected readonly markers = computed(() => {
    const project = this.store.project();
    if (!project) return [];
    const list = [
      { key: 'start', label: 'Project start', date: project.startDate },
      { key: 'end', label: 'Project end', date: project.endDate },
      { key: 'event', label: 'Event', date: project.eventDate },
      { key: 'today', label: 'Today', date: this.inProject() ? this.now : null },
    ];
    return list
      .filter((marker): marker is typeof marker & { date: string } => !!marker.date)
      .map((marker) => ({ ...marker, x: this.x(marker.date) + (marker.key === 'end' ? this.px() : 0) }));
  });

  protected readonly arrows = computed<Arrow[]>(() => {
    const index = this.rowIndex();
    const arrows: Arrow[] = [];
    for (const row of this.rows()) {
      if (row.kind === 'stage' && row.stage.afterStageId) {
        const previous = this.store.stages().find((stage) => stage.id === row.stage.afterStageId);
        const from = previous ? index.get(previous.id) : undefined;
        if (!previous || from === undefined) continue;
        const a = this.stageBox(previous);
        const b = this.stageBox(row.stage);
        arrows.push({ key: `s-${row.key}`, path: this.elbow(a.x + a.width, from, b.x, index.get(row.key)!) });
      }
      if (row.kind === 'task') {
        const b = this.taskBox(row.task);
        if (!b) continue;
        for (const id of row.task.waitsFor) {
          const previous = this.store.task(id);
          const from = index.get(id);
          const a = previous ? this.taskBox(previous) : null;
          if (!previous || from === undefined || !a) continue;
          arrows.push({ key: `t-${id}-${row.key}`, path: this.elbow(a.x + a.width, from, b.x, index.get(row.key)!), task: row.task, previous });
        }
      }
    }
    return arrows;
  });

  protected readonly linkLine = computed(() => {
    const drag = this.drag();
    if (drag?.kind !== 'link') return null;
    const task = this.store.task(drag.id);
    const box = task ? this.taskBox(task) : null;
    const row = this.rowIndex().get(drag.id);
    if (!box || row === undefined) return null;
    return `M ${box.x + box.width} ${row * ROW + ROW / 2} L ${drag.px} ${drag.py}`;
  });

  constructor() {
    effect(() => {
      const board = this.store.board();
      const scale = this.scale();
      const scroller = this.scroller();
      untracked(() => {
        if (!board || !scroller || this.scrolledFor === scale) return;
        this.scrolledFor = scale;
        setTimeout(() => this.scrollTo(this.inProject() ? this.now : this.store.project()!.startDate, 'auto'));
      });
    });
  }

  scrollToToday(): void {
    this.scrollTo(this.inProject() ? this.now : this.store.project()!.startDate, 'smooth');
  }

  protected x(date: string): number {
    return (num(date) - this.range().from) * this.px();
  }

  protected stageBox(stage: TaskStage): Box {
    const { start, end } = this.stageDates(stage);
    return this.box(start, end);
  }

  protected taskBox(task: Task): Box | null {
    const { start, due } = this.taskDates(task);
    const begin = start ?? due;
    const end = due ?? start;
    return begin && end ? this.box(begin, end) : null;
  }

  protected subtaskBox(subtask: Subtask): Box | null {
    const due = this.subtaskDue(subtask);
    return due ? this.box(due, due) : null;
  }

  protected ghost(row: TimelineRow): Box | null {
    const drag = this.drag();
    if (drag?.kind === 'place' && drag.id === row.key) {
      const from = Math.min(drag.from, drag.to);
      const to = row.kind === 'subtask' ? from : Math.max(drag.from, drag.to);
      return { x: (from - this.range().from) * this.px(), width: (to - from + 1) * this.px() };
    }
    const hover = this.hover();
    return !drag && hover?.key === row.key ? { x: (hover.day - this.range().from) * this.px(), width: this.px() } : null;
  }

  protected ghostDate(row: TimelineRow): string {
    const drag = this.drag();
    if (drag?.kind === 'place') {
      const from = Math.min(drag.from, drag.to);
      const to = Math.max(drag.from, drag.to);
      return row.kind === 'subtask' || from === to ? shown(iso(from)) : `${shown(iso(from))} – ${shown(iso(to))}`;
    }
    return shown(iso(this.hover()?.day ?? 0));
  }

  protected original(task: Task): Box | null {
    const drag = this.drag();
    if (!drag?.moved || drag.id !== task.id || !['move', 'start', 'end'].includes(drag.kind)) return null;
    const begin = task.startDate ?? task.dueDate;
    const end = task.dueDate ?? task.startDate;
    return begin && end ? this.box(begin, end) : null;
  }

  protected dateless(row: TimelineRow): boolean {
    if (row.kind === 'task') return !row.task.startDate && !row.task.dueDate;
    return row.kind === 'subtask' && !row.subtask.dueDate;
  }

  protected progress(stage: TaskStage): { done: number; total: number } {
    return this.store.progress(stage.id);
  }

  protected stageWarning(stage: TaskStage): boolean {
    const project = this.store.project();
    const { start, end } = this.stageDates(stage);
    return !!project && (start < project.startDate || (!!project.endDate && end > project.endDate));
  }

  protected overdue(task: Task): boolean {
    return isOpen(task) && !!task.dueDate && task.dueDate < this.now;
  }

  protected subtaskOverdue(subtask: Subtask): boolean {
    return !subtask.done && !!subtask.dueDate && subtask.dueDate < this.now;
  }

  protected warned(task: Task): boolean {
    return [...this.store.notes(task, 'startDate'), ...this.store.notes(task, 'dueDate')].some((note) => !note.overdue);
  }

  protected waits(task: Task): boolean {
    return this.store.unfinishedBefore(task).length > 0;
  }

  protected dimmed(task: Task): boolean {
    const drag = this.drag();
    return drag?.kind === 'link' && drag.id !== task.id && !this.linkOk(drag.id, task.id);
  }

  protected taskTitle(task: Task): string {
    const { start, due } = this.taskDates(task);
    const dates = [start, due].filter((date): date is string => !!date).map(shown);
    const lines = [`${task.name} · ${[...new Set(dates)].join(' – ')}`];
    const late = this.overdue(task) ? this.store.overdue(task.dueDate) : null;
    if (late) lines.push(late.full);
    for (const note of [...this.store.notes(task, 'startDate'), ...this.store.notes(task, 'dueDate')]) {
      if (!note.overdue) lines.push(note.full);
    }
    return lines.join('\n');
  }

  protected subtaskTitle(subtask: Subtask): string {
    const due = this.subtaskDue(subtask);
    const head = [`${this.i18n.t('Due: {date}', { date: due ? shown(due) : '—' })}`, subtask.assignee?.name].filter(Boolean).join(' · ');
    const late = this.subtaskOverdue(subtask) ? this.store.overdue(subtask.dueDate) : null;
    return [subtask.name, head, late?.full].filter(Boolean).join('\n');
  }

  protected toggleGroup(key: string): void {
    this.collapsed.update((set) => this.flip(set, key));
  }

  protected toggleTask(task: Task): void {
    if (task.subtasks.length) this.expanded.update((set) => this.flip(set, task.id));
  }

  protected openTask(task: Task): void {
    this.store.open(task);
  }

  protected rowHover(event: PointerEvent, row: TimelineRow): void {
    if (!this.editable() || this.drag() || !this.dateless(row)) return;
    this.hover.set({ key: row.key, day: this.dayAt(event.clientX) });
  }

  protected down(event: PointerEvent, kind: DragKind, id: string, taskId = id): void {
    if (!this.editable() || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    this.menu.set(null);
    const day = this.dayAt(event.clientX);
    const point = this.point(event);
    this.hover.set(null);
    this.drag.set({ kind, id, taskId, x0: event.clientX, delta: 0, moved: false, from: day, to: day, ...point, target: null });
  }

  protected linkMenu(event: MouseEvent, arrow: Arrow): void {
    if (!this.editable() || !arrow.task || !arrow.previous) return;
    event.preventDefault();
    event.stopPropagation();
    this.menu.set({ x: event.clientX, y: event.clientY, task: arrow.task, previous: arrow.previous });
  }

  protected deleteLink(menu: LinkMenu): void {
    this.menu.set(null);
    const projectId = this.projectId();
    this.store.send(
      () => this.service.removeDependency(projectId, menu.task.id, menu.previous.id),
      () =>
        this.store.notify(this.i18n.t('Link deleted'), 'ok', {
          label: 'Undo',
          run: () =>
            this.store.send(
              () => this.service.addDependency(projectId, menu.task.id, { taskId: menu.previous.id, kind: 'waits_for' }),
              () => this.undone(),
            ),
        }),
    );
  }

  @HostListener('document:click')
  protected closeMenu(): void {
    this.menu.set(null);
  }

  @HostListener('document:pointermove', ['$event'])
  protected pointerMove(event: PointerEvent): void {
    const drag = this.drag();
    if (!drag) return;
    const delta = Math.round((event.clientX - drag.x0) / this.px());
    const moved = drag.moved || Math.abs(event.clientX - drag.x0) > 3;
    const next = { ...drag, delta, moved, to: this.dayAt(event.clientX) };
    if (drag.kind === 'link') {
      const element = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-task]');
      Object.assign(next, this.point(event), { target: element?.dataset['task'] ?? null });
    }
    this.drag.set(next);
  }

  @HostListener('document:keydown.escape')
  protected cancelDrag(): void {
    this.drag.set(null);
    this.menu.set(null);
  }

  @HostListener('document:pointerup')
  protected pointerUp(): void {
    const drag = this.drag();
    if (!drag) return;
    this.drag.set(null);
    const task = this.store.task(drag.taskId);
    if (drag.kind === 'stage') {
      const stage = this.store.stages().find((entry) => entry.id === drag.id);
      if (stage && drag.moved) this.saveStage(stage, this.stageDates(stage, drag));
      return;
    }
    if (!task) return;
    if (drag.kind === 'link') {
      const target = drag.target ? this.store.task(drag.target) : undefined;
      if (target && this.linkOk(task.id, target.id)) this.addLink(target, task);
      return;
    }
    if (drag.kind === 'place') {
      this.place(drag, task);
      return;
    }
    if (!drag.moved) {
      this.openTask(task);
      return;
    }
    if (drag.kind === 'subtask') {
      const subtask = task.subtasks.find((entry) => entry.id === drag.id);
      const due = subtask ? this.subtaskDue(subtask, drag) : null;
      if (subtask && due !== subtask.dueDate) this.saveSubtask(task, subtask, due);
      return;
    }
    const { start, due } = this.taskDates(task, drag);
    if (start !== task.startDate || due !== task.dueDate) this.saveTask(task, start, due);
  }

  private place(drag: Drag, task: Task): void {
    const from = Math.min(drag.from, drag.to);
    if (drag.id !== task.id) {
      const subtask = task.subtasks.find((entry) => entry.id === drag.id);
      if (subtask) this.saveSubtask(task, subtask, iso(from));
      return;
    }
    const min = this.minStart(task);
    const start = Math.max(from, min ?? from);
    const due = Math.max(Math.max(drag.from, drag.to), start);
    this.saveTask(task, iso(start), iso(due));
  }

  private saveTask(task: Task, startDate: string | null, dueDate: string | null): void {
    const before = new Map(this.store.tasks().map((entry) => [entry.id, entry]));
    const projectId = this.projectId();
    this.store.board.update((board) =>
      board ? { ...board, tasks: board.tasks.map((entry) => (entry.id === task.id ? { ...entry, startDate, dueDate } : entry)) } : board,
    );
    this.store.send(
      () => this.service.update(projectId, task.id, { startDate, dueDate, version: before.get(task.id)?.version ?? task.version }),
      (board) => {
        const text = board.moved
          ? this.i18n.t('Task "{name}" saved. Dependent tasks moved: {count}', { name: task.name, count: board.moved })
          : this.i18n.t('Task "{name}" saved', { name: task.name });
        this.offerUndo(text, this.taskRestore(before, board));
      },
    );
  }

  private saveSubtask(task: Task, subtask: Subtask, dueDate: string | null): void {
    const projectId = this.projectId();
    this.store.board.update((board) =>
      board
        ? {
            ...board,
            tasks: board.tasks.map((entry) =>
              entry.id === task.id
                ? { ...entry, subtasks: entry.subtasks.map((other) => (other.id === subtask.id ? { ...other, dueDate } : other)) }
                : entry,
            ),
          }
        : board,
    );
    this.store.send(
      () => this.service.updateSubtask(projectId, task.id, subtask.id, { dueDate }),
      () =>
        this.offerUndo(this.i18n.t('Subtask "{name}" saved', { name: subtask.name }), {
          tasks: [],
          subtasks: [{ id: subtask.id, taskId: task.id, dueDate: subtask.dueDate }],
          stages: [],
        }),
    );
  }

  private addLink(task: Task, previous: Task): void {
    const before = new Map(this.store.tasks().map((entry) => [entry.id, entry]));
    const projectId = this.projectId();
    this.store.send(
      () => this.service.addDependency(projectId, task.id, { taskId: previous.id, kind: 'waits_for' }),
      (board) => {
        const restore = this.taskRestore(before, board);
        const text = board.moved
          ? this.i18n.t('Link added. Dependent tasks moved: {count}', { count: board.moved })
          : this.i18n.t('Link added');
        this.store.notify(text, 'ok', {
          label: 'Undo',
          run: () =>
            this.store.send(
              () => this.service.removeDependency(projectId, task.id, previous.id),
              () => (restore.tasks.length ? this.store.send(() => this.service.restore(projectId, restore), () => this.undone()) : this.undone()),
            ),
        });
      },
    );
  }

  private saveStage(stage: TaskStage, dates: { start: string; end: string }): void {
    const project = this.store.project()!;
    const previous = stage.afterStageId ? project.taskStages.find((entry) => entry.id === stage.afterStageId) : undefined;
    const payload: TaskStagePayload = {
      version: stage.version,
      name: stage.name,
      startDate: previous ? null : dates.start,
      afterStageId: previous?.id ?? null,
      afterDays: previous ? num(dates.start) - num(previous.endDate) : null,
      endDate: stage.durationDays ? null : dates.end,
      durationDays: stage.durationDays,
    };
    const before = new Map(project.taskStages.map((entry) => [entry.id, entry]));
    this.store.project.set({
      ...project,
      taskStages: project.taskStages.map((entry) => (entry.id === stage.id ? { ...entry, startDate: dates.start, endDate: dates.end } : entry)),
    });
    this.projects.updateTaskStage(project.id, stage.id, payload).subscribe({
      next: (saved) => {
        const changed = saved.taskStages.filter((entry) => {
          const old = before.get(entry.id);
          return !!old && (old.startDate !== entry.startDate || old.endDate !== entry.endDate || old.afterDays !== entry.afterDays);
        });
        const moved = changed.filter((entry) => entry.id !== stage.id).length;
        const text = moved
          ? this.i18n.t('Stage "{name}" saved. Dependent stages moved: {count}', { name: stage.name, count: moved })
          : this.i18n.t('Stage "{name}" saved', { name: stage.name });
        const restore: TaskRestore = {
          tasks: [],
          subtasks: [],
          stages: changed.map((entry) => {
            const old = before.get(entry.id)!;
            return {
              id: entry.id,
              version: entry.version,
              startDate: old.startDate,
              endDate: old.endDate,
              afterStageId: old.afterStageId,
              afterDays: old.afterDays,
              durationDays: old.durationDays,
            };
          }),
        };
        this.store.notify(text, 'ok', {
          label: 'Undo',
          run: () =>
            this.store.send(
              () => this.service.restore(project.id, restore),
              () => {
                this.undone();
                this.store.reloadProject();
              },
            ),
        });
        this.publish(saved);
      },
      error: (error: HttpErrorResponse) => {
        this.store.project.set(project);
        this.store.failed(error);
      },
    });
  }

  private publish(project: Project): void {
    if (this.store.onProject) this.store.onProject(project);
    else this.store.load(project);
  }

  private offerUndo(text: string, restore: TaskRestore): void {
    const projectId = this.projectId();
    if (!restore.tasks.length && !restore.subtasks.length) {
      this.store.toast(text);
      return;
    }
    this.store.notify(text, 'ok', {
      label: 'Undo',
      run: () => this.store.send(() => this.service.restore(projectId, restore), () => this.undone()),
    });
  }

  private taskRestore(before: Map<string, Task>, board: TaskBoardData): TaskRestore {
    const tasks = board.tasks
      .filter((entry) => {
        const old = before.get(entry.id);
        return !!old && (old.startDate !== entry.startDate || old.dueDate !== entry.dueDate);
      })
      .map((entry) => {
        const old = before.get(entry.id)!;
        return { id: entry.id, version: entry.version, startDate: old.startDate, dueDate: old.dueDate };
      });
    return { tasks, subtasks: [], stages: [] };
  }

  private undone(): void {
    this.store.toast(this.i18n.t('The change was undone'));
  }

  private linkOk(previousId: string, taskId: string): boolean {
    const task = this.store.task(taskId);
    const previous = this.store.task(previousId);
    return !!task && !!previous && taskId !== previousId && !task.waitsFor.includes(previousId) && !this.store.waitsOn(previous, taskId);
  }

  private minStart(task: Task): number | null {
    const dues = this.store
      .unfinishedBefore(task)
      .map((previous) => previous.dueDate)
      .filter((date): date is string => !!date)
      .map(num);
    return dues.length ? Math.max(...dues) : null;
  }

  private taskDates(task: Task, drag = this.drag()): { start: string | null; due: string | null } {
    const start = task.startDate;
    const due = task.dueDate;
    if (!drag || drag.id !== task.id || !['move', 'start', 'end'].includes(drag.kind)) return { start, due };
    const begin = start ?? due;
    const end = due ?? start;
    if (!begin || !end) return { start, due };
    const min = this.minStart(task);
    const b = num(begin);
    const e = num(end);
    if (drag.kind === 'move') {
      const delta = min === null ? drag.delta : Math.max(drag.delta, min - b);
      return { start: start && iso(num(start) + delta), due: due && iso(num(due) + delta) };
    }
    if (drag.kind === 'start') {
      const next = Math.min(Math.max(b + drag.delta, min ?? -Infinity), e);
      return { start: iso(next), due: iso(e) };
    }
    return { start: iso(b), due: iso(Math.max(e + drag.delta, b)) };
  }

  private subtaskDue(subtask: Subtask, drag = this.drag()): string | null {
    if (!subtask.dueDate || drag?.kind !== 'subtask' || drag.id !== subtask.id) return subtask.dueDate;
    return iso(num(subtask.dueDate) + drag.delta);
  }

  private stageDates(stage: TaskStage, drag = this.drag()): { start: string; end: string } {
    if (drag?.kind !== 'stage' || drag.id !== stage.id) return { start: stage.startDate, end: stage.endDate };
    let delta = drag.delta;
    const previous = stage.afterStageId ? this.store.stages().find((entry) => entry.id === stage.afterStageId) : undefined;
    if (previous) {
      const gap = num(stage.startDate) - num(previous.endDate);
      delta = Math.min(Math.max(delta, -gap), 365 - gap);
    }
    return { start: iso(num(stage.startDate) + delta), end: iso(num(stage.endDate) + delta) };
  }

  private box(start: string, end: string): Box {
    return { x: this.x(start), width: (num(end) - num(start) + 1) * this.px() };
  }

  private elbow(x1: number, row1: number, x2: number, row2: number): string {
    const y1 = row1 * ROW + ROW / 2;
    const y2 = row2 * ROW + ROW / 2;
    if (x2 - x1 >= 16) return `M ${x1} ${y1} H ${x1 + 8} V ${y2} H ${x2 - 2}`;
    const middle = row2 > row1 ? y2 - ROW / 2 : y2 + ROW / 2;
    return `M ${x1} ${y1} H ${x1 + 8} V ${middle} H ${x2 - 10} V ${y2} H ${x2 - 2}`;
  }

  private dayAt(clientX: number): number {
    const left = this.chart()?.nativeElement.getBoundingClientRect().left ?? 0;
    return this.range().from + Math.floor((clientX - left) / this.px());
  }

  private point(event: PointerEvent): { px: number; py: number } {
    const rect = this.chart()?.nativeElement.getBoundingClientRect();
    return { px: event.clientX - (rect?.left ?? 0), py: event.clientY - (rect?.top ?? 0) };
  }

  private scrollTo(date: string, behavior: ScrollBehavior): void {
    const scroller = this.scroller()?.nativeElement;
    if (scroller) scroller.scrollTo({ left: Math.max(0, this.x(date) - 3 * Math.max(this.px(), 16)), behavior });
  }

  private flip(set: ReadonlySet<string>, key: string): ReadonlySet<string> {
    const next = new Set(set);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  }

  private projectId(): string {
    return this.store.project()!.id;
  }
}
