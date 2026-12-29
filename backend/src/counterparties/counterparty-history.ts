import { AuditChange } from '../audit/audit-log.entity.js';
import { Counterparty } from './counterparty.entity.js';
import { CounterpartyStatus } from './counterparty-status.enum.js';
import { LegalForm } from './legal-form.enum.js';
import { OrganizationType } from './organization-type.enum.js';

type Snapshot = Record<string, string | null>;

const LEGAL_FORM_NAMES: Record<LegalForm, string> = {
  [LegalForm.LLC]: 'LLC',
  [LegalForm.JSC]: 'JSC',
  [LegalForm.COOPERATIVE]: 'Cooperative',
  [LegalForm.OTHER]: 'Other',
  [LegalForm.INDIVIDUAL_ENTREPRENEUR]: 'Individual entrepreneur',
  [LegalForm.NATURAL_PERSON]: 'Natural person',
};

const ORGANIZATION_TYPE_NAMES: Record<OrganizationType, string> = {
  [OrganizationType.COMPANY]: 'Company',
  [OrganizationType.INDIVIDUAL]: 'Individual',
};

export const MANAGER_HIDDEN_HISTORY_FIELDS = new Set([
  'deferredPaymentDays',
  'discountPercent',
  'creditLimit',
  'supplierPaymentDays',
  'deliveryDays',
  'bankAccount',
  'bankAccounts',
  'mainAccount',
  'document',
]);

const text = (value: string | number | null | undefined): string | null =>
  value === null || value === undefined || value === '' ? null : String(value);

export function counterpartyTypeName(counterparty: Pick<Counterparty, 'isSupplier' | 'isClient'>): string {
  return counterparty.isSupplier && counterparty.isClient
    ? 'Supplier and client'
    : counterparty.isSupplier
      ? 'Supplier'
      : 'Client';
}

export function counterpartySnapshot(counterparty: Counterparty, category: string | null): Snapshot {
  return {
    name: counterparty.name,
    counterpartyType: counterpartyTypeName(counterparty),
    organizationType: ORGANIZATION_TYPE_NAMES[counterparty.organizationType],
    legalForm: counterparty.legalForm ? LEGAL_FORM_NAMES[counterparty.legalForm] : null,
    identificationCode: text(counterparty.identificationCode),
    vatPayer: counterparty.vatPayer ? 'VAT payer' : 'Not a VAT payer',
    category: text(category),
    contactPerson: text(counterparty.contactPerson),
    phone: text(counterparty.phone),
    email: text(counterparty.email),
    address: text(counterparty.address),
    actualAddress: text(counterparty.actualAddress),
    note: text(counterparty.note),
    deferredPaymentDays: text(counterparty.deferredPaymentDays),
    discountPercent: text(counterparty.discountPercent),
    creditLimit: text(counterparty.creditLimit),
    supplierPaymentDays: text(counterparty.supplierPaymentDays),
    deliveryDays: text(counterparty.deliveryDays),
    bankAccount: text(counterparty.bankAccount),
    status: counterparty.status === CounterpartyStatus.ACTIVE ? 'Active' : 'Inactive',
  };
}

export function snapshotChanges(before: Snapshot, after: Snapshot): AuditChange[] {
  return Object.keys(after)
    .filter((field) => before[field] !== after[field])
    .map((field) => ({ field, from: before[field], to: after[field] }));
}

interface ContactLike {
  firstName: string;
  lastName: string;
  phone: string;
  position?: string | null;
  email?: string | null;
}

const contactText = ({ firstName, lastName, phone, position, email }: ContactLike): string =>
  [`${firstName} ${lastName}`.trim(), phone, position, email].filter(Boolean).join(', ');

export function contactChanges(before: ContactLike[], after: ContactLike[]): AuditChange[] {
  const left = before.map(contactText);
  const right = after.map(contactText);
  const removed = left.filter((value) => !right.includes(value));
  const added = right.filter((value) => !left.includes(value));
  const changes: AuditChange[] = [];
  for (let index = 0; index < Math.max(removed.length, added.length); index++) {
    changes.push({ field: 'contact', from: removed[index] ?? null, to: added[index] ?? null });
  }
  return changes;
}

export function bankAccountText(account: {
  iban: string;
  currency: string;
  bankName?: string | null;
  note?: string | null;
}): string {
  return [account.iban, account.currency, account.bankName, account.note].filter(Boolean).join(' · ');
}
