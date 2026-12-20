import { HttpErrorResponse } from '@angular/common/http';
import { DateInput } from '../../../../shared/date-input/date-input';
import { Component, HostListener, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Lock, LucideAngularModule, X } from 'lucide-angular';
import { Observable } from 'rxjs';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { Modal } from '../../../../shared/modal/modal';
import { CancelDialog } from '../cancel-dialog/cancel-dialog';
import { CounterpartyForm } from '../../../../shared/counterparties/counterparty-form/counterparty-form';
import { Counterparty, CounterpartyPayload } from '../../../../shared/counterparties/counterparty.model';
import {
  PROJECT_PRIORITIES,
  PROJECT_PRIORITY_LABELS,
  PROJECT_STATUSES,
  PROJECT_STATUS_LABELS,
  Project,
  ProjectClient,
  ProjectOptions,
  ProjectPayload,
  ProjectPerson,
  ProjectPriority,
  ProjectStatus,
  ProjectRequestSeed,
  ProjectTypeOption,
} from '../project.model';
import { ProjectService } from '../project.service';


interface Draft {
  code: string;
  typeId: string;
  name: string;
  isInternal: boolean;
  clientId: string;
  initiatorId: string;
  managerId: string;
  assistantIds: string[];
  status: ProjectStatus;
  priority: ProjectPriority;
  startDate: string;
  endDate: string;
  eventDate: string;
  guests: string;
  estimatedBudget: string;
  location: string;
  description: string;
}

@Component({
  selector: 'app-project-form',
  imports: [DateInput, CancelDialog, FormsModule, TranslatePipe, LucideAngularModule, Modal, CounterpartyForm],
  templateUrl: './project-form.html',
  styleUrl: './project-form.css',
})
export class ProjectForm implements OnInit {
  readonly project = input<Project | null>(null);
  readonly startStatus = input<ProjectStatus>('planned');
  readonly startManagerId = input<string | null>(null);
  readonly startType = input<string | null>(null);
  readonly startClientId = input<string | null>(null);
  readonly fromRequest = input<ProjectRequestSeed | null>(null);
  readonly isAdmin = input(false);
  readonly saved = output<Project>();
  readonly removed = output<string>();
  readonly cancelled = output<void>();

  private readonly projectService = inject(ProjectService);
  private readonly i18n = inject(I18nService);

  protected readonly LockIcon = Lock;
  protected readonly RemoveIcon = X;
  protected readonly statuses = PROJECT_STATUSES;
  protected readonly statusLabels = PROJECT_STATUS_LABELS;
  protected readonly priorities = PROJECT_PRIORITIES;
  protected readonly priorityLabels = PROJECT_PRIORITY_LABELS;

  protected readonly options = signal<ProjectOptions | null>(null);
  protected readonly loadError = signal('');
  protected readonly draft = signal<Draft>({
    code: '',
    typeId: '',
    name: '',
    isInternal: false,
    clientId: '',
    initiatorId: '',
    managerId: '',
    assistantIds: [],
    status: 'planned',
    priority: 'medium',
    startDate: '',
    endDate: '',
    eventDate: '',
    guests: '',
    estimatedBudget: '',
    location: '',
    description: '',
  });
  protected readonly touched = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly clientQuery = signal('');
  protected readonly clientOpen = signal(false);
  protected readonly newClientOpen = signal(false);
  protected readonly askingReason = signal(false);
  protected readonly askingMove = signal(false);
  private readonly moveStages = signal<boolean | null>(null);
  protected readonly createClient = (payload: CounterpartyPayload): Observable<Counterparty> =>
    this.projectService.createClient(payload);

  protected readonly types = computed<ProjectTypeOption[]>(() => {
    const list = this.options()?.types ?? [];
    const current = this.project()
      ? { id: this.project()!.typeId, name: this.project()!.type }
      : { id: this.fromRequest()?.typeId, name: this.fromRequest()?.type };
    return current && current.id && !list.some((type) => type.id === current.id)
      ? [...list, { id: current.id, name: current.name ?? '', status: 'inactive' as const }]
      : list;
  });

