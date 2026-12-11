import { HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, HostListener, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Check, ChevronDown, LucideAngularModule, Search } from 'lucide-angular';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { ProjectClient, ProjectPerson } from '../../projects/project.model';
import { ProjectRequest, RequestOptions, RequestPayload, RequestStatus } from '../request.model';
import { RequestService } from '../request.service';

const NEW_TYPE = '__new__';

interface Draft {
  code: string;
  type: string;
  newType: string;
  name: string;
  isInternal: boolean;
  clientId: string;
  initiatorId: string;
  responsibleId: string;
  deadline: string;
  eventDate: string;
  guests: string;
  estimatedBudget: string;
  location: string;
  description: string;
}

@Component({
  selector: 'app-request-form',
  imports: [FormsModule, LucideAngularModule, TranslatePipe],
  templateUrl: './request-form.html',
  styleUrl: './request-form.css',
})
export class RequestForm implements OnInit {
  readonly request = input<ProjectRequest | null>(null);
  readonly startStatus = input<RequestStatus>('draft');
  readonly isAdmin = input(false);
  readonly saved = output<ProjectRequest>();
  readonly removed = output<string>();
  readonly cancelled = output<void>();

  private readonly requestService = inject(RequestService);
  private readonly i18n = inject(I18nService);
  private readonly host = inject(ElementRef<HTMLElement>);

  protected readonly NEW_TYPE = NEW_TYPE;
  protected readonly ChevronIcon = ChevronDown;
  protected readonly SearchIcon = Search;
  protected readonly CheckIcon = Check;
  protected readonly options = signal<RequestOptions | null>(null);
  protected readonly loadError = signal('');
  protected readonly draft = signal<Draft>({
    code: '',
    type: '',
    newType: '',
    name: '',
    isInternal: false,
    clientId: '',
    initiatorId: '',
    responsibleId: '',
    deadline: '',
    eventDate: '',
    guests: '',
    estimatedBudget: '',
    location: '',
    description: '',
  });
  protected readonly mode = signal<'save' | 'submit' | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly pickerOpen = signal(false);
  protected readonly pickerQuery = signal('');

  protected readonly status = computed<RequestStatus>(() => this.request()?.status ?? 'draft');
  protected readonly canSubmit = computed(() => ['draft', 'clarifying'].includes(this.status()));
  protected readonly locked = computed(() => !!this.request()?.project);

  protected readonly types = computed(() => {
    const list = this.options()?.types ?? [];
    const current = this.request()?.type;
    return current && !list.some((type) => type.toLowerCase() === current.toLowerCase()) ? [...list, current] : list;
  });

  protected readonly clients = computed<ProjectClient[]>(() => {
    const list = this.options()?.clients ?? [];
    const current = this.request()?.client;
    return current && !list.some((client) => client.id === current.id) ? [current, ...list] : list;
  });

  protected readonly employees = computed<ProjectPerson[]>(() => {
    const list = this.options()?.employees ?? [];
    const current = this.request()?.initiator;
    return current && !list.some((person) => person.id === current.id) ? [current, ...list] : list;
  });

  protected readonly responsibles = computed<ProjectPerson[]>(() => {
    const list = this.options()?.responsibles ?? [];
    const current = this.request()?.responsible;
    return current && !list.some((person) => person.id === current.id) ? [current, ...list] : list;
  });

  protected readonly responsible = computed(
    () => this.responsibles().find((person) => person.id === this.draft().responsibleId) ?? null,
  );

  protected readonly foundResponsibles = computed(() => {
    const query = this.pickerQuery().trim().toLowerCase();
    return query
      ? this.responsibles().filter((person) => person.name.toLowerCase().includes(query))
      : this.responsibles();
  });

  protected readonly problems = computed(() => {
    const draft = this.draft();
    const full = this.mode() === 'submit' || ['under_review', 'clarifying'].includes(this.status());
    const problems: Partial<Record<keyof Draft, string>> = {};
    if (this.request() && !draft.code.trim()) problems.code = 'Enter the request code';
    if (!draft.name.trim()) problems.name = 'Enter the request name';
    if (full && (!draft.type || (draft.type === NEW_TYPE && !draft.newType.trim()))) problems.type = 'Choose the type';
    if (full && !draft.isInternal && !draft.clientId) problems.clientId = 'Choose a client';
    if (full && draft.isInternal && !draft.initiatorId) problems.initiatorId = 'Choose the initiator';
    if (!draft.responsibleId) problems.responsibleId = 'Choose the responsible person';
    if (draft.guests.trim() && !/^\d{1,6}$/.test(draft.guests.trim())) {
      problems.guests = 'The number of guests is a whole number, 0 or more';
    }
    if (draft.estimatedBudget.trim() && !/^\d{1,12}([.,]\d{1,2})?$/.test(draft.estimatedBudget.replace(/\s/g, ''))) {
      problems.estimatedBudget = 'The estimated budget is 0 or more with at most 2 decimals';
    }
    return problems;
  });

