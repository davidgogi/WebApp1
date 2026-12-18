import { Component, computed, effect, inject, input, output, untracked, viewChild } from '@angular/core';
import { TranslatePipe } from '../../../../../core/i18n/t.pipe';
import { Project } from '../../project.model';
import { TaskStages } from '../../task-stages/task-stages';
import { TaskBoard } from '../task-board/task-board';
import { TaskDialogs } from '../task-dialogs/task-dialogs';
import { TaskPanel } from '../task-panel/task-panel';
import { TASK_PRIORITIES, TASK_PRIORITY_LABELS } from '../task.model';
import { NONE, TaskStore } from '../task-store';

@Component({
  selector: 'app-tasks-tab',
  imports: [TaskBoard, TaskDialogs, TaskPanel, TaskStages, TranslatePipe],
  providers: [TaskStore],
  templateUrl: './tasks-tab.html',
  styleUrl: './tasks-tab.css',
})
export class TasksTab {
  readonly project = input.required<Project>();
  readonly taskId = input<string | null>(null);
  readonly changed = output<Project>();
  readonly taskIdChanged = output<string | null>();

  protected readonly store = inject(TaskStore);
  private readonly taskStages = viewChild(TaskStages);
  protected readonly none = NONE;
  protected readonly priorities = TASK_PRIORITIES;
  protected readonly priorityLabels = TASK_PRIORITY_LABELS;
  protected readonly panelOpen = computed(() => !!this.store.seed() || !!this.store.selected());

  constructor() {
    this.store.view.set(localStorage.getItem('projects:tasksView') === 'board' ? 'board' : 'table');
    effect(() => {
      const project = this.project();
      untracked(() => this.store.load(project));
    });
    effect(() => {
      const id = this.taskId();
      untracked(() => {
        if (id && id !== this.store.selectedId()) {
          this.store.seed.set(null);
          this.store.selectedId.set(id);
        }
      });
    });
    effect(() => {
      const id = this.store.selectedId();
      untracked(() => {
        if (id !== this.taskId()) this.taskIdChanged.emit(id);
      });
    });
    effect(() => localStorage.setItem('projects:tasksView', this.store.view()));
  }

  protected addStage(): void {
    this.taskStages()?.startAdd();
  }
}
