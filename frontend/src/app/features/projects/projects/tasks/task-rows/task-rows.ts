import { Component, inject, input, signal } from '@angular/core';
import { LucideAngularModule, PanelRightOpen, Trash2 } from 'lucide-angular';
import { TranslatePipe } from '../../../../../core/i18n/t.pipe';
import { TaskField } from '../task-field/task-field';
import { Task } from '../task.model';
import { TaskStore } from '../task-store';

@Component({
  selector: 'app-task-rows',
  imports: [LucideAngularModule, TaskField, TranslatePipe],
  templateUrl: './task-rows.html',
  styleUrl: './task-rows.css',
})
export class TaskRows {
  readonly tasks = input.required<Task[]>();
  readonly stageId = input<string | null>(null);
  readonly cancelled = input(false);

  protected readonly store = inject(TaskStore);
  protected readonly OpenIcon = PanelRightOpen;
  protected readonly TrashIcon = Trash2;
  protected readonly renaming = signal<string | null>(null);

  protected rowClick(task: Task): void {
    if (!this.store.canEdit()) this.store.open(task);
  }

  protected rename(event: Event, task: Task): void {
    if (!this.store.canEdit()) return;
    event.stopPropagation();
    if (this.renaming() === task.id) return;
    this.renaming.set(task.id);
    setTimeout(() => {
      const field = document.getElementById(`task-name-${task.id}`) as HTMLInputElement | null;
      field?.focus();
      field?.select();
    });
  }

  protected saveName(event: Event, task: Task): void {
    if (this.renaming() !== task.id) return;
    const name = (event.target as HTMLInputElement).value.trim();
    this.renaming.set(null);
    if (name && name !== task.name) this.store.patch(task, { name });
  }

  protected cancelName(event: Event): void {
    event.stopPropagation();
    this.renaming.set(null);
  }

  protected done(task: Task): number {
    return task.subtasks.filter((subtask) => subtask.done).length;
  }

  protected waits(task: Task): string {
    return this.store
      .unfinishedBefore(task)
      .map((previous) => previous.name)
      .join(', ');
  }

  protected dragStart(event: DragEvent, task: Task): void {
    event.stopPropagation();
    event.dataTransfer?.setData('text/plain', task.id);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
    this.store.dragging.set(task.id);
  }
}
