import { ListToolbar } from '../../../../shared/list-tools/list-toolbar/list-toolbar';
import { DateInput } from '../../../../shared/date-input/date-input';
import { ListGroups } from '../../../../shared/list-tools/list-groups/list-groups';
import { ListRows } from '../../../../shared/list-tools/list-groups/list-rows';
import { ListFilter, ListGrouping, dayKey, dayTitle } from '../../../../shared/list-tools/list-tools';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Coins, History, LucideAngularModule } from 'lucide-angular';
import { AuthService } from '../../../../core/auth/auth.service';
import { isAtLeast } from '../../../../core/auth/access';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { Modal } from '../../../../shared/modal/modal';
import { Pager } from '../../../../shared/pager/pager';
import { Pagination } from '../../../../shared/pager/pagination';
import { Store } from '../../stores/store.model';
import { StoreService } from '../../stores/store.service';
import {
  COVERAGE_LABELS,
  CoverageStatus,
  RegisterAvailability,
  RegisterSession,
  RegisterSessionDetail,
  daysAgo,
  errorText,
  localDate,
} from '../cash-register.model';
import { CashRegisterService } from '../cash-register.service';
import { RegisterDialog, RegisterDialogMode } from '../register-dialog/register-dialog';

@Component({
  selector: 'app-cash-register-history',
  imports: [DateInput, ListToolbar, ListGroups, ListRows, 
    TranslatePipe,
    DatePipe,
    DecimalPipe,
    FormsModule,
    RouterLink,
    LucideAngularModule,
    Modal,
    Pager,
    RegisterDialog,
  ],
  templateUrl: './cash-register-history.html',
  styleUrl: './cash-register-history.css',
})
export class CashRegisterHistoryPage implements OnInit {
  protected readonly OngoingIcon = Coins;
  protected readonly HistoryIcon = History;
  private readonly cashRegisterService = inject(CashRegisterService);
  private readonly storeService = inject(StoreService);
  private readonly auth = inject(AuthService);

  protected readonly coverageLabels = COVERAGE_LABELS;
  protected readonly canOperate = computed(() => isAtLeast(this.auth.user(), 'cashier'));
  protected readonly sees = computed(() => {
    switch (this.auth.user()?.role) {
      case 'cashier':
        return 'The registers you have worked on.';
      case 'manager':
        return 'Every register opened in your stores.';
      default:
        return 'Every register opened in the company.';
    }
  });

  protected readonly hasPin = signal<boolean | null>(null);
  protected readonly current = signal<RegisterSessionDetail | null>(null);
  protected readonly stores = signal<Store[]>([]);
  protected readonly sessions = signal<RegisterSession[]>([]);
  protected readonly isLoading = signal(false);
  protected readonly isBusy = signal(false);
  protected readonly errorMessage = signal('');
  protected readonly notice = signal('');

  protected readonly storeId = signal('');
  protected readonly registerNo = signal(0);
  protected readonly availability = signal<RegisterAvailability[]>([]);
  protected readonly openingCash = signal<number | null>(null);
  protected readonly openNote = signal('');
  protected readonly openPin = signal('');

  protected readonly pinOpen = signal(false);
  protected readonly currentPin = signal('');
  protected readonly newPin = signal('');
  protected readonly repeatPin = signal('');
  protected readonly pinError = signal('');

  protected readonly dialog = signal<RegisterDialogMode | null>(null);

  protected readonly from = signal(daysAgo(29));
  protected readonly to = signal(localDate(new Date()));
  protected readonly storeFilter = signal('');
  protected readonly personFilter = signal('');
  protected readonly statusFilter = signal('');
  protected readonly coverageFilter = signal('');
  protected readonly filteredSessions = computed(() =>
    this.sessions().filter(
      (s) =>
        (!this.personFilter() || s.cashierName === this.personFilter()) &&
        (!this.statusFilter() || s.status === this.statusFilter()) &&
        (!this.coverageFilter() || (s.coverageStatus ?? 'none') === this.coverageFilter()),
    ),
  );
  protected readonly pages = new Pagination(
    () => this.filteredSessions(),
    () => [this.sessions(), this.personFilter(), this.statusFilter(), this.coverageFilter()],
  );

