import { DatePipe } from '@angular/common';
import { Component, HostListener, computed, inject, input, output } from '@angular/core';
import { LucideAngularModule, X } from 'lucide-angular';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/t.pipe';

export interface HistoryChange {
  field: string;
  from: string | null;
  to: string | null;
}

export interface HistoryEntry {
  id: string;
  createdAt: string;
  actorName: string | null;
  source: string | null;
  action: string;
  changes: HistoryChange[] | null;
}

@Component({
  selector: 'app-history-drawer',
  imports: [DatePipe, LucideAngularModule, TranslatePipe],
  templateUrl: './history-drawer.html',
  styleUrl: './history-drawer.css',
})
export class HistoryDrawer {
  readonly subtitle = input('');
  readonly entries = input<HistoryEntry[] | null>(null);
  readonly error = input('');
  readonly labels = input<Record<string, string>>({});
  readonly translated = input<string[]>([]);
  readonly dates = input<string[]>([]);
  readonly money = input<string[]>([]);
  readonly createActions = input<string[]>([]);
  readonly actionLabels = input<Partial<Record<string, string>>>({});
  readonly sourceLabels = input<Partial<Record<string, string>> | null>(null);
  readonly width = input(420);
  readonly closed = output<void>();

  private readonly i18n = inject(I18nService);

  protected readonly XIcon = X;
  protected readonly withSource = computed(() => this.sourceLabels() !== null);

  @HostListener('document:keydown.escape')
  protected escape(): void {
    this.closed.emit();
  }

  protected fieldLabel(field: string): string {
    return this.labels()[field] ?? field;
  }

  protected sourceLabel(source: string | null): string {
    return source ? (this.sourceLabels()?.[source] ?? '') : '';
  }

  protected value(change: HistoryChange, value: string | null): string {
    if (value === null || value === '') {
      return '—';
    }
    if (this.dates().includes(change.field)) {
      const [year, month, day] = value.split('-');
      return `${day}.${month}.${year}`;
    }
    if (this.money().includes(change.field)) {
      return `₾${Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    return this.translated().includes(change.field) ? this.i18n.t(value) : value;
  }
}
