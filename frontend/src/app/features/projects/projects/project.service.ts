import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/api';
import { Counterparty, CounterpartyPayload } from '../../../shared/counterparties/counterparty.model';
import { Project, ProjectHistoryEntry, ProjectOptions, ProjectPayload, TaskStagePayload } from './project.model';

export interface StagePayload {
  name: string;
  startDate: string | null;
  endDate: string | null;
}

const API_URL = `${API_BASE_URL}/projects/projects`;

@Injectable({ providedIn: 'root' })
export class ProjectService {
  private readonly http = inject(HttpClient);

  list(): Observable<Project[]> {
    return this.http.get<Project[]>(API_URL);
  }

  get(id: string): Observable<Project> {
    return this.http.get<Project>(`${API_URL}/${id}`);
  }

  history(id: string): Observable<ProjectHistoryEntry[]> {
    return this.http.get<ProjectHistoryEntry[]>(`${API_URL}/${id}/history`);
  }

  addMember(id: string, employeeId: string, role: string): Observable<Project> {
    return this.http.post<Project>(`${API_URL}/${id}/members`, { employeeId, role });
  }

  addStage(id: string, stage: StagePayload): Observable<Project> {
    return this.http.post<Project>(`${API_URL}/${id}/stages`, stage);
  }

  updateStage(id: string, stageId: string, stage: StagePayload): Observable<Project> {
    return this.http.patch<Project>(`${API_URL}/${id}/stages/${stageId}`, stage);
  }

  removeStage(id: string, stageId: string): Observable<Project> {
    return this.http.delete<Project>(`${API_URL}/${id}/stages/${stageId}`);
  }

  addTaskStage(id: string, stage: TaskStagePayload): Observable<Project> {
    return this.http.post<Project>(`${API_URL}/${id}/task-stages`, stage);
  }

  updateTaskStage(id: string, stageId: string, stage: TaskStagePayload): Observable<Project> {
    return this.http.patch<Project>(`${API_URL}/${id}/task-stages/${stageId}`, stage);
  }

  orderTaskStages(id: string, ids: string[]): Observable<Project> {
    return this.http.put<Project>(`${API_URL}/${id}/task-stages/order`, { ids });
  }

  removeTaskStage(id: string, stageId: string, moveToStageId: string): Observable<Project> {
    return this.http.delete<Project>(`${API_URL}/${id}/task-stages/${stageId}`, {
      params: moveToStageId ? { moveToStageId } : {},
    });
  }

  removeMember(id: string, memberId: string): Observable<Project> {
    return this.http.delete<Project>(`${API_URL}/${id}/members/${memberId}`);
  }

  options(): Observable<ProjectOptions> {
    return this.http.get<ProjectOptions>(`${API_URL}/options`);
  }

  createClient(payload: CounterpartyPayload): Observable<Counterparty> {
    return this.http.post<Counterparty>(`${API_URL}/clients`, payload);
  }

  create(payload: ProjectPayload): Observable<Project> {
    return this.http.post<Project>(API_URL, payload);
  }

  update(id: string, payload: Partial<ProjectPayload>): Observable<Project> {
    return this.http.patch<Project>(`${API_URL}/${id}`, payload);
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(`${API_URL}/${id}`);
  }
}