  protected readonly useTemplate = signal(true);
  protected readonly templateId = signal('');
  protected readonly templateChoices = computed(() =>
    this.project() ? [] : (this.options()?.templates ?? []).filter((template) => template.typeId === this.draft().typeId),
  );
  protected readonly chosenTemplateId = computed(() => {
    const choices = this.templateChoices();
    return choices.find((template) => template.id === this.templateId())?.id ?? choices[0]?.id ?? null;
  });

  protected readonly templateHint = computed(() => {
    const template = this.useTemplate() ? this.templateChoices().find((choice) => choice.id === this.chosenTemplateId()) : undefined;
    const draft = this.draft();
    const event = !!template?.needs.eventDate && !draft.eventDate;
    const end = !!template?.needs.endDate && !draft.endDate;
    if (event && end) return 'This template uses the event and end dates; without them some stages will have no dates.';
    if (event) return 'This template uses the event date; without it some stages will have no dates.';
    if (end) return 'This template uses the end date; without it some stages will have no dates.';
    return '';
  });

  private readonly datesChanged = computed(() => {
    const project = this.project();
    const draft = this.draft();
    return (
      !!project &&
      (draft.startDate !== project.startDate ||
        (draft.endDate || null) !== project.endDate ||
        (draft.eventDate || null) !== project.eventDate)
    );
  });

  protected readonly clients = computed<ProjectClient[]>(() => {
    const list = this.options()?.clients ?? [];
    const current = this.project()?.client;
    return current && !list.some((client) => client.id === current.id) ? [current, ...list] : list;
  });

  protected readonly selectedClient = computed(
    () => this.clients().find((client) => client.id === this.draft().clientId) ?? null,
  );

  protected readonly foundClients = computed(() => {
    const query = this.clientQuery().trim().toLowerCase();
    const list = this.clients().filter((client) => client.status === 'active' || client.id === this.draft().clientId);
    return query
      ? list.filter(
          (client) => client.name.toLowerCase().includes(query) || client.identificationCode.includes(query),
        )
      : list;
  });

  protected readonly managers = computed<ProjectPerson[]>(() => {
    const list = this.options()?.managers ?? [];
    const project = this.project();
    const extra = project ? [project.manager, ...project.assistants] : [];
    return [...list, ...extra.filter((person) => !list.some((manager) => manager.id === person.id))];
  });

  protected readonly employees = computed<ProjectPerson[]>(() => {
    const list = this.options()?.employees ?? [];
    const current = this.project()?.initiator;
    return current && !list.some((person) => person.id === current.id) ? [current, ...list] : list;
  });

  protected readonly assistants = computed(() =>
    this.draft()
      .assistantIds.map((id) => this.managers().find((person) => person.id === id))
      .filter((person): person is ProjectPerson => !!person),
  );

  protected readonly assistantChoices = computed(() =>
    this.managers().filter(
      (person) => person.id !== this.draft().managerId && !this.draft().assistantIds.includes(person.id),
    ),
  );

  protected readonly problems = computed(() => {
    const draft = this.draft();
    const problems: Partial<Record<keyof Draft, string>> = {};
    if (this.project() && !draft.code.trim()) problems.code = 'Enter the project code';
    if (!draft.typeId) problems.typeId = 'Choose the project type';
    if (!draft.name.trim()) problems.name = 'Enter the project name';
    if (draft.isInternal && !draft.initiatorId) problems.initiatorId = 'Choose the initiator';
    if (!draft.isInternal && !draft.clientId) problems.clientId = 'Choose a client';
    if (this.isAdmin() && !draft.managerId) problems.managerId = 'Choose a manager';
    if (!draft.startDate) problems.startDate = 'Enter the start date';
    if (draft.startDate && draft.endDate && draft.endDate < draft.startDate) {
      problems.endDate = "The end date can't be earlier than the start date";
    }
    if (draft.guests.trim() && !/^\d{1,6}$/.test(draft.guests.trim())) {
      problems.guests = 'The number of guests is a whole number, 0 or more';
    }
    if (draft.estimatedBudget.trim() && !/^\d{1,12}([.,]\d{1,2})?$/.test(draft.estimatedBudget.trim().replace(/\s/g, ''))) {
      problems.estimatedBudget = 'The estimated budget is 0 or more with at most 2 decimals';
    }
    return problems;
  });

