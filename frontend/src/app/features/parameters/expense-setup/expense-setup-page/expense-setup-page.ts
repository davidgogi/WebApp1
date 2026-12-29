import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, HostListener, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';
import { Check, History, LucideAngularModule, PenLine, Plus, Trash2, X } from 'lucide-angular';
import { inModule, isAtLeast } from '../../../../core/auth/access';
import { AuthService } from '../../../../core/auth/auth.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { Modal } from '../../../../shared/modal/modal';
import { DocumentPicker } from '../document-picker/document-picker';
import {
  DocumentType,
  DocumentTypeRef,
  ExpenseCategory,
  ExpenseSetupHistoryEntry,
  ExpenseSetupKind,
  ExpenseSetupPayload,
} from '../expense-setup.model';
import { ExpenseSetupService } from '../expense-setup.service';

type Item = ExpenseCategory | DocumentType;

const TOAST_MS = 4000;
const NEW_ROW = 'new';

const TEXT = {
  categories: {
    title: 'Expense categories',
    description: 'Categories that are chosen in the budget and in expenses',
    empty: 'No expense category added yet',
    placeholder: 'New category',
    deleteTitle: 'Delete category',
    deleteText: 'The category "{name}" will be deleted.',
    activated: 'Category "{name}" activated',
    deactivated: 'Category "{name}" deactivated',
    created: 'Added expense category "{name}"',
    renamed: 'Expense category "{name}" renamed to "{newName}"',
    statusOn: 'Expense category "{name}" activated',
    statusOff: 'Expense category "{name}" deactivated',
    deleted: 'Deleted expense category "{name}"',
    note: 'Categories are sorted alphabetically. An inactive category is no longer offered in the budget or in expenses. The delete button shows only on categories nothing uses.',
  },
  documents: {
    title: 'Document types',
    description: 'Types that mark a file attached to an expense',
    empty: 'No document type added yet',
    placeholder: 'New document type',
    deleteTitle: 'Delete document type',
    deleteText: 'The document type "{name}" will be deleted.',
    activated: 'Document type "{name}" activated',
    deactivated: 'Document type "{name}" deactivated',
    created: 'Added document type "{name}"',
    renamed: 'Document type "{name}" renamed to "{newName}"',
    statusOn: 'Document type "{name}" activated',
    statusOff: 'Document type "{name}" deactivated',
    deleted: 'Deleted document type "{name}"',
    note: 'Types are sorted alphabetically. "Used" shows in how many categories the type is required and on how many files it is set. An inactive type is no longer offered on expenses; in categories it is marked "(inactive)".',
  },
} as const;

@Component({
  selector: 'app-expense-setup-page',
  imports: [DatePipe, NgTemplateOutlet, FormsModule, LucideAngularModule, Modal, TranslatePipe, DocumentPicker],
  templateUrl: './expense-setup-page.html',
  styleUrl: './expense-setup-page.css',
})
export class ExpenseSetupPage {
  private readonly service = inject(ExpenseSetupService);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(I18nService);

  readonly kind = input<ExpenseSetupKind>('categories');

  protected readonly EditIcon = PenLine;
  protected readonly DeleteIcon = Trash2;
  protected readonly PlusIcon = Plus;
  protected readonly CheckIcon = Check;
  protected readonly XIcon = X;
  protected readonly HistoryIcon = History;
  protected readonly NEW_ROW = NEW_ROW;

