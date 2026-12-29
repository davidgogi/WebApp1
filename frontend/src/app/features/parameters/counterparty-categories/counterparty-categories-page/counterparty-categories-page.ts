import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';
import { Check, History, LucideAngularModule, PenLine, Plus, Trash2, X } from 'lucide-angular';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { Modal } from '../../../../shared/modal/modal';
import { CounterpartyCategory, CounterpartyCategoryHistoryEntry } from '../../../../shared/counterparties/counterparty.model';
import { CounterpartyService } from '../../../../shared/counterparties/counterparty.service';

const TOAST_MS = 4000;
const NEW_ROW = 'new';

const HISTORY_TEXT: Record<CounterpartyCategoryHistoryEntry['kind'], string> = {
  create: 'Added counterparty category "{name}"',
  rename: 'Counterparty category "{name}" renamed to "{newName}"',
  activate: 'Counterparty category "{name}" activated',
  deactivate: 'Counterparty category "{name}" deactivated',
  delete: 'Deleted counterparty category "{name}"',
};

@Component({
  selector: 'app-counterparty-categories-page',
  imports: [DatePipe, NgTemplateOutlet, FormsModule, LucideAngularModule, Modal, TranslatePipe],
  templateUrl: './counterparty-categories-page.html',
  styleUrl: './counterparty-categories-page.css',
})
export class CounterpartyCategoriesPage implements OnInit {
  private readonly counterpartyService = inject(CounterpartyService);
  private readonly i18n = inject(I18nService);

  protected readonly EditIcon = PenLine;
  protected readonly DeleteIcon = Trash2;
  protected readonly PlusIcon = Plus;
  protected readonly CheckIcon = Check;
  protected readonly XIcon = X;
  protected readonly HistoryIcon = History;
  protected readonly NEW_ROW = NEW_ROW;

  protected readonly types = signal<CounterpartyCategory[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly editingId = signal<string | null>(null);
  protected readonly editName = signal('');
  protected readonly rowError = signal('');
  protected readonly deleting = signal<CounterpartyCategory | null>(null);
  protected readonly busy = signal(false);
  protected readonly toast = signal('');
  protected readonly historyOpen = signal(false);
  protected readonly history = signal<CounterpartyCategoryHistoryEntry[] | null>(null);
  protected readonly historyError = signal('');
  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly rows = computed(() => [...this.types()].sort((a, b) => a.name.localeCompare(b.name)));

  ngOnInit(): void {
    this.counterpartyService.categoryList().subscribe({
      next: (types) => {
        this.types.set(types);
        this.loading.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.loading.set(false);
        this.error.set(this.messageOf(error, 'Could not load the categories.'));
      },
    });
  }

  @HostListener('document:keydown.escape')
  protected escape(): void {
    this.historyOpen.set(false);
  }

  protected usage(type: CounterpartyCategory): string {
    if (!this.isUsed(type)) {
      return '0';
    }
    return this.i18n.t(type.counterpartyCount === 1 ? '1 counterparty' : '{n} counterparties', {
      n: type.counterpartyCount,
    });
  }

  protected isUsed(type: CounterpartyCategory): boolean {
    return type.counterpartyCount > 0;
  }

  protected startAdd(): void {
    this.startEditing(NEW_ROW, '');
  }

  protected startEdit(type: CounterpartyCategory): void {
    this.startEditing(type.id, type.name);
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
      this.rowError.set('Enter the category name');
      return;
    }
    if (id === NEW_ROW) {
      this.run(this.counterpartyService.createCategory(name), (saved) => {
        this.types.update((list) => [...list, saved]);
        this.cancelEdit();
      }, true);
      return;
    }
    const type = this.types().find((entry) => entry.id === id);
    if (type && name === type.name) {
      this.cancelEdit();
      return;
    }
    this.run(this.counterpartyService.updateCategory(id, { name }), (saved) => {
      this.replace(saved);
      this.cancelEdit();
    }, true);
  }

  protected toggleStatus(type: CounterpartyCategory): void {
    const status = type.status === 'active' ? 'inactive' : 'active';
    this.replace({ ...type, status });
    this.run(
      this.counterpartyService.updateCategory(type.id, { status }),
      (saved) => {
        this.replace(saved);
        this.showToast(
          this.i18n.t(status === 'active' ? 'Category "{name}" activated' : 'Category "{name}" deactivated', { name: saved.name }),
        );
      },
      false,
      () => this.replace(type),
    );
  }

  protected remove(): void {
    const type = this.deleting();
    if (!type) {
      return;
    }
    this.run(
      this.counterpartyService.removeCategory(type.id),
      () => {
        this.types.update((list) => list.filter((entry) => entry.id !== type.id));
        this.deleting.set(null);
      },
      false,
      () => this.deleting.set(null),
    );
  }

  protected openHistory(): void {
    this.historyOpen.set(true);
    this.history.set(null);
    this.historyError.set('');
    this.counterpartyService.categoryHistory().subscribe({
      next: (entries) => this.history.set(entries),
      error: (error: HttpErrorResponse) => this.historyError.set(this.messageOf(error, 'Could not load the history.')),
    });
  }

  protected historyText(entry: CounterpartyCategoryHistoryEntry): string {
    return this.i18n.t(HISTORY_TEXT[entry.kind], { name: entry.name, newName: entry.newName ?? '' });
  }

  private startEditing(id: string, name: string): void {
    this.editingId.set(id);
    this.editName.set(name);
    this.rowError.set('');
    this.error.set('');
    setTimeout(() => document.getElementById('ccName')?.focus());
  }

  private run<T>(request: Observable<T>, done: (value: T) => void, inRow: boolean, failed?: () => void): void {
    this.busy.set(true);
    this.error.set('');
    request.subscribe({
      next: (value) => {
        this.busy.set(false);
        done(value);
      },
      error: (error: HttpErrorResponse) => {
        this.busy.set(false);
        const message = this.messageOf(error, "The change couldn't be saved. Try again");
        (inRow ? this.rowError : this.error).set(message);
        failed?.();
      },
    });
  }

  private showToast(text: string): void {
    clearTimeout(this.toastTimer);
    this.toast.set(text);
    this.toastTimer = setTimeout(() => this.toast.set(''), TOAST_MS);
  }

  private replace(saved: CounterpartyCategory): void {
    this.types.update((list) => list.map((type) => (type.id === saved.id ? saved : type)));
  }

  private messageOf(error: HttpErrorResponse, fallback: string): string {
    const message = error.error?.message;
    return Array.isArray(message) ? message.join(', ') : typeof message === 'string' ? message : fallback;
  }
}
