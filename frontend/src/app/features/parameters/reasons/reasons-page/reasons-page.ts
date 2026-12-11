import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';
import { Check, GripVertical, Lock, LucideAngularModule, PenLine, Plus, Trash2, X } from 'lucide-angular';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { Modal } from '../../../../shared/modal/modal';
import { ReasonKind, RequestReason } from '../../../../shared/request-reasons/reason.model';
import { ReasonService } from '../../../../shared/request-reasons/reason.service';

const TOAST_MS = 4000;

@Component({
  selector: 'app-reasons-page',
  imports: [FormsModule, LucideAngularModule, Modal, TranslatePipe],
  templateUrl: './reasons-page.html',
  styleUrl: './reasons-page.css',
})
export class ReasonsPage implements OnInit {
  private readonly reasonService = inject(ReasonService);
  private readonly i18n = inject(I18nService);

  protected readonly GripIcon = GripVertical;
  protected readonly LockIcon = Lock;
  protected readonly EditIcon = PenLine;
  protected readonly DeleteIcon = Trash2;
  protected readonly PlusIcon = Plus;
  protected readonly CheckIcon = Check;
  protected readonly XIcon = X;

  protected readonly tabs: { kind: ReasonKind; label: string }[] = [
    { kind: 'rejection', label: 'Rejection reasons' },
    { kind: 'loss', label: 'Reasons for loss' },
  ];

  protected readonly kind = signal<ReasonKind>('rejection');
  protected readonly reasons = signal<RequestReason[]>([]);
  protected readonly otherUsage = signal<Record<ReasonKind, number>>({ rejection: 0, loss: 0 });
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly adding = signal(false);
  protected readonly newName = signal('');
  protected readonly editingId = signal<string | null>(null);
  protected readonly editName = signal('');
  protected readonly dragging = signal<string | null>(null);
  protected readonly deleting = signal<RequestReason | null>(null);
  protected readonly busy = signal(false);
  protected readonly toast = signal('');
  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly rows = computed(() => this.ofKind(this.kind()));

  ngOnInit(): void {
    this.load();
  }

  protected count(kind: ReasonKind): number {
    return this.ofKind(kind).length + 1;
  }

  protected setKind(kind: ReasonKind): void {
    this.kind.set(kind);
    this.editingId.set(null);
    this.adding.set(false);
    this.error.set('');
  }

  protected startAdd(): void {
    this.editingId.set(null);
    this.newName.set('');
    this.adding.set(true);
    this.error.set('');
    setTimeout(() => document.getElementById('rsNewReason')?.focus());
  }

  protected saveNew(): void {
    const name = this.newName().trim();
    if (!name) {
      this.error.set('Enter the reason');
      return;
    }
    this.run(this.reasonService.create(this.kind(), name), (saved) => {
      this.reasons.update((list) => [...list, saved]);
      this.adding.set(false);
    });
  }

  protected startEdit(reason: RequestReason): void {
    this.adding.set(false);
    this.editingId.set(reason.id);
    this.editName.set(reason.name);
    this.error.set('');
    setTimeout(() => document.getElementById('rsEditReason')?.focus());
  }

  protected saveEdit(reason: RequestReason): void {
    const name = this.editName().trim();
    if (!name) {
      this.error.set('Enter the reason');
      return;
    }
    if (name === reason.name) {
      this.editingId.set(null);
      return;
    }
    this.run(this.reasonService.update(reason.id, { name }), (saved) => {
      this.replace(saved);
      this.editingId.set(null);
    });
  }

  protected toggleStatus(reason: RequestReason): void {
    const status = reason.status === 'active' ? 'inactive' : 'active';
    this.replace({ ...reason, status });
    this.run(
      this.reasonService.update(reason.id, { status }),
      (saved) => {
        this.replace(saved);
        this.showToast(
          this.i18n.t(status === 'active' ? 'Reason "{name}" activated' : 'Reason "{name}" deactivated', { name: saved.name }),
        );
      },
      () => this.replace(reason),
    );
  }

  protected remove(): void {
    const reason = this.deleting();
    if (!reason) {
      return;
    }
    this.run(
      this.reasonService.remove(reason.id),
      () => {
        this.reasons.update((list) => list.filter((entry) => entry.id !== reason.id));
        this.deleting.set(null);
      },
      () => this.deleting.set(null),
    );
  }

  protected dragStart(event: DragEvent, reason: RequestReason): void {
    this.dragging.set(reason.id);
    event.dataTransfer?.setData('text/plain', reason.id);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
    }
  }

  protected dragOver(event: DragEvent, target: RequestReason): void {
    const id = this.dragging();
    if (!id) {
      return;
    }
    event.preventDefault();
    if (id === target.id) {
      return;
    }
    const order = this.rows().map((reason) => reason.id);
    order.splice(order.indexOf(id), 1);
    order.splice(order.indexOf(target.id) + (this.isBelow(event) ? 1 : 0), 0, id);
    const positions = new Map(order.map((entry, index) => [entry, index + 1]));
    this.reasons.update((list) =>
      list.map((reason) => (positions.has(reason.id) ? { ...reason, position: positions.get(reason.id)! } : reason)),
    );
  }

  protected dragEnd(): void {
    if (!this.dragging()) {
      return;
    }
    this.dragging.set(null);
    this.run(this.reasonService.reorder(this.kind(), this.rows().map((reason) => reason.id)), () => undefined, () => this.load());
  }

  private isBelow(event: DragEvent): boolean {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    return event.clientY > box.top + box.height / 2;
  }

  private load(): void {
    this.reasonService.list().subscribe({
      next: (reasons) => {
        this.reasons.set(reasons);
        this.loading.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.loading.set(false);
        this.error.set(this.messageOf(error, 'Could not load the reasons.'));
      },
    });
    this.reasonService.otherUsage().subscribe({ next: (usage) => this.otherUsage.set(usage) });
  }

  private ofKind(kind: ReasonKind): RequestReason[] {
    return this.reasons()
      .filter((reason) => reason.kind === kind)
      .sort((a, b) => a.position - b.position);
  }

  private run<T>(request: Observable<T>, done: (value: T) => void, failed?: () => void): void {
    this.busy.set(true);
    this.error.set('');
    request.subscribe({
      next: (value) => {
        this.busy.set(false);
        done(value);
      },
      error: (error: HttpErrorResponse) => {
        this.busy.set(false);
        this.error.set(this.messageOf(error, "The change couldn't be saved. Try again"));
        failed?.();
      },
    });
  }

  private showToast(text: string): void {
    clearTimeout(this.toastTimer);
    this.toast.set(text);
    this.toastTimer = setTimeout(() => this.toast.set(''), TOAST_MS);
  }

  private replace(saved: RequestReason): void {
    this.reasons.update((list) => list.map((reason) => (reason.id === saved.id ? saved : reason)));
  }

  private messageOf(error: HttpErrorResponse, fallback: string): string {
    const message = error.error?.message;
    return Array.isArray(message) ? message.join(', ') : typeof message === 'string' ? message : fallback;
  }
}
