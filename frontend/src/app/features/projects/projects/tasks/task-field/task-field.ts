import { DatePipe } from '@angular/common';
import { Component, ElementRef, HostListener, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ChevronDown, Flag, LucideAngularModule, TriangleAlert, UserPlus, X } from 'lucide-angular';
import { TranslatePipe } from '../../../../../core/i18n/t.pipe';
import { DateInput } from '../../../../../shared/date-input/date-input';
import { TaskStage } from '../../project.model';
import {
  FieldNote,
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  TaskChange,
  TaskPerson,
  TaskPriority,
  TaskStatus,
  initials,
  shortName,
} from '../task.model';

export type TaskFieldName = 'assignees' | 'status' | 'priority' | 'startDate' | 'dueDate' | 'stage';

export interface TaskFieldValue {
  status?: TaskStatus;
  priority: TaskPriority | null;
  startDate?: string | null;
  dueDate: string | null;
  stageId?: string | null;
  assignees: TaskPerson[];
}

@Component({
  selector: 'app-task-field',
  imports: [DateInput, DatePipe, FormsModule, LucideAngularModule, TranslatePipe],
  templateUrl: './task-field.html',
  styleUrl: './task-field.css',
})
export class TaskField {
  readonly field = input.required<TaskFieldName>();
  readonly value = input.required<TaskFieldValue>();
  readonly editable = input(false);
  readonly people = input<TaskPerson[]>([]);
  readonly stages = input<TaskStage[]>([]);
  readonly notes = input<FieldNote[]>([]);
  readonly avatars = input(false);
  readonly single = input(false);
  readonly changed = output<TaskChange>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly CaretIcon = ChevronDown;
  protected readonly FlagIcon = Flag;
  protected readonly XIcon = X;
  protected readonly AddIcon = UserPlus;
  protected readonly WarningIcon = TriangleAlert;

  protected readonly statuses = TASK_STATUSES;
  protected readonly statusLabels = TASK_STATUS_LABELS;
  protected readonly priorities = TASK_PRIORITIES;
  protected readonly priorityLabels = TASK_PRIORITY_LABELS;
  protected readonly initials = initials;

  protected readonly open = signal(false);
  private readonly dateBox = viewChild(DateInput);
  protected readonly search = signal('');
  protected readonly picked = signal<string[]>([]);

  protected readonly isDate = computed(() => this.field() === 'startDate' || this.field() === 'dueDate');
  protected readonly date = computed(() => (this.field() === 'startDate' ? this.value().startDate : this.value().dueDate) ?? null);
  protected readonly overdue = computed(() => this.notes().some((note) => note.overdue));
  protected readonly warning = computed(() => this.notes().find((note) => !note.overdue) ?? null);
  protected readonly stageName = computed(() => this.stages().find((stage) => stage.id === this.value().stageId)?.name ?? null);
  protected readonly names = computed(() => {
    const [first, ...rest] = this.value().assignees;
    return !first ? '' : rest.length ? `${shortName(first.name)} +${rest.length}` : first.name;
  });
  protected readonly allNames = computed(() => this.value().assignees.map((person) => person.name).join(', '));
  protected readonly choices = computed(() => {
    const words = this.search().trim().toLocaleLowerCase();
    const known = new Map([...this.people(), ...this.value().assignees].map((person) => [person.id, person]));
    return [...known.values()].filter((person) => person.name.toLocaleLowerCase().includes(words));
  });

  @HostListener('document:pointerdown', ['$event'])
  protected outside(event: Event): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) {
      this.close();
    }
  }

  protected toggle(event: Event): void {
    event.stopPropagation();
    if (this.open()) {
      this.close();
      return;
    }
    this.search.set('');
    this.picked.set(this.value().assignees.map((person) => person.id));
    this.open.set(true);
    setTimeout(() => {
      if (this.isDate()) {
        this.dateBox()?.focusAndOpen();
        return;
      }
      this.host.nativeElement.querySelector<HTMLInputElement>('input.tf-focus')?.focus();
    });
  }

  protected close(): void {
    this.open.set(false);
    const before = this.value().assignees.map((person) => person.id);
    const after = this.picked();
    if (this.field() === 'assignees' && (before.length !== after.length || after.some((id) => !before.includes(id)))) {
      this.changed.emit({ assigneeIds: after });
    }
  }

  protected cancel(event: Event): void {
    if (!this.open()) return;
    event.stopPropagation();
    this.picked.set(this.value().assignees.map((person) => person.id));
    this.open.set(false);
  }

  protected pickPerson(id: string): void {
    const has = this.picked().includes(id);
    if (this.single()) {
      this.picked.set(has ? [] : [id]);
      this.close();
      return;
    }
    this.picked.update((list) => (has ? list.filter((entry) => entry !== id) : [...list, id]));
  }

  protected pick(change: TaskChange): void {
    this.open.set(false);
    const value = this.value() as unknown as Record<string, unknown>;
    if (Object.entries(change).some(([key, next]) => value[key] !== next)) {
      this.changed.emit(change);
    }
  }

  protected clearPriority(event: Event): void {
    event.stopPropagation();
    this.pick({ priority: null });
  }

  protected dateChanged(value: string): void {
    if (value && value < '2000') return;
    this.pick({ [this.field()]: value || null });
  }
}
