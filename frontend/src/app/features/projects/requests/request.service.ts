import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/api';
import { ProjectRequest, RequestHistoryEntry, RequestOptions, RequestPayload } from './request.model';

const API_URL = `${API_BASE_URL}/projects/requests`;

@Injectable({ providedIn: 'root' })
export class RequestService {
  private readonly http = inject(HttpClient);

  list(): Observable<ProjectRequest[]> {
    return this.http.get<ProjectRequest[]>(API_URL);
  }

  get(id: string): Observable<ProjectRequest> {
    return this.http.get<ProjectRequest>(`${API_URL}/${id}`);
  }

  history(id: string): Observable<RequestHistoryEntry[]> {
    return this.http.get<RequestHistoryEntry[]>(`${API_URL}/${id}/history`);
  }

  options(): Observable<RequestOptions> {
    return this.http.get<RequestOptions>(`${API_URL}/options`);
  }

  create(payload: RequestPayload): Observable<ProjectRequest> {
    return this.http.post<ProjectRequest>(API_URL, payload);
  }

  update(id: string, payload: RequestPayload): Observable<ProjectRequest> {
    return this.http.patch<ProjectRequest>(`${API_URL}/${id}`, payload);
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(`${API_URL}/${id}`);
  }
}
