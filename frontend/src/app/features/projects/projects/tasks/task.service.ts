import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../../../../core/api';
import { ProjectHistoryEntry } from '../project.model';
import { NewTask, SubtaskChange, TaskBoardData, TaskChange, TaskComment, TaskDependency, TaskRestore } from './task.model';

@Injectable({ providedIn: 'root' })
export class TaskService {
  private readonly http = inject(HttpClient);

  board(projectId: string): Observable<TaskBoardData> {
    return this.http.get<TaskBoardData>(this.url(projectId));
  }

  create(projectId: string, task: NewTask): Observable<TaskBoardData> {
    return this.http.post<TaskBoardData>(this.url(projectId), task);
  }

  update(projectId: string, taskId: string, change: TaskChange): Observable<TaskBoardData> {
    return this.http.patch<TaskBoardData>(this.url(projectId, taskId), change);
  }

  remove(projectId: string, taskId: string): Observable<TaskBoardData> {
    return this.http.delete<TaskBoardData>(this.url(projectId, taskId));
  }

  addSubtask(projectId: string, taskId: string, name: string): Observable<TaskBoardData> {
    return this.http.post<TaskBoardData>(this.url(projectId, taskId, 'subtasks'), { name });
  }

  updateSubtask(projectId: string, taskId: string, subtaskId: string, change: SubtaskChange): Observable<TaskBoardData> {
    return this.http.patch<TaskBoardData>(this.url(projectId, taskId, 'subtasks', subtaskId), change);
  }

  removeSubtask(projectId: string, taskId: string, subtaskId: string): Observable<TaskBoardData> {
    return this.http.delete<TaskBoardData>(this.url(projectId, taskId, 'subtasks', subtaskId));
  }

  addDependency(projectId: string, taskId: string, dependency: TaskDependency): Observable<TaskBoardData> {
    return this.http.post<TaskBoardData>(this.url(projectId, taskId, 'dependencies'), dependency);
  }

  removeDependency(projectId: string, taskId: string, otherId: string): Observable<TaskBoardData> {
    return this.http.delete<TaskBoardData>(this.url(projectId, taskId, 'dependencies', otherId));
  }

  restore(projectId: string, restore: TaskRestore): Observable<TaskBoardData> {
    return this.http.post<TaskBoardData>(this.url(projectId, 'restore'), restore);
  }

  history(projectId: string, taskId: string): Observable<ProjectHistoryEntry[]> {
    return this.http.get<ProjectHistoryEntry[]>(this.url(projectId, taskId, 'history'));
  }

  comments(projectId: string, taskId: string): Observable<TaskComment[]> {
    return this.http.get<TaskComment[]>(this.url(projectId, taskId, 'comments'));
  }

  addComment(projectId: string, taskId: string, text: string): Observable<TaskComment[]> {
    return this.http.post<TaskComment[]>(this.url(projectId, taskId, 'comments'), { text });
  }

  updateComment(projectId: string, taskId: string, commentId: string, text: string): Observable<TaskComment[]> {
    return this.http.patch<TaskComment[]>(this.url(projectId, taskId, 'comments', commentId), { text });
  }

  removeComment(projectId: string, taskId: string, commentId: string): Observable<TaskComment[]> {
    return this.http.delete<TaskComment[]>(this.url(projectId, taskId, 'comments', commentId));
  }

  private url(projectId: string, ...path: string[]): string {
    return [`${API_BASE_URL}/projects/projects/${projectId}/tasks`, ...path].join('/');
  }
}
