import { ListToolbar } from '../../../../shared/list-tools/list-toolbar/list-toolbar';
import { DateInput } from '../../../../shared/date-input/date-input';
import { ListGroups } from '../../../../shared/list-tools/list-groups/list-groups';
import { ListRows } from '../../../../shared/list-tools/list-groups/list-rows';
import { ListFilter, ListGrouping } from '../../../../shared/list-tools/list-tools';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  AbstractControl,
  FormBuilder,
  FormsModule,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Blocks, LucideAngularModule, Package, PenLine, Plus, Trash2 } from 'lucide-angular';
import { AppModule, Credentials, MODULE_LABELS, Role } from '../../../../core/auth/auth.model';
import { rolesOf } from '../../../../core/auth/access';
import { AuthService } from '../../../../core/auth/auth.service';
import { CredentialsModal } from '../../../../shared/credentials-modal/credentials-modal';
import { Modal } from '../../../../shared/modal/modal';
import { StoreService } from '../../../store/stores/store.service';
import { WarehouseService } from '../../../wms/warehouses/warehouse.service';
import {
  EMPLOYEE_ROLE_LABELS,
  Employee,
  EmployeeRole,
  EmployeeStatus,
  ModuleAssignment,
  ROLE_RANKS,
  Workplaces,
  rolesForModule,
} from '../employee.model';
import { EmployeeService } from '../employee.service';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { ColumnHeader, ColumnTable } from '../../../../shared/column-order/column-header';
import { ColumnTools } from '../../../../shared/column-order/column-tools';
import { ColumnOrder } from '../../../../shared/column-order/column-order';
import { validEmail } from '../../../../shared/email/email';

type FieldName =
  | 'firstName'
  | 'lastName'
  | 'personalId'
  | 'email'
  | 'phone'
  | 'position'
  | 'birthDate'
  | 'hireDate'
  | 'module';

const QUICK_ADD = true;
const QUICK_ADD_DISABLED = [
  'lastName',
  'personalId',
  'email',
  'phone',
  'birthDate',
  'hireDate',
  'endDate',
] as const;

const ERROR_MESSAGES: Record<string, string> = {
  required: 'This field is required.',
  blank: 'This field is required.',
  email: 'Enter a valid email address.',
  personalId: 'Personal ID must be exactly 11 digits.',
  phone: 'Enter a valid phone number.',
  notInPast: 'Date of birth must be in the past.',
  moduleRequired: 'Choose a module for this role.',
};

@Component({
  selector: 'app-employees-list',
  imports: [DateInput, ListToolbar, ListGroups, ListRows, 
    ColumnHeader,
    ColumnTable,
    ColumnTools,
    TranslatePipe,
    CredentialsModal,
    DatePipe,
    FormsModule,
    LucideAngularModule,
    Modal,
    ReactiveFormsModule,
  ],
  templateUrl: './employees-list.html',
  styleUrl: './employees-list.css',
})
export class EmployeesList implements OnInit {
  private readonly i18n = inject(I18nService);
  protected readonly columnOrder = new ColumnOrder('hr-employees', [
    { key: 'employee', label: 'Employee' },
    { key: 'position', label: 'Position' },
    { key: 'personalId', label: 'Personal ID' },
    { key: 'email', label: 'Email' },
    { key: 'phone', label: 'Phone' },
    { key: 'role', label: 'Role' },
    { key: 'login', label: 'Login' },
    { key: 'status', label: 'Status' },
    { key: 'hireDate', label: 'Hire date' },
  ]);
  private readonly employeeService = inject(EmployeeService);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly roleLabels = EMPLOYEE_ROLE_LABELS;
  protected readonly moduleLabels = MODULE_LABELS;

  private readonly storeService = inject(StoreService);
  private readonly warehouseService = inject(WarehouseService);

