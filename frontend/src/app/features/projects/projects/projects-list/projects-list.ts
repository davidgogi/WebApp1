import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, HostListener, OnInit, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  Check,
  ChevronDown,
  ChevronRight,
  LucideAngularModule,
  Plus,
  Search,
  X,
} from 'lucide-angular';
import { isAtLeast } from '../../../../core/auth/access';
import { AuthService } from '../../../../core/auth/auth.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { Modal } from '../../../../shared/modal/modal';
import {
  PROJECT_PRIORITY_LABELS,
  ProjectPriority,
  PROJECT_STATUSES,
  PROJECT_STATUS_LABELS,
  Project,
  ProjectStatus,
} from '../project.model';
import { ProjectService } from '../project.service';
import { ProjectForm } from '../project-form/project-form';
import { CancelDialog } from '../cancel-dialog/cancel-dialog';
import { ColumnSet } from '../../columns-menu/column-set';
import { ColumnsMenu } from '../../columns-menu/columns-menu';
import { HeaderDrag } from '../../columns-menu/header-drag';
import { ColumnFilter, FilterOption } from '../../../../shared/column-order/column-filter';

const PAGE_SIZE = 20;
const TOAST_MS = 6000;
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const TRANSLATED_COLUMNS = ['client', 'status', 'priority'];
const DATE_COLUMNS = ['eventDate', 'startDate', 'endDate', 'createdAt'];
const NUMBER_COLUMNS = ['guests', 'estimatedBudget'];
const UNFILTERED_COLUMNS = ['budget'];

function isoDay(date: string | null | undefined): string {
  return date ? date.slice(0, 10) : '';
}

function columnValue(project: Project, key: string): string {
  switch (key) {
    case 'code':
      return project.code;
    case 'project':
      return project.name;
    case 'client':
      return project.client?.name ?? 'Internal';
    case 'type':
      return project.type;
    case 'manager':
      return project.manager.name;
    case 'status':
      return PROJECT_STATUS_LABELS[project.status];
    case 'eventDate':
      return isoDay(project.eventDate);
    case 'assistants':
      return project.assistants.map((person) => person.name).join(', ');
    case 'startDate':
      return isoDay(project.startDate);
    case 'endDate':
      return isoDay(project.endDate);
    case 'location':
      return project.location ?? '';
    case 'guests':
      return project.guests === null || project.guests === undefined ? '' : String(project.guests);
    case 'priority':
      return PROJECT_PRIORITY_LABELS[project.priority];
    case 'request':
      return project.request?.code ?? '';
    case 'createdAt':
      return project.createdAt ? new Date(project.createdAt).toLocaleDateString('sv-SE') : '';
    case 'estimatedBudget':
      return project.estimatedBudget === null || project.estimatedBudget === undefined ? '' : project.estimatedBudget.toFixed(2);
    default:
      return '';
  }
}

export type Grouping = 'status' | 'manager' | 'type' | 'client' | 'priority' | 'month' | 'none';

export const GROUPINGS: { value: Grouping; label: string }[] = [
  { value: 'status', label: 'Status' },
  { value: 'manager', label: 'Manager' },
  { value: 'type', label: 'Type' },
  { value: 'client', label: 'Client' },
  { value: 'priority', label: 'Priority' },
  { value: 'month', label: 'Month' },
  { value: 'none', label: 'No grouping' },
];

interface Group {
  key: string;
  label: string;
  translated: boolean;
  status: ProjectStatus | null;
  rows: Project[];
  shown: Project[];
  hidden: number;
  first: string | null;
  last: string | null;
  budget: number;
  preset: { status: ProjectStatus; managerId: string | null; type: string | null } | null;
}

interface FormState {
  project: Project | null;
  startStatus: ProjectStatus;
  startManagerId: string | null;
  startType: string | null;
  startClientId: string | null;
}

interface Toast {
  id: number;
  kind: 'error' | 'warning';
  text: string;
}

