import { deferredPaymentProblem } from '../../../shared/counterparties/deferred-payment';
import { Component, OnInit, computed, effect, inject, input, signal } from '@angular/core';
import { CategoryPicker } from '../../../shared/counterparties/category-picker/category-picker';
import { CodeOwnerCheck, codeProblem, georgianCodeHint, normalizeCode } from '../../../shared/counterparties/identification-code';
import { DateInput } from '../../../shared/date-input/date-input';
import { DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Check, ChevronLeft, History, LucideAngularModule, PenLine, X } from 'lucide-angular';
import { Subscription } from 'rxjs';
import {
  ACCOUNT_CURRENCIES,
  AccountCurrency,
  BankAccountPayload,
  COUNTERPARTY_HISTORY_ACTIONS,
  COUNTERPARTY_PROJECT_STATUS_LABELS,
  CounterpartyProject,
  COUNTERPARTY_TYPE_LABELS,
  CounterpartyBankAccount,
  CounterpartyPayload,
  CounterpartyType,
  counterpartyTypeOf,
  ibanProblem,
  normalizeIban,
  OrganizationType,
  COUNTERPARTY_HISTORY_FIELDS,
  COUNTERPARTY_HISTORY_SOURCES,
  COUNTERPARTY_HISTORY_TRANSLATED,
  Counterparty,
  CounterpartyDocument,
  CounterpartyDocumentType,
  CounterpartyHistoryEntry,
  DOCUMENT_TYPE_LABELS,
  ORGANIZATION_TYPE_LABELS,
  vatLabel,
} from '../../../shared/counterparties/counterparty.model';
import { CounterpartyService } from '../../../shared/counterparties/counterparty.service';
import { canAccessModule, inModule, isAtLeast } from '../../../core/auth/access';
import { AuthService } from '../../../core/auth/auth.service';
import { CounterpartyForm } from '../../../shared/counterparties/counterparty-form/counterparty-form';
import { Modal } from '../../../shared/modal/modal';
import { TranslatePipe } from '../../../core/i18n/t.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { saveFile } from '../../../shared/xlsx-import/xlsx-import.model';
import { HistoryDrawer } from '../../../shared/history-drawer/history-drawer';
import { isValidEmail } from '../../../shared/email/email';

const MAX_DOCUMENT_SIZE = 10 * 1024 * 1024;
const DOCUMENT_ACCEPT = '.pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx';

const todayIso = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

type Section = 'main' | 'contact';

interface Draft {
  counterpartyType: CounterpartyType;
  organizationType: OrganizationType;
  identificationCode: string;
  vatPayer: boolean;
  categoryId: string;
  deferredPayment: boolean;
  deferredPaymentDays: number | null;
  note: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
}

interface AccountDraft {
  id: string | null;
  bankName: string;
  iban: string;
  currency: AccountCurrency;
  note: string;
  isMain: boolean;
}

const CREATED_SOURCE_LABELS: Record<string, string> = { form: 'Manually', import: 'Import', rs: 'RS' };

const errorText = (error: HttpErrorResponse, fallback: string) => {
  const message = error.error?.message;
  return Array.isArray(message) ? message.join(', ') : typeof message === 'string' ? message : fallback;
};

type Tab = 'main' | 'contacts' | 'projects' | 'invoices' | 'transactions';

interface TabItem {
  key: Tab;
  label: string;
  pm?: boolean;
}

const CLIENT_TABS: TabItem[] = [
  { key: 'main', label: 'Main information' },
  { key: 'contacts', label: 'Contacts' },
  { key: 'projects', label: 'Projects', pm: true },
  { key: 'invoices', label: 'Invoices', pm: true },
  { key: 'transactions', label: 'Transactions' },
];

const SUPPLIER_TABS: TabItem[] = [
  { key: 'main', label: 'Main information' },
  { key: 'contacts', label: 'Contacts' },
];