  protected readonly isSystemAdmin = computed(() => this.auth.sessionUser()?.role === 'system_admin');
  protected readonly isManager = computed(() => this.auth.user()?.role === 'manager');
  private readonly actorRoles = computed(() => {
    const user = this.auth.sessionUser();
    return user ? rolesOf(user) : {};
  });
  protected readonly hrModules = computed<AppModule[]>(() => {
    if (this.isSystemAdmin()) {
      return this.auth.sessionUser()?.companyModules ?? [];
    }
    const roles = this.actorRoles();
    return (Object.keys(MODULE_LABELS) as AppModule[]).filter(
      (module) =>
        roles[module] === 'module_admin' ||
        (roles[module] === 'manager' && (module === 'store' || module === 'wms')),
    );
  });
  protected readonly showModules = computed(() => this.isSystemAdmin() || this.hrModules().length > 1);

  protected readonly places = signal<{ id: string; name: string }[]>([]);
  protected readonly placeIds = signal<string[]>([]);
  protected readonly workModule = signal<AppModule | null>(this.isSystemAdmin() ? null : (this.hrModules()[0] ?? null));
  protected readonly managesHere = computed(() => {
    const module = this.workModule();
    return !this.isSystemAdmin() && !!module && this.actorRoles()[module] === 'manager';
  });
  protected readonly placeKind = computed(() =>
    this.workModule() === 'wms' ? 'warehouse' : 'store',
  );
  protected readonly chosenRole = signal<EmployeeRole | ''>('');
  protected readonly showPlaces = computed(() => {
    if (this.workModule() !== 'store' && this.workModule() !== 'wms') {
      return false;
    }
    const role = this.chosenRole();
    return this.managesHere() || role === 'manager' || role === 'cashier';
  });
  protected readonly ownModule = computed(() => this.hrModules()[0] ?? null);
  protected readonly availableModules = computed<AppModule[]>(() => this.hrModules());
  protected readonly availableRoles = computed<EmployeeRole[]>(() => {
    const module = this.workModule();
    return module ? this.rolesGivenIn(module) : [];
  });

  protected readonly filterRoles = computed<EmployeeRole[]>(() => {
    if (this.isSystemAdmin()) {
      return ['admin', 'manager', 'cashier', 'viewer'];
    }
    const roles = new Set(this.hrModules().flatMap((module) => this.rolesGivenIn(module)));
    return (['admin', 'manager', 'cashier', 'viewer'] as EmployeeRole[]).filter((role) => roles.has(role));
  });

  private rolesGivenIn(module: AppModule): EmployeeRole[] {
    const rank = rankOfUser(this.isSystemAdmin() ? 'system_admin' : this.actorRoles()[module]);
    return rolesForModule(module).filter((role) => ROLE_RANKS[role] + 1 < rank);
  }

  protected readonly credentials = signal<Credentials | null>(null);
  protected readonly loginError = signal('');

  protected readonly PlusIcon = Plus;
  protected readonly ViewIcon = Package;
  protected readonly ModulesIcon = Blocks;
  protected readonly EditIcon = PenLine;
  protected readonly editingEmployee = signal<Employee | null>(null);
  protected readonly DeleteIcon = Trash2;
  protected readonly viewing = signal<Employee | null>(null);
  protected readonly viewPlaces = signal<Workplaces | null>(null);
  protected readonly viewError = signal('');
  protected readonly today = localToday();

  protected readonly employees = signal<Employee[]>([]);
  protected readonly isLoading = signal(false);
  protected readonly isSaving = signal(false);
  protected readonly isAddOpen = signal(false);
  protected readonly serverError = signal('');

  protected readonly search = signal('');
  protected readonly roleFilter = signal<'all' | 'none' | EmployeeRole>('all');
  protected readonly moduleFilter = signal<'all' | 'none' | AppModule>('all');
  protected readonly positionFilter = signal('all');
  protected readonly statusFilter = signal<'all' | EmployeeStatus>('all');

