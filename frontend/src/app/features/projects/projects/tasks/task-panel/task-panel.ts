import { HttpErrorResponse } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import { Component, HostListener, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ArrowDown, ArrowUp, Ellipsis, History, LucideAngularModule, Maximize2, Trash2, X } from 'lucide-angular';
import { I18nService } from '../../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../../core/i18n/t.pipe';
import { HistoryDrawer } from '../../../../../shared/history-drawer/history-drawer';
import { ProjectHistoryEntry } from '../../project.model';
import { TaskComments } from '../task-comments/task-comments';
import { TaskField } from '../task-field/task-field';
import { DependencyKind, Subtask, SubtaskChange, TASK_STATUS_LABELS, Task, TaskChange, TaskDependency } from '../task.model';
import { TaskService } from '../task.service';
import { TaskStore } from '../task-store';

const LABELS: Record<string, string> = {
  name: 'Task',
  description: 'Description',
  status: 'Status',
  priority: 'Priority',
  startDate: 'Start',
  dueDate: 'Due date',
  stage: 'Stage',
  assignees: 'Assignees',
  subtask: 'Subtask',
  subtaskPriority: 'Subtask priority',
  waitsFor: 'Waits for',
  blocks: 'Blocks',
  comment: 'Comment',
};

function blank(stageId: string | null, status: Task['status']): Task {
  return {
    id: '',
    name: '',
    description: null,
    status,
    priority: null,
    startDate: null,
    dueDate: null,
    stageId,
    assignees: [],
    subtasks: [],
    waitsFor: [],
    comments: 0,
    createdByName: '',
    createdAt: '',
    version: 0,
  };
}

@Component({
  selector: 'app-task-panel',
  imports: [DatePipe, HistoryDrawer, LucideAngularModule, RouterLink, TaskComments, TaskField, TranslatePipe],
  templateUrl: './task-panel.html',
  styleUrl: './task-panel.css',
})
export class TaskPanel {
  readonly layout = input<'panel' | 'page'>('panel');
  readonly closed = output<void>();

  protected readonly store = inject(TaskStore);
  private readonly service = inject(TaskService);
  private readonly i18n = inject(I18nService);

  protected readonly UpIcon = ArrowUp;
  protected readonly DownIcon = ArrowDown;
  protected readonly FullIcon = Maximize2;
  protected readonly HistoryIcon = History;
  protected readonly MenuIcon = Ellipsis;
  protected readonly TrashIcon = Trash2;
  protected readonly XIcon = X;
  protected readonly statusLabels = TASK_STATUS_LABELS;
  protected readonly labels = LABELS;
  protected readonly translated = ['status', 'priority', 'subtaskPriority'];
  protected readonly dates = ['startDate', 'dueDate'];

  private readonly draft = signal<Task>(blank(null, 'todo'));
  private readonly draftLinks = signal<TaskDependency[]>([]);
  private draftId = 0;

  protected readonly creating = computed(() => !!this.store.seed());
  protected readonly task = computed(() => (this.creating() ? this.draft() : this.store.selected()));
  protected readonly canEdit = this.store.canEdit;
  protected readonly tried = signal(false);
  protected readonly error = signal('');
  protected readonly menuOpen = signal(false);
  protected readonly editing = signal<'name' | 'description' | null>(null);
  protected readonly addingSubtask = signal(false);
  protected readonly renamingSubtask = signal<string | null>(null);
  protected readonly linking = signal(false);
  protected readonly linkKind = signal<DependencyKind>('waits_for');
  protected readonly historyOpen = signal(false);
  protected readonly history = signal<ProjectHistoryEntry[] | null>(null);
  protected readonly historyError = signal('');

  protected readonly doneCount = computed(() => this.task()?.subtasks.filter((subtask) => subtask.done).length ?? 0);
  protected readonly position = computed(() => this.store.sequence().findIndex((task) => task.id === this.store.selectedId()));

