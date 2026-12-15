import { ListToolbar } from '../../../../shared/list-tools/list-toolbar/list-toolbar';
import { ListGroups } from '../../../../shared/list-tools/list-groups/list-groups';
import { ListRows } from '../../../../shared/list-tools/list-groups/list-rows';
import { ListFilter, ListGrouping } from '../../../../shared/list-tools/list-tools';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Eye, LucideAngularModule, PenLine, Plus } from 'lucide-angular';
import { AppModule, MODULE_LABELS } from '../../../../core/auth/auth.model';
import { Pager } from '../../../../shared/pager/pager';
import { Pagination } from '../../../../shared/pager/pagination';
import { BILLING_BADGES, BILLING_LABELS, BillingState, Company, CompanyStatus, LEGAL_FORM_LABELS, LegalForm } from '../company.model';
import { CompanyService } from '../company.service';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';

@Component({
  selector: 'app-companies-page',
  imports: [ListToolbar, ListGroups, ListRows, TranslatePipe, DatePipe, DecimalPipe, FormsModule, LucideAngularModule, Pager, RouterLink],
  templateUrl: './companies-page.html',
  styleUrl: './companies-page.css',
})
export class CompaniesPage implements OnInit {
  private readonly companyService = inject(CompanyService);

  protected readonly PlusIcon = Plus;
  protected readonly ViewIcon = Eye;
  protected readonly EditIcon = PenLine;
  protected readonly labels = MODULE_LABELS;
  protected readonly billingLabels = BILLING_LABELS;
  protected readonly billingBadges = BILLING_BADGES;
  protected readonly billingStates = Object.keys(BILLING_LABELS) as BillingState[];

  protected readonly companies = signal<Company[]>([]);
  protected readonly isLoading = signal(false);
  protected readonly errorMessage = signal('');

  protected readonly search = signal('');
  protected readonly billingFilter = signal<'all' | BillingState>('all');
  protected readonly statusFilter = signal<'all' | CompanyStatus>('all');
  protected readonly moduleFilter = signal<'all' | AppModule>('all');
  protected readonly hasFilters = computed(
    () =>
      this.search().trim() !== '' ||
      this.billingFilter() !== 'all' ||
      this.statusFilter() !== 'all' ||
      this.moduleFilter() !== 'all',
  );
  protected readonly filtered = computed(() => {
    const query = this.search().trim().toLowerCase();
    const state = this.billingFilter();
    const status = this.statusFilter();
    const module = this.moduleFilter();
    return this.companies().filter(
      (c) =>
        (state === 'all' || c.billing.state === state) &&
        (status === 'all' || c.status === status) &&
        (module === 'all' || c.modules.includes(module)) &&
        (!query ||
          [c.name, c.legalName, c.identificationCode, c.adminName, c.adminUsername].some((value) =>
            (value ?? '').toLowerCase().includes(query),
          )),
    );
  });
  protected readonly pages = new Pagination(
    () => this.filtered(),
    () => [this.search(), this.billingFilter(), this.statusFilter(), this.moduleFilter()],
  );

  private readonly statusLabels: Record<CompanyStatus, string> = {
    active: 'Active',
    suspended: 'Suspended',
    cancelled: 'Cancelled',
  };

  protected readonly filters: ListFilter[] = [
    {
      label: 'Status',
      value: this.statusFilter,
      all: 'all',
      choices: () =>
        (Object.keys(this.statusLabels) as CompanyStatus[]).map((value) => ({ value, label: this.statusLabels[value] })),
    },
    {
      label: 'Billing',
      value: this.billingFilter,
      all: 'all',
      choices: () => this.billingStates.map((value) => ({ value, label: BILLING_LABELS[value] })),
    },
    {
      label: 'Module',
      value: this.moduleFilter,
      all: 'all',
      choices: () =>
        (Object.keys(MODULE_LABELS) as AppModule[]).map((value) => ({ value, label: MODULE_LABELS[value] })),
    },
  ];

  protected readonly grouping = new ListGrouping<Company>(
    'companies',
    [
      {
        value: 'status',
        label: 'Status',
        key: (c) => c.status,
        title: (key) => this.statusLabels[key as CompanyStatus],
        translate: true,
        order: Object.keys(this.statusLabels),
      },
      {
        value: 'billing',
        label: 'Billing',
        key: (c) => c.billing.state,
        title: (key) => BILLING_LABELS[key as BillingState],
        translate: true,
        order: Object.keys(BILLING_LABELS),
      },
      {
        value: 'legalForm',
        label: 'Legal form',
        key: (c) => c.legalForm,
        title: (key) => LEGAL_FORM_LABELS[key as LegalForm],
        translate: true,
        order: Object.keys(LEGAL_FORM_LABELS),
      },
    ],
    () => this.filtered(),
  );

  protected readonly paying = computed(() => this.companies().filter((c) => c.status === 'active'));
  protected readonly monthlyRevenue = computed(() =>
    this.paying().reduce((sum, c) => sum + c.billing.monthlyTotal, 0),
  );
  protected readonly overdue = computed(() => this.companies().filter((c) => c.billing.state === 'overdue'));
  protected readonly blocked = computed(() => this.companies().filter((c) => c.status !== 'active').length);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.isLoading.set(true);
    this.companyService.list().subscribe({
      next: (companies) => {
        this.companies.set(companies);
        this.isLoading.set(false);
      },
      error: () => {
        this.errorMessage.set('Could not load companies. Is the backend running?');
        this.isLoading.set(false);
      },
    });
  }

  clearFilters(): void {
    this.search.set('');
    this.billingFilter.set('all');
    this.statusFilter.set('all');
    this.moduleFilter.set('all');
  }

  showOverdue(): void {
    this.search.set('');
    this.billingFilter.set('overdue');
  }
}
