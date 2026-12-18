import { HttpErrorResponse } from '@angular/common/http';
import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { TranslatePipe } from '../../../../../core/i18n/t.pipe';
import { ProjectService } from '../../project.service';
import { TaskDialogs } from '../task-dialogs/task-dialogs';
import { TaskPanel } from '../task-panel/task-panel';
import { TaskStore } from '../task-store';

@Component({
  selector: 'app-task-page',
  imports: [TaskDialogs, TaskPanel, TranslatePipe],
  providers: [TaskStore],
  template: `
    @if (error() || store.loadError()) {
      <p class="field-error">{{ error() || store.loadError() | t }}</p>
    } @else if (!store.board()) {
      <p class="page-description">{{ 'Loading…' | t }}</p>
    } @else if (store.selected()) {
      <app-task-panel layout="page" />
    } @else {
      <p class="field-error">{{ 'This task does not exist or you cannot see it.' | t }}</p>
    }
    <app-task-dialogs />
  `,
})
export class TaskPage {
  readonly id = input.required<string>();
  readonly taskId = input.required<string>();

  protected readonly store = inject(TaskStore);
  private readonly projects = inject(ProjectService);
  private readonly router = inject(Router);
  protected readonly error = signal('');

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() =>
        this.projects.get(id).subscribe({
          next: (project) => this.store.load(project),
          error: (error: HttpErrorResponse) =>
            this.error.set(error.status === 404 ? 'This task does not exist or you cannot see it.' : 'Could not load the project.'),
        }),
      );
    });
    effect(() => {
      const taskId = this.taskId();
      untracked(() => this.store.selectedId.set(taskId));
    });
    effect(() => {
      const selected = this.store.selectedId();
      untracked(() => {
        if (selected === this.taskId()) return;
        const project = ['/projects/projects', this.id()];
        void (selected
          ? this.router.navigate([...project, 'tasks', selected])
          : this.router.navigate(project, { queryParams: { tab: 'tasks' } }));
      });
    });
  }
}
