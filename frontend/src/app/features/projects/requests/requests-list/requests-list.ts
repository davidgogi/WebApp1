import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, HostListener, OnInit, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Check, ChevronDown, ChevronRight, LucideAngularModule, Plus, Search, X } from 'lucide-angular';
import { isAtLeast } from '../../../../core/auth/access';
import { AuthService } from '../../../../core/auth/auth.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { Modal } from '../../../../shared/modal/modal';
import { ColumnSet } from '../../columns-menu/column-set';
import { ColumnsMenu } from '../../columns-menu/columns-menu';
import { HeaderDrag } from '../../columns-menu/header-drag';
import { Project, ProjectRequestSeed } from '../../projects/project.model';
import { ClarifyDialog } from '../clarify-dialog/clarify-dialog';
import { Decision, DecisionDialog } from '../decision-dialog/decision-dialog';
import { RequestDetail } from '../request-detail/request-detail';
import { ProjectForm } from '../../projects/project-form/project-form';
import {
  OPEN_REQUEST_STATUSES,
  ProjectRequest,
  REQUEST_STATUSES,
  REQUEST_STATUS_LABELS,
  RequestPayload,
  RequestStatus,
  canMove,
  requestSeed,
} from '../request.model';
import { RequestService } from '../request.service';
import { RequestForm } from '../request-form/request-form';

const PAGE_SIZE = 20;
const TOAST_MS = 6000;

type Grouping = 'status' | 'responsible' | 'type' | 'client' | 'month' | 'none';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

interface Group {
  key: string;
  label: string;
  status: RequestStatus | null;
  rows: ProjectRequest[];
  shown: ProjectRequest[];
  hidden: number;
  first: string | null;
  last: string | null;
  lastChange: string | null;
}

interface FormState {
  request: ProjectRequest | null;
  startStatus: RequestStatus;
}

interface Toast {
  id: number;
  kind: 'error' | 'warning';
  text: string;
}

@Component({
  selector: 'app-requests-list',
  imports: [
    ClarifyDialog,
    ColumnsMenu,
    DatePipe,
    DecisionDialog,
    DecimalPipe,
    FormsModule,
    LucideAngularModule,
    Modal,
    ProjectForm,
    RequestDetail,
    RequestForm,
    RouterLink,
    TranslatePipe,
  ],
  templateUrl: './requests-list.html',
  styleUrls: ['../../projects/projects-list/projects-list.css', './requests-list.css'],
})
export class RequestsList implements OnInit {
  readonly open = input<string | undefined>(undefined);

  private readonly router = inject(Router);
  private readonly requestService = inject(RequestService);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(I18nService);

  protected readonly SearchIcon = Search;
  protected readonly PlusIcon = Plus;
  protected readonly XIcon = X;
  protected readonly CheckIcon = Check;
  protected readonly ChevronDownIcon = ChevronDown;
  protected readonly ChevronRightIcon = ChevronRight;

  protected readonly statuses = REQUEST_STATUSES;
  protected readonly OPEN = OPEN_REQUEST_STATUSES;
  protected readonly statusLabels = REQUEST_STATUS_LABELS;
  protected readonly groupings: { value: Grouping; label: string }[] = [
    { value: 'status', label: 'Status' },
    { value: 'responsible', label: 'Responsible' },
    { value: 'type', label: 'Type' },
    { value: 'client', label: 'Client' },
    { value: 'month', label: 'Month' },
    { value: 'none', label: 'No grouping' },
  ];
  protected readonly isAdmin = computed(() => isAtLeast(this.auth.user(), 'module_admin'));
  protected readonly canEdit = computed(() => isAtLeast(this.auth.user(), 'manager'));
  protected readonly today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tbilisi' });

