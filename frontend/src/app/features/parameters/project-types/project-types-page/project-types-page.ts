import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';
import { Check, History, LucideAngularModule, PenLine, Plus, Trash2, X } from 'lucide-angular';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { Modal } from '../../../../shared/modal/modal';
import { ProjectType, ProjectTypeHistoryEntry } from '../project-type.model';
import { ProjectTypeService } from '../project-type.service';

const TOAST_MS = 4000;
const NEW_ROW = 'new';

const HISTORY_TEXT: Record<ProjectTypeHistoryEntry['kind'], string> = {
  create: 'Added project type "{name}"',
  rename: 'Project type "{name}" renamed to "{newName}"',
  activate: 'Project type "{name}" activated',
  deactivate: 'Project type "{name}" deactivated',
  delete: 'Deleted project type "{name}"',
};

@Component({
  selector: 'app-project-types-page',
  imports: [DatePipe, NgTemplateOutlet, FormsModule, LucideAngularModule, Modal, TranslatePipe],
  templateUrl: './project-types-page.html',
  styleUrl: './project-types-page.css',
})
export class ProjectTypesPage implements OnInit {
  private readonly typeService = inject(ProjectTypeService);
  private readonly i18n = inject(I18nService);

  protected readonly EditIcon = PenLine;
  protected readonly DeleteIcon = Trash2;
  protected readonly PlusIcon = Plus;
  protected readonly CheckIcon = Check;
  protected readonly XIcon = X;
  protected readonly HistoryIcon = History;
  protected readonly NEW_ROW = NEW_ROW;

  protected readonly types = signal<ProjectType[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly editingId = signal<string | null>(null);
  protected readonly editName = signal('');
  protected readonly rowError = signal('');
  protected readonly deleting = signal<ProjectType | null>(null);
  protected readonly busy = signal(false);
  protected readonly toast = signal('');
  protected readonly historyOpen = signal(false);
  protected readonly history = signal<ProjectTypeHistoryEntry[] | null>(null);
  protected readonly historyError = signal('');
  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly rows = computed(() => [...this.types()].sort((a, b) => a.name.localeCompare(b.name)));

  ngOnInit(): void {
    this.typeService.list().subscribe({
      next: (types) => {
        this.types.set(types);
        this.loading.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.loading.set(false);
        this.error.set(this.messageOf(error, 'Could not load the project types.'));
      },
    });
  }

  @HostListener('document:keydown.escape')
  protected escape(): void {
    this.historyOpen.set(false);
  }

  protected usage(type: ProjectType): string {
    if (!this.isUsed(type)) {
      return '0';
    }
    const projects = this.i18n.t(type.projectCount === 1 ? '1 project' : '{n} projects', { n: type.projectCount });
    const requests = this.i18n.t(type.requestCount === 1 ? '1 request' : '{n} requests', { n: type.requestCount });
    const parts = [projects, requests];
    if (type.templateCount) {
      parts.push(this.i18n.t(type.templateCount === 1 ? '1 template' : '{n} templates', { n: type.templateCount }));
    }
    return parts.join(' · ');
  }

  protected isUsed(type: ProjectType): boolean {
    return type.projectCount > 0 || type.requestCount > 0 || type.templateCount > 0;
  }

  protected startAdd(): void {
    this.startEditing(NEW_ROW, '');
  }

  protected startEdit(type: ProjectType): void {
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
      this.rowError.set('Enter the type name');
      return;
    }
    if (id === NEW_ROW) {
      this.run(this.typeService.create(name), (saved) => {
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
    this.run(this.typeService.update(id, { name }), (saved) => {
      this.replace(saved);
      this.cancelEdit();
    }, true);
  }

  protected toggleStatus(type: ProjectType): void {
    const status = type.status === 'active' ? 'inactive' : 'active';
    this.replace({ ...type, status });
    this.run(
      this.typeService.update(type.id, { status }),
      (saved) => {
        this.replace(saved);
        this.showToast(
          this.i18n.t(status === 'active' ? 'Type "{name}" activated' : 'Type "{name}" deactivated', { name: saved.name }),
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
      this.typeService.remove(type.id),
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
    this.typeService.history().subscribe({
      next: (entries) => this.history.set(entries),
      error: (error: HttpErrorResponse) => this.historyError.set(this.messageOf(error, 'Could not load the history.')),
    });
  }

  protected historyText(entry: ProjectTypeHistoryEntry): string {
    return this.i18n.t(HISTORY_TEXT[entry.kind], { name: entry.name, newName: entry.newName ?? '' });
  }

  private startEditing(id: string, name: string): void {
    this.editingId.set(id);
    this.editName.set(name);
    this.rowError.set('');
    this.error.set('');
    setTimeout(() => document.getElementById('ptName')?.focus());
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

  private replace(saved: ProjectType): void {
    this.types.update((list) => list.map((type) => (type.id === saved.id ? saved : type)));
  }

  private messageOf(error: HttpErrorResponse, fallback: string): string {
    const message = error.error?.message;
    return Array.isArray(message) ? message.join(', ') : typeof message === 'string' ? message : fallback;
  }
}
