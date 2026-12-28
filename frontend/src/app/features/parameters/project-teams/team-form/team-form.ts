import { HttpErrorResponse } from '@angular/common/http';
import { Component, HostListener, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { History, LucideAngularModule, Trash2 } from 'lucide-angular';
import { AuthService } from '../../../../core/auth/auth.service';
import { inModule, isAtLeast } from '../../../../core/auth/access';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { HasUnsavedChanges } from '../../../../core/unsaved-changes.guard';
import { SetupHistory } from '../../project-setup/setup-history/setup-history';
import { SetupHistoryEntry, SetupPerson, SetupStatus, TemplateOptions } from '../../project-setup/setup.model';
import { errorMessage, ProjectSetupService } from '../../project-setup/setup.service';

@Component({
  selector: 'app-team-form',
  imports: [FormsModule, LucideAngularModule, RouterLink, SetupHistory, TranslatePipe],
  templateUrl: './team-form.html',
  styleUrls: ['../../project-setup/setup.css'],
})
export class TeamForm implements OnInit, HasUnsavedChanges {
  readonly id = input<string>();

  private readonly setup = inject(ProjectSetupService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly DeleteIcon = Trash2;
  protected readonly HistoryIcon = History;

  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly nameError = signal('');
  protected readonly saving = signal(false);
  protected readonly title = signal('');
  protected readonly name = signal('');
  protected readonly status = signal<SetupStatus>('active');
  protected readonly members = signal<SetupPerson[]>([]);
  protected readonly options = signal<TemplateOptions | null>(null);
  protected readonly picking = signal(false);
  protected readonly historyOpen = signal(false);
  protected readonly history = signal<SetupHistoryEntry[] | null>(null);
  protected readonly historyError = signal('');

  private readonly baseline = signal('');
  private saved = false;
  private readonly snapshot = computed(() =>
    JSON.stringify([
      this.name().trim(),
      this.status(),
      this.members().map((member) => [member.employeeId, member.role?.trim() || null]),
    ]),
  );

  protected readonly isNew = computed(() => !this.id() || this.id() === 'new');
  protected readonly canEdit = computed(() => isAtLeast(inModule(this.auth.sessionUser(), 'projects'), 'module_admin'));
  protected readonly available = computed(() =>
    (this.options()?.people ?? []).filter((person) => !this.members().some((member) => member.employeeId === person.id)),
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
    this.setup.team(this.id()!).subscribe({
      next: (team) => {
        this.title.set(team.name);
        this.name.set(team.name);
        this.status.set(team.status);
        this.members.set(team.members);
        this.baseline.set(this.snapshot());
        this.loading.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.loading.set(false);
        this.error.set(errorMessage(error, 'Could not load the project team.'));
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

  protected addMember(employeeId: string): void {
    const person = this.options()?.people.find((entry) => entry.id === employeeId);
    if (person) {
      this.members.update((list) => [
        ...list,
        { employeeId: person.id, name: person.name, position: person.position, role: null, active: true },
      ]);
    }
    this.picking.set(false);
  }

  protected setRole(employeeId: string, role: string): void {
    this.members.update((list) => list.map((member) => (member.employeeId === employeeId ? { ...member, role } : member)));
  }

  protected removeMember(employeeId: string): void {
    this.members.update((list) => list.filter((member) => member.employeeId !== employeeId));
  }

  protected openHistory(): void {
    this.historyOpen.set(true);
    this.history.set(null);
    this.historyError.set('');
    this.setup.teamHistory(this.id()!).subscribe({
      next: (entries) => this.history.set(entries),
      error: (error: HttpErrorResponse) => this.historyError.set(errorMessage(error, 'Could not load the history.')),
    });
  }

  protected back(): void {
    this.router.navigate(['/parameters/project-teams']);
  }

  protected save(): void {
    const name = this.name().trim();
    this.nameError.set(name ? '' : 'Enter the team name');
    if (!name) return;
    const payload = {
      name,
      status: this.status(),
      members: this.members().map((member) => ({ employeeId: member.employeeId, role: member.role?.trim() || null })),
    };
    this.saving.set(true);
    this.error.set('');
    const request = this.isNew() ? this.setup.createTeam(payload) : this.setup.updateTeam(this.id()!, payload);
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
}
