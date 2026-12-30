export type CounterpartyStatus = 'active' | 'inactive';
export type OrganizationType = 'company' | 'individual';

export type CounterpartyType = 'supplier' | 'client' | 'both';
export type LegalForm = 'llc' | 'jsc' | 'cooperative' | 'other' | 'individual_entrepreneur' | 'natural_person';

export const LEGAL_FORM_LABELS: Record<LegalForm, string> = {
  llc: 'LLC',
  jsc: 'JSC',
  cooperative: 'Cooperative',
  other: 'Other',
  individual_entrepreneur: 'Individual entrepreneur',
  natural_person: 'Natural person',
};

export const LEGAL_FORMS_BY_TYPE: Record<OrganizationType, LegalForm[]> = {
  company: ['llc', 'jsc', 'cooperative', 'other'],
  individual: ['individual_entrepreneur', 'natural_person'],
};
export type CounterpartySource = 'form' | 'import' | 'rs';

export const ORGANIZATION_TYPE_LABELS: Record<OrganizationType, string> = {
  company: 'Company',
  individual: 'Individual',
};

export const COUNTERPARTY_TYPE_LABELS: Record<CounterpartyType, string> = {
  supplier: 'Supplier',
  client: 'Client',
  both: 'Supplier and client',
};

export const COUNTERPARTY_STATUS_LABELS: Record<CounterpartyStatus, string> = {
  active: 'Active',
  inactive: 'Inactive',
};

export const COUNTERPARTY_HISTORY_ACTIONS: Partial<Record<string, string>> = {
  'counterparty.create': 'Created',
  'counterparty.update': 'Edited',
  'counterparty.status': 'Status changed',
  'counterparty.supplier': 'Marked as supplier',
  'counterparty.import': 'Imported',
  'counterparty.delete': 'Deleted',
  'counterparty.document_add': 'Document added',
  'counterparty.document_delete': 'Document deleted',
  'counterparty.bank_account_add': 'Bank account added',
  'counterparty.bank_account_update': 'Bank account changed',
  'counterparty.bank_account_delete': 'Bank account deleted',
};

export const COUNTERPARTY_SOURCE_LABELS: Record<CounterpartySource, string> = {
  form: 'Form',
  import: 'Import',
  rs: 'RS',
};

export function counterpartyTypeOf(counterparty: { isSupplier: boolean; isClient: boolean }): CounterpartyType {
  return counterparty.isSupplier && counterparty.isClient ? 'both' : counterparty.isSupplier ? 'supplier' : 'client';
}

export type CounterpartyDocumentType = 'contract' | 'extract' | 'power_of_attorney' | 'other';

export const DOCUMENT_TYPE_LABELS: Record<CounterpartyDocumentType, string> = {
  contract: 'Contract',
  extract: 'Extract',
  power_of_attorney: 'Power of attorney',
  other: 'Other',
};

export interface CounterpartyDocument {
  id: string;
  name: string;
  type: CounterpartyDocumentType;
  validUntil: string | null;
  mimeType: string;
  size: number;
  uploadedByName: string;
  createdAt: string;
}

export type CounterpartyReceiptStatus = 'draft' | 'posted' | 'cancelled';

export const COUNTERPARTY_RECEIPT_STATUS_LABELS: Record<CounterpartyReceiptStatus, string> = {
  draft: 'Draft',
  posted: 'Posted',
  cancelled: 'Cancelled',
};

export interface CounterpartyReceipt {
  id: string;
  code: string;
  status: CounterpartyReceiptStatus;
  date: string;
  warehouse: { id: string; code: string; name: string };
  waybillNumber: string | null;
  lineCount: number;
  total: number;
}

export const vatLabel = (vatPayer: boolean) => (vatPayer ? 'VAT payer' : 'Not a VAT payer');

export interface CounterpartyHistoryEntry {
  id: string;
  createdAt: string;
  actorName: string | null;
  action: string;
  source: CounterpartySource | null;
  changes: { field: string; from: string | null; to: string | null }[] | null;
}

export const COUNTERPARTY_HISTORY_SOURCES: Record<CounterpartySource, string> = {
  form: 'UI',
  import: 'Excel import',
  rs: 'WMS receipt',
};

