import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, HostListener, computed, inject, input, output, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Ellipsis,
  History,
  House,
  LucideAngularModule,
  Maximize2,
  PenLine,
  User,
  X,
} from 'lucide-angular';
import { canAccessModule, isAtLeast } from '../../../../core/auth/access';
import { AuthService } from '../../../../core/auth/auth.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { Modal } from '../../../../shared/modal/modal';
import { HistoryDrawer } from '../../history-drawer/history-drawer';
import { Project } from '../../projects/project.model';
import { ProjectForm } from '../../projects/project-form/project-form';
import { ClarifyDialog } from '../clarify-dialog/clarify-dialog';
import { Decision, DecisionDialog } from '../decision-dialog/decision-dialog';
import { DeleteDialog } from '../delete-dialog/delete-dialog';
import {
  OPEN_REQUEST_STATUSES,
  ProjectRequest,
  REQUEST_STATUS_LABELS,
  RequestHistoryEntry,
  RequestPayload,
  RequestStatus,
  canMove,
  requestSeed,
} from '../request.model';
import { RequestService } from '../request.service';
import { RequestForm } from '../request-form/request-form';

const DAY_MS = 86_400_000;

const FIELD_LABELS: Record<string, string> = {
  code: 'Code',
  name: 'Request name',
  type: 'Project type',
  isInternal: 'Internal project',
  client: 'Client',
  initiator: 'Initiator',
  responsible: 'Responsible person',
  status: 'Status',
  clarifyNote: 'To clarify',
  deadline: 'Deadline',
  eventDate: 'Event date',
  guests: 'Number of guests',
  estimatedBudget: 'Estimated budget',
  location: 'Location',
  description: 'Description',
  project: 'Project',
  decisionReason: 'Reason',
  decisionComment: 'Comment',
};

interface Step {
  label: string;
  state: 'done' | 'current' | 'todo';
  tone: 'accent' | 'warning' | 'success' | 'danger';
}

@Component({
  selector: 'app-request-detail',
  imports: [
    ClarifyDialog,
    DatePipe,
    DecisionDialog,
    DeleteDialog,
    DecimalPipe,
    HistoryDrawer,
    LucideAngularModule,
    Modal,
    ProjectForm,
    RequestForm,
    RouterLink,
    TranslatePipe,
  ],
  templateUrl: './request-detail.html',
  styleUrls: [
    '../../projects/projects-list/projects-list.css',
    '../../projects/project-view/project-view.css',
    '../requests-list/requests-list.css',
    './request-detail.css',
  ],
})
export class RequestDetail {
  readonly request = input.required<ProjectRequest>();
  readonly layout = input<'panel' | 'page'>('panel');
  readonly position = input(0);
  readonly total = input(0);
  readonly changed = output<ProjectRequest>();
  readonly removed = output<string>();
  readonly closed = output<void>();
  readonly previous = output<void>();
  readonly next = output<void>();

  private readonly router = inject(Router);
  private readonly requestService = inject(RequestService);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(I18nService);

  protected readonly CheckIcon = Check;
  protected readonly UpIcon = ChevronUp;
  protected readonly DownIcon = ChevronDown;
  protected readonly MoreIcon = Ellipsis;
  protected readonly HistoryIcon = History;
  protected readonly ExpandIcon = Maximize2;
  protected readonly EditIcon = PenLine;
  protected readonly XIcon = X;
  protected readonly CompanyIcon = Building2;
  protected readonly PersonIcon = User;
  protected readonly InternalIcon = House;

  protected readonly statusLabels = REQUEST_STATUS_LABELS;
  protected readonly fieldLabels = FIELD_LABELS;
  protected readonly translatedFields = ['type', 'isInternal', 'status', 'decisionReason'];
  protected readonly dateFields = ['deadline', 'eventDate'];

  protected readonly isAdmin = computed(() => isAtLeast(this.auth.user(), 'module_admin'));
  protected readonly canOpenClient = computed(() => canAccessModule(this.auth.user(), 'parameters'));
  protected readonly canEdit = computed(() => isAtLeast(this.auth.user(), 'manager'));
  protected readonly seesBudget = computed(() => this.canEdit());
  protected readonly isOpen = computed(() => OPEN_REQUEST_STATUSES.includes(this.request().status));
  protected readonly editable = computed(() => this.canEdit() && this.isOpen() && !this.request().project);

  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly moreOpen = signal(false);
  protected readonly editing = signal(false);
  protected readonly clarifying = signal(false);
  protected readonly approving = signal(false);
  protected readonly deciding = signal<'rejected' | 'lost' | null>(null);
  protected readonly deleting = signal(false);
  protected readonly historyOpen = signal(false);
  protected readonly history = signal<RequestHistoryEntry[] | null>(null);
  protected readonly historyError = signal('');

  protected readonly may = computed(() => {
    const request = this.request();
    const allowed = (to: RequestStatus) => this.editable() && canMove(request.status, to, this.isAdmin());
    return {
      submit: allowed('under_review'),
      approve: allowed('approved'),
      clarify: allowed('clarifying'),
      reject: allowed('rejected'),
      lose: allowed('lost'),
      remove: this.editable() && request.status === 'draft',
    };
  });

  protected readonly hasMore = computed(() => this.may().reject || this.may().lose || this.may().remove);