  ngOnInit(): void {
    const project = this.project();
    if (project) {
      this.draft.set({
        code: project.code,
        typeId: project.typeId,
        name: project.name,
        isInternal: project.isInternal,
        clientId: project.client?.id ?? '',
        initiatorId: project.initiator?.id ?? '',
        managerId: project.manager.id,
        assistantIds: project.assistants.map((person) => person.id),
        status: project.status,
        priority: project.priority,
        startDate: project.startDate,
        endDate: project.endDate ?? '',
        eventDate: project.eventDate ?? '',
        guests: project.guests === null ? '' : String(project.guests),
        estimatedBudget:
          project.estimatedBudget === null || project.estimatedBudget === undefined
            ? ''
            : project.estimatedBudget.toFixed(2),
        location: project.location ?? '',
        description: project.description ?? '',
      });
    } else if (this.fromRequest()) {
      const seed = this.fromRequest()!;
      const endDate = seed.deadline && (!seed.eventDate || seed.deadline >= seed.eventDate) ? seed.deadline : '';
      this.draft.update((draft) => ({
        ...draft,
        name: seed.name,
        typeId: seed.typeId ?? '',
        isInternal: seed.isInternal,
        clientId: seed.clientId ?? '',
        initiatorId: seed.initiatorId ?? '',
        startDate: '',
        endDate,
        eventDate: seed.eventDate ?? '',
        guests: seed.guests === null ? '' : String(seed.guests),
        estimatedBudget:
          seed.estimatedBudget === null || seed.estimatedBudget === undefined ? '' : seed.estimatedBudget.toFixed(2),
        location: seed.location ?? '',
        description: seed.description ?? '',
      }));
    } else {
      this.draft.update((draft) => ({
        ...draft,
        status: this.startStatus(),
        typeId: this.startType() ?? '',
        clientId: this.startClientId() ?? '',
      }));
    }
    this.projectService.options().subscribe({
      next: (options) => {
        this.options.set(options);
        if (!project) {
          this.draft.update((draft) => ({
            ...draft,
            code: options.nextCode,
            managerId: this.isAdmin()
              ? (this.seedManager(options.managers) ?? this.startManagerId() ?? draft.managerId)
              : (options.self ?? ''),
          }));
        }
      },
      error: (error: HttpErrorResponse) => {
        this.loadError.set(typeof error.error?.message === 'string' ? error.error.message : 'Could not load the form.');
      },
    });
  }

  private seedManager(managers: ProjectPerson[]): string | null {
    const id = this.fromRequest()?.responsibleId;
    return id && managers.some((person) => person.id === id) ? id : null;
  }

  @HostListener('document:click')
  protected closeClients(): void {
    this.clientOpen.set(false);
  }

  protected set<K extends keyof Draft>(key: K, value: Draft[K]): void {
    this.draft.update((draft) => ({ ...draft, [key]: value }));
    if (key === 'startDate' || key === 'endDate' || key === 'eventDate') {
      this.moveStages.set(null);
      this.askingMove.set(false);
    }
  }

  protected setManager(id: string): void {
    this.draft.update((draft) => ({
      ...draft,
      managerId: id,
      assistantIds: draft.assistantIds.filter((assistant) => assistant !== id),
    }));
  }

  protected addAssistant(id: string, select: HTMLSelectElement): void {
    if (id) {
      this.set('assistantIds', [...this.draft().assistantIds, id]);
    }
    select.value = '';
  }

  protected removeAssistant(id: string): void {
    this.set(
      'assistantIds',
      this.draft().assistantIds.filter((assistant) => assistant !== id),
    );
  }

  protected problem(key: keyof Draft): string {
    return this.touched() ? (this.problems()[key] ?? '') : '';
  }

  protected personLabel(person: ProjectPerson): string {
    return person.position ? `${person.name} · ${person.position}` : person.name;
  }

  protected openClients(event: Event): void {
    event.stopPropagation();
    this.clientOpen.set(true);
  }

  protected typeClient(query: string): void {
    this.clientQuery.set(query);
    this.clientOpen.set(true);
    if (this.draft().clientId) {
      this.set('clientId', '');
    }
  }

