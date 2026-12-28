import { Component, inject, input, output } from '@angular/core';
import { ChevronDown, ChevronRight, LucideAngularModule } from 'lucide-angular';
import { today } from '../../../../../core/dates';
import { TranslatePipe } from '../../../../../core/i18n/t.pipe';
import { TaskStage } from '../../project.model';
import type { TimelineRow } from '../task-timeline/task-timeline';
import { Subtask, TASK_STATUS_LABELS, Task, initials, isOpen } from '../task.model';
import { TaskStore } from '../task-store';

@Component({
  selector: 'app-timeline-table',
  imports: [LucideAngularModule, TranslatePipe],
  templateUrl: './timeline-table.html',
  styleUrl: './timeline-table.css',
})
export class TimelineTable {
  readonly head = input(false);
  readonly rows = input<TimelineRow[]>([]);
  readonly toggleGroup = output<string>();
  readonly toggleTask = output<Task>();

  protected readonly store = inject(TaskStore);
  protected readonly OpenIcon = ChevronDown;
  protected readonly ClosedIcon = ChevronRight;
  protected readonly statusLabels = TASK_STATUS_LABELS;
  protected readonly initials = initials;
  private readonly now = today();

  protected date(value: string | null): string {
    return value ? value.split('-').reverse().join('.') : '—';
  }

  protected progress(stage: TaskStage): { done: number; total: number } {
    return this.store.progress(stage.id);
  }

  protected overdue(task: Task): boolean {
    return isOpen(task) && !!task.dueDate && task.dueDate < this.now;
  }

  protected subtaskOverdue(subtask: Subtask): boolean {
    return !subtask.done && !!subtask.dueDate && subtask.dueDate < this.now;
  }
}
