import { ListToolbar } from '../../../../shared/list-tools/list-toolbar/list-toolbar';
import { ListGroups } from '../../../../shared/list-tools/list-groups/list-groups';
import { ListRows } from '../../../../shared/list-tools/list-groups/list-rows';
import { ListFilter, ListGrouping, monthKey, monthTitle } from '../../../../shared/list-tools/list-tools';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ArrowRight, LucideAngularModule, Package, PenLine, Plus, Trash2, Send } from 'lucide-angular';
import { AuthService } from '../../../../core/auth/auth.service';
import { Pager } from '../../../../shared/pager/pager';
import { Pagination } from '../../../../shared/pager/pagination';
import { TRANSFER_STATUS_LABELS, Transfer, TransferStatus } from '../transfer.model';
import { TransferService } from '../transfer.service';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { ColumnHeader, ColumnTable } from '../../../../shared/column-order/column-header';
import { ColumnTools } from '../../../../shared/column-order/column-tools';
import { ColumnOrder } from '../../../../shared/column-order/column-order';
import { isAtLeast } from '../../../../core/auth/access';

@Component({
  selector: 'app-transfers-list',
  imports: [ListToolbar, ListGroups, ListRows, ColumnHeader, ColumnTable, ColumnTools, TranslatePipe, DatePipe, FormsModule, RouterLink, LucideAngularModule, Pager],
  templateUrl: './transfers-list.html',
})
export class TransfersList implements OnInit {
  private readonly i18n = inject(I18nService);
  protected readonly columnOrder = new ColumnOrder('wms-transfers', [
    { key: 'number', label: 'Number' },
    { key: 'date', label: 'Date' },
    { key: 'from', label: 'From' },
    { key: 'to', label: 'To' },
    { key: 'lines', label: 'Lines' },
    { key: 'status', label: 'Status' },
    { key: 'createdBy', label: 'Created by' },
  ]);
  private readonly transferService = inject(TransferService);
  private readonly auth = inject(AuthService);

  protected readonly ViewIcon = Package;
  protected readonly EditIcon = PenLine;
  protected readonly DeleteIcon = Trash2;
  protected readonly SendIcon = Send;
  protected readonly busyId = signal<string | null>(null);
  protected readonly PlusIcon = Plus;
  protected readonly ArrowIcon = ArrowRight;
  protected readonly statusLabels = TRANSFER_STATUS_LABELS;

  protected readonly canWrite = computed(() => isAtLeast(this.auth.user(), 'manager'));

  protected readonly transfers = signal<Transfer[]>([]);
  protected readonly isLoading = signal(false);
  protected readonly errorMessage = signal('');

  protected readonly search = signal('');
  protected readonly statusFilter = signal<'all' | TransferStatus>('all');
  protected readonly warehouseFilter = signal('all');
  protected readonly fromFilter = signal('all');
  protected readonly toFilter = signal('all');

  protected readonly warehousesInList = computed(() => {
    const byId = new Map(this.transfers().flatMap((t) => [t.fromWarehouse, t.toWarehouse]).map((w) => [w.id, w]));
    return [...byId.values()].sort((a, b) => a.code.localeCompare(b.code));
  });


  protected readonly filtered = computed(() => {
    const query = this.search().trim().toLowerCase();
    const warehouse = this.warehouseFilter();
    return this.transfers().filter(
      (t) =>
        (this.statusFilter() === 'all' || t.status === this.statusFilter()) &&
        (warehouse === 'all' || t.fromWarehouseId === warehouse || t.toWarehouseId === warehouse) &&
        (this.fromFilter() === 'all' || t.fromWarehouseId === this.fromFilter()) &&
        (this.toFilter() === 'all' || t.toWarehouseId === this.toFilter()) &&
        (!query ||
          [t.code, t.fromWarehouse.code, t.fromWarehouse.name, t.toWarehouse.code, t.toWarehouse.name].some(
            (value) => value.toLowerCase().includes(query),
          )),
    );
  });

  protected readonly pages = new Pagination(
    () => this.filtered(),
    () => [this.search(), this.statusFilter(), this.warehouseFilter(), this.fromFilter(), this.toFilter()],
  );

  private readonly warehouseChoices = () =>
    this.warehousesInList().map((w) => ({ value: w.id, label: `${w.code} · ${w.name}`, raw: true }));

  protected readonly filters: ListFilter[] = [
    {
      label: 'Status',
      value: this.statusFilter,
      all: 'all',
      choices: () => (Object.keys(TRANSFER_STATUS_LABELS) as TransferStatus[]).map((s) => ({ value: s, label: TRANSFER_STATUS_LABELS[s] })),
    },
    { label: 'Warehouse', value: this.warehouseFilter, all: 'all', choices: this.warehouseChoices },
    { label: 'From', value: this.fromFilter, all: 'all', choices: this.warehouseChoices },
    { label: 'To', value: this.toFilter, all: 'all', choices: this.warehouseChoices },
  ];

  protected readonly grouping = new ListGrouping<Transfer>(
    'transfers',
    [
      { value: 'status', label: 'Status', key: (t) => t.status, title: (k) => TRANSFER_STATUS_LABELS[k as TransferStatus], translate: true, order: Object.keys(TRANSFER_STATUS_LABELS) },
      { value: 'from', label: 'From', key: (t) => `${t.fromWarehouse.code} · ${t.fromWarehouse.name}` },
      { value: 'to', label: 'To', key: (t) => `${t.toWarehouse.code} · ${t.toWarehouse.name}` },
      { value: 'month', label: 'Month', key: (t) => monthKey(t.date), title: monthTitle, order: 'newest' },
    ],
    () => this.filtered(),
  );

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.isLoading.set(true);
    this.transferService.list().subscribe({
      next: (transfers) => {
        this.transfers.set(transfers);
        this.isLoading.set(false);
      },
      error: () => {
        this.errorMessage.set('Could not load transfers. Is the backend running?');
        this.isLoading.set(false);
      },
    });
  }

  sendDraft(transfer: Transfer): void {
    const question = transfer.rsWaybillId
      ? 'Send this transfer? The goods leave the source warehouse now. The RS waybill is already active, so nothing changes in RS.'
      : 'Send this transfer? The goods leave the source warehouse now.';
    if (!this.i18n.confirm(this.i18n.t('{code}: {question}', { code: transfer.code, question: this.i18n.t(question) }))) {
      return;
    }
    this.busyId.set(transfer.id);
    this.errorMessage.set('');
    this.transferService.send(transfer.id).subscribe({
      next: () => {
        this.busyId.set(null);
        this.load();
      },
      error: (error: HttpErrorResponse) => {
        this.busyId.set(null);
        const message = error.error?.message;
        this.errorMessage.set(
          `${transfer.code}: ${this.i18n.t(Array.isArray(message) ? message.join('. ') : (message ?? 'Could not send the transfer.'))}`,
        );
      },
    });
  }

  deleteDraft(transfer: Transfer): void {
    if (!this.i18n.confirm(this.i18n.t('Delete draft {code}?', { code: transfer.code }))) {
      return;
    }
    this.transferService.remove(transfer.id).subscribe({
      next: () => this.load(),
      error: (error: HttpErrorResponse) =>
        this.errorMessage.set(error.error?.message ?? 'Could not delete the transfer.'),
    });
  }

  clearFilters(): void {
    this.search.set('');
    this.statusFilter.set('all');
    this.warehouseFilter.set('all');
    this.fromFilter.set('all');
    this.toFilter.set('all');
  }
}
