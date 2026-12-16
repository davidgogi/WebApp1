import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/api';
import { ProjectType, ProjectTypeHistoryEntry, ProjectTypeStatus } from './project-type.model';

const API_URL = `${API_BASE_URL}/projects/types`;

@Injectable({ providedIn: 'root' })
export class ProjectTypeService {
  private readonly http = inject(HttpClient);

  list(): Observable<ProjectType[]> {
    return this.http.get<ProjectType[]>(API_URL);
  }

  history(): Observable<ProjectTypeHistoryEntry[]> {
    return this.http.get<ProjectTypeHistoryEntry[]>(`${API_URL}/history`);
  }

  create(name: string): Observable<ProjectType> {
    return this.http.post<ProjectType>(API_URL, { name });
  }

  update(id: string, changes: { name?: string; status?: ProjectTypeStatus }): Observable<ProjectType> {
    return this.http.patch<ProjectType>(`${API_URL}/${id}`, changes);
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(`${API_URL}/${id}`);
  }
}