  protected readonly filters: ListFilter[] = [
    {
      label: 'Store',
      value: this.storeFilter,
      shown: () => this.stores().length > 1,
      set: (value) => {
        this.storeFilter.set(value);
        this.loadHistory();
      },
      choices: () => this.stores().map((s) => ({ value: s.id, label: s.name, raw: true })),
    },
    {
      label: 'Person',
      value: this.personFilter,
      choices: () =>
        [...new Set(this.sessions().map((s) => s.cashierName))].sort().map((name) => ({ value: name, label: name, raw: true })),
    },
    {
      label: 'Status',
      value: this.statusFilter,
      choices: () => [
        { value: 'open', label: 'Open' },
        { value: 'closed', label: 'Closed' },
      ],
    },
    {
      label: 'Coverage',
      value: this.coverageFilter,
      choices: () => [
        { value: 'none', label: 'No shortage' },
        ...(Object.keys(COVERAGE_LABELS) as CoverageStatus[]).map((c) => ({ value: c, label: COVERAGE_LABELS[c] })),
      ],
    },
  ];

  protected readonly grouping = new ListGrouping<RegisterSession>(
    'register-history',
    [
      { value: 'store', label: 'Store', key: (s) => s.storeName },
      { value: 'person', label: 'Person', key: (s) => s.cashierName },
      { value: 'day', label: 'Day', key: (s) => dayKey(s.openedAt), title: dayTitle, order: 'newest' },
      { value: 'status', label: 'Status', key: (s) => s.status, title: (k) => (k === 'open' ? 'Open' : 'Closed'), translate: true, order: ['open', 'closed'] },
      { value: 'coverage', label: 'Coverage', key: (s) => s.coverageStatus, title: (k) => COVERAGE_LABELS[k as CoverageStatus], translate: true, emptyTitle: 'No shortage', order: Object.keys(COVERAGE_LABELS) },
    ],
    () => this.filteredSessions(),
  );

  protected readonly chosenStore = computed(
    () => this.stores().find((store) => store.id === this.storeId()) ?? null,
  );

  ngOnInit(): void {
    this.storeService.list().subscribe((stores) => {
      this.stores.set(stores);
      if (this.canOperate() && stores.length === 1) {
        this.chooseStore(stores[0].id);
      }
    });
    if (this.canOperate()) {
      this.cashRegisterService.pin().subscribe(({ hasPin }) => this.hasPin.set(hasPin));
      this.loadCurrent();
    }
    this.loadHistory();
  }

  loadCurrent(): void {
    this.cashRegisterService.current().subscribe((session) => this.current.set(session));
  }

  loadHistory(): void {
    this.isLoading.set(true);
    this.cashRegisterService
      .list({ from: this.from(), to: this.to(), storeId: this.storeFilter() })
      .subscribe({
        next: (sessions) => {
          this.sessions.set(sessions);
          this.isLoading.set(false);
        },
        error: (error) => {
          this.errorMessage.set(
            errorText(error, 'Could not load registers. Is the backend running?'),
          );
          this.isLoading.set(false);
        },
      });
  }

  chooseStore(storeId: string): void {
    this.storeId.set(storeId);
    this.registerNo.set(0);
    this.availability.set([]);
    if (!storeId) {
      return;
    }
    this.cashRegisterService.registers(storeId).subscribe((registers) => {
      this.availability.set(registers);
      const free = registers.filter((register) => !register.inUseBy);
      if (free.length === 1) {
        this.registerNo.set(free[0].no);
      }
    });
  }

  savePin(): void {
    if (!/^\d{4}$/.test(this.newPin())) {
      this.pinError.set('The PIN must be exactly 4 digits');
      return;
    }
    if (this.newPin() !== this.repeatPin()) {
      this.pinError.set('The two PINs differ.');
      return;
    }
    this.cashRegisterService
      .setPin(this.newPin(), this.hasPin() ? this.currentPin() : undefined)
      .subscribe({
        next: () => {
          this.hasPin.set(true);
          this.pinOpen.set(false);
          this.notice.set('Your PIN is saved.');
          this.resetPinForm();
        },
        error: (error) => this.pinError.set(errorText(error, 'Could not save the PIN.')),
      });
  }

  openPinDialog(): void {
    this.resetPinForm();
    this.pinOpen.set(true);
  }

  onDialogDone(session: RegisterSessionDetail): void {
    const mode = this.dialog();
    this.dialog.set(null);
    this.current.set(session.status === 'open' ? session : null);
    if (mode === 'close') {
      this.notice.set('The register is closed.');
      this.chooseStore(this.storeId() || session.storeId);
    }
    this.loadHistory();
  }

  clearFilters(): void {
    this.from.set(daysAgo(29));
    this.to.set(localDate(new Date()));
    this.storeFilter.set('');
    this.personFilter.set('');
    this.statusFilter.set('');
    this.coverageFilter.set('');
    this.loadHistory();
  }

  private resetPinForm(): void {
    this.currentPin.set('');
    this.newPin.set('');
    this.repeatPin.set('');
    this.pinError.set('');
  }
}