@Component({
  selector: 'app-projects-list',
  imports: [
    CancelDialog,
    ColumnFilter,
    ColumnsMenu,
    DatePipe,
    DecimalPipe,
    FormsModule,
    RouterLink,
    LucideAngularModule,
    Modal,
    ProjectForm,
    TranslatePipe,
  ],
  templateUrl: './projects-list.html',
  styleUrl: './projects-list.css',
})
export class ProjectsList implements OnInit {
  readonly client = input<string | undefined>(undefined);

  private readonly projectService = inject(ProjectService);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(I18nService);

  protected readonly SearchIcon = Search;
  protected readonly PlusIcon = Plus;
  protected readonly XIcon = X;
  protected readonly CheckIcon = Check;
  protected readonly ChevronDownIcon = ChevronDown;
  protected readonly ChevronRightIcon = ChevronRight;

  protected readonly statuses = PROJECT_STATUSES;
  protected readonly statusLabels = PROJECT_STATUS_LABELS;
  protected readonly groupings = GROUPINGS;
  protected readonly isAdmin = computed(() => isAtLeast(this.auth.user(), 'module_admin'));
  protected readonly canEdit = computed(() => isAtLeast(this.auth.user(), 'manager'));
  protected readonly year = new Date().getFullYear();

  protected readonly projects = signal<Project[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly toasts = signal<Toast[]>([]);
  private toastId = 0;

  protected readonly search = signal('');
  protected readonly typeFilter = signal('');
  protected readonly managerFilter = signal('');
  protected readonly clientFilter = signal('');
  protected readonly priorityFilter = signal('');
  protected readonly priorities = Object.keys(PROJECT_PRIORITY_LABELS).reverse() as ProjectPriority[];
  protected readonly filtersOpen = signal(false);
  protected readonly columnFilters = signal<Partial<Record<string, string[]>>>({});

  protected readonly grouping = signal<Grouping>(this.storedGrouping());
  protected readonly collapsed = signal<string[]>(this.storedCollapsed(this.grouping()));
  protected readonly expandedAll = signal<string[]>([]);
  protected readonly menuFor = signal<string | null>(null);
  protected readonly menuAt = signal({ top: 0, left: 0 });
  protected readonly dragging = signal<Project | null>(null);
  protected readonly dropTarget = signal<ProjectStatus | null>(null);
  protected readonly form = signal<FormState | null>(null);
  protected readonly cancelling = signal<Project | null>(null);
  protected readonly priorityLabels = PROJECT_PRIORITY_LABELS;
  protected readonly columns = new ColumnSet('projects:columns', [
    { key: 'code', label: 'Code', shown: true },
    { key: 'project', label: 'Project', shown: true, locked: true },
    { key: 'client', label: 'Client', shown: true },
    { key: 'type', label: 'Type', shown: true },
    { key: 'manager', label: 'Manager', shown: true },
    { key: 'status', label: 'Status', shown: true },
    { key: 'eventDate', label: 'Event date', shown: true },
    { key: 'assistants', label: 'Assistant managers', shown: false },
    { key: 'startDate', label: 'Start', shown: false },
    { key: 'endDate', label: 'End', shown: false },
    { key: 'location', label: 'Location', shown: false },
    { key: 'guests', label: 'Guests', shown: false },
    { key: 'priority', label: 'Priority', shown: false },
    { key: 'request', label: 'Request', shown: false },
    { key: 'createdAt', label: 'Created date', shown: false },
    { key: 'estimatedBudget', label: 'Estimated budget', shown: false, allowed: () => this.canEdit() },
    { key: 'budget', label: 'Budget', shown: false, allowed: () => this.canEdit() },
  ]);
  protected readonly headers = new HeaderDrag(this.columns);
  protected readonly columnCount = computed(() => this.columns.visible().length);
  protected readonly showBudget = computed(() => this.columns.isShown('estimatedBudget'));

  protected readonly counts = computed(() => {
    const counts: Record<ProjectStatus, number> = { planned: 0, in_progress: 0, completed: 0, cancelled: 0 };
    for (const project of this.projects()) {
      counts[project.status]++;
    }
    return counts;
  });

  protected readonly managerChoices = computed(() => {
    const seen = new Map<string, string>();
    for (const project of this.projects()) {
      seen.set(project.manager.id, project.manager.name);
    }
    return [...seen].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  });

  protected readonly clientChoices = computed(() => {
    const seen = new Map<string, string>();
    for (const project of this.projects()) {
      if (project.client) {
        seen.set(project.client.id, project.client.name);
      }
    }
    return [...seen].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  });

  protected readonly typeChoices = computed(() =>
    [...new Set(this.projects().map((project) => project.type))].sort((a, b) => a.localeCompare(b)),
  );

  protected readonly chips = computed(() => {
    const chips: { key: 'type' | 'manager' | 'client' | 'priority'; label: string; value: string }[] = [];
    if (this.typeFilter()) {
      chips.push({ key: 'type', label: 'Type', value: this.typeFilter() });
    }
    if (this.managerFilter()) {
      chips.push({
        key: 'manager',
        label: 'Manager',
        value: this.managerChoices().find((m) => m.id === this.managerFilter())?.name ?? '',
      });
    }
    if (this.clientFilter()) {
      chips.push({
        key: 'client',
        label: 'Client',
        value: this.clientChoices().find((c) => c.id === this.clientFilter())?.name ?? '',
      });
    }
    if (this.priorityFilter()) {
      chips.push({
        key: 'priority',
        label: 'Priority',
        value: PROJECT_PRIORITY_LABELS[this.priorityFilter() as ProjectPriority],
      });
    }
    return chips;
  });

  protected readonly columnChips = computed(() => {
    const options = this.columnOptions();
    return Object.entries(this.columnFilters())
      .filter((entry): entry is [string, string[]] => !!entry[1])
      .map(([key, values]) => {
        const labels = values.map((value) => options[key]?.find((option) => option.value === value)?.label ?? value);
        return {
          key,
          label: this.columns.choices().find((column) => column.key === key)?.label ?? key,
          value: labels.length === 0 ? this.i18n.t('Nothing selected') : labels.length <= 2 ? labels.map((l) => l || '—').join(', ') : this.i18n.t('{p0} selected', { p0: labels.length }),
        };
      });
  });

  protected readonly columnOptions = computed(() => {
    this.i18n.language();
    const options: Partial<Record<string, FilterOption[]>> = {};
    const projects = this.projects();
    for (const { key } of this.columns.choices()) {
      if (UNFILTERED_COLUMNS.includes(key)) {
        continue;
      }
      const values = [...new Set(projects.map((project) => columnValue(project, key)))];
      options[key] = values
        .map((value) => ({ value, label: this.filterLabel(key, value) }))
        .sort((a, b) => {
          if (!a.value || !b.value) {
            return a.value ? -1 : b.value ? 1 : 0;
          }
          if (DATE_COLUMNS.includes(key)) {
            return a.value.localeCompare(b.value);
          }
          if (NUMBER_COLUMNS.includes(key)) {
            return Number(a.value) - Number(b.value);
          }
          return a.label.localeCompare(b.label, undefined, { numeric: true });
        });
    }
    return options;
  });

  protected readonly filtering = computed(
    () => !!this.search().trim() || this.chips().length > 0 || this.columnChips().length > 0,
  );

  protected readonly filtered = computed(() => {
    const term = this.search().trim().toLowerCase();
    return this.projects().filter(
      (project) =>
        (!term ||
          [
            project.code,
            project.name,
            project.client?.name ?? '',
            project.initiator?.name ?? '',
            project.type,
            project.manager.name,
            ...project.assistants.map((person) => person.name),
          ].some((text) => text.toLowerCase().includes(term))) &&
        (!this.typeFilter() || project.type === this.typeFilter()) &&
        (!this.managerFilter() || project.manager.id === this.managerFilter()) &&
        (!this.clientFilter() || project.client?.id === this.clientFilter()) &&
        (!this.priorityFilter() || project.priority === this.priorityFilter()) &&
        Object.entries(this.columnFilters()).every(
          ([key, values]) => !values || values.includes(columnValue(project, key)),
        ),
    );
  });

  protected readonly groups = computed<Group[]>(() => {
    const rows = this.filtered();
    switch (this.grouping()) {
      case 'status':
        return this.statuses.map((status) =>
          this.group(
            status,
            this.statusLabels[status],
            true,
            rows.filter((project) => project.status === status),
            status,
            { status, managerId: null, type: null },
          ),
        );
      case 'manager':
        return this.split(rows, (project) => project.manager.id)
          .map(([key, list]) =>
            this.group(key, list[0].manager.name, false, list, null, this.isAdmin()
              ? { status: 'planned', managerId: key, type: null }
              : null),
          )
          .sort((a, b) => a.label.localeCompare(b.label));
      case 'type':
        return this.split(rows, (project) => project.typeId)
          .map(([key, list]) =>
            this.group(key, list[0].type, false, list, null, { status: 'planned', managerId: null, type: key }),
          )
          .sort((a, b) => a.label.localeCompare(b.label));
      case 'client':
        return this.split(rows, (project) => project.client?.id ?? 'internal')
          .map(([key, list]) =>
            this.group(key, list[0].client?.name ?? 'Internal', !list[0].client, list, null, null),
          )
          .sort((a, b) => (a.key === 'internal' ? 1 : b.key === 'internal' ? -1 : a.label.localeCompare(b.label)));
      case 'priority':
        return this.priorities
          .map((priority) =>
            this.group(priority, this.priorityLabels[priority], true, rows.filter((project) => project.priority === priority), null, null),
          )
          .filter((group) => group.rows.length > 0);
      case 'month':
        return this.split(rows, (project) => this.dateOf(project).slice(0, 7))
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, list]) => this.group(key, this.monthLabel(key), false, list, null, null));
      default:
        return [this.group('all', 'All projects', true, rows, null, { status: 'planned', managerId: null, type: null })];
    }
  });

  protected readonly cancelledThisYear = computed(
    () =>
      this.projects().filter(
        (project) => project.status === 'cancelled' && new Date(project.statusChangedAt).getFullYear() === this.year,
      ).length,
  );

  constructor() {
    const close = () => this.menuFor.set(null);
    document.addEventListener('scroll', close, true);
    inject(DestroyRef).onDestroy(() => document.removeEventListener('scroll', close, true));
    effect(() => localStorage.setItem('projects:groupBy', this.grouping()));
    effect(() => localStorage.setItem(`projects:collapsed:${this.grouping()}`, JSON.stringify(this.collapsed())));
  }

  ngOnInit(): void {
    this.load();
    const client = this.client();
    if (client) {
      if (this.isAdmin()) {
        this.form.set({ project: null, startStatus: 'planned', startManagerId: null, startType: null, startClientId: client });
      }
      this.router.navigate([], { queryParams: { client: null }, queryParamsHandling: 'merge', replaceUrl: true });
    }
  }

  protected assistantNames(project: Project): string {
    return project.assistants.map((person) => person.name).join(', ');
  }

  @HostListener('document:click')
  @HostListener('window:resize')
  protected closeMenu(): void {
    this.menuFor.set(null);
  }

  protected load(): void {
    this.loading.set(true);
    this.projectService.list().subscribe({
      next: (projects) => {
        this.projects.set(projects);
        this.loading.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.loading.set(false);
        this.error.set(this.messageOf(error, 'Could not load the projects.'));
      },
    });
  }

  protected setGrouping(grouping: Grouping): void {
    this.grouping.set(grouping);
    this.collapsed.set(this.storedCollapsed(grouping));
    this.expandedAll.set([]);
  }

  protected isCollapsed(key: string): boolean {
    return this.collapsed().includes(key);
  }

  protected toggleGroup(key: string): void {
    this.collapsed.update((list) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]));
  }


  protected openRow(event: MouseEvent, project: Project): void {
    if ((event.target as HTMLElement).closest('button, a, input, select, .pj-menu') || getSelection()?.toString()) {
      return;
    }
    const url = this.router.serializeUrl(this.router.createUrlTree(['/projects/projects', project.id]));
    if (event.ctrlKey || event.metaKey) {
      window.open(url, '_blank');
      return;
    }
    void this.router.navigateByUrl(url);
  }
  protected showAll(key: string): void {
    this.expandedAll.update((list) => [...list, key]);
  }

  protected clearChip(key: 'type' | 'manager' | 'client' | 'priority'): void {
    ({ type: this.typeFilter, manager: this.managerFilter, client: this.clientFilter, priority: this.priorityFilter })[key].set('');
  }

  protected filterable(key: string): boolean {
    return !UNFILTERED_COLUMNS.includes(key);
  }

  protected optionsFor(key: string): FilterOption[] {
    return this.columnOptions()[key] ?? [];
  }

  protected selectedFor(key: string): string[] | null {
    return this.columnFilters()[key] ?? null;
  }

  protected setColumnFilter(key: string, values: string[] | null): void {
    this.columnFilters.update((filters) => {
      const { [key]: _, ...rest } = filters;
      return values === null ? rest : { ...rest, [key]: values };
    });
  }

  private filterLabel(key: string, value: string): string {
    if (!value) {
      return '';
    }
    if (DATE_COLUMNS.includes(key)) {
      const [year, month, day] = value.split('-');
      return `${day}.${month}.${year}`;
    }
    if (key === 'estimatedBudget') {
      return '₾' + Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    return TRANSLATED_COLUMNS.includes(key) ? this.i18n.t(value) : value;
  }

  protected clearFilters(): void {
    this.columnFilters.set({});
    this.search.set('');
    this.typeFilter.set('');
    this.managerFilter.set('');
    this.clientFilter.set('');
    this.priorityFilter.set('');
  }


  protected toggleMenu(event: MouseEvent, project: Project): void {
    event.stopPropagation();
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const top = box.bottom + 230 > window.innerHeight ? Math.max(8, box.top - 222) : box.bottom + 4;
    this.menuAt.set({ top, left: box.left });
    this.menuFor.set(this.menuFor() === project.id ? null : project.id);
  }

  protected changeStatus(project: Project, status: ProjectStatus): void {
    this.menuFor.set(null);
    if (project.status === status) {
      return;
    }
    if (status === 'cancelled') {
      this.cancelling.set(project);
      return;
    }
    this.applyStatus(project, status);
  }

  protected confirmCancel(reason: string): void {
    const project = this.cancelling();
    this.cancelling.set(null);
    if (project) {
      this.applyStatus(project, 'cancelled', reason);
    }
  }

  private applyStatus(project: Project, status: ProjectStatus, cancelReason?: string): void {
    this.replace({ ...project, status });
    this.projectService.update(project.id, { status, version: project.version, ...(cancelReason ? { cancelReason } : {}) }).subscribe({
      next: (saved) => this.replace(saved),
      error: (error: HttpErrorResponse) => {
        this.replace(project);
        if (error.status === 404 || (error.status === 409 && error.error?.code === 'PROJECT_CHANGED')) {
          this.toast('warning', 'The project was changed by another user. Refresh the page and try again');
        } else {
          this.toast('error', "The change couldn't be saved. Try again");
        }
      },
    });
  }

  protected dismiss(id: number): void {
    this.toasts.update((list) => list.filter((toast) => toast.id !== id));
  }

  protected onDragStart(event: DragEvent, project: Project): void {
    if (this.grouping() !== 'status' || !project.canEdit) {
      event.preventDefault();
      return;
    }
    this.menuFor.set(null);
    this.dragging.set(project);
    event.dataTransfer?.setData('text/plain', project.id);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
    }
  }

  protected onDragEnd(): void {
    this.dragging.set(null);
    this.dropTarget.set(null);
  }

  protected onDragOver(event: DragEvent, status: ProjectStatus | null): void {
    const project = this.dragging();
    if (!project || !status || project.status === status) {
      return;
    }
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    this.dropTarget.set(status);
  }

  protected onDragLeave(event: DragEvent, status: ProjectStatus | null): void {
    const target = event.currentTarget as HTMLElement;
    if (status && !target.contains(event.relatedTarget as Node | null) && this.dropTarget() === status) {
      this.dropTarget.set(null);
    }
  }

  protected onDrop(event: DragEvent, status: ProjectStatus | null): void {
    if (!status) {
      return;
    }
    event.preventDefault();
    const project = this.dragging();
    this.onDragEnd();
    if (project) {
      this.changeStatus(project, status);
    }
  }

  protected openAdd(preset: Group['preset'] = null): void {
    this.form.set({
      project: null,
      startStatus: preset?.status ?? 'planned',
      startManagerId: preset?.managerId ?? null,
      startType: preset?.type ?? null,
      startClientId: null,
    });
  }

  protected onSaved(project: Project): void {
    const exists = this.projects().some((p) => p.id === project.id);
    this.projects.update((list) => (exists ? list.map((p) => (p.id === project.id ? project : p)) : [...list, project]));
    this.form.set(null);
  }

  protected onRemoved(id: string): void {
    this.projects.update((list) => list.filter((project) => project.id !== id));
    this.form.set(null);
  }

  private group(
    key: string,
    label: string,
    translated: boolean,
    list: Project[],
    status: ProjectStatus | null,
    preset: Group['preset'],
  ): Group {
    const newestFirst = status === 'completed' || status === 'cancelled';
    const rows = [...list].sort((a, b) => (newestFirst ? -1 : 1) * this.dateOf(a).localeCompare(this.dateOf(b)));
    const dates = rows
      .map((project) => project.eventDate)
      .filter((date): date is string => !!date)
      .sort();
    const shown = this.expandedAll().includes(key) ? rows : rows.slice(0, PAGE_SIZE);
    return {
      key,
      label,
      translated,
      status,
      rows,
      shown,
      hidden: rows.length - shown.length,
      first: dates[0] ?? null,
      last: dates[dates.length - 1] ?? null,
      budget: rows.reduce((sum, project) => sum + (project.estimatedBudget ?? 0), 0),
      preset,
    };
  }

  private split(rows: Project[], keyOf: (project: Project) => string): [string, Project[]][] {
    const groups = new Map<string, Project[]>();
    for (const project of rows) {
      const key = keyOf(project);
      groups.set(key, [...(groups.get(key) ?? []), project]);
    }
    return [...groups];
  }


  protected monthLabel(key: string): string {
    const [year, month] = key.split('-');
    return `${this.i18n.t(MONTHS[Number(month) - 1])} ${year}`;
  }

  private dateOf(project: Project): string {
    return project.eventDate ?? project.startDate;
  }

  private storedGrouping(): Grouping {
    const stored = localStorage.getItem('projects:groupBy');
    return GROUPINGS.some((grouping) => grouping.value === stored) ? (stored as Grouping) : 'status';
  }

  private storedCollapsed(grouping: Grouping): string[] {
    try {
      const stored = JSON.parse(localStorage.getItem(`projects:collapsed:${grouping}`) ?? 'null');
      if (Array.isArray(stored)) {
        return stored.filter((key): key is string => typeof key === 'string');
      }
    } catch {
      return [];
    }
    return grouping === 'status' ? ['completed', 'cancelled'] : [];
  }

  private toast(kind: Toast['kind'], text: string): void {
    const id = ++this.toastId;
    this.toasts.update((list) => [...list, { id, kind, text }]);
    setTimeout(() => this.dismiss(id), TOAST_MS);
  }

  private replace(project: Project): void {
    this.projects.update((list) => list.map((p) => (p.id === project.id ? project : p)));
  }

  private messageOf(error: HttpErrorResponse, fallback: string): string {
    const message = error.error?.message;
    return Array.isArray(message) ? message.join(', ') : typeof message === 'string' ? message : fallback;
  }
}
