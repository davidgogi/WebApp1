import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/api';
import { Counterparty, CounterpartyPayload } from '../../../shared/counterparties/counterparty.model';
import { Project, ProjectHistoryEntry, ProjectOptions, ProjectPayload } from './project.model';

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
