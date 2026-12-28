import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, HostListener, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Check, Flag, History, LucideAngularModule, Pencil, Plus, X } from 'lucide-angular';
import { canAccessModule, isAtLeast } from '../../../../core/auth/access';
import { AuthService } from '../../../../core/auth/auth.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { Modal } from '../../../../shared/modal/modal';
import {
  PROJECT_PRIORITY_LABELS,
  PROJECT_STATUSES,
  PROJECT_STATUS_LABELS,
  Project,
  ProjectChange,
  ProjectHistoryEntry,
  ProjectOptions,
  ProjectStatus,
} from '../project.model';
import { ProjectService } from '../project.service';
import { TasksTab } from '../tasks/tasks-tab/tasks-tab';
import { ProjectForm } from '../project-form/project-form';
import { CancelDialog } from '../cancel-dialog/cancel-dialog';

type Tab = 'overview' | 'tasks' | 'timeline' | 'budget' | 'files';

const TABS: { key: Tab; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'tasks', label: 'Tasks' },
  { key: 'timeline', label: 'Timeline' },
  { key: 'budget', label: 'Budget' },
  { key: 'files', label: 'Files' },
];

const FIELD_LABELS: Record<string, string> = {
  code: 'Code',
  name: 'Project name',
  type: 'Project type',
  isInternal: 'Internal project',
  client: 'Client',
  initiator: 'Initiator',
  manager: 'Project manager',
  assistants: 'Assistant managers',
  status: 'Status',
  priority: 'Priority',
  startDate: 'Start date',
  endDate: 'End date',
  eventDate: 'Event date',
  guests: 'Number of guests',
  estimatedBudget: 'Estimated budget',
  location: 'Location',
  description: 'Description',
  cancelReason: 'Cancellation reason',
  team: 'Team',
  task: 'Task',
  taskStage: 'Task stage',
  taskStageOrder: 'Order of the task stages',
};

const TRANSLATED_FIELDS = new Set(['type', 'isInternal', 'status', 'priority']);
const DATE_FIELDS = new Set(['startDate', 'endDate', 'eventDate']);
const DAY_MS = 86_400_000;

@Component({
  selector: 'app-project-view',
  imports: [CancelDialog, DatePipe, DecimalPipe, FormsModule, RouterLink, LucideAngularModule, Modal, ProjectForm, TasksTab, TranslatePipe],
  templateUrl: './project-view.html',
  styleUrl: './project-view.css',
})
export class ProjectView {
  readonly id = input.required<string>();
  readonly task = input<string>();
  readonly startTab = input<string | undefined>(undefined, { alias: 'tab' });