export const COUNTERPARTY_HISTORY_FIELDS: Record<string, string> = {
  name: 'Counterparty name',
  counterpartyType: 'Counterparty role',
  organizationType: 'Counterparty type',
  legalForm: 'Legal form',
  identificationCode: 'Identification code',
  vatPayer: 'VAT status',
  category: 'Category',
  contactPerson: 'Contact person',
  phone: 'Phone',
  email: 'Email',
  address: 'Address',
  actualAddress: 'Actual address',
  note: 'Note',
  deferredPaymentDays: 'Deferred payment term, days',
  discountPercent: 'Discount, %',
  creditLimit: 'Credit limit',
  supplierPaymentDays: 'Payment term, days',
  deliveryDays: 'Delivery term, working days',
  bankAccount: 'Bank account',
  bankAccounts: 'Bank account',
  mainAccount: 'Main bank account',
  contact: 'Contact',
  document: 'File',
  status: 'Status',
};

export const COUNTERPARTY_HISTORY_TRANSLATED = ['counterpartyType', 'organizationType', 'legalForm', 'vatPayer', 'status'];

export interface CounterpartyContact {
  id?: string;
  firstName: string;
  lastName: string;
  phone: string;
  position: string | null;
  email: string | null;
}

export interface Counterparty {
  id: string;
  code: string;
  name: string;
  organizationType: OrganizationType;
  legalForm: LegalForm | null;
  identificationCode: string | null;
  isSupplier: boolean;
  isClient: boolean;
  deferredPaymentDays: number | null;
  discountPercent: number | null;
  creditLimit: number | null;
  supplierPaymentDays: number | null;
  deliveryDays: number | null;
  bankAccount: string | null;
  vatPayer: boolean;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  actualAddress: string | null;
  categoryId: string | null;
  category: string | null;
  note: string | null;
  status: CounterpartyStatus;
  contacts?: CounterpartyContact[];
  productCount: number;
  receiptCount: number;
  projectCount: number;
  requestCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CounterpartyPreviewRow {
  row: number;
  name: string;
  organizationType: OrganizationType;
  counterpartyType: CounterpartyType;
  deferredPaymentDays: number | null;
  category: string;
  identificationCode: string | null;
  vatPayer: boolean;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  status: CounterpartyStatus;
}

type CounterpartyTerms = 'discountPercent' | 'creditLimit' | 'supplierPaymentDays' | 'deliveryDays' | 'bankAccount';

export type CounterpartyPayload = Partial<Pick<Counterparty, CounterpartyTerms>> & Omit<Counterparty, CounterpartyTerms | 'id' | 'code' | 'category' | 'productCount' | 'receiptCount' | 'projectCount' | 'requestCount' | 'createdAt' | 'updatedAt'> & {
  source?: 'form' | 'rs';
};

export const ACCOUNT_CURRENCIES = ['GEL', 'USD', 'EUR', 'GBP'] as const;
export type AccountCurrency = (typeof ACCOUNT_CURRENCIES)[number];

export interface CounterpartyBankAccount {
  id: string;
  bankName: string | null;
  iban: string;
  currency: AccountCurrency;
  note: string | null;
  isMain: boolean;
}

export type BankAccountPayload = Omit<CounterpartyBankAccount, 'id'>;

export const normalizeIban = (value: string) => value.replace(/\s+/g, '').toUpperCase();

export function ibanProblem(iban: string): string {
  if (iban.startsWith('GE') && iban.length !== 22) {
    return 'A Georgian account number has 22 characters';
  }
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) {
    return 'The account number is not a valid IBAN, e.g. GE29NB0000000101904917';
  }
  const digits = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (letter) => String(letter.charCodeAt(0) - 55));
  let remainder = 0;
  for (const digit of digits) {
    remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1 ? '' : 'The account number is not a valid IBAN, e.g. GE29NB0000000101904917';
}

export type CounterpartyProjectStatus = 'planned' | 'in_progress' | 'completed' | 'cancelled';

export const COUNTERPARTY_PROJECT_STATUS_LABELS: Record<CounterpartyProjectStatus, string> = {
  planned: 'Planned',
  in_progress: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export interface CounterpartyProject {
  id: string;
  code: string;
  name: string;
  type: string;
  manager: { id: string; name: string };
  status: CounterpartyProjectStatus;
  startDate: string;
  endDate: string | null;
  eventDate: string | null;
  estimatedBudget?: number | null;
}

export type CounterpartyCategoryStatus = 'active' | 'inactive';

export interface CounterpartyCategory {
  id: string;
  name: string;
  status: CounterpartyCategoryStatus;
  counterpartyCount: number;
}

export interface CounterpartyCategoryHistoryEntry {
  id: string;
  createdAt: string;
  actorName: string;
  kind: 'create' | 'rename' | 'activate' | 'deactivate' | 'delete';
  name: string;
  newName: string | null;
}
