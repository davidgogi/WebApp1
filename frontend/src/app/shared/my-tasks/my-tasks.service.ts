import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { API_BASE_URL } from '../../core/api';

export interface MyTask {
  kind: 'task' | 'subtask';
  id: string;
  taskId: string;
  name: string;
  taskName: string;
  status: 'todo' | 'in_progress';
  priority: 'low' | 'medium' | 'high' | null;
  dueDate: string | null;
  stage: string | null;
  projectId: string;
  projectCode: string;
  projectName: string;
}

@Injectable({ providedIn: 'root' })
export class MyTasksService {
  private readonly http = inject(HttpClient);

  readonly tasks = signal<MyTask[] | null>(null);
  readonly failed = signal(false);

  refresh(): void {
    this.http.get<MyTask[]>(`${API_BASE_URL}/projects/my-tasks`).subscribe({
      next: (tasks) => {
        this.tasks.set(tasks);
        this.failed.set(false);
      },
      error: () => this.failed.set(true),
    });
  }
}
