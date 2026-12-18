import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { Flag, Hourglass, LucideAngularModule, MessageSquare, Plus, SquareCheck, TriangleAlert } from 'lucide-angular';
import { TranslatePipe } from '../../../../../core/i18n/t.pipe';
import { TASK_PRIORITY_LABELS, TASK_STATUSES, TASK_STATUS_LABELS, Task, TaskStatus, shortName } from '../task.model';
import { TaskStore } from '../task-store';

@Component({
  selector: 'app-task-board',
  imports: [DatePipe, LucideAngularModule, TranslatePipe],
  templateUrl: './task-board.html',
  styleUrl: './task-board.css',
})
export class TaskBoard {
  protected readonly store = inject(TaskStore);

  protected readonly FlagIcon = Flag;
  protected readonly WaitIcon = Hourglass;
  protected readonly CommentIcon = MessageSquare;
  protected readonly SubtaskIcon = SquareCheck;
  protected readonly PlusIcon = Plus;
  protected readonly WarningIcon = TriangleAlert;
  protected readonly priorityLabels = TASK_PRIORITY_LABELS;

  protected readonly over = signal<TaskStatus | null>(null);
  protected readonly columns = computed(() =>
    TASK_STATUSES.map((status) => ({
      status,
      label: TASK_STATUS_LABELS[status],
      tasks: this.store.shown().filter((task) => task.status === status),
    })),
  );

  protected people(task: Task): string {
    const [first, ...rest] = task.assignees;
    return first ? shortName(first.name) + (rest.length ? ` +${rest.length}` : '') : '-';
  }

  protected allPeople(task: Task): string {
    return task.assignees.map((person) => person.name).join(', ');
  }

  protected waits(task: Task): string {
    return this.store
      .unfinishedBefore(task)
      .map((previous) => previous.name)
      .join(', ');
  }

  protected done(task: Task): number {
    return task.subtasks.filter((subtask) => subtask.done).length;
  }

  protected dragStart(event: DragEvent, task: Task): void {
    event.dataTransfer?.setData('text/plain', task.id);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
    this.store.dragging.set(task.id);
  }

  protected dragOver(event: DragEvent, status: TaskStatus): void {
    if (!this.store.dragging()) return;
    event.preventDefault();
    this.over.set(status);
  }

  protected drop(event: DragEvent, status: TaskStatus): void {
    event.preventDefault();
    const task = this.store.task(this.store.dragging() ?? '');
    this.dragEnd();
    if (task && task.status !== status) this.store.patch(task, { status });
  }

  protected dragEnd(): void {
    this.over.set(null);
    this.store.dragging.set(null);
  }
}
