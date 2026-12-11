import { DatePipe } from '@angular/common';
import { Component, HostListener, inject, input, output } from '@angular/core';
import { LucideAngularModule, X } from 'lucide-angular';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/t.pipe';
import { ProjectChange } from '../projects/project.model';

export interface HistoryEntry {
  id: string;
  createdAt: string;
  actorName: string;
  source: 'form' | 'import' | 'rs' | null;
  action: string;
  changes: ProjectChange[];
}

const SOURCE_LABELS: Record<string, string> = { form: 'UI', import: 'Import', rs: 'RS' };
const MONEY_FIELDS = new Set(['estimatedBudget']);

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
  readonly createAction = input('');
  readonly closed = output<void>();

  private readonly i18n = inject(I18nService);

  protected readonly XIcon = X;
  protected readonly sourceLabels = SOURCE_LABELS;

  @HostListener('document:keydown.escape')
  protected escape(): void {
    this.closed.emit();
  }

  protected fieldLabel(field: string): string {
    return this.labels()[field] ?? field;
  }

  protected value(change: ProjectChange, value: string | null): string {
    if (value === null || value === '') {
      return '—';
    }
    if (this.dates().includes(change.field)) {
      const [year, month, day] = value.split('-');
      return `${day}.${month}.${year}`;
    }
    if (MONEY_FIELDS.has(change.field)) {
      return `₾${Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    return this.translated().includes(change.field) ? this.i18n.t(value) : value;
  }
}