@Component({
  selector: 'app-counterparty-view',
  imports: [DateInput, TranslatePipe, DatePipe, DecimalPipe, NgTemplateOutlet, FormsModule, RouterLink, LucideAngularModule, Modal, CounterpartyForm, CategoryPicker, HistoryDrawer],
  templateUrl: './counterparty-view.html',
  styleUrl: './counterparty-view.css',
})
export class CounterpartyView implements OnInit {
  private readonly counterpartyService = inject(CounterpartyService);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(I18nService);

  readonly id = input.required<string>();

  protected readonly BackIcon = ChevronLeft;
  protected readonly HistoryIcon = History;
  protected readonly EditIcon = PenLine;
  protected readonly RemoveIcon = X;
  protected readonly SaveIcon = Check;
  protected readonly currencies = ACCOUNT_CURRENCIES;
  protected readonly counterpartyTypeLabels = COUNTERPARTY_TYPE_LABELS;
  protected readonly createdSourceLabels = CREATED_SOURCE_LABELS;

  protected readonly organizationTypeLabels = ORGANIZATION_TYPE_LABELS;
  protected readonly historyActions = COUNTERPARTY_HISTORY_ACTIONS;
  protected readonly historySources = COUNTERPARTY_HISTORY_SOURCES;
  protected readonly historyFields = COUNTERPARTY_HISTORY_FIELDS;
  protected readonly historyTranslated = COUNTERPARTY_HISTORY_TRANSLATED;
  protected readonly documentTypeLabels = DOCUMENT_TYPE_LABELS;
  protected readonly documentTypes = Object.keys(DOCUMENT_TYPE_LABELS) as CounterpartyDocumentType[];
  protected readonly documentAccept = DOCUMENT_ACCEPT;
  protected readonly vatLabel = vatLabel;
  protected readonly year = new Date().getFullYear();

  protected readonly counterparty = signal<Counterparty | null>(null);
  protected readonly history = signal<CounterpartyHistoryEntry[]>([]);
  protected readonly documents = signal<CounterpartyDocument[]>([]);
  protected readonly errorMessage = signal('');
  protected readonly documentsError = signal('');
  protected readonly tab = signal<Tab>('main');
  protected readonly isHistoryOpen = signal(false);
  protected readonly isFormOpen = signal(false);

  protected readonly isUploadOpen = signal(false);
  protected readonly uploadFile = signal<File | null>(null);
  protected readonly uploadType = signal<CounterpartyDocumentType>('contract');
  protected readonly uploadValidUntil = signal('');
  protected readonly uploadError = signal('');
  protected readonly isUploading = signal(false);

  protected readonly editing = signal<Section | null>(null);
  protected readonly draft = signal<Draft | null>(null);
  protected readonly codeOwner = new CodeOwnerCheck();
  protected readonly codeHint = computed(() => {
    const d = this.draft();
    return d ? georgianCodeHint(normalizeCode(d.identificationCode), d.organizationType) : '';
  });
  private readonly draftCode = computed(() => (this.editing() === 'main' ? (this.draft()?.identificationCode ?? '') : ''));
  private readonly codeWatch = effect(() => this.codeOwner.check(this.draftCode(), this.id()));
  protected readonly sectionError = signal('');
  protected readonly isSaving = signal(false);

  protected readonly accounts = signal<CounterpartyBankAccount[]>([]);
  protected readonly accountsError = signal('');
  protected readonly accountDraft = signal<AccountDraft | null>(null);
  protected readonly accountTouched = signal(false);
  protected readonly accountError = signal('');
  protected readonly accountUsedBy = signal<string[]>([]);
  protected readonly isSavingAccount = signal(false);
  protected readonly accountIbanProblem = computed(() => {
    const draft = this.accountDraft();
    if (!draft) {
      return '';
    }
    const iban = normalizeIban(draft.iban);
    return iban ? ibanProblem(iban) : 'Enter the account number';
  });
  private usedElsewhereRequest?: Subscription;

  protected readonly created = computed(() =>
    [...this.history()].reverse().find((entry) => entry.action === 'counterparty.create' || entry.action === 'counterparty.import'),
  );
  protected readonly roleText = computed(() => {
    const counterparty = this.counterparty();
    if (!counterparty) {
      return [];
    }
    return [counterparty.isClient ? 'Client' : '', counterparty.isSupplier ? 'Supplier' : ''].filter(Boolean);
  });

