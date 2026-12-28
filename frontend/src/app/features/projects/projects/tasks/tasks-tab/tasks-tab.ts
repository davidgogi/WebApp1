import { Component, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { TranslatePipe } from '../../../../../core/i18n/t.pipe';
import { Project } from '../../project.model';
import { TaskStages } from '../../task-stages/task-stages';
import { TaskBoard } from '../task-board/task-board';
import { TaskDialogs } from '../task-dialogs/task-dialogs';
import { TaskPanel } from '../task-panel/task-panel';
import { TaskTimeline, TimelineScale } from '../task-timeline/task-timeline';
import { TASK_PRIORITIES, TASK_PRIORITY_LABELS } from '../task.model';
import { NONE, TaskStore } from '../task-store';

@Component({
  selector: 'app-tasks-tab',
  imports: [TaskBoard, TaskDialogs, TaskPanel, TaskStages, TaskTimeline, TranslatePipe],
  providers: [TaskStore],
  templateUrl: './tasks-tab.html',
  styleUrl: './tasks-tab.css',
})
export class TasksTab {
  readonly project = input.required<Project>();
  readonly taskId = input<string | null>(null);
  readonly timeline = input(false);
  readonly changed = output<Project>();
  readonly taskIdChanged = output<string | null>();

  protected readonly store = inject(TaskStore);
  private readonly taskStages = viewChild(TaskStages);
  private readonly chart = viewChild(TaskTimeline);
  protected readonly scales: TimelineScale[] = ['day', 'week', 'month'];
  protected readonly scaleLabels: Record<TimelineScale, string> = { day: 'Day', week: 'Week', month: 'Month' };
  protected readonly scale = signal<TimelineScale>(this.savedScale());
  protected readonly empty = computed(() => !this.store.tasks().length && !this.store.stages().length);
  protected readonly none = NONE;
  protected readonly priorities = TASK_PRIORITIES;
  protected readonly priorityLabels = TASK_PRIORITY_LABELS;
  protected readonly panelOpen = computed(() => !!this.store.seed() || !!this.store.selected());

  constructor() {
    this.store.view.set(localStorage.getItem('projects:tasksView') === 'board' ? 'board' : 'table');
    this.store.onProject = (project) => this.changed.emit(project);
    effect(() => {
      if (this.timeline()) this.store.conflictText = 'The record was changed by another user. The timeline was updated';
    });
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
    effect(() => {
      if (!this.timeline()) localStorage.setItem('projects:tasksView', this.store.view());
    });
    effect(() => localStorage.setItem('projects:timelineScale', this.scale()));
  }

  protected toToday(): void {
    this.chart()?.scrollToToday();
  }

  private savedScale(): TimelineScale {
    const saved = localStorage.getItem('projects:timelineScale');
    return saved === 'day' || saved === 'month' ? saved : 'week';
  }

  protected addStage(): void {
    this.taskStages()?.startAdd();
  }
}
