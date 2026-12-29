export type ExpenseSettingStatus = 'active' | 'inactive';

export type ExpenseSetupKind = 'categories' | 'documents';

export interface DocumentTypeRef {
  id: string;
  name: string;
  status: ExpenseSettingStatus;
}

export interface DocumentType extends DocumentTypeRef {
  categoryCount: number;
  fileCount: number;
}

export interface ExpenseCategory extends DocumentTypeRef {
  documentTypes: DocumentTypeRef[];
  budgetCount: number;
  expenseCount: number;
}

export interface ExpenseSetupChange {
  field: string;
  from: string | null;
  to: string | null;
}

export interface ExpenseSetupHistoryEntry {
  id: string;
  createdAt: string;
  actorName: string;
  action: string;
  changes: ExpenseSetupChange[];
}

export interface ExpenseSetupPayload {
  name?: string;
  status?: ExpenseSettingStatus;
  documentTypeIds?: string[];
}
