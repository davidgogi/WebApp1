import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/api';
import {
  DocumentType,
  ExpenseCategory,
  ExpenseSetupHistoryEntry,
  ExpenseSetupKind,
  ExpenseSetupPayload,
} from './expense-setup.model';

const URLS: Record<ExpenseSetupKind, string> = {
  categories: `${API_BASE_URL}/projects/expense-categories`,
  documents: `${API_BASE_URL}/projects/document-types`,
};

@Injectable({ providedIn: 'root' })
export class ExpenseSetupService {
  private readonly http = inject(HttpClient);

  categories(): Observable<ExpenseCategory[]> {
    return this.http.get<ExpenseCategory[]>(URLS.categories);
  }

  documentTypes(): Observable<DocumentType[]> {
    return this.http.get<DocumentType[]>(URLS.documents);
  }

  history(kind: ExpenseSetupKind): Observable<ExpenseSetupHistoryEntry[]> {
    return this.http.get<ExpenseSetupHistoryEntry[]>(`${URLS[kind]}/history`);
  }

  create<T>(kind: ExpenseSetupKind, payload: ExpenseSetupPayload): Observable<T> {
    return this.http.post<T>(URLS[kind], payload);
  }

  update<T>(kind: ExpenseSetupKind, id: string, payload: ExpenseSetupPayload): Observable<T> {
    return this.http.patch<T>(`${URLS[kind]}/${id}`, payload);
  }

  remove(kind: ExpenseSetupKind, id: string): Observable<void> {
    return this.http.delete<void>(`${URLS[kind]}/${id}`);
  }
}