  protected readonly isClient = computed(() => !!this.counterparty()?.isClient);
  protected readonly projectStatusLabels = COUNTERPARTY_PROJECT_STATUS_LABELS;
  protected readonly hasProjects = computed(() => canAccessModule(this.auth.user(), 'projects'));
  protected readonly canEdit = computed(() => isAtLeast(this.auth.user(), 'module_admin'));
  protected readonly canAddProject = computed(
    () => this.hasProjects() && isAtLeast(inModule(this.auth.user(), 'projects'), 'module_admin'),
  );
  protected readonly seesBudget = computed(() => this.hasProjects() && isAtLeast(inModule(this.auth.user(), 'projects'), 'manager'));
  protected readonly projects = signal<CounterpartyProject[] | null>(null);
  protected readonly activeProjects = computed(
    () => this.projects()?.filter((p) => p.status === 'planned' || p.status === 'in_progress') ?? [],
  );
  protected readonly completedThisYear = computed(
    () =>
      this.projects()?.filter((p) => p.status === 'completed' && (p.eventDate ?? p.endDate ?? p.startDate).startsWith(String(this.year))).length ?? 0,
  );
  protected readonly nextDeadline = computed(() => {
    const today = new Date().toISOString().slice(0, 10);
    return (
      this.activeProjects()
        .map((p) => p.eventDate ?? p.endDate)
        .filter((date): date is string => !!date && date >= today)
        .sort()[0] ?? null
    );
  });
  protected readonly tabs = computed(() => (this.isClient() ? CLIENT_TABS : SUPPLIER_TABS));
  protected readonly initial = computed(() => (this.counterparty()?.name.trim().charAt(0) ?? '').toUpperCase());
  protected readonly contactCount = computed(() => {
    const counterparty = this.counterparty();
    return counterparty ? (counterparty.contactPerson ? 1 : 0) + (counterparty.contacts?.length ?? 0) : 0;
  });

  ngOnInit(): void {
    this.load();
  }

  openForm(): void {
    this.cancelEdit();
    this.isFormOpen.set(true);
  }

  onSaved(): void {
    this.isFormOpen.set(false);
    this.load();
  }

  startEdit(section: Section): void {
    const c = this.counterparty();
    if (!c) {
      return;
    }
    this.draft.set({
      counterpartyType: counterpartyTypeOf(c),
      organizationType: c.organizationType,
      identificationCode: c.identificationCode ?? '',
      vatPayer: c.vatPayer,
      categoryId: c.categoryId ?? '',
      deferredPayment: !!c.deferredPaymentDays,
      deferredPaymentDays: c.deferredPaymentDays,
      note: c.note ?? '',
      contactPerson: c.contactPerson ?? '',
      phone: c.phone ?? '',
      email: c.email ?? '',
      address: c.address ?? '',
    });
    this.sectionError.set('');
    this.editing.set(section);
  }

  cancelEdit(): void {
    this.editing.set(null);
    this.draft.set(null);
    this.sectionError.set('');
  }

  setDraft<K extends keyof Draft>(key: K, value: Draft[K]): void {
    this.draft.update((draft) => (draft ? { ...draft, [key]: value } : draft));
  }

  saveSection(): void {
    const id = this.counterparty()?.id;
    const section = this.editing();
    const draft = this.draft();
    if (!id || !section || !draft) {
      return;
    }
    const problem =
      section === 'main'
        ? this.mainProblem(draft)
        : draft.email.trim() && !isValidEmail(draft.email)
          ? 'Enter a valid email address.'
          : '';
    if (problem) {
      this.sectionError.set(problem);
      return;
    }
    this.isSaving.set(true);
    this.sectionError.set('');
    this.counterpartyService.update(id, this.sectionPayload(section, draft)).subscribe({
      next: (counterparty) => {
        this.isSaving.set(false);
        this.counterparty.set(counterparty);
        this.cancelEdit();
        if (!this.tabs().some((item) => item.key === this.tab())) {
          this.tab.set('main');
        }
        this.loadHistory();
      },
      error: (error: HttpErrorResponse) => {
        this.isSaving.set(false);
        this.sectionError.set(errorText(error, 'Could not save the counterparty.'));
      },
    });
  }