  protected readonly filteredEmployees = computed(() => {
    const query = this.search().trim().toLowerCase();
    const queryDigits = query.replace(/\D/g, '');
    const role = this.roleFilter();
    const module = this.moduleFilter();
    const position = this.positionFilter();
    const status = this.statusFilter();

    return this.employees().filter((employee) => {
      if (
        (module === 'none' ? employee.modules.length > 0 : module !== 'all' && !employee.modules.some((m) => m.module === module)) ||
        (position !== 'all' && (employee.position ?? '') !== position) ||
        (status !== 'all' && employee.status !== status)
      ) {
        return false;
      }
      const roles = employee.modules.map((membership) => membership.role);
      if (role === 'none' ? roles.some((value) => value !== null) : role !== 'all' && !roles.includes(role)) {
        return false;
      }
      if (!query) {
        return true;
      }
      const texts = [
        `${employee.firstName} ${employee.lastName}`,
        employee.personalId,
        employee.email,
        employee.phone,
      ];
      const textMatch = texts.some((text) => text?.toLowerCase().includes(query));
      const phoneMatch =
        queryDigits.length >= 3 && !!employee.phone?.replace(/\D/g, '').includes(queryDigits);
      return textMatch || phoneMatch;
    });
  });

  protected readonly hasActiveFilters = computed(
    () =>
      this.search().trim() !== '' ||
      this.roleFilter() !== 'all' ||
      this.moduleFilter() !== 'all' ||
      this.positionFilter() !== 'all' ||
      this.statusFilter() !== 'all',
  );

  clearFilters(): void {
    this.search.set('');
    this.roleFilter.set('all');
    this.moduleFilter.set('all');
    this.positionFilter.set('all');
    this.statusFilter.set('all');
  }

  private readonly listedModules = computed(() => {
    const present = new Set(this.employees().flatMap((e) => e.modules.map((m) => m.module)));
    return (Object.keys(MODULE_LABELS) as AppModule[]).filter((module) => present.has(module));
  });

  protected readonly filters: ListFilter[] = [
    {
      label: 'Role',
      value: this.roleFilter,
      all: 'all',
      allLabel: 'All roles',
      choices: () => [
        ...this.filterRoles().map((role) => ({ value: role, label: EMPLOYEE_ROLE_LABELS[role] })),
        { value: 'none', label: 'No role' },
      ],
    },
    {
      label: 'Module',
      value: this.moduleFilter,
      all: 'all',
      shown: () => this.listedModules().length > 1,
      choices: () => [
        ...this.listedModules().map((module) => ({ value: module, label: MODULE_LABELS[module] })),
        { value: 'none', label: 'No module' },
      ],
    },
    {
      label: 'Position',
      value: this.positionFilter,
      all: 'all',
      choices: () => this.positions().map((position) => ({ value: position, label: position, raw: true })),
    },
    {
      label: 'Status',
      value: this.statusFilter,
      all: 'all',
      choices: () => [
        { value: 'active', label: 'Active' },
        { value: 'former', label: 'Former' },
      ],
    },
  ];

  private joinedTitle(key: string, labels: Record<string, string>): string {
    return key
      .split(',')
      .map((part) => this.i18n.t(labels[part] ?? part))
      .join(' + ');
  }

  protected readonly grouping = new ListGrouping<Employee>(
    'employees',
    [
      {
        value: 'module',
        label: 'Module',
        key: (e) =>
          (Object.keys(MODULE_LABELS) as AppModule[]).filter((module) => e.modules.some((m) => m.module === module)).join(','),
        title: (key) => this.joinedTitle(key, MODULE_LABELS),
        emptyTitle: 'No module',
        shown: () => this.listedModules().length > 1,
      },
      {
        value: 'role',
        label: 'Role',
        key: (e) =>
          (['admin', 'manager', 'cashier', 'viewer'] as EmployeeRole[])
            .filter((role) => e.modules.some((m) => m.role === role))
            .join(','),
        title: (key) => this.joinedTitle(key, EMPLOYEE_ROLE_LABELS),
        emptyTitle: 'No role',
        order: ['admin', 'manager', 'cashier', 'viewer'],
      },
      { value: 'position', label: 'Position', key: (e) => e.position, emptyTitle: 'No position' },
      {
        value: 'status',
        label: 'Status',
        key: (e) => e.status,
        title: (key) => (key === 'active' ? 'Active' : 'Former'),
        translate: true,
        order: ['active', 'former'],
      },
    ],
    () => this.filteredEmployees(),
  );