  protected readonly links = computed(() => {
    const task = this.task();
    if (!task) return [];
    if (this.creating()) {
      return this.draftLinks().flatMap(({ taskId, kind }) => {
        const other = this.store.task(taskId);
        return other ? [{ kind, other }] : [];
      });
    }
    return [
      ...task.waitsFor.flatMap((id) => {
        const other = this.store.task(id);
        return other ? [{ kind: 'waits_for' as const, other }] : [];
      }),
      ...this.store.blockedBy(task).map((other) => ({ kind: 'blocks' as const, other })),
    ];
  });

  protected readonly linkChoices = computed(() => {
    const task = this.task();
    if (!task) return [];
    const linked = new Set(this.links().map((link) => link.other.id));
    return this.store
      .tasks()
      .filter(
        (other) =>
          other.id !== task.id &&
          !linked.has(other.id) &&
          (this.creating() || !(this.linkKind() === 'waits_for' ? this.store.waitsOn(other, task.id) : this.store.waitsOn(task, other.id))),
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  });

  constructor() {
    effect(() => {
      const seed = this.store.seed();
      this.store.selectedId();
      untracked(() => {
        if (seed) {
          this.draft.set(blank(seed.stageId, seed.status));
          this.draftLinks.set([]);
          this.focus('task-panel-name');
        }
        this.tried.set(false);
        this.error.set('');
        this.menuOpen.set(false);
        this.editing.set(null);
        this.addingSubtask.set(false);
        this.renamingSubtask.set(null);
        this.linking.set(false);
        this.historyOpen.set(false);
      });
    });
  }

  @HostListener('document:keydown.escape')
  protected escape(): void {
    if (this.layout() === 'panel' && !this.historyOpen() && !document.querySelector('dialog[open]')) {
      this.store.closePanel();
    }
  }

  @HostListener('document:click')
  protected closeMenu(): void {
    this.menuOpen.set(false);
  }

  protected toggleMenu(event: Event): void {
    event.stopPropagation();
    this.menuOpen.update((open) => !open);
  }

  protected step(by: number): void {
    const next = this.store.sequence()[this.position() + by];
    if (next) this.store.open(next);
  }

  protected apply(change: TaskChange): void {
    const task = this.task();
    if (!task) return;
    if (!this.creating()) {
      this.store.patch(task, change);
      return;
    }
    const { assigneeIds, ...columns } = change;
    this.draft.update((draft) => ({
      ...draft,
      ...columns,
      ...(assigneeIds ? { assignees: this.store.people().filter((person) => assigneeIds.includes(person.id)) } : {}),
    }));
  }

  protected edit(field: 'name' | 'description'): void {
    if (!this.canEdit()) return;
    this.editing.set(field);
    this.focus(`task-panel-${field}`);
  }

  protected saveText(event: Event): void {
    const field = this.editing();
    const task = this.task();
    if (!field || !task) return;
    const value = (event.target as HTMLInputElement | HTMLTextAreaElement).value.trim();
    this.editing.set(null);
    if (field === 'name' ? value && value !== task.name : value !== (task.description ?? '')) {
      this.store.patch(task, field === 'name' ? { name: value } : { description: value || null });
    }
  }

  protected cancelText(event: Event): void {
    event.stopPropagation();
    this.editing.set(null);
  }

  protected startSubtask(): void {
    this.addingSubtask.set(true);
    this.focus('task-panel-subtask');
  }

  protected addSubtask(event: Event): void {
    event.preventDefault();
    const field = event.target as HTMLInputElement;
    const name = field.value.trim();
    const task = this.task();
    if (!name || !task) return;
    field.value = '';
    if (this.creating()) {
      const subtask: Subtask = { id: `new-${++this.draftId}`, name, done: false, assignee: null, dueDate: null, priority: null };
      this.draft.update((draft) => ({ ...draft, subtasks: [...draft.subtasks, subtask] }));
    } else {
      this.store.addSubtask(task, name);
    }
  }

  protected leaveSubtask(event: Event): void {
    this.addSubtask(event);
    this.addingSubtask.set(false);
  }

  protected cancelSubtask(event: Event): void {
    event.stopPropagation();
    (event.target as HTMLInputElement).value = '';
    this.addingSubtask.set(false);
  }

  protected renameSubtask(subtask: Subtask): void {
    if (!this.canEdit()) return;
    this.renamingSubtask.set(subtask.id);
    this.focus('task-panel-subtask-name');
  }

  protected saveSubtaskName(event: Event, subtask: Subtask): void {
    if (this.renamingSubtask() !== subtask.id) return;
    const name = (event.target as HTMLInputElement).value.trim();
    this.renamingSubtask.set(null);
    if (name && name !== subtask.name) this.changeSubtask(subtask, { name });
  }

  protected cancelSubtaskName(event: Event): void {
    event.stopPropagation();
    this.renamingSubtask.set(null);
  }

  protected subtaskField(subtask: Subtask, change: TaskChange): void {
    const { assigneeIds, priority, dueDate } = change;
    this.changeSubtask(subtask, {
      ...(assigneeIds ? { assigneeId: assigneeIds[0] ?? null } : {}),
      ...(priority !== undefined ? { priority } : {}),
      ...(dueDate !== undefined ? { dueDate } : {}),
    });
  }

  protected changeSubtask(subtask: Subtask, change: SubtaskChange): void {
    const task = this.task();
    if (!task) return;
    if (!this.creating()) {
      this.store.updateSubtask(task, subtask.id, change);
      return;
    }
    const { assigneeId, ...columns } = change;
    const assignee = assigneeId === undefined ? {} : { assignee: this.store.people().find((person) => person.id === assigneeId) ?? null };
    this.draft.update((draft) => ({
      ...draft,
      subtasks: draft.subtasks.map((entry) => (entry.id === subtask.id ? { ...entry, ...columns, ...assignee } : entry)),
    }));
  }

  protected removeSubtask(subtask: Subtask): void {
    const task = this.task();
    if (!task) return;
    if (this.creating()) {
      this.draft.update((draft) => ({ ...draft, subtasks: draft.subtasks.filter((entry) => entry.id !== subtask.id) }));
    } else if (this.i18n.confirm('Delete the subtask "{name}"?', { name: subtask.name })) {
      this.store.removeSubtask(task, subtask.id);
    }
  }

  protected people(subtask: Subtask): Subtask['assignee'][] {
    return subtask.assignee ? [subtask.assignee] : [];
  }

  protected link(event: Event): void {
    const taskId = (event.target as HTMLSelectElement).value;
    const task = this.task();
    if (!taskId || !task) return;
    this.linking.set(false);
    const dependency: TaskDependency = { taskId, kind: this.linkKind() };
    if (this.creating()) {
      this.draftLinks.update((links) => [...links, dependency]);
    } else {
      this.store.addDependency(task, dependency);
    }
  }

  protected unlink(other: Task): void {
    const task = this.task();
    if (!task) return;
    if (this.creating()) {
      this.draftLinks.update((links) => links.filter((entry) => entry.taskId !== other.id));
    } else {
      this.store.removeDependency(task, other.id);
    }
  }

  protected openLinked(other: Task): void {
    if (!this.creating()) this.store.open(other);
  }

  protected save(): void {
    const draft = this.draft();
    this.tried.set(true);
    this.error.set('');
    if (!draft.name.trim() || this.store.saving()) return;
    this.store.create(
      {
        name: draft.name.trim(),
        description: draft.description,
        status: draft.status,
        priority: draft.priority,
        startDate: draft.startDate,
        dueDate: draft.dueDate,
        stageId: draft.stageId,
        assigneeIds: draft.assignees.map((person) => person.id),
        subtasks: draft.subtasks.map(({ name, done, assignee, dueDate, priority }) => ({
          name,
          done,
          dueDate,
          priority,
          assigneeId: assignee?.id ?? null,
        })),
        dependencies: this.draftLinks(),
      },
      () => this.store.closePanel(),
      (message) => this.error.set(message),
    );
  }

  protected openHistory(): void {
    const task = this.task();
    const project = this.store.project();
    if (!task || !project) return;
    this.history.set(null);
    this.historyError.set('');
    this.historyOpen.set(true);
    this.service.history(project.id, task.id).subscribe({
      next: (entries) => this.history.set(entries),
      error: (error: HttpErrorResponse) => this.historyError.set(this.store.messageOf(error)),
    });
  }

  private focus(id: string): void {
    setTimeout(() => document.getElementById(id)?.focus());
  }
}