  protected pickClient(client: ProjectClient): void {
    this.set('clientId', client.id);
    this.clientQuery.set('');
    this.clientOpen.set(false);
  }

  protected clientText(): string {
    const client = this.selectedClient();
    return client ? client.name : this.clientQuery();
  }

  protected onClientCreated(counterparty: Counterparty): void {
    const client: ProjectClient = {
      id: counterparty.id,
      name: counterparty.name,
      identificationCode: counterparty.identificationCode ?? '',
      organizationType: counterparty.organizationType,
      status: counterparty.status,
    };
    this.options.update((options) =>
      options
        ? { ...options, clients: [...options.clients, client].sort((a, b) => a.name.localeCompare(b.name)) }
        : options,
    );
    this.pickClient(client);
    this.newClientOpen.set(false);
  }

  protected save(): void {
    this.touched.set(true);
    if (Object.keys(this.problems()).length || !this.options()) {
      return;
    }
    const draft = this.draft();
    const project = this.project();
    if (this.datesChanged() && project!.stages.some((stage) => stage.ruled) && this.moveStages() === null) {
      this.askingMove.set(true);
      setTimeout(() => document.querySelector('.project-form__move')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
      return;
    }
    if (draft.status === 'cancelled' && project?.status !== 'cancelled') {
      this.askingReason.set(true);
      return;
    }
    this.submit();
  }

  protected answerMove(move: boolean): void {
    this.moveStages.set(move);
    this.askingMove.set(false);
    this.save();
  }

  protected confirmCancel(reason: string): void {
    this.askingReason.set(false);
    this.submit(reason);
  }

  private submit(cancelReason?: string): void {
    const draft = this.draft();
    const project = this.project();
    const code = draft.code.trim();
    const original = project?.code ?? this.options()!.nextCode;
    const payload: ProjectPayload = {
      ...(this.fromRequest() && !project ? { requestId: this.fromRequest()!.id } : {}),
      ...(!project && this.useTemplate() && this.chosenTemplateId() ? { templateId: this.chosenTemplateId()! } : {}),
      ...(code && code !== original ? { code } : {}),
      name: draft.name.trim(),
      typeId: draft.typeId,
      isInternal: draft.isInternal,
      clientId: draft.isInternal ? null : draft.clientId,
      initiatorId: draft.isInternal ? draft.initiatorId : null,
      assistantIds: draft.assistantIds,
      status: draft.status,
      priority: draft.priority,
      startDate: draft.startDate,
      endDate: draft.endDate || null,
      eventDate: draft.eventDate || null,
      guests: draft.guests.trim() ? Number(draft.guests.trim()) : null,
      estimatedBudget: draft.estimatedBudget.trim()
        ? Number(draft.estimatedBudget.replace(/\s/g, '').replace(',', '.'))
        : null,
      location: draft.location.trim() || null,
      description: draft.description.trim() || null,
      ...(this.isAdmin() ? { managerId: draft.managerId } : {}),
      ...(project ? { version: project.version } : {}),
      ...(project && this.datesChanged() && this.moveStages() !== null ? { moveStages: this.moveStages()! } : {}),
      ...(cancelReason ? { cancelReason } : {}),
    };
    this.saving.set(true);
    this.error.set('');
    const request = project ? this.projectService.update(project.id, payload) : this.projectService.create(payload);
    request.subscribe({
      next: (result) => {
        this.saving.set(false);
        this.saved.emit(result);
      },
      error: (error: HttpErrorResponse) => this.fail(error, 'Could not save the project.'),
    });
  }

  protected remove(): void {
    const project = this.project();
    if (!project || !this.i18n.confirm('Delete the project {name}? This cannot be undone.', { name: project.name })) {
      return;
    }
    this.saving.set(true);
    this.projectService.remove(project.id).subscribe({
      next: () => {
        this.saving.set(false);
        this.removed.emit(project.id);
      },
      error: (error: HttpErrorResponse) => this.fail(error, 'Could not delete the project.'),
    });
  }

  private fail(error: HttpErrorResponse, fallback: string): void {
    this.saving.set(false);
    const message = error.error?.message;
    this.error.set(Array.isArray(message) ? message.join(', ') : typeof message === 'string' ? message : fallback);
  }
}