  protected readonly positions = computed(() =>
    uniqueSorted(this.employees().map((e) => e.position)),
  );

  protected readonly form = this.fb.group(
    {
      firstName: ['', notBlank],
      lastName: ['', notBlank],
      personalId: ['', [Validators.required, pattern(/^\d{11}$/, 'personalId')]],
      email: ['', [Validators.required, validEmail]],
      phone: ['', [Validators.required, pattern(/^\+?[0-9 ()-]{7,20}$/, 'phone')]],
      position: ['', notBlank],
      birthDate: ['', [Validators.required, inThePast]],
      hireDate: ['', Validators.required],
      endDate: [''],
      role: this.fb.control<EmployeeRole | ''>(''),
      module: this.fb.control<AppModule | null>(null),
    },
    { validators: [hireDateAfterBirth, endDateAfterHire, moduleForRole] },
  );

  protected formStatus(): EmployeeStatus {
    const endDate = this.form.controls.endDate.value;
    return endDate && endDate <= localToday() ? 'former' : 'active';
  }

  ngOnInit(): void {
    this.loadEmployees();
    this.loadPlaces(this.workModule());
    this.form.controls.role.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((role) => this.chosenRole.set(role ?? ''));
    this.form.controls.module.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((module) => {
        if (module !== this.workModule()) {
          this.placeIds.set([]);
          this.loadPlaces(module);
          const role = this.form.controls.role.value;
          if (role && !this.availableRoles().includes(role)) {
            this.form.controls.role.setValue('');
          }
        }
      });
  }

  private loadPlaces(module: AppModule | null): void {
    this.workModule.set(module);
    this.places.set([]);
    if (module === 'wms') {
      this.warehouseService
        .list()
        .subscribe((list) =>
          this.places.set(list.map((w) => ({ id: w.id, name: `${w.code} ${w.name}` }))),
        );
    } else if (module === 'store') {
      this.storeService
        .list()
        .subscribe((list) => this.places.set(list.map((s) => ({ id: s.id, name: s.name }))));
    }
  }

  private latestLoad = 0;

  loadEmployees(): void {
    const load = ++this.latestLoad;
    if (this.employees().length === 0) {
      this.isLoading.set(true);
    }
    this.employeeService.list().subscribe({
      next: (employees) => {
        if (load === this.latestLoad) {
          this.employees.set(employees);
          this.isLoading.set(false);
        }
      },
      error: () => this.isLoading.set(false),
    });
  }

  protected readonly quickAdd = QUICK_ADD;
  protected readonly notice = signal('');

  private showNotice(message: string): void {
    this.notice.set(message);
    setTimeout(() => this.notice.set(''), 4000);
  }

  openAddForm(): void {
    this.editingEmployee.set(null);
    this.form.reset();
    this.form.controls.module.setValue(this.isSystemAdmin() ? null : this.ownModule());
    this.form.controls.role.setValue(this.isSystemAdmin() ? '' : (this.availableRoles()[0] ?? ''));
    this.placeIds.set(this.places().length === 1 ? [this.places()[0].id] : []);
    if (QUICK_ADD) {
      this.form.patchValue(randomPersonDetails());
      for (const name of QUICK_ADD_DISABLED) {
        this.form.controls[name].disable();
      }
    }
    this.serverError.set('');
    this.isAddOpen.set(true);
  }

  closeAddForm(): void {
    this.isAddOpen.set(false);
  }

