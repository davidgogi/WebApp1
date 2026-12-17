import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { LucideAngularModule, PenLine, Plus, Trash2 } from 'lucide-angular';
import { AuthService } from '../../../../core/auth/auth.service';
import { inModule, isAtLeast } from '../../../../core/auth/access';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { Modal } from '../../../../shared/modal/modal';
import { ProjectTeam } from '../../project-setup/setup.model';
import { errorMessage, ProjectSetupService } from '../../project-setup/setup.service';

const TOAST_MS = 4000;

@Component({
  selector: 'app-teams-list',
  imports: [LucideAngularModule, Modal, TranslatePipe],
  templateUrl: './teams-list.html',
  styleUrls: ['../../project-setup/setup.css'],
})
export class TeamsList implements OnInit {
  private readonly setup = inject(ProjectSetupService);
  private readonly i18n = inject(I18nService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly PlusIcon = Plus;
  protected readonly EditIcon = PenLine;
  protected readonly DeleteIcon = Trash2;

  protected readonly teams = signal<ProjectTeam[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly deleting = signal<ProjectTeam | null>(null);
  protected readonly toast = signal('');
  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly isAdmin = computed(() => isAtLeast(inModule(this.auth.sessionUser(), 'projects'), 'module_admin'));

  ngOnInit(): void {
    this.setup.teams().subscribe({
      next: (teams) => {
        this.teams.set(teams);
        this.loading.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.loading.set(false);
        this.error.set(errorMessage(error, 'Could not load the project teams.'));
      },
    });
  }

  protected open(team: ProjectTeam | null): void {
    this.router.navigate(['/parameters/project-teams', team ? team.id : 'new']);
  }

  protected memberText(team: ProjectTeam): string {
    return this.i18n.t(team.members.length === 1 ? '1 member' : '{n} members', { n: team.members.length });
  }

  protected templateText(team: ProjectTeam): string {
    if (!team.templateCount) return '—';
    return this.i18n.t(team.templateCount === 1 ? '1 template' : '{n} templates', { n: team.templateCount });
  }

  protected toggle(event: Event, team: ProjectTeam): void {
    event.stopPropagation();
    const status = team.status === 'active' ? 'inactive' : 'active';
    this.replace({ ...team, status });
    this.busy.set(true);
    this.setup.setTeamStatus(team.id, status).subscribe({
      next: (saved) => {
        this.busy.set(false);
        this.replace(saved);
        this.showToast(this.i18n.t(status === 'active' ? 'Team "{name}" activated' : 'Team "{name}" deactivated', { name: saved.name }));
      },
      error: (error: HttpErrorResponse) => {
        this.busy.set(false);
        this.replace(team);
        this.error.set(errorMessage(error, "The change couldn't be saved. Try again"));
      },
    });
  }

  protected askDelete(event: Event, team: ProjectTeam): void {
    event.stopPropagation();
    this.deleting.set(team);
  }

  protected remove(): void {
    const team = this.deleting();
    if (!team) return;
    this.busy.set(true);
    this.setup.removeTeam(team.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.teams.update((list) => list.filter((entry) => entry.id !== team.id));
        this.deleting.set(null);
      },
      error: (error: HttpErrorResponse) => {
        this.busy.set(false);
        this.deleting.set(null);
        this.error.set(errorMessage(error, "The change couldn't be saved. Try again"));
      },
    });
  }

  private replace(saved: ProjectTeam): void {
    this.teams.update((list) => list.map((team) => (team.id === saved.id ? saved : team)));
  }

  private showToast(text: string): void {
    clearTimeout(this.toastTimer);
    this.toast.set(text);
    this.toastTimer = setTimeout(() => this.toast.set(''), TOAST_MS);
  }
}