  private mainProblem(d: Draft): string {
    const problem = codeProblem(normalizeCode(d.identificationCode));
    if (problem) {
      return problem;
    }
    if (this.codeOwner.owner()) {
      return 'This identification code is already used by another counterparty.';
    }
    const days = d.deferredPaymentDays;
    if (d.counterpartyType !== 'supplier' && d.deferredPayment && deferredPaymentProblem(days)) {
      return deferredPaymentProblem(days);
    }
    return '';
  }

  private sectionPayload(section: Section, d: Draft): Partial<CounterpartyPayload> {
    if (section === 'contact') {
      return {
        contactPerson: d.contactPerson.trim(),
        phone: d.phone.trim(),
        email: d.email.trim(),
        address: d.address.trim(),
      };
    }
    const isClient = d.counterpartyType !== 'supplier';
    return {
      isClient,
      isSupplier: d.counterpartyType !== 'client',
      organizationType: d.organizationType,
      identificationCode: normalizeCode(d.identificationCode),
      vatPayer: d.vatPayer,
      categoryId: d.categoryId || null,
      deferredPaymentDays: isClient && d.deferredPayment ? d.deferredPaymentDays : null,
      note: d.note.trim(),
    };
  }

  startAccount(account?: CounterpartyBankAccount): void {
    this.accountDraft.set(
      account
        ? { id: account.id, bankName: account.bankName ?? '', iban: account.iban, currency: account.currency, note: account.note ?? '', isMain: account.isMain }
        : { id: null, bankName: '', iban: '', currency: 'GEL', note: '', isMain: this.accounts().length === 0 },
    );
    this.accountTouched.set(false);
    this.accountError.set('');
    this.accountUsedBy.set([]);
  }

  cancelAccount(): void {
    this.usedElsewhereRequest?.unsubscribe();
    this.accountDraft.set(null);
    this.accountError.set('');
    this.accountUsedBy.set([]);
  }

  setAccount<K extends keyof AccountDraft>(key: K, value: AccountDraft[K]): void {
    this.accountDraft.update((draft) => (draft ? { ...draft, [key]: value } : draft));
    if (key === 'iban') {
      this.checkUsedElsewhere();
    }
  }

  saveAccount(): void {
    const draft = this.accountDraft();
    this.accountTouched.set(true);
    if (!draft || this.accountIbanProblem()) {
      return;
    }
    const payload: BankAccountPayload = {
      bankName: draft.bankName.trim() || null,
      iban: normalizeIban(draft.iban),
      currency: draft.currency,
      note: draft.note.trim() || null,
      isMain: draft.isMain,
    };
    const request = draft.id
      ? this.counterpartyService.updateBankAccount(this.id(), draft.id, payload)
      : this.counterpartyService.addBankAccount(this.id(), payload);
    this.isSavingAccount.set(true);
    this.accountError.set('');
    request.subscribe({
      next: () => {
        this.isSavingAccount.set(false);
        this.cancelAccount();
        this.loadAccounts();
        this.loadHistory();
      },
      error: (error: HttpErrorResponse) => {
        this.isSavingAccount.set(false);
        this.accountError.set(errorText(error, 'Could not save the bank account.'));
      },
    });
  }

  removeAccount(account: CounterpartyBankAccount): void {
    if (!this.i18n.confirm('Delete the account {name}?', { name: account.iban })) {
      return;
    }
    this.counterpartyService.removeBankAccount(this.id(), account.id).subscribe({
      next: () => {
        this.loadAccounts();
        this.loadHistory();
      },
      error: (error: HttpErrorResponse) => this.accountsError.set(errorText(error, 'Could not delete the bank account.')),
    });
  }