  openEditForm(employee: Employee): void {
    this.editingEmployee.set(employee);
    this.form.reset();
    this.form.enable();
    this.form.patchValue({
      firstName: employee.firstName ?? '',
      lastName: employee.lastName ?? '',
      personalId: employee.personalId ?? '',
      email: employee.email ?? '',
      phone: employee.phone ?? '',
      position: employee.position ?? '',
      birthDate: employee.birthDate ?? '',
      hireDate: employee.hireDate ?? '',
      endDate: employee.endDate ?? '',
      role: '',
      module: null,
    });
    this.serverError.set('');
    this.isAddOpen.set(true);
  }

  submitForm(): void {
    if (this.editingEmployee()) {
      this.saveEdit();
    } else {
      this.addEmployee();
    }
  }

  private saveEdit(): void {
    const employee = this.editingEmployee();
    if (!employee) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const value = this.form.getRawValue();
    this.isSaving.set(true);
    this.serverError.set('');
    this.employeeService
      .update(employee.id, {
        firstName: value.firstName.trim(),
        lastName: value.lastName.trim(),
        personalId: value.personalId.trim(),
        email: value.email.trim(),
        phone: value.phone.trim(),
        position: value.position.trim(),
        birthDate: value.birthDate,
        hireDate: value.hireDate,
        endDate: value.endDate || null,
      })
      .subscribe({
        next: (changed) => {
          this.isSaving.set(false);
          this.isAddOpen.set(false);
          this.editingEmployee.set(null);
          this.employees.update((list) => list.map((e) => (e.id === changed.id ? changed : e)));
          this.showNotice(
            this.i18n.t('Saved {firstName} {lastName}', {
              firstName: changed.firstName,
              lastName: changed.lastName,
            }),
          );
        },
        error: (error: HttpErrorResponse) => {
          this.isSaving.set(false);
          const message = error.error?.message;
          this.serverError.set(
            Array.isArray(message)
              ? message.join(', ')
              : typeof message === 'string'
                ? message
                : 'Could not save the employee.',
          );
        },
      });
  }

  protected errorFor(name: FieldName): string {
    const control = this.form.controls[name];
    if (!control.touched || !control.errors) {
      return '';
    }
    const key = Object.keys(control.errors)[0];
    return ERROR_MESSAGES[key] ?? 'Invalid value.';
  }

  protected moduleError(): string {
    return this.form.controls.module.touched && this.form.hasError('moduleRequired')
      ? ERROR_MESSAGES['moduleRequired']
      : '';
  }

  protected hireDateError(): string {
    return this.form.controls.hireDate.touched && this.form.hasError('hireBeforeBirth')
      ? 'Hire date cannot be before the date of birth.'
      : '';
  }

  protected endDateError(): string {
    return this.form.controls.endDate.touched && this.form.hasError('endBeforeHire')
      ? 'End date cannot be before the hire date.'
      : '';
  }

  togglePlace(place: { id: string }): void {
    this.serverError.set('');
    this.placeIds.update((ids) =>
      ids.includes(place.id) ? ids.filter((id) => id !== place.id) : [...ids, place.id],
    );
  }

  protected canManage(employee: Employee): boolean {
    if (this.isSystemAdmin()) {
      return true;
    }
    const roles = this.actorRoles();
    return (
      !employee.roleElsewhere &&
      employee.modules.every(
        (membership) => membership.role === null || ROLE_RANKS[membership.role] + 1 < rankOfUser(roles[membership.module]),
      )
    );
  }

  protected canRemove(employee: Employee): boolean {
    return this.canManage(employee) && (this.isSystemAdmin() || !employee.alsoElsewhere);
  }

  protected hasRole(employee: Employee): boolean {
    return employee.modules.some((membership) => membership.role !== null);
  }

  protected hasStoreRole(employee: Employee): boolean {
    return employee.modules.some((membership) => membership.module === 'store' && membership.role !== null);
  }

