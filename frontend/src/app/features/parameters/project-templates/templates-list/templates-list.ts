import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { LucideAngularModule, PenLine, Plus, Trash2 } from 'lucide-angular';
import { AuthService } from '../../../../core/auth/auth.service';
import { inModule, isAtLeast } from '../../../../core/auth/access';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { Modal } from '../../../../shared/modal/modal';
import { ProjectTemplate } from '../../project-setup/setup.model';
import { errorMessage, ProjectSetupService } from '../../project-setup/setup.service';

const TOAST_MS = 4000;

@Component({
  selector: 'app-templates-list',
  imports: [LucideAngularModule, Modal, TranslatePipe],
  templateUrl: './templates-list.html',
  styleUrls: ['../../project-setup/setup.css'],
})
export class TemplatesList implements OnInit {
  private readonly setup = inject(ProjectSetupService);
  private readonly i18n = inject(I18nService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly PlusIcon = Plus;
  protected readonly EditIcon = PenLine;
  protected readonly DeleteIcon = Trash2;

  protected readonly templates = signal<ProjectTemplate[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly deleting = signal<ProjectTemplate | null>(null);
  protected readonly toast = signal('');
  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly isAdmin = computed(() => isAtLeast(inModule(this.auth.sessionUser(), 'projects'), 'module_admin'));

  ngOnInit(): void {
    this.setup.templates().subscribe({
      next: (templates) => {
        this.templates.set(templates);
        this.loading.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.loading.set(false);
        this.error.set(errorMessage(error, 'Could not load the project templates.'));
      },
    });
  }

  protected open(template: ProjectTemplate | null): void {
    this.router.navigate(['/parameters/project-templates', template ? template.id : 'new']);
  }

  protected memberText(template: ProjectTemplate): string {
    if (!template.memberCount) return '—';
    return this.i18n.t(template.memberCount === 1 ? '1 member' : '{n} members', { n: template.memberCount });
  }

  protected stageText(template: ProjectTemplate): string {
    if (!template.stages.length) return '—';
    return this.i18n.t(template.stages.length === 1 ? '1 stage' : '{n} stages', { n: template.stages.length });
  }

  protected toggle(event: Event, template: ProjectTemplate): void {
    event.stopPropagation();
    const status = template.status === 'active' ? 'inactive' : 'active';
    this.replace({ ...template, status });
    this.busy.set(true);
    this.setup.setTemplateStatus(template.id, status).subscribe({
      next: (saved) => {
        this.busy.set(false);
        this.replace(saved);
        this.showToast(this.i18n.t(status === 'active' ? 'Template "{name}" activated' : 'Template "{name}" deactivated', { name: saved.name }));
      },
      error: (error: HttpErrorResponse) => {
        this.busy.set(false);
        this.replace(template);
        this.error.set(errorMessage(error, "The change couldn't be saved. Try again"));
      },
    });
  }

  protected askDelete(event: Event, template: ProjectTemplate): void {
    event.stopPropagation();
    this.deleting.set(template);
  }

  protected remove(): void {
    const template = this.deleting();
    if (!template) return;
    this.busy.set(true);
    this.setup.removeTemplate(template.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.templates.update((list) => list.filter((entry) => entry.id !== template.id));
        this.deleting.set(null);
      },
      error: (error: HttpErrorResponse) => {
        this.busy.set(false);
        this.deleting.set(null);
        this.error.set(errorMessage(error, "The change couldn't be saved. Try again"));
      },
    });
  }

  private replace(saved: ProjectTemplate): void {
    this.templates.update((list) => list.map((template) => (template.id === saved.id ? saved : template)));
  }

  private showToast(text: string): void {
    clearTimeout(this.toastTimer);
    this.toast.set(text);
    this.toastTimer = setTimeout(() => this.toast.set(''), TOAST_MS);
  }
}
