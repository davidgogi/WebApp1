import { ListToolbar } from '../../../../shared/list-tools/list-toolbar/list-toolbar';
import { ListGroups } from '../../../../shared/list-tools/list-groups/list-groups';
import { ListRows } from '../../../../shared/list-tools/list-groups/list-rows';
import { ListFilter, ListGrouping } from '../../../../shared/list-tools/list-tools';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../../../core/auth/auth.service';
import { isAtLeast } from '../../../../core/auth/access';
import { Store, StoreOptions } from '../store.model';
import { StoreService } from '../store.service';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { I18nService } from '../../../../core/i18n/i18n.service';

@Component({
  selector: 'app-stores-list',
  imports: [ListToolbar, ListGroups, ListRows, TranslatePipe, FormsModule],
  templateUrl: './stores-list.html',
})
export class StoresList implements OnInit {
  private readonly i18n = inject(I18nService);
  private readonly storeService = inject(StoreService);
  private readonly auth = inject(AuthService);

  protected readonly isAdmin = computed(() => isAtLeast(this.auth.user(), 'module_admin'));

  protected readonly options = signal<StoreOptions>({ managers: [], warehouses: [] });

  protected readonly stores = signal<Store[]>([]);
  protected readonly isLoading = signal(false);
  protected readonly isSaving = signal(false);
  protected readonly errorMessage = signal('');

  protected readonly editingId = signal<string | null>(null);

  protected readonly name = signal('');
  protected readonly address = signal('');
  protected readonly registers = signal(1);
  protected readonly managerId = signal('');
  protected readonly warehouseId = signal('');

  protected readonly warehouseChoices = computed(() =>
    this.options().warehouses.filter(
      (warehouse) =>
        warehouse.id === this.warehouseId() ||
        (warehouse.status === 'active' &&
          (!warehouse.storeId || warehouse.storeId === this.editingId())),
    ),
  );

  protected readonly search = signal('');
  protected readonly managerFilter = signal('');
  protected readonly warehouseFilter = signal('');

  protected readonly filteredStores = computed(() => {
    const term = this.search().trim().toLowerCase();
    const manager = this.managerFilter();
    const warehouse = this.warehouseFilter();
    return this.stores().filter(
      (store) =>
        (!term ||
          [store.name, store.address, store.manager?.name ?? ''].some((text) =>
            text.toLowerCase().includes(term),
          )) &&
        (!manager || (manager === 'none' ? !store.manager : store.manager?.id === manager)) &&
        (!warehouse || (warehouse === 'chosen') === !!store.warehouse),
    );
  });

  private readonly managerChoices = computed(() => {
    const byId = new Map<string, string>();
    for (const store of this.stores()) {
      if (store.manager) byId.set(store.manager.id, store.manager.name);
    }
    return [
      { value: 'none', label: 'No manager' },
      ...[...byId].map(([value, label]) => ({ value, label, raw: true })),
    ];
  });

  protected readonly filters: ListFilter[] = [
    { label: 'Manager', value: this.managerFilter, choices: () => this.managerChoices() },
    {
      label: 'Sales warehouse',
      value: this.warehouseFilter,
      choices: () => [
        { value: 'chosen', label: 'Chosen' },
        { value: 'missing', label: 'Not chosen' },
      ],
    },
  ];

  protected readonly grouping = new ListGrouping<Store>(
    'stores',
    [
      { value: 'manager', label: 'Manager', key: (store) => store.manager?.name, emptyTitle: 'No manager' },
    ],
    () => this.filteredStores(),
  );

  ngOnInit(): void {
    this.load();
    if (this.isAdmin()) {
      this.storeService.options().subscribe((options) => this.options.set(options));
    }
  }

  load(): void {
    this.isLoading.set(true);
    this.storeService.list().subscribe({
      next: (stores) => {
        this.stores.set(stores);
        this.isLoading.set(false);
      },
      error: () => {
        this.errorMessage.set('Could not load stores. Is the backend running?');
        this.isLoading.set(false);
      },
    });
  }

  save(): void {
    if (!this.name().trim() || !this.address().trim()) {
      this.errorMessage.set('Store name and address are required.');
      return;
    }
    if (!this.warehouseId()) {
      this.errorMessage.set("Choose the store's sales warehouse.");
      return;
    }

    const payload = {
      name: this.name().trim(),
      address: this.address().trim(),
      registers: Math.min(50, Math.max(1, Math.round(Number(this.registers()) || 1))),
      managerId: this.managerId() || null,
      warehouseId: this.warehouseId(),
    };
    const id = this.editingId();
    const request = id ? this.storeService.update(id, payload) : this.storeService.create(payload);

    this.isSaving.set(true);
    this.errorMessage.set('');
    request.subscribe({
      next: () => {
        this.isSaving.set(false);
        this.resetForm();
        this.load();
        this.storeService.options().subscribe((options) => this.options.set(options));
      },
      error: (error: HttpErrorResponse) => {
        this.isSaving.set(false);
        const message = error.error?.message;
        this.errorMessage.set(typeof message === 'string' ? message : 'Could not save the store.');
      },
    });
  }

  edit(store: Store): void {
    this.editingId.set(store.id);
    this.name.set(store.name);
    this.address.set(store.address);
    this.registers.set(store.registers);
    this.managerId.set(store.manager?.id ?? '');
    this.warehouseId.set(store.warehouse?.id ?? '');
    this.errorMessage.set('');
  }

  remove(store: Store): void {
    if (!this.i18n.confirm(this.i18n.t('Delete {name}?', { name: store.name }))) {
      return;
    }
    this.storeService.remove(store.id).subscribe({
      next: () => {
        if (this.editingId() === store.id) {
          this.resetForm();
        }
        this.load();
      },
      error: (error: HttpErrorResponse) => {
        const message = error.error?.message;
        this.errorMessage.set(
          typeof message === 'string' ? message : 'Could not delete the store.',
        );
      },
    });
  }

  resetForm(): void {
    this.editingId.set(null);
    this.name.set('');
    this.address.set('');
    this.registers.set(1);
    this.managerId.set('');
    this.warehouseId.set('');
  }
}