  protected roleIn(employee: Employee, module: AppModule): EmployeeRole | null {
    return employee.modules.find((membership) => membership.module === module)?.role ?? null;
  }

  addEmployee(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const needsPlaces =
      this.showPlaces() && (this.managesHere() || this.form.controls.role.value === 'cashier');
    if (needsPlaces && this.placeIds().length === 0) {
      this.serverError.set(
        this.i18n.t(
          this.placeKind() === 'store'
            ? 'Choose the stores this person works in.'
            : 'Choose the warehouses this person works in.',
        ),
      );
      return;
    }

    const value = this.form.getRawValue();

    this.isSaving.set(true);
    this.serverError.set('');
    this.employeeService
      .create({
        role: value.role || null,
        firstName: value.firstName.trim(),
        lastName: value.lastName.trim(),
        personalId: value.personalId.trim(),
        email: value.email.trim(),
        phone: value.phone.trim(),
        position: value.position.trim(),
        birthDate: value.birthDate,
        hireDate: value.hireDate,
        endDate: value.endDate || null,
        module: value.module,
        ...(this.showPlaces() ? { workplaceIds: this.placeIds() } : {}),
      })
      .subscribe({
        next: (created) => {
          this.isSaving.set(false);
          this.isAddOpen.set(false);
          this.employees.update((list) => [
            { ...created, username: created.username ?? null },
            ...list,
          ]);
          this.showNotice(
            this.i18n.t('Added {firstName} {lastName}', {
              firstName: created.firstName,
              lastName: created.lastName,
            }),
          );
          if (this.hasRole(created) && created.status === 'active') {
            this.issueLogin(created);
          }
        },
        error: (error: HttpErrorResponse) => {
          this.isSaving.set(false);
          const message = error.error?.message;
          this.serverError.set(
            Array.isArray(message)
              ? message.join(', ')
              : typeof message === 'string'
                ? message
                : 'Could not add the employee. Is the backend running?',
          );
        },
      });
  }

  protected canHaveLogin(employee: Employee): boolean {
    return this.hasRole(employee) && employee.status === 'active';
  }

  issueLogin(employee: Employee): void {
    if (
      employee.username &&
      !this.i18n.confirm(
        this.i18n.t(
          'Reset the password of {firstName} {lastName}? The old password stops working.',
          { firstName: employee.firstName, lastName: employee.lastName },
        ),
      )
    ) {
      return;
    }
    this.loginError.set('');
    this.employeeService.issueCredentials(employee.id).subscribe({
      next: (credentials) => {
        this.credentials.set(credentials);
        this.loadEmployees();
      },
      error: (error: HttpErrorResponse) => {
        const message = error.error?.message;
        this.loginError.set(typeof message === 'string' ? message : 'Could not issue the login.');
      },
    });
  }

  resetPin(employee: Employee): void {
    if (
      !this.i18n.confirm(
        this.i18n.t(
          'Reset the register PIN of {firstName} {lastName}? They choose a new one the next time they open the Cash register page.',
          {
            firstName: employee.firstName,
            lastName: employee.lastName,
          },
        ),
      )
    ) {
      return;
    }
    this.loginError.set('');
    this.employeeService.resetPin(employee.id).subscribe({
      next: () => this.loginError.set(''),
      error: (error: HttpErrorResponse) => {
        const message = error.error?.message;
        this.loginError.set(typeof message === 'string' ? message : 'Could not reset the PIN.');
      },
    });
  }

  viewEmployee(employee: Employee): void {
    this.viewing.set(employee);
    this.viewPlaces.set(null);
    this.viewError.set('');
    this.employeeService.workplaces(employee.id).subscribe({
      next: (places) => this.viewPlaces.set(places),
      error: (error: HttpErrorResponse) => {
        const message = error.error?.message;
        this.viewError.set(typeof message === 'string' ? message : 'Could not load the details.');
      },
    });
  }

