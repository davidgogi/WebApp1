import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/api';
import {
  ProjectTeam,
  ProjectTemplate,
  SetupHistoryEntry,
  SetupStatus,
  TeamPayload,
  TemplateOptions,
  TemplatePayload,
} from './setup.model';

const TEMPLATES = `${API_BASE_URL}/projects/templates`;
const TEAMS = `${API_BASE_URL}/projects/teams`;

@Injectable({ providedIn: 'root' })
export class ProjectSetupService {
  private readonly http = inject(HttpClient);

  templates(): Observable<ProjectTemplate[]> {
    return this.http.get<ProjectTemplate[]>(TEMPLATES);
  }

  template(id: string): Observable<ProjectTemplate> {
    return this.http.get<ProjectTemplate>(`${TEMPLATES}/${id}`);
  }

  templateOptions(): Observable<TemplateOptions> {
    return this.http.get<TemplateOptions>(`${TEMPLATES}/options`);
  }

  templateHistory(id: string): Observable<SetupHistoryEntry[]> {
    return this.http.get<SetupHistoryEntry[]>(`${TEMPLATES}/${id}/history`);
  }

  createTemplate(payload: TemplatePayload): Observable<ProjectTemplate> {
    return this.http.post<ProjectTemplate>(TEMPLATES, payload);
  }

  updateTemplate(id: string, payload: TemplatePayload): Observable<ProjectTemplate> {
    return this.http.put<ProjectTemplate>(`${TEMPLATES}/${id}`, payload);
  }

  setTemplateStatus(id: string, status: SetupStatus): Observable<ProjectTemplate> {
    return this.http.patch<ProjectTemplate>(`${TEMPLATES}/${id}/status`, { status });
  }

  removeTemplate(id: string): Observable<void> {
    return this.http.delete<void>(`${TEMPLATES}/${id}`);
  }

  teams(): Observable<ProjectTeam[]> {
    return this.http.get<ProjectTeam[]>(TEAMS);
  }

  team(id: string): Observable<ProjectTeam> {
    return this.http.get<ProjectTeam>(`${TEAMS}/${id}`);
  }

  teamHistory(id: string): Observable<SetupHistoryEntry[]> {
    return this.http.get<SetupHistoryEntry[]>(`${TEAMS}/${id}/history`);
  }

  createTeam(payload: TeamPayload): Observable<ProjectTeam> {
    return this.http.post<ProjectTeam>(TEAMS, payload);
  }

  updateTeam(id: string, payload: TeamPayload): Observable<ProjectTeam> {
    return this.http.put<ProjectTeam>(`${TEAMS}/${id}`, payload);
  }

  setTeamStatus(id: string, status: SetupStatus): Observable<ProjectTeam> {
    return this.http.patch<ProjectTeam>(`${TEAMS}/${id}/status`, { status });
  }

  removeTeam(id: string): Observable<void> {
    return this.http.delete<void>(`${TEAMS}/${id}`);
  }
}

export function errorMessage(error: { error?: { message?: unknown } }, fallback: string): string {
  const message = error.error?.message;
  return Array.isArray(message) ? message.join(', ') : typeof message === 'string' ? message : fallback;
}