  protected readonly steps = computed<Step[]>(() => {
    const status = this.request().status;
    const middle: Step =
      status === 'clarifying'
        ? { label: 'To clarify', state: 'current', tone: 'warning' }
        : { label: 'Under review', state: status === 'draft' ? 'todo' : status === 'under_review' ? 'current' : 'done', tone: 'accent' };
    if (status === 'rejected' || status === 'lost') {
      middle.state = this.request().submittedAt ? 'done' : 'todo';
    }
    const end: Step =
      status === 'rejected' || status === 'lost'
        ? { label: REQUEST_STATUS_LABELS[status], state: 'current', tone: 'danger' }
        : { label: 'Approved', state: status === 'approved' ? 'current' : 'todo', tone: 'success' };
    return [{ label: 'Draft', state: status === 'draft' ? 'current' : 'done', tone: 'accent' }, middle, end];
  });

  protected readonly daysLeft = computed(() => {
    const deadline = this.request().deadline;
    if (!deadline) {
      return null;
    }
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tbilisi' });
    return Math.round((Date.parse(deadline) - Date.parse(today)) / DAY_MS);
  });

  @HostListener('document:click')
  protected closeMore(): void {
    this.moreOpen.set(false);
  }

  @HostListener('document:keydown', ['$event'])
  protected keydown(event: KeyboardEvent): void {
    if (this.layout() !== 'panel' || this.blocked() || this.typing(event)) {
      return;
    }
    if (event.key === 'Escape') {
      this.closed.emit();
    } else if (event.key === 'ArrowUp' && this.position() > 1) {
      event.preventDefault();
      this.previous.emit();
    } else if (event.key === 'ArrowDown' && this.position() < this.total()) {
      event.preventDefault();
      this.next.emit();
    }
  }

  protected toggleMore(event: MouseEvent): void {
    event.stopPropagation();
    this.moreOpen.update((open) => !open);
  }

  protected expand(): void {
    void this.router.navigate(['/projects/requests', this.request().id]);
  }

  protected submit(): void {
    this.move('under_review');
  }

  protected decide(kind: 'rejected' | 'lost' | 'delete'): void {
    this.moreOpen.set(false);
    if (kind === 'delete') {
      this.deleting.set(true);
    } else {
      this.deciding.set(kind);
    }
  }

  protected onDecision(decision: Decision): void {
    const status = this.deciding();
    if (status) {
      this.move(status, { reasonId: decision.reasonId, decisionComment: decision.comment });
    }
  }

  protected clarify(note: string): void {
    this.move('clarifying', { clarifyNote: note });
  }

  protected remove(): void {
    const request = this.request();
    this.busy.set(true);
    this.requestService.remove(request.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.deleting.set(false);
        this.removed.emit(request.id);
      },
      error: (error: HttpErrorResponse) => {
        this.busy.set(false);
        this.deleting.set(false);
        this.error.set(this.messageOf(error, "The request couldn't be deleted. Try again"));
      },
    });
  }

  protected onSaved(saved: ProjectRequest): void {
    this.editing.set(false);
    this.updated(saved);
  }

  protected onRemoved(id: string): void {
    this.editing.set(false);
    this.removed.emit(id);
  }

  protected onProjectCreated(project: Project): void {
    void project;
    this.approving.set(false);
    this.requestService.get(this.request().id).subscribe({
      next: (request) => this.updated(request),
      error: (error: HttpErrorResponse) => this.error.set(this.messageOf(error, 'Could not load the request.')),
    });
  }

  protected seed() {
    return requestSeed(this.request());
  }

  protected openHistory(): void {
    this.historyOpen.set(true);
    this.loadHistory();
  }

  private move(status: RequestStatus, extra: Partial<RequestPayload> = {}): void {
    const request = this.request();
    this.busy.set(true);
    this.error.set('');
    this.requestService
      .update(request.id, { status, version: request.version, ...extra })
      .subscribe({
        next: (saved) => {
          this.busy.set(false);
          this.clarifying.set(false);
          this.deciding.set(null);
          this.updated(saved);
        },
        error: (error: HttpErrorResponse) => {
          this.busy.set(false);
          this.clarifying.set(false);
          this.deciding.set(null);
          this.error.set(
            error.status === 404 || (error.status === 409 && error.error?.code === 'REQUEST_CHANGED')
              ? 'The request was changed by another user. Refresh the page and try again'
              : this.messageOf(error, "The change couldn't be saved. Try again"),
          );
        },
      });
  }

  private updated(request: ProjectRequest): void {
    this.changed.emit(request);
    if (this.historyOpen()) {
      this.loadHistory();
    }
  }

  private loadHistory(): void {
    this.history.set(null);
    this.historyError.set('');
    this.requestService.history(this.request().id).subscribe({
      next: (entries) => this.history.set(entries),
      error: (error: HttpErrorResponse) => this.historyError.set(this.messageOf(error, 'Could not load the history.')),
    });
  }

  private blocked(): boolean {
    return this.editing() || this.clarifying() || this.approving() || this.historyOpen() || !!this.deciding() || this.deleting();
  }

  private typing(event: KeyboardEvent): boolean {
    const target = event.target as HTMLElement | null;
    return !!target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable);
  }

  private messageOf(error: HttpErrorResponse, fallback: string): string {
    const message = error.error?.message;
    return Array.isArray(message) ? message.join(', ') : typeof message === 'string' ? message : fallback;
  }
}
