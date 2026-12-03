import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ChevronDown, ChevronRight, Coins, History, LucideAngularModule, Search } from 'lucide-angular';
import { AuthService } from '../../../../core/auth/auth.service';
import { isAtLeast } from '../../../../core/auth/access';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { Modal } from '../../../../shared/modal/modal';
import { Pager } from '../../../../shared/pager/pager';
import { Pagination } from '../../../../shared/pager/pagination';
import { Store } from '../../stores/store.model';
import { StoreService } from '../../stores/store.service';
import {
  OpenRegisters,
  RegisterAvailability,
  RegisterSession,
  RegisterSessionDetail,
  errorText,
  localDate,
} from '../cash-register.model';
import { CashRegisterService } from '../cash-register.service';
import { RegisterDialog, RegisterDialogMode } from '../register-dialog/register-dialog';

@Component({
  selector: 'app-cash-register-ongoing',
  imports: [TranslatePipe, DatePipe, DecimalPipe, FormsModule, RouterLink, LucideAngularModule, Modal, Pager, RegisterDialog],
  templateUrl: './cash-register-ongoing.html',
  styleUrl: './cash-register-ongoing.css',
})
export class OngoingPage implements OnInit {
  protected readonly OngoingIcon = Coins;
  protected readonly HistoryIcon = History;
  protected readonly SearchIcon = Search;
  protected readonly ExpandIcon = ChevronRight;
  protected readonly CollapseIcon = ChevronDown;
  private readonly cashRegisterService = inject(CashRegisterService);
  private readonly storeService = inject(StoreService);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(I18nService);

  protected readonly canOperate = computed(() => isAtLeast(this.auth.user(), 'cashier'));
  protected readonly seesOthers = computed(() => isAtLeast(this.auth.user(), 'manager'));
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
  protected readonly dialogSession = signal<RegisterSession | null>(null);

  protected readonly openStores = signal<OpenRegisters['stores']>([]);
  protected readonly openSessions = signal<RegisterSession[]>([]);
  protected readonly search = signal('');
  protected readonly storeFilter = signal('');
  protected readonly onlyForgotten = signal(false);
  private readonly toggled = signal<ReadonlySet<string>>(new Set());

  protected readonly filtering = computed(
    () => !!this.search().trim() || !!this.storeFilter() || this.onlyForgotten(),
  );
  private readonly matching = computed(() => {
    const query = this.search().trim().toLowerCase();
    return this.openSessions().filter(
      (session) =>
        (!query || session.cashierName.toLowerCase().includes(query)) &&
        (!this.storeFilter() || session.storeId === this.storeFilter()) &&
        (!this.onlyForgotten() || session.forgotten),
    );
  });
  protected readonly forgottenSessions = computed(() =>
    this.matching().filter((session) => session.forgotten),
  );
  protected readonly totals = computed(() => ({
    open: this.openSessions().length,
    forgotten: this.openSessions().filter((session) => session.forgotten).length,
  }));
  protected readonly groups = computed(() =>
    this.openStores()
      .map((store) => {
        const all = this.openSessions().filter((session) => session.storeId === store.id);
        return {
          store,
          open: all.length,
          forgotten: all.filter((session) => session.forgotten).length,
          expectedCash: all.reduce((sum, session) => sum + session.expectedCash, 0),
          sessions: this.matching()
            .filter((session) => session.storeId === store.id)
            .sort((a, b) => a.registerNo - b.registerNo),
        };
      })
      .filter((group) => (this.filtering() ? group.sessions.length > 0 : true)),
  );
  protected readonly pages = new Pagination(
    () => this.groups(),
    () => [this.search(), this.storeFilter(), this.onlyForgotten()],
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
    this.loadOpen();
  }

  loadCurrent(): void {
    this.cashRegisterService.current().subscribe((session) => this.current.set(session));
  }

  loadOpen(): void {
    if (!this.seesOthers()) {
      return;
    }
    this.isLoading.set(true);
    this.cashRegisterService.openRegisters().subscribe({
      next: ({ stores, sessions }) => {
        this.openStores.set(stores);
        this.openSessions.set(sessions);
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

  isExpanded(storeId: string): boolean {
    return this.filtering() !== this.toggled().has(storeId);
  }

  toggle(storeId: string): void {
    const next = new Set(this.toggled());
    if (next.has(storeId)) {
      next.delete(storeId);
    } else {
      next.add(storeId);
    }
    this.toggled.set(next);
  }

  daysOpen(session: RegisterSession): number {
    const day = (value: Date) => Date.parse(`${localDate(value)}T00:00:00Z`);
    return Math.round((day(new Date()) - day(new Date(session.openedAt))) / 86_400_000);
  }

  act(session: RegisterSession, mode: RegisterDialogMode): void {
    this.dialogSession.set(session);
    this.dialog.set(mode);
  }

  closeDialog(): void {
    this.dialog.set(null);
    this.dialogSession.set(null);
  }

  clearFilters(): void {
    this.search.set('');
    this.storeFilter.set('');
    this.onlyForgotten.set(false);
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

  open(): void {
    const openingCash = Number(this.openingCash());
    if (!this.storeId() || !this.registerNo()) {
      this.errorMessage.set('Choose a store and a register.');
      return;
    }
    if (
      this.openingCash() === null ||
      `${this.openingCash()}` === '' ||
      !Number.isFinite(openingCash) ||
      openingCash < 0
    ) {
      this.errorMessage.set('Enter the cash in the register at opening (0 if empty).');
      return;
    }
    if (!/^\d{4}$/.test(this.openPin())) {
      this.errorMessage.set('Enter your 4-digit PIN.');
      return;
    }
    this.isBusy.set(true);
    this.errorMessage.set('');
    this.notice.set('');
    this.cashRegisterService
      .open({
        storeId: this.storeId(),
        registerNo: this.registerNo(),
        openingCash,
        note: this.openNote().trim() || undefined,
        pin: this.openPin(),
      })
      .subscribe({
        next: (session) => {
          this.isBusy.set(false);
          this.current.set(session);
          this.openPin.set('');
          this.openNote.set('');
          this.openingCash.set(null);
          this.loadOpen();
        },
        error: (error) => {
          this.isBusy.set(false);
          this.openPin.set('');
          this.errorMessage.set(errorText(error, 'Could not open the register.'));
          this.chooseStore(this.storeId());
        },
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
    this.closeDialog();
    if (session.mine) {
      this.current.set(session.status === 'open' ? session : null);
    }
    if (mode === 'close') {
      this.notice.set(
        session.mine
          ? 'The register is closed.'
          : this.i18n.t('Register {p0} of {p1} is closed.', {
              p0: session.registerNo,
              p1: session.cashierName,
            }),
      );
      this.chooseStore(session.mine ? this.storeId() || session.storeId : this.storeId());
    }
    this.loadOpen();
  }

  private resetPinForm(): void {
    this.currentPin.set('');
    this.newPin.set('');
    this.repeatPin.set('');
    this.pinError.set('');
  }
}
