import { HttpErrorResponse } from '@angular/common/http';
import { Component, HostListener, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ChevronDown, ChevronRight, GripVertical, History, LucideAngularModule, Trash2 } from 'lucide-angular';
import { AuthService } from '../../../../core/auth/auth.service';
import { inModule, isAtLeast } from '../../../../core/auth/access';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { HasUnsavedChanges } from '../../../../core/unsaved-changes.guard';
import { SetupHistory } from '../../project-setup/setup-history/setup-history';
import {
  END_RULES,
  minDays,
  ruleHasDays,
  SetupHistoryEntry,
  SetupPerson,
  SetupStatus,
  STAGE_RULE_LABELS,
  StageRule,
  START_RULES,
  TemplateOptions,
  TemplateStage,
  TemplateTeam,
} from '../../project-setup/setup.model';
import { errorMessage, ProjectSetupService } from '../../project-setup/setup.service';

interface RowDate {
  rule: StageRule;
  days: string;
  stage: string;
}

interface StageRow {
  key: string;
  name: string;
  start: RowDate;
  end: RowDate;
}

interface StageProblems {
  name?: string;
  start?: string;
  end?: string;
}

const EVENT_OFFSET: Partial<Record<StageRule, (days: number) => number>> = {
  before_event: (days) => -days,
  event_day: () => 0,
  after_event: (days) => days,
};

function hasDate(rows: StageRow[], index: number, date: RowDate): boolean {
  if (date.rule === 'none') return false;
  if (date.rule === 'after_stage') {
    const target = rows.findIndex((row) => row.key === date.stage);
    return target >= 0 && target < index && hasEnd(rows, target);
  }
  if (date.rule === 'from_start') return hasDate(rows, index, rows[index].start);
  return true;
}

function hasEnd(rows: StageRow[], index: number): boolean {
  return hasDate(rows, index, rows[index].end);
}

function endBeforeStart({ start, end }: StageRow): boolean {
  const days = (date: RowDate) => Number(date.days) || 0;
  const fromStart = EVENT_OFFSET[start.rule];
  const fromEnd = EVENT_OFFSET[end.rule];
  if (fromStart && fromEnd) return fromEnd(days(end)) < fromStart(days(start));
  if (start.rule === 'project_end' && end.rule === 'project_start') return true;
  if (start.rule === 'after_stage' && end.rule === 'after_stage' && start.stage === end.stage) return days(end) < days(start);
  return false;
}

let nextKey = 0;
const newKey = () => `s${++nextKey}`;

@Component({
  selector: 'app-template-form',
  imports: [FormsModule, LucideAngularModule, RouterLink, SetupHistory, TranslatePipe],
  templateUrl: './template-form.html',
  styleUrls: ['../../project-setup/setup.css', './template-form.css'],
})
export class TemplateForm implements OnInit, HasUnsavedChanges {
  readonly id = input<string>();