  protected readonly editingModules = signal<Employee | null>(null);
  protected readonly moduleRows = signal<ModuleRow[]>([]);
  protected readonly modulesError = signal('');
  protected readonly modulesSaving = signal(false);
  protected readonly modulesLoading = signal(false);
  private readonly allPlaces = signal<Partial<Record<'store' | 'wms', { id: string; name: string }[]>>>({});

  protected placesFor(module: AppModule): { id: string; name: string }[] {
    return module === 'store' || module === 'wms' ? (this.allPlaces()[module] ?? []) : [];
  }

  protected rolesFor(module: AppModule): EmployeeRole[] {
    return rolesForModule(module);
  }

  openModules(employee: Employee): void {
    const modules = this.auth.sessionUser()?.companyModules ?? [];
    this.editingModules.set(employee);
    this.modulesError.set('');
    this.moduleRows.set(
      (Object.keys(MODULE_LABELS) as AppModule[])
        .filter((module) => modules.includes(module) || employee.modules.some((m) => m.module === module))
        .map((module) => {
          const membership = employee.modules.find((m) => m.module === module);
          return { module, on: !!membership, role: membership?.role ?? null, placeIds: [], touchedPlaces: false };
        }),
    );
    this.modulesLoading.set(true);
    this.employeeService.workplaces(employee.id).subscribe({
      next: (places) => {
        this.modulesLoading.set(false);
        this.moduleRows.update((rows) =>
          rows.map((row) => {
            const group = places.groups.find(
              (g) => (g.kind === 'store' && row.module === 'store') || (g.kind === 'warehouse' && row.module === 'wms'),
            );
            return group ? { ...row, placeIds: group.worksIn.map((place) => place.id) } : row;
          }),
        );
      },
      error: () => this.modulesLoading.set(false),
    });
    if (modules.includes('store') && !this.allPlaces().store) {
      this.storeService
        .list()
        .subscribe((list) => this.allPlaces.update((all) => ({ ...all, store: list.map((p) => ({ id: p.id, name: p.name })) })));
    }
    if (modules.includes('wms') && !this.allPlaces().wms) {
      this.warehouseService
        .list()
        .subscribe((list) =>
          this.allPlaces.update((all) => ({ ...all, wms: list.map((w) => ({ id: w.id, name: `${w.code} ${w.name}` })) })),
        );
    }
  }

  protected updateRow(module: AppModule, change: Partial<ModuleRow>): void {
    this.modulesError.set('');
    this.moduleRows.update((rows) => rows.map((row) => (row.module === module ? { ...row, ...change } : row)));
  }

  protected toggleRowPlace(row: ModuleRow, id: string): void {
    this.updateRow(row.module, {
      touchedPlaces: true,
      placeIds: row.placeIds.includes(id) ? row.placeIds.filter((value) => value !== id) : [...row.placeIds, id],
    });
  }

  saveModules(): void {
    const employee = this.editingModules();
    if (!employee) {
      return;
    }
    const rows = this.moduleRows().filter((row) => row.on);
    const cashier = rows.find((row) => row.role === 'cashier' && row.placeIds.length === 0);
    if (cashier) {
      this.modulesError.set(this.i18n.t('Choose the stores this person works in.'));
      return;
    }
    const payload: ModuleAssignment[] = rows.map((row) => ({
      module: row.module,
      role: row.role,
      ...((row.module === 'store' || row.module === 'wms') &&
      (row.touchedPlaces || !employee.modules.some((m) => m.module === row.module))
        ? { workplaceIds: row.placeIds }
        : {}),
    }));
    this.modulesSaving.set(true);
    this.employeeService.setModules(employee.id, payload).subscribe({
      next: ({ employee: changed, credentials }) => {
        this.modulesSaving.set(false);
        this.editingModules.set(null);
        this.employees.update((list) => list.map((e) => (e.id === changed.id ? changed : e)));
        if (credentials) {
          this.credentials.set(credentials);
        }
        this.showNotice(
          this.i18n.t('Saved the modules of {firstName} {lastName}', {
            firstName: changed.firstName,
            lastName: changed.lastName,
          }),
        );
      },
      error: (error: HttpErrorResponse) => {
        this.modulesSaving.set(false);
        const message = error.error?.message;
        this.modulesError.set(
          Array.isArray(message) ? message.join(', ') : typeof message === 'string' ? message : 'Could not save the modules.',
        );
      },
    });
  }