  private checkUsedElsewhere(): void {
    this.usedElsewhereRequest?.unsubscribe();
    this.accountUsedBy.set([]);
    const draft = this.accountDraft();
    const iban = draft ? normalizeIban(draft.iban) : '';
    if (!iban || this.accountIbanProblem()) {
      return;
    }
    this.usedElsewhereRequest = this.counterpartyService.bankAccountUsedElsewhere(this.id(), iban).subscribe({
      next: (result) => this.accountUsedBy.set(result.counterparties),
      error: () => this.accountUsedBy.set([]),
    });
  }

  private loadAccounts(): void {
    this.counterpartyService.bankAccounts(this.id()).subscribe({
      next: (accounts) => {
        this.accounts.set(accounts);
        this.accountsError.set('');
      },
      error: () => this.accountsError.set('Could not load the bank accounts.'),
    });
  }

  isExpired(document: CounterpartyDocument): boolean {
    return !!document.validUntil && document.validUntil < todayIso();
  }

  fileSize(bytes: number): string {
    if (bytes >= 1024 * 1024) {
      return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
    }
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  openUpload(): void {
    this.uploadFile.set(null);
    this.uploadType.set('contract');
    this.uploadValidUntil.set('');
    this.uploadError.set('');
    this.isUploadOpen.set(true);
  }

  onFileChosen(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0] ?? null;
    this.uploadError.set('');
    if (file && file.size > MAX_DOCUMENT_SIZE) {
      this.uploadError.set('The file is larger than 10 MB.');
      this.uploadFile.set(null);
      return;
    }
    this.uploadFile.set(file);
  }

  upload(): void {
    const file = this.uploadFile();
    if (!file) {
      this.uploadError.set('Choose a file to upload');
      return;
    }
    this.isUploading.set(true);
    this.uploadError.set('');
    this.counterpartyService.uploadDocument(this.id(), file, this.uploadType(), this.uploadValidUntil()).subscribe({
      next: () => {
        this.isUploading.set(false);
        this.isUploadOpen.set(false);
        this.loadDocuments();
        this.loadHistory();
      },
      error: (error: HttpErrorResponse) => {
        this.isUploading.set(false);
        const message = error.error?.message;
        this.uploadError.set(
          Array.isArray(message) ? message.join(', ') : typeof message === 'string' ? message : 'Could not upload the file.',
        );
      },
    });
  }

  download(document: CounterpartyDocument): void {
    this.counterpartyService.downloadDocument(this.id(), document.id).subscribe({
      next: (blob) => saveFile(blob, document.name),
      error: () => this.documentsError.set('Could not download the file.'),
    });
  }

  removeDocument(document: CounterpartyDocument): void {
    if (!this.i18n.confirm('Delete {name}?', { name: document.name })) {
      return;
    }
    this.counterpartyService.removeDocument(this.id(), document.id).subscribe({
      next: () => {
        this.loadDocuments();
        this.loadHistory();
      },
      error: () => this.documentsError.set('Could not delete the file.'),
    });
  }

  private load(): void {
    this.counterpartyService.get(this.id()).subscribe({
      next: (counterparty) => {
        this.counterparty.set(counterparty);
        if (!this.tabs().some((item) => item.key === this.tab())) {
          this.tab.set('main');
        }
      },
      error: () => this.errorMessage.set('Could not load the counterparty.'),
    });
    if (this.canEdit()) {
      this.loadDocuments();
      this.loadAccounts();
    }
    this.loadHistory();
    if (this.hasProjects()) {
      this.counterpartyService.projects(this.id()).subscribe({
        next: (projects) => this.projects.set(projects),
        error: () => this.projects.set(null),
      });
    }
  }

  private loadDocuments(): void {
    this.counterpartyService.documents(this.id()).subscribe({
      next: (documents) => {
        this.documents.set(documents);
        this.documentsError.set('');
      },
      error: () => this.documentsError.set('Could not load the documents.'),
    });
  }

  private loadHistory(): void {
    this.counterpartyService.history(this.id()).subscribe({
      next: (entries) => this.history.set(entries),
      error: () => this.history.set([]),
    });
  }
}