  private readonly setup = inject(ProjectSetupService);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);

  protected readonly DeleteIcon = Trash2;
  protected readonly HistoryIcon = History;
  protected readonly GripIcon = GripVertical;
  protected readonly OpenIcon = ChevronDown;
  protected readonly ClosedIcon = ChevronRight;
  protected readonly startRules = START_RULES;
  protected readonly endRules = END_RULES;
  protected readonly ruleLabels = STAGE_RULE_LABELS;
  protected readonly hasDays = ruleHasDays;

  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly nameError = signal('');
  protected readonly typeError = signal('');
  protected readonly tried = signal(false);
  protected readonly saving = signal(false);
  protected readonly title = signal('');
  protected readonly name = signal('');
  protected readonly typeId = signal('');
  protected readonly current = signal<{ id: string; name: string; status: SetupStatus } | null>(null);
  protected readonly status = signal<SetupStatus>('active');
  protected readonly members = signal<SetupPerson[]>([]);
  protected readonly teams = signal<TemplateTeam[]>([]);
  protected readonly stages = signal<StageRow[]>([]);
  protected readonly options = signal<TemplateOptions | null>(null);
  protected readonly picking = signal<'member' | 'team' | null>(null);
  protected readonly expanded = signal<string[]>([]);
  protected readonly dragging = signal<string | null>(null);
  protected readonly dragBlocked = signal(false);
  protected readonly historyOpen = signal(false);
  protected readonly history = signal<SetupHistoryEntry[] | null>(null);
  protected readonly historyError = signal('');

  protected readonly isNew = computed(() => !this.id() || this.id() === 'new');
  protected readonly canEdit = computed(() => isAtLeast(inModule(this.auth.sessionUser(), 'projects'), 'module_admin'));

  protected readonly types = computed(() => {
    const list = this.options()?.types ?? [];
    const current = this.current();
    return current && !list.some((type) => type.id === current.id) ? [...list, current] : list;
  });

  protected readonly availablePeople = computed(() => {
    const inTeams = new Set(this.teams().flatMap((team) => team.members.map((member) => member.employeeId)));
    return (this.options()?.people ?? []).filter(
      (person) => !inTeams.has(person.id) && !this.members().some((member) => member.employeeId === person.id),
    );
  });

  protected readonly availableTeams = computed(() =>
    (this.options()?.teams ?? []).filter((team) => !this.teams().some((entry) => entry.id === team.id)),
  );

  protected readonly teamSize = computed(
    () => new Set([...this.members(), ...this.teams().flatMap((team) => team.members)].map((person) => person.employeeId)).size,
  );

  protected readonly problems = computed<Record<string, StageProblems>>(() => {
    const result: Record<string, StageProblems> = {};
    const rows = this.stages();
    rows.forEach((row, index) => {
      const problems: StageProblems = {};
      if (!row.name.trim()) problems.name = 'Enter the stage name';
      problems.start = this.dateProblem(row.start, rows, index);
      problems.end = this.dateProblem(row.end, rows, index);
      if (!problems.end && row.end.rule === 'from_start' && row.start.rule === 'none') {
        problems.end = 'Choose how the stage starts first';
      }
      if (!problems.start && !problems.end && endBeforeStart(row)) {
        problems.end = "Stage end can't be earlier than start";
      }
      if (problems.name || problems.start || problems.end) result[row.key] = problems;
    });
    return result;
  });

  private readonly baseline = signal('');
  private saved = false;
  private readonly snapshot = computed(() =>
    JSON.stringify([
      this.name().trim(),
      this.typeId(),
      this.status(),
      this.members().map((member) => [member.employeeId, member.role?.trim() || null]),
      this.teams().map((team) => team.id),
      this.stages().map((row) => [row.name.trim(), row.start, row.end]),
    ]),
  );

  ngOnInit(): void {
    if (this.canEdit()) {
      this.setup.templateOptions().subscribe({ next: (options) => this.options.set(options) });
    }
    if (this.isNew()) {
      this.baseline.set(this.snapshot());
      this.loading.set(false);
      return;
    }
    this.setup.template(this.id()!).subscribe({
      next: (template) => {
        this.title.set(template.name);
        this.name.set(template.name);
        this.typeId.set(template.typeId);
        this.current.set({ id: template.typeId, name: template.type, status: template.typeStatus });
        this.status.set(template.status);
        this.members.set(template.members);
        this.teams.set(template.teams);
        this.stages.set(this.toRows(template.stages));
        this.baseline.set(this.snapshot());
        this.loading.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.loading.set(false);
        this.error.set(errorMessage(error, 'Could not load the project template.'));
      },
    });
  }

  hasUnsavedChanges(): boolean {
    return this.canEdit() && !this.saved && !this.loading() && this.snapshot() !== this.baseline();
  }

  @HostListener('window:beforeunload', ['$event'])
  protected warnBeforeClosing(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
  }

  protected teamClash(team: TemplateTeam): string | null {
    const added = new Set(this.members().map((member) => member.employeeId));
    return team.members.find((member) => added.has(member.employeeId))?.name ?? null;
  }

  protected addMember(employeeId: string): void {
    const person = this.options()?.people.find((entry) => entry.id === employeeId);
    if (person) {
      this.members.update((list) => [
        ...list,
        { employeeId: person.id, name: person.name, position: person.position, role: null, active: true },
      ]);
    }
    this.picking.set(null);
  }

  protected addTeam(teamId: string): void {
    const team = this.options()?.teams.find((entry) => entry.id === teamId);
    if (team) this.teams.update((list) => [...list, team]);
    this.picking.set(null);
  }

  protected setRole(employeeId: string, role: string): void {
    this.members.update((list) => list.map((member) => (member.employeeId === employeeId ? { ...member, role } : member)));
  }

  protected removeMember(employeeId: string): void {
    this.members.update((list) => list.filter((member) => member.employeeId !== employeeId));
  }

  protected removeTeam(teamId: string): void {
    const team = this.teams().find((entry) => entry.id === teamId);
    if (team && !this.i18n.confirm('Remove the team "{name}" from this template?', { name: team.name })) return;
    this.teams.update((list) => list.filter((entry) => entry.id !== teamId));
  }

  protected toggleTeam(teamId: string): void {
    this.expanded.update((list) => (list.includes(teamId) ? list.filter((id) => id !== teamId) : [...list, teamId]));
  }

  protected addStage(): void {
    this.stages.update((list) => [
      ...list,
      { key: newKey(), name: '', start: { rule: 'none', days: '', stage: '' }, end: { rule: 'none', days: '', stage: '' } },
    ]);
  }

  protected removeStage(key: string): void {
    const row = this.stages().find((entry) => entry.key === key);
    const empty = !row?.name.trim() && row?.start.rule === 'none' && row?.end.rule === 'none';
    if (row && !empty && !this.i18n.confirm('Remove the stage "{name}" from this template?', { name: row.name.trim() || '—' })) return;
    this.stages.update((list) => list.filter((row) => row.key !== key));
  }

  protected setStageName(key: string, name: string): void {
    this.stages.update((list) => list.map((row) => (row.key === key ? { ...row, name } : row)));
  }

  protected setDate(key: string, side: 'start' | 'end', change: Partial<RowDate>): void {
    this.stages.update((list) =>
      list.map((row) => {
        if (row.key !== key) return row;
        const date = { ...row[side], ...change };
        if (change.rule !== undefined) {
          date.days = ruleHasDays(change.rule) ? String(minDays(change.rule) === 1 ? 1 : 0) : '';
          date.stage = '';
        }
        return { ...row, [side]: date };
      }),
    );
  }

  protected setDays(key: string, side: 'start' | 'end', value: number | string | null): void {
    this.setDate(key, side, { days: value === null ? '' : String(value) });
  }

  protected rulesFor(row: StageRow, side: 'start' | 'end'): StageRule[] {
    const rules = side === 'start' ? this.startRules : this.endRules;
    const current = side === 'start' ? row.start.rule : row.end.rule;
    if (current === 'after_stage' || this.stagesAbove(row.key).some((above) => !above.noEnd)) return rules;
    return rules.filter((rule) => rule !== 'after_stage');
  }

  protected stagesAbove(key: string, keep = ''): (StageRow & { noEnd: boolean })[] {
    const rows = this.stages();
    return rows
      .slice(0, rows.findIndex((row) => row.key === key))
      .map((row, index) => ({ ...row, noEnd: !hasEnd(rows, index) }))
      .filter((row) => !row.noEnd || row.key === keep);
  }

  protected daysLabel(rule: StageRule): string {
    return rule === 'from_start' ? 'days in' : 'days';
  }

  protected stageError(message: string | undefined): string | undefined {
    return message === 'Choose the stage' || message === 'The chosen stage has no end' ? message : undefined;
  }

  protected problem(key: string, field: keyof StageProblems): string | undefined {
    return this.tried() ? this.problems()[key]?.[field] : undefined;
  }

  protected dragStart(event: DragEvent, row: StageRow): void {
    this.dragging.set(row.key);
    event.dataTransfer?.setData('text/plain', row.key);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }

  protected dragOver(event: DragEvent, target: StageRow): void {
    const key = this.dragging();
    if (!key) return;
    event.preventDefault();
    if (key === target.key) return;
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const below = event.clientY > box.top + box.height / 2;
    const list = this.stages();
    const moving = list.find((row) => row.key === key)!;
    const order = list.filter((row) => row.key !== key);
    order.splice(order.findIndex((row) => row.key === target.key) + (below ? 1 : 0), 0, moving);
    if (order.every((row, index) => row === list[index])) return;
    if (this.brokenLinks(order) > this.brokenLinks(list)) {
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'none';
      this.dragBlocked.set(true);
      return;
    }
    this.dragBlocked.set(false);
    this.stages.set(order);
  }

  protected dragEnd(): void {
    this.dragging.set(null);
    this.dragBlocked.set(false);
  }

  private brokenLinks(order: StageRow[]): number {
    const position = new Map(order.map((row, index) => [row.key, index]));
    let broken = 0;
    order.forEach((row, index) => {
      for (const date of [row.start, row.end]) {
        const above = date.rule === 'after_stage' ? position.get(date.stage) : undefined;
        if (above !== undefined && above >= index) broken++;
      }
    });
    return broken;
  }

  protected openHistory(): void {
    this.historyOpen.set(true);
    this.history.set(null);
    this.historyError.set('');
    this.setup.templateHistory(this.id()!).subscribe({
      next: (entries) => this.history.set(entries),
      error: (error: HttpErrorResponse) => this.historyError.set(errorMessage(error, 'Could not load the history.')),
    });
  }

  protected back(): void {
    this.router.navigate(['/parameters/project-templates']);
  }

  protected save(): void {
    this.tried.set(true);
    const name = this.name().trim();
    this.nameError.set(name ? '' : 'Enter the template name');
    this.typeError.set(this.typeId() ? '' : 'Choose the project type');
    if (!name || !this.typeId() || Object.keys(this.problems()).length) return;
    const rows = this.stages();
    const toDate = (date: RowDate) => ({
      rule: date.rule,
      days: ruleHasDays(date.rule) ? Number(date.days) : null,
      stage: date.rule === 'after_stage' ? rows.findIndex((row) => row.key === date.stage) : null,
    });
    const payload = {
      name,
      typeId: this.typeId(),
      status: this.status(),
      members: this.members().map((member) => ({ employeeId: member.employeeId, role: member.role?.trim() || null })),
      teamIds: this.teams().map((team) => team.id),
      stages: rows.map((row) => ({ name: row.name.trim(), start: toDate(row.start), end: toDate(row.end) })),
    };
    this.saving.set(true);
    this.error.set('');
    const request = this.isNew() ? this.setup.createTemplate(payload) : this.setup.updateTemplate(this.id()!, payload);
    request.subscribe({
      next: () => {
        this.saving.set(false);
        this.saved = true;
        this.back();
      },
      error: (error: HttpErrorResponse) => {
        this.saving.set(false);
        const message = errorMessage(error, "The change couldn't be saved. Try again");
        if (error.status === 409) this.nameError.set(message);
        else this.error.set(message);
      },
    });
  }

  private dateProblem(date: RowDate, rows: StageRow[], index: number): string | undefined {
    if (ruleHasDays(date.rule)) {
      const days = Number(date.days);
      const min = minDays(date.rule);
      if (date.days === '' || !Number.isInteger(days) || days < min || days > 365) {
        return min === 1 ? 'Enter the days, from 1 to 365' : 'Enter the days, from 0 to 365';
      }
    }
    if (date.rule === 'after_stage') {
      const target = rows.findIndex((row) => row.key === date.stage);
      if (target < 0 || target >= index) return 'Choose the stage';
      if (!hasEnd(rows, target)) return 'The chosen stage has no end';
    }
    return undefined;
  }

  private toRows(stages: TemplateStage[]): StageRow[] {
    const keys = stages.map(() => newKey());
    const toRow = (date: TemplateStage['start']): RowDate => ({
      rule: date.rule,
      days: date.days === null ? '' : String(date.days),
      stage: date.stage === null ? '' : (keys[date.stage] ?? ''),
    });
    return stages.map((stage, index) => ({ key: keys[index], name: stage.name, start: toRow(stage.start), end: toRow(stage.end) }));
  }
}