  deleteEmployee(employee: Employee): void {
    if (
      !this.i18n.confirm(
        this.i18n.t('Remove {firstName} {lastName}?', {
          firstName: employee.firstName,
          lastName: employee.lastName,
        }),
      )
    ) {
      return;
    }
    this.employeeService.remove(employee.id).subscribe(() => this.loadEmployees());
  }
}

interface ModuleRow {
  module: AppModule;
  on: boolean;
  role: EmployeeRole | null;
  placeIds: string[];
  touchedPlaces: boolean;
}

function randomPersonDetails() {
  const pick = <T>(items: T[]): T => items[Math.floor(Math.random() * items.length)];
  const digits = (length: number) =>
    Array.from({ length }, () => Math.floor(Math.random() * 10)).join('');
  const lastName = pick([
    'Beridze',
    'Kapanadze',
    'Gelashvili',
    'Chikovani',
    'Lomidze',
    'Abashidze',
    'Meladze',
    'Tsiklauri',
    'Shengelia',
    'Javakhishvili',
    'Gvelesiani',
    'Kvaratskhelia',
  ]);
  const birthYear = 1975 + Math.floor(Math.random() * 28);
  const hireYear = birthYear + 20 + Math.floor(Math.random() * 6);
  const date = (year: number) =>
    `${Math.min(year, new Date().getFullYear() - 1)}-${String(1 + Math.floor(Math.random() * 12)).padStart(2, '0')}-${String(1 + Math.floor(Math.random() * 28)).padStart(2, '0')}`;

  return {
    lastName,
    personalId: digits(11),
    email: `${lastName.toLowerCase()}.${digits(4)}@example.com`,
    phone: `+995 5${digits(2)} ${digits(2)} ${digits(2)} ${digits(2)}`,

    birthDate: date(birthYear),
    hireDate: date(hireYear),
    endDate: '',
  };
}

function uniqueSorted(values: (string | null)[]): string[] {
  return [...new Set(values.filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b));
}

function rankOfUser(role: Role | undefined): number {
  switch (role) {
    case 'viewer':
      return 1;
    case 'cashier':
      return 2;
    case 'manager':
      return 3;
    case 'module_admin':
      return 4;
    case 'system_admin':
      return 5;
    default:
      return 0;
  }
}

function moduleForRole(group: AbstractControl): ValidationErrors | null {
  const role = group.get('role')?.value as string;
  const module = group.get('module')?.value as string;
  return role && !module ? { moduleRequired: true } : null;
}

function notBlank(control: AbstractControl<string>): ValidationErrors | null {
  return control.value?.trim() ? null : { blank: true };
}

function pattern(regex: RegExp, errorKey: string) {
  return (control: AbstractControl<string>): ValidationErrors | null =>
    !control.value || regex.test(control.value.trim()) ? null : { [errorKey]: true };
}

function inThePast(control: AbstractControl<string>): ValidationErrors | null {
  return !control.value || control.value < localToday() ? null : { notInPast: true };
}

function hireDateAfterBirth(group: AbstractControl): ValidationErrors | null {
  const birth = group.get('birthDate')?.value as string;
  const hire = group.get('hireDate')?.value as string;
  return birth && hire && hire < birth ? { hireBeforeBirth: true } : null;
}

function endDateAfterHire(group: AbstractControl): ValidationErrors | null {
  const hire = group.get('hireDate')?.value as string;
  const end = group.get('endDate')?.value as string;
  return hire && end && end < hire ? { endBeforeHire: true } : null;
}

function localToday(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