  protected readonly items = signal<Item[]>([]);
  protected readonly documentTypes = signal<DocumentTypeRef[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly editingId = signal<string | null>(null);
  protected readonly editName = signal('');
  protected readonly editDocuments = signal<string[]>([]);
  protected readonly rowError = signal('');
  protected readonly deleting = signal<Item | null>(null);
  protected readonly busy = signal(false);
  protected readonly toast = signal('');
  protected readonly historyOpen = signal(false);
  protected readonly history = signal<ExpenseSetupHistoryEntry[] | null>(null);
  protected readonly historyError = signal('');
  private readonly permissionLost = signal(false);
  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly text = computed(() => TEXT[this.kind()]);
  protected readonly isCategories = computed(() => this.kind() === 'categories');
  protected readonly canEdit = computed(
    () => !this.permissionLost() && isAtLeast(inModule(this.auth.sessionUser(), 'projects'), 'module_admin'),
  );
  protected readonly rows = computed(() => [...this.items()].sort((a, b) => a.name.localeCompare(b.name)));
  protected readonly columnCount = computed(() => (this.isCategories() ? 5 : 4));

  constructor() {
    effect(() => {
      this.kind();
      untracked(() => this.load());
    });
  }

  @HostListener('document:keydown.escape')
  protected escape(): void {
    this.historyOpen.set(false);
  }

  protected documentsOf(item: Item): DocumentTypeRef[] {
    return 'documentTypes' in item ? item.documentTypes : [];
  }

  protected documentsText(item: Item): string {
    const documents = this.documentsOf(item);
    if (!documents.length) {
      return '—';
    }
    const inactive = this.i18n.t('inactive');
    return documents.map((type) => (type.status === 'inactive' ? `${type.name} (${inactive})` : type.name)).join(', ');
  }

  protected usage(item: Item): string {
    if (!this.isUsed(item)) {
      return '0';
    }
    const t = (one: string, many: string, n: number) => this.i18n.t(n === 1 ? one : many, { n });
    return 'documentTypes' in item
      ? `${t('1 budget', '{n} budgets', item.budgetCount)} · ${t('1 expense', '{n} expenses', item.expenseCount)}`
      : `${t('1 category', '{n} categories', item.categoryCount)} · ${t('1 file', '{n} files', item.fileCount)}`;
  }

  protected isUsed(item: Item): boolean {
    return 'documentTypes' in item
      ? item.budgetCount + item.expenseCount > 0
      : item.categoryCount + item.fileCount > 0;
  }

  protected startAdd(): void {
    this.startEditing(NEW_ROW, '', []);
  }

  protected startEdit(item: Item): void {
    this.startEditing(
      item.id,
      item.name,
      this.documentsOf(item).map((type) => type.id),
    );
  }

  protected cancelEdit(): void {
    this.editingId.set(null);
    this.rowError.set('');
  }

  protected save(): void {
    const id = this.editingId();
    const name = this.editName().trim();
    if (!id) {
      return;
    }
    if (!name) {
      this.rowError.set('Enter the name');
      return;
    }
    const payload: ExpenseSetupPayload = { name };
    if (this.isCategories()) {
      payload.documentTypeIds = this.editDocuments();
    }
    if (id === NEW_ROW) {
      this.run(this.service.create<Item>(this.kind(), payload), null, (saved) => {
        this.items.update((list) => [...list, saved]);
        this.cancelEdit();
      });
      return;
    }
    const item = this.items().find((entry) => entry.id === id);
    if (item && !this.changed(item, payload)) {
      this.cancelEdit();
      return;
    }
    this.run(this.service.update<Item>(this.kind(), id, payload), item ?? null, (saved) => {
      this.replace(saved);
      this.cancelEdit();
    });
  }

  protected toggleStatus(item: Item): void {
    if (!this.canEdit()) {
      return;
    }
    const status = item.status === 'active' ? 'inactive' : 'active';
    this.replace({ ...item, status });
    this.run(
      this.service.update<Item>(this.kind(), item.id, { status }),
      item,
      (saved) => {
        this.replace(saved);
        this.showToast(this.i18n.t(status === 'active' ? this.text().activated : this.text().deactivated, { name: saved.name }));
      },
      () => this.replace(item),
    );
  }

  protected remove(): void {
    const item = this.deleting();
    if (!item) {
      return;
    }
    this.run(
      this.service.remove(this.kind(), item.id),
      item,
      () => {
        this.items.update((list) => list.filter((entry) => entry.id !== item.id));
        this.deleting.set(null);
      },
      () => this.deleting.set(null),
    );
  }

  protected openHistory(): void {
    this.historyOpen.set(true);
    this.history.set(null);
    this.historyError.set('');
    this.service.history(this.kind()).subscribe({
      next: (entries) => this.history.set(entries),
      error: (error: HttpErrorResponse) => this.historyError.set(this.messageOf(error, 'Could not load the history.')),
    });
  }

  protected historyLines(entry: ExpenseSetupHistoryEntry): string[] {
    const text = this.text();
    const nameChange = entry.changes.find((change) => change.field === 'name');
    const status = entry.changes.find((change) => change.field === 'status');
    const name = (entry.action.endsWith('.create') ? nameChange?.to : nameChange?.from) ?? '';
    const current = nameChange?.to ?? name;
    const lines: string[] = [];
    if (entry.action.endsWith('.create')) {
      lines.push(this.i18n.t(text.created, { name }));
    } else if (entry.action.endsWith('.delete')) {
      lines.push(this.i18n.t(text.deleted, { name }));
    } else if (entry.action.endsWith('.status')) {
      lines.push(this.i18n.t(status?.to === 'active' ? text.statusOn : text.statusOff, { name }));
    } else if (nameChange && nameChange.from !== nameChange.to) {
      lines.push(this.i18n.t(text.renamed, { name: nameChange.from ?? '', newName: nameChange.to ?? '' }));
    }
    for (const change of entry.changes.filter((line) => line.field === 'document')) {
      lines.push(
        change.to
          ? this.i18n.t('Added "{document}" as a required document of the expense category "{name}"', { document: change.to, name: current })
          : this.i18n.t('Removed "{document}" from the required documents of the expense category "{name}"', {
              document: change.from ?? '',
              name: current,
            }),
      );
    }
    return lines;
  }

  private load(): void {
    this.loading.set(true);
    this.error.set('');
    this.cancelEdit();
    const kind = this.kind();
    const request: Observable<Item[]> = kind === 'categories' ? this.service.categories() : this.service.documentTypes();
    request.subscribe({
      next: (items) => {
        if (kind !== this.kind()) {
          return;
        }
        this.items.set(items);
        this.loading.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.loading.set(false);
        this.error.set(this.messageOf(error, 'Could not load the list.'));
      },
    });
    if (kind === 'categories') {
      this.service.documentTypes().subscribe({
        next: (types) => this.documentTypes.set(types),
        error: () => this.documentTypes.set([]),
      });
    }
  }

  private changed(item: Item, payload: ExpenseSetupPayload): boolean {
    if (payload.name !== item.name) {
      return true;
    }
    if (!payload.documentTypeIds) {
      return false;
    }
    const before = this.documentsOf(item).map((type) => type.id).sort();
    const after = [...payload.documentTypeIds].sort();
    return before.join() !== after.join();
  }

  private startEditing(id: string, name: string, documents: string[]): void {
    this.editingId.set(id);
    this.editName.set(name);
    this.editDocuments.set(documents);
    this.rowError.set('');
    this.error.set('');
    setTimeout(() => document.getElementById('esName')?.focus());
  }

  private run<T>(request: Observable<T>, item: Item | null, done: (value: T) => void, failed?: () => void): void {
    this.busy.set(true);
    this.error.set('');
    request.subscribe({
      next: (value) => {
        this.busy.set(false);
        done(value);
      },
      error: (error: HttpErrorResponse) => {
        this.busy.set(false);
        failed?.();
        this.failure(error, item);
      },
    });
  }

  private failure(error: HttpErrorResponse, item: Item | null): void {
    if (error.status === 403) {
      this.permissionLost.set(true);
      this.cancelEdit();
      this.showToast(this.i18n.t("You don't have permission for this action."));
      return;
    }
    if (error.status === 404 && item) {
      this.items.update((list) => list.filter((entry) => entry.id !== item.id));
      if (this.editingId() === item.id) {
        this.cancelEdit();
      }
      this.showToast(this.i18n.t('The record "{name}" was deleted', { name: item.name }));
      return;
    }
    if (this.editingId() !== null && (error.status === 400 || error.status === 409)) {
      this.rowError.set(this.messageOf(error, "Couldn't save. Try again"));
      return;
    }
    if (error.status === 409) {
      this.showToast(this.i18n.t(this.messageOf(error, "Couldn't save. Try again")));
      this.load();
      return;
    }
    this.showToast(this.i18n.t("Couldn't save. Try again"));
  }

  private showToast(text: string): void {
    clearTimeout(this.toastTimer);
    this.toast.set(text);
    this.toastTimer = setTimeout(() => this.toast.set(''), TOAST_MS);
  }

  private replace(saved: Item): void {
    this.items.update((list) => list.map((item) => (item.id === saved.id ? saved : item)));
  }

  private messageOf(error: HttpErrorResponse, fallback: string): string {
    const message = error.error?.message;
    return Array.isArray(message) ? message.join(', ') : typeof message === 'string' ? message : fallback;
  }
}