  protected readonly requests = signal<ProjectRequest[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly toasts = signal<Toast[]>([]);
  private toastId = 0;

  protected readonly search = signal('');
  protected readonly typeFilter = signal('');
  protected readonly responsibleFilter = signal('');
  protected readonly clientFilter = signal('');
  protected readonly filtersOpen = signal(false);

  protected readonly grouping = signal<Grouping>(this.storedGrouping());
  protected readonly collapsed = signal<string[]>(this.storedCollapsed(this.grouping()));
  protected readonly expandedAll = signal<string[]>([]);
  protected readonly menuFor = signal<string | null>(null);
  protected readonly menuAt = signal({ top: 0, left: 0 });
  protected readonly form = signal<FormState | null>(null);
  protected readonly approving = signal<{ request: ProjectRequest; seed: ProjectRequestSeed } | null>(null);
  protected readonly clarifyFor = signal<ProjectRequest | null>(null);
  protected readonly decideFor = signal<{ request: ProjectRequest; status: 'rejected' | 'lost' } | null>(null);
  protected readonly selectedId = signal<string | null>(null);
  protected readonly draggingRow = signal<ProjectRequest | null>(null);
  protected readonly dropTarget = signal<RequestStatus | null>(null);

  protected readonly columns = new ColumnSet('requests:columns', [
    { key: 'code', label: 'Code', shown: true },
    { key: 'request', label: 'Request', shown: true, locked: true },
    { key: 'client', label: 'Client', shown: true },
    { key: 'type', label: 'Type', shown: true },
    { key: 'deadline', label: 'Deadline', shown: true },
    { key: 'eventDate', label: 'Event date', shown: true },
    { key: 'status', label: 'Status', shown: true },
    { key: 'responsible', label: 'Responsible', shown: true },
    { key: 'registrar', label: 'Registrar', shown: true },
    { key: 'createdAt', label: 'Registration date', shown: true },
    { key: 'project', label: 'Project', shown: false },
    { key: 'guests', label: 'Guests', shown: false },
    { key: 'location', label: 'Location', shown: false },
    { key: 'estimatedBudget', label: 'Estimated budget', shown: false, allowed: () => this.canEdit() },
  ]);
  protected readonly headers = new HeaderDrag(this.columns);
  protected readonly columnCount = computed(() => this.columns.visible().length);

  protected readonly counts = computed(() => {
    const counts = Object.fromEntries(this.statuses.map((status) => [status, 0])) as Record<RequestStatus, number>;
    for (const request of this.requests()) {
      counts[request.status]++;
    }
    return counts;
  });

  protected readonly typeChoices = computed(() =>
    [...new Set(this.requests().map((request) => request.type).filter((type): type is string => !!type))].sort((a, b) =>
      this.i18n.t(a).localeCompare(this.i18n.t(b)),
    ),
  );

  protected readonly responsibleChoices = computed(() =>
    [...new Map(this.requests().map((request) => [request.responsible.id, request.responsible])).values()].sort(
      (a, b) => a.name.localeCompare(b.name),
    ),
  );

  protected readonly clientChoices = computed(() =>
    [
      ...new Map(
        this.requests()
          .filter((request) => request.client)
          .map((request) => [request.client!.id, request.client!]),
      ).values(),
    ].sort((a, b) => a.name.localeCompare(b.name)),
  );

  protected readonly chips = computed(() => {
    const chips: { key: 'type' | 'responsible' | 'client'; label: string; value: string }[] = [];
    if (this.typeFilter()) chips.push({ key: 'type', label: 'Type', value: this.typeFilter() });
    const responsible = this.responsibleChoices().find((person) => person.id === this.responsibleFilter());
    if (responsible) chips.push({ key: 'responsible', label: 'Responsible', value: responsible.name });
    const client = this.clientChoices().find((entry) => entry.id === this.clientFilter());
    if (client) chips.push({ key: 'client', label: 'Client', value: client.name });
    return chips;
  });

  protected readonly filtering = computed(() => !!this.search().trim() || this.chips().length > 0);

  protected readonly filtered = computed(() => {
    const term = this.search().trim().toLowerCase();
    return this.requests().filter(
      (request) =>
        (!term ||
          [
            request.code,
            request.name,
            request.client?.name ?? '',
            request.initiator?.name ?? '',
            request.type ?? '',
            this.i18n.t(request.type ?? ''),
            request.responsible.name,
            request.registrarName,
          ].some((text) => text.toLowerCase().includes(term))) &&
        (!this.typeFilter() || request.type === this.typeFilter()) &&
        (!this.responsibleFilter() || request.responsible.id === this.responsibleFilter()) &&
        (!this.clientFilter() || request.client?.id === this.clientFilter()),
    );
  });

  protected readonly ordered = computed(() => this.groups().flatMap((group) => group.rows));
  protected readonly selected = computed(() => this.requests().find((request) => request.id === this.selectedId()) ?? null);
  protected readonly selectedIndex = computed(() => this.ordered().findIndex((request) => request.id === this.selectedId()));

  protected readonly groups = computed<Group[]>(() => {
    const rows = this.filtered();
    switch (this.grouping()) {
      case 'none':
        return [this.group('all', 'All requests', null, rows)];
      case 'responsible':
        return this.split(rows, (request) => request.responsible.id, (request) => request.responsible.name);
      case 'type':
        return this.split(rows, (request) => request.type ?? '', (request) => request.type ?? 'No type');
      case 'client':
        return this.split(
          rows,
          (request) => request.client?.id ?? (request.isInternal ? 'internal' : ''),
          (request) => request.client?.name ?? (request.isInternal ? 'Internal' : 'No client'),
        );
      case 'month':
        return this.split(rows, (request) => (request.eventDate ?? request.createdAt).slice(0, 7), (request) => this.monthLabel(request.eventDate ?? request.createdAt), true);
    }
    return this.statuses.map((status) =>
      this.group(status, this.statusLabels[status], status, rows.filter((request) => request.status === status)),
    );
  });

  constructor() {
    const close = () => this.menuFor.set(null);
    document.addEventListener('scroll', close, true);
    inject(DestroyRef).onDestroy(() => document.removeEventListener('scroll', close, true));
    effect(() => localStorage.setItem('requests:groupBy', this.grouping()));
    effect(() => localStorage.setItem(`requests:collapsed:${this.grouping()}`, JSON.stringify(this.collapsed())));
  }

  ngOnInit(): void {
    this.load();
  }

  @HostListener('document:click')
  @HostListener('window:resize')
  protected closeMenu(): void {
    this.menuFor.set(null);
  }

  protected load(): void {
    this.loading.set(true);
    this.requestService.list().subscribe({
      next: (requests) => {
        this.requests.set(requests);
        this.loading.set(false);
        const open = this.open();
        if (open) {
          if (requests.some((entry) => entry.id === open)) {
            this.selectedId.set(open);
          }
          this.router.navigate([], { queryParams: { open: null }, queryParamsHandling: 'merge', replaceUrl: true });
        }
      },
      error: (error: HttpErrorResponse) => {
        this.loading.set(false);
        this.error.set(this.messageOf(error, 'Could not load the requests.'));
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
    this.collapsed.update((list) => (list.includes(key) ? list.filter((entry) => entry !== key) : [...list, key]));
  }

  protected showAll(key: string): void {
    this.expandedAll.update((list) => [...list, key]);
  }

  protected clearChip(key: 'type' | 'responsible' | 'client'): void {
    ({ type: this.typeFilter, responsible: this.responsibleFilter, client: this.clientFilter })[key].set('');
  }

  protected clearFilters(): void {
    this.search.set('');
    this.typeFilter.set('');
    this.responsibleFilter.set('');
    this.clientFilter.set('');
  }

  protected overdue(request: ProjectRequest): boolean {
    return !!request.deadline && request.deadline < this.today && OPEN_REQUEST_STATUSES.includes(request.status);
  }

  protected select(id: string | null): void {
    this.selectedId.set(id);
  }

  protected openRow(event: MouseEvent, request: ProjectRequest): void {
    if ((event.target as HTMLElement).closest('button, a, input, select, .pj-menu')) {
      return;
    }
    this.selectedId.set(request.id);
  }

  protected openLink(event: MouseEvent, request: ProjectRequest): void {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    this.selectedId.set(request.id);
  }

  protected step(delta: number): void {
    const next = this.ordered()[this.selectedIndex() + delta];
    if (next) {
      this.selectedId.set(next.id);
      setTimeout(() => document.getElementById(`rq-row-${next.id}`)?.scrollIntoView({ block: 'nearest' }));
    }
  }

  protected rowDraggable(request: ProjectRequest): boolean {
    return this.grouping() === 'status' && this.canEdit() && !request.project && OPEN_REQUEST_STATUSES.includes(request.status);
  }

  protected onRowDragStart(event: DragEvent, request: ProjectRequest): void {
    if (!this.rowDraggable(request)) {
      event.preventDefault();
      return;
    }
    this.menuFor.set(null);
    this.draggingRow.set(request);
    event.dataTransfer?.setData('text/plain', request.id);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
    }
  }

  protected onRowDragEnd(): void {
    this.draggingRow.set(null);
    this.dropTarget.set(null);
  }

  protected onGroupDragOver(event: DragEvent, status: RequestStatus | null): void {
    const request = this.draggingRow();
    if (!request || !status || request.status === status || !canMove(request.status, status, this.isAdmin())) {
      return;
    }
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    this.dropTarget.set(status);
  }

  protected onGroupDragLeave(event: DragEvent, status: RequestStatus | null): void {
    const target = event.currentTarget as HTMLElement;
    if (status && !target.contains(event.relatedTarget as Node | null) && this.dropTarget() === status) {
      this.dropTarget.set(null);
    }
  }

  protected onGroupDrop(event: DragEvent, status: RequestStatus | null): void {
    const request = this.draggingRow();
    this.onRowDragEnd();
    if (!status || !request || !canMove(request.status, status, this.isAdmin())) {
      return;
    }
    event.preventDefault();
    this.changeStatus(request, status);
  }

  protected allowed(request: ProjectRequest, status: RequestStatus): boolean {
    return status === request.status || canMove(request.status, status, this.isAdmin());
  }

  protected onRemovedFromPanel(id: string): void {
    this.selectedId.set(null);
    this.requests.update((list) => list.filter((request) => request.id !== id));
  }

  protected onClarify(note: string): void {
    const request = this.clarifyFor();
    this.clarifyFor.set(null);
    if (request) {
      this.patchStatus(request, 'clarifying', { clarifyNote: note });
    }
  }

  protected onDecision(decision: Decision): void {
    const target = this.decideFor();
    this.decideFor.set(null);
    if (target) {
      this.patchStatus(target.request, target.status, { reasonId: decision.reasonId, decisionComment: decision.comment });
    }
  }

  protected openAdd(status: RequestStatus = 'draft'): void {
    this.form.set({ request: null, startStatus: status });
  }

  protected openEdit(request: ProjectRequest): void {
    this.form.set({ request, startStatus: request.status });
  }

  protected onSaved(saved: ProjectRequest): void {
    const exists = this.requests().some((request) => request.id === saved.id);
    this.requests.update((list) => (exists ? list.map((request) => (request.id === saved.id ? saved : request)) : [saved, ...list]));
    this.form.set(null);
  }

  protected onRemoved(id: string): void {
    this.requests.update((list) => list.filter((request) => request.id !== id));
    this.form.set(null);
  }

  protected toggleMenu(event: MouseEvent, request: ProjectRequest): void {
    event.stopPropagation();
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const top = box.bottom + 280 > window.innerHeight ? Math.max(8, box.top - 272) : box.bottom + 4;
    this.menuAt.set({ top, left: box.left });
    this.menuFor.set(this.menuFor() === request.id ? null : request.id);
  }

  protected changeStatus(request: ProjectRequest, status: RequestStatus): void {
    this.menuFor.set(null);
    if (request.status === status) {
      return;
    }
    if (status === 'approved') {
      this.approving.set({ request, seed: requestSeed(request) });
      return;
    }
    if (status === 'clarifying') {
      this.clarifyFor.set(request);
      return;
    }
    if (status === 'rejected' || status === 'lost') {
      this.decideFor.set({ request, status });
      return;
    }
    this.patchStatus(request, status);
  }

  private patchStatus(request: ProjectRequest, status: RequestStatus, extra: Partial<RequestPayload> = {}): void {
    this.replace({ ...request, status });
    this.requestService
      .update(request.id, { status, version: request.version, ...extra })
      .subscribe({
      next: (saved) => this.replace(saved),
      error: (error: HttpErrorResponse) => {
        this.replace(request);
        if (error.status === 404 || (error.status === 409 && error.error?.code === 'REQUEST_CHANGED')) {
          this.toast('warning', 'The request was changed by another user. Refresh the page and try again');
        } else if (error.status === 400 && typeof error.error?.message !== 'undefined') {
          this.toast('error', this.messageOf(error, "The change couldn't be saved. Try again"));
        } else {
          this.toast('error', "The change couldn't be saved. Try again");
        }
      },
    });
  }

  protected onProjectCreated(project: Project): void {
    void project;
    const request = this.approving()?.request;
    this.approving.set(null);
    if (request) {
      this.requestService.get(request.id).subscribe({ next: (saved) => this.replace(saved) });
      this.selectedId.set(request.id);
    }
  }

  protected dismiss(id: number): void {
    this.toasts.update((list) => list.filter((toast) => toast.id !== id));
  }

  private group(key: string, label: string, status: RequestStatus | null, list: ProjectRequest[]): Group {
    const rows = [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const dates = rows
      .map((request) => request.eventDate)
      .filter((date): date is string => !!date)
      .sort();
    const changes = rows.map((request) => request.statusChangedAt).sort();
    const shown = this.expandedAll().includes(key) ? rows : rows.slice(0, PAGE_SIZE);
    return {
      key,
      label,
      status,
      rows,
      shown,
      hidden: rows.length - shown.length,
      first: dates[0] ?? null,
      last: dates[dates.length - 1] ?? null,
      lastChange: changes[changes.length - 1] ?? null,
    };
  }

  private split(
    rows: ProjectRequest[],
    keyOf: (request: ProjectRequest) => string,
    labelOf: (request: ProjectRequest) => string,
    byKey = false,
  ): Group[] {
    const map = new Map<string, ProjectRequest[]>();
    for (const request of rows) {
      const key = keyOf(request);
      map.set(key, [...(map.get(key) ?? []), request]);
    }
    return [...map]
      .map(([key, list]) => this.group(key || 'none-set', labelOf(list[0]), null, list))
      .sort((a, b) => {
        const lastA = a.key === 'none-set' || a.key === 'internal';
        const lastB = b.key === 'none-set' || b.key === 'internal';
        if (lastA !== lastB) {
          return lastA ? 1 : -1;
        }
        return byKey ? a.key.localeCompare(b.key) : this.i18n.t(a.label).localeCompare(this.i18n.t(b.label));
      });
  }

  private monthLabel(date: string): string {
    const [year, month] = date.slice(0, 7).split('-');
    return `${this.i18n.t(MONTHS[Number(month) - 1])} ${year}`;
  }

  private storedGrouping(): Grouping {
    const stored = localStorage.getItem('requests:groupBy');
    return this.groupings.some((grouping) => grouping.value === stored) ? (stored as Grouping) : 'status';
  }

  private storedCollapsed(grouping: Grouping): string[] {
    try {
      const stored = JSON.parse(localStorage.getItem(`requests:collapsed:${grouping}`) ?? 'null');
      if (Array.isArray(stored)) {
        return stored;
      }
    } catch {
      return [];
    }
    return grouping === 'status' ? ['approved', 'rejected', 'lost'] : [];
  }

  private toast(kind: Toast['kind'], text: string): void {
    const id = ++this.toastId;
    this.toasts.update((list) => [...list, { id, kind, text }]);
    setTimeout(() => this.dismiss(id), TOAST_MS);
  }

  private replace(request: ProjectRequest): void {
    this.requests.update((list) => list.map((entry) => (entry.id === request.id ? request : entry)));
  }

  private messageOf(error: HttpErrorResponse, fallback: string): string {
    const message = error.error?.message;
    return Array.isArray(message) ? message.join(', ') : typeof message === 'string' ? message : fallback;
  }
}
