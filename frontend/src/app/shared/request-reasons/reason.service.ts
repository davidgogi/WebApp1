import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../../core/api';
import { ReasonKind, ReasonStatus, RequestReason } from './reason.model';

const API_URL = `${API_BASE_URL}/projects/reasons`;

@Injectable({ providedIn: 'root' })
export class ReasonService {
  private readonly http = inject(HttpClient);

  list(): Observable<RequestReason[]> {
    return this.http.get<RequestReason[]>(API_URL);
  }

  otherUsage(): Observable<Record<ReasonKind, number>> {
    return this.http.get<Record<ReasonKind, number>>(`${API_URL}/other-usage`);
  }

  create(kind: ReasonKind, name: string): Observable<RequestReason> {
    return this.http.post<RequestReason>(API_URL, { kind, name });
  }

  update(id: string, changes: { name?: string; status?: ReasonStatus }): Observable<RequestReason> {
    return this.http.patch<RequestReason>(`${API_URL}/${id}`, changes);
  }

  reorder(kind: ReasonKind, ids: string[]): Observable<void> {
    return this.http.put<void>(`${API_URL}/order`, { kind, ids });
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(`${API_URL}/${id}`);
  }
}