  private readonly projectService = inject(ProjectService);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);

  protected readonly HistoryIcon = History;
  protected readonly EditIcon = Pencil;
  protected readonly FlagIcon = Flag;
  protected readonly PlusIcon = Plus;
  protected readonly XIcon = X;
  protected readonly CheckIcon = Check;

  protected readonly tabs = TABS;
  protected readonly statuses = PROJECT_STATUSES;
  protected readonly statusLabels = PROJECT_STATUS_LABELS;
  protected readonly priorityLabels = PROJECT_PRIORITY_LABELS;

  protected readonly project = signal<Project | null>(null);
  protected readonly loadError = signal('');
  protected readonly error = signal('');
  protected readonly tab = signal<Tab>('overview');
  protected readonly editing = signal(false);
  protected readonly menuOpen = signal(false);
  protected readonly cancelling = signal(false);

  protected readonly historyOpen = signal(false);
  protected readonly history = signal<ProjectHistoryEntry[] | null>(null);
  protected readonly historyError = signal('');

  protected readonly options = signal<ProjectOptions | null>(null);
  protected readonly adding = signal(false);
  protected readonly newMemberId = signal('');
  protected readonly newMemberRole = signal('');
  protected readonly memberError = signal('');
  protected readonly savingMember = signal(false);

  protected readonly isAdmin = computed(() => isAtLeast(this.auth.user(), 'module_admin'));
  protected readonly canEdit = computed(() => this.project()?.canEdit ?? false);
  protected readonly canOpenClient = computed(() => canAccessModule(this.auth.user(), 'counterparties'));

  protected readonly target = computed(() => {
    const project = this.project();
    if (!project) {
      return null;
    }
    if (project.eventDate) {
      return { date: project.eventDate, label: 'Until the event: {p0}' };
    }
    return project.endDate ? { date: project.endDate, label: 'Until the end: {p0}' } : null;
  });

  protected readonly daysLeft = computed(() => {
    const target = this.target();
    if (!target) {
      return null;
    }
    const today = new Date();
    const start = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
    const [year, month, day] = target.date.split('-').map(Number);
    return Math.round((Date.UTC(year, month - 1, day) - start) / DAY_MS);
  });

  protected readonly teamSize = computed(() => {
    const project = this.project();
    return project ? 1 + project.assistants.length + project.members.length : 0;
  });

  protected readonly memberChoices = computed(() => {
    const project = this.project();
    const onTeam = new Set([
      project?.manager.id,
      ...(project?.assistants.map((person) => person.id) ?? []),
      ...(project?.members.map((member) => member.employeeId) ?? []),
    ]);
    return (this.options()?.team ?? []).filter((person) => !onTeam.has(person.id));
  });

  constructor() {
    effect(() => {
      const id = this.id();
      this.project.set(null);
      this.history.set(null);
      this.projectService.get(id).subscribe({
        next: (project) => this.project.set(project),
        error: (error: HttpErrorResponse) => this.loadError.set(this.messageOf(error, 'Could not load the project.')),
      });
    });
    effect(() => {
      const task = this.task();
      const tab = this.startTab();
      untracked(() => {
        if (tab === 'timeline') this.tab.set('timeline');
        else if (task || tab === 'tasks') this.tab.set('tasks');
      });
    });
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    this.historyOpen.set(false);
    this.menuOpen.set(false);
  }

  @HostListener('document:click')
  protected closeMenu(): void {
    this.menuOpen.set(false);
  }

  protected initials(name: string): string {
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join('');
  }

  protected toggleMenu(event: MouseEvent): void {
    event.stopPropagation();
    this.menuOpen.update((open) => !open);
  }

  protected changeStatus(status: ProjectStatus): void {
    const project = this.project();
    this.menuOpen.set(false);
    if (!project || project.status === status) {
      return;
    }
    if (status === 'cancelled') {
      this.cancelling.set(true);
      return;
    }
    this.applyStatus(project, status);
  }

  protected confirmCancel(reason: string): void {
    const project = this.project();
    this.cancelling.set(false);
    if (project) {
      this.applyStatus(project, 'cancelled', reason);
    }
  }

  private applyStatus(project: Project, status: ProjectStatus, cancelReason?: string): void {
    this.error.set('');
    this.projectService
      .update(project.id, { status, version: project.version, ...(cancelReason ? { cancelReason } : {}) })
      .subscribe({
      next: (saved) => this.updated(saved),
      error: (error: HttpErrorResponse) =>
        this.error.set(
          error.status === 404 || error.error?.code === 'PROJECT_CHANGED'
            ? 'The project was changed by another user. Refresh the page and try again'
            : "The change couldn't be saved. Try again",
        ),
    });
  }

  protected onSaved(project: Project): void {
    this.editing.set(false);
    this.updated(project);
  }

  protected onRemoved(): void {
    this.editing.set(false);
    this.router.navigate(['/projects/projects']);
  }

  protected openHistory(): void {
    this.historyOpen.set(true);
    this.loadHistory();
  }

  protected startAdding(): void {
    this.adding.set(true);
    this.newMemberId.set('');
    this.newMemberRole.set('');
    this.memberError.set('');
    if (!this.options()) {
      this.projectService.options().subscribe({ next: (options) => this.options.set(options) });
    }
  }

  protected addMember(): void {
    const project = this.project();
    if (!project) {
      return;
    }
    if (!this.newMemberId()) {
      this.memberError.set('Choose an employee');
      return;
    }
    if (!this.newMemberRole().trim()) {
      this.memberError.set('Enter the role on the project');
      return;
    }
    this.savingMember.set(true);
    this.projectService.addMember(project.id, this.newMemberId(), this.newMemberRole().trim()).subscribe({
      next: (saved) => {
        this.savingMember.set(false);
        this.adding.set(false);
        const role = this.newMemberRole().trim();
        this.options.update((options) =>
          options && !options.memberRoles.includes(role)
            ? { ...options, memberRoles: [...options.memberRoles, role].sort() }
            : options,
        );
        this.updated(saved);
      },
      error: (error: HttpErrorResponse) => {
        this.savingMember.set(false);
        this.memberError.set(this.messageOf(error, 'Could not add the team member.'));
      },
    });
  }

  protected removeMember(memberId: string, name: string): void {
    const project = this.project();
    if (!project || !this.i18n.confirm('Remove {name} from the team? Their unfinished tasks will be left without them.', { name })) {
      return;
    }
    this.projectService.removeMember(project.id, memberId).subscribe({
      next: (saved) => this.updated(saved),
      error: (error: HttpErrorResponse) => this.error.set(this.messageOf(error, 'Could not remove the team member.')),
    });
  }

  protected selectTab(tab: Tab): void {
    this.tab.set(tab);
    if (this.task()) this.showTask(null);
  }

  protected showTask(task: string | null): void {
    void this.router.navigate([], { queryParams: { task, tab: this.tab() === 'timeline' ? 'timeline' : null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected fieldLabel(field: string): string {
    return FIELD_LABELS[field] ?? field;
  }

  protected value(change: ProjectChange, value: string | null): string {
    if (value === null || value === '') {
      return '—';
    }
    if (DATE_FIELDS.has(change.field)) {
      const [year, month, day] = value.split('-');
      return `${day}.${month}.${year}`;
    }
    if (change.field === 'estimatedBudget') {
      return `₾${Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    return TRANSLATED_FIELDS.has(change.field) ? this.i18n.t(value) : value;
  }

  protected updated(project: Project): void {
    this.project.set(project);
    if (this.historyOpen()) {
      this.loadHistory();
    } else {
      this.history.set(null);
    }
  }

  private loadHistory(): void {
    const project = this.project();
    if (!project) {
      return;
    }
    this.historyError.set('');
    this.projectService.history(project.id).subscribe({
      next: (entries) => this.history.set(entries),
      error: (error: HttpErrorResponse) => this.historyError.set(this.messageOf(error, 'Could not load the history.')),
    });
  }

  private messageOf(error: HttpErrorResponse, fallback: string): string {
    const message = error.error?.message;
    return Array.isArray(message) ? message.join(', ') : typeof message === 'string' ? message : fallback;
  }
}