  ngOnInit(): void {
    const request = this.request();
    if (request) {
      this.draft.set({
        code: request.code,
        type: request.type ?? '',
        newType: '',
        name: request.name,
        isInternal: request.isInternal,
        clientId: request.client?.id ?? '',
        initiatorId: request.initiator?.id ?? '',
        responsibleId: request.responsible.id,
        deadline: request.deadline ?? '',
        eventDate: request.eventDate ?? '',
        guests: request.guests === null ? '' : String(request.guests),
        estimatedBudget:
          request.estimatedBudget === null || request.estimatedBudget === undefined
            ? ''
            : request.estimatedBudget.toFixed(2),
        location: request.location ?? '',
        description: request.description ?? '',
      });
    }
    this.requestService.options().subscribe({
      next: (options) => {
        this.options.set(options);
        if (!request) {
          this.draft.update((draft) => ({ ...draft, code: options.nextCode, responsibleId: options.self ?? '' }));
        }
      },
      error: (error: HttpErrorResponse) => this.loadError.set(this.messageOf(error, 'Could not load the form.')),
    });
  }

  @HostListener('document:click', ['$event'])
  protected outside(event: MouseEvent): void {
    const picker = this.host.nativeElement.querySelector('.person-picker');
    if (picker && !picker.contains(event.target as Node)) {
      this.pickerOpen.set(false);
    }
  }

  protected set<K extends keyof Draft>(key: K, value: Draft[K]): void {
    this.draft.update((draft) => ({ ...draft, [key]: value }));
  }

  protected problem(key: keyof Draft): string | undefined {
    return this.mode() ? this.problems()[key] : undefined;
  }

  protected togglePicker(): void {
    if (!this.isAdmin()) {
      return;
    }
    this.pickerQuery.set('');
    this.pickerOpen.set(!this.pickerOpen());
  }

  protected pick(person: ProjectPerson): void {
    this.set('responsibleId', person.id);
    this.pickerOpen.set(false);
  }

  protected save(mode: 'save' | 'submit'): void {
    this.mode.set(mode);
    if (Object.keys(this.problems()).length) {
      return;
    }
    const draft = this.draft();
    const request = this.request();
    const code = draft.code.trim();
    const original = request?.code ?? this.options()!.nextCode;
    const payload: RequestPayload = {
      ...(code && code !== original ? { code } : {}),
      name: draft.name.trim(),
      type: draft.type === NEW_TYPE ? draft.newType.trim() || null : draft.type || null,
      isInternal: draft.isInternal,
      clientId: draft.isInternal ? null : draft.clientId || null,
      initiatorId: draft.isInternal ? draft.initiatorId || null : null,
      deadline: draft.deadline || null,
      eventDate: draft.eventDate || null,
      guests: draft.guests.trim() ? Number(draft.guests.trim()) : null,
      estimatedBudget: draft.estimatedBudget.trim()
        ? Number(draft.estimatedBudget.replace(/\s/g, '').replace(',', '.'))
        : null,
      location: draft.location.trim() || null,
      description: draft.description.trim() || null,
      ...(this.isAdmin() ? { responsibleId: draft.responsibleId } : {}),
      ...(mode === 'submit' ? { status: 'under_review' as RequestStatus } : {}),
      ...(request ? { version: request.version } : {}),
    };
    this.saving.set(true);
    this.error.set('');
    const call = request ? this.requestService.update(request.id, payload) : this.requestService.create(payload);
    call.subscribe({
      next: (result) => {
        this.saving.set(false);
        this.saved.emit(result);
      },
      error: (error: HttpErrorResponse) => {
        this.saving.set(false);
        this.error.set(this.messageOf(error, 'Could not save the request.'));
      },
    });
  }

  protected remove(): void {
    const request = this.request();
    if (!request || !this.i18n.confirm('Request {code} "{name}" will be deleted. A deleted request can\'t be restored.', { code: request.code, name: request.name })) {
      return;
    }
    this.saving.set(true);
    this.requestService.remove(request.id).subscribe({
      next: () => {
        this.saving.set(false);
        this.removed.emit(request.id);
      },
      error: (error: HttpErrorResponse) => {
        this.saving.set(false);
        this.error.set(this.messageOf(error, 'Could not delete the request.'));
      },
    });
  }

  private messageOf(error: HttpErrorResponse, fallback: string): string {
    const message = error.error?.message;
    return Array.isArray(message) ? message.join(', ') : typeof message === 'string' ? message : fallback;
  }
}
