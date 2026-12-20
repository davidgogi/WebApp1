import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { DateInput } from '../../../../shared/date-input/date-input';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Check, LucideAngularModule, PenLine, Plus, Trash2, X } from 'lucide-angular';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { Project, ProjectStage, STAGE_NOTES } from '../project.model';
import { ProjectService } from '../project.service';

const NEW_ROW = 'new';

@Component({
  selector: 'app-project-stages',
  imports: [DateInput, DatePipe, NgTemplateOutlet, FormsModule, LucideAngularModule, TranslatePipe],
  templateUrl: './project-stages.html',
  styleUrl: './project-stages.css',
})
export class ProjectStages {
  readonly project = input.required<Project>();
  readonly changed = output<Project>();

  private readonly projectService = inject(ProjectService);
  private readonly i18n = inject(I18nService);

  protected readonly PlusIcon = Plus;
  protected readonly EditIcon = PenLine;
  protected readonly DeleteIcon = Trash2;
  protected readonly CheckIcon = Check;
  protected readonly XIcon = X;
  protected readonly NEW_ROW = NEW_ROW;
  protected readonly notes = STAGE_NOTES;

  protected readonly editingId = signal<string | null>(null);
  protected readonly name = signal('');
  protected readonly startDate = signal('');
  protected readonly endDate = signal('');
  protected readonly error = signal('');
  protected readonly busy = signal(false);

  protected outside(stage: ProjectStage): boolean {
    const { startDate, endDate } = this.project();
    return [stage.startDate, stage.endDate].some(
      (date) => !!date && (date < startDate || (!!endDate && date > endDate)),
    );
  }

  protected startAdd(): void {
    this.begin(NEW_ROW, '', '', '');
  }

  protected startEdit(stage: ProjectStage): void {
    this.begin(stage.id, stage.name, stage.startDate ?? '', stage.endDate ?? '');
  }

  protected cancel(): void {
    this.editingId.set(null);
    this.error.set('');
  }

  protected save(): void {
    const id = this.editingId();
    const name = this.name().trim();
    if (!id) return;
    if (!name) {
      this.error.set('Enter the stage name');
      return;
    }
    if (this.startDate() && this.endDate() && this.endDate() < this.startDate()) {
      this.error.set("Stage end can't be earlier than start");
      return;
    }
    const payload = { name, startDate: this.startDate() || null, endDate: this.endDate() || null };
    const project = this.project();
    this.run(
      id === NEW_ROW
        ? this.projectService.addStage(project.id, payload)
        : this.projectService.updateStage(project.id, id, payload),
    );
  }

  protected remove(stage: ProjectStage): void {
    if (!this.i18n.confirm('Delete the stage "{name}"?', { name: stage.name })) return;
    this.run(this.projectService.removeStage(this.project().id, stage.id));
  }

  private begin(id: string, name: string, start: string, end: string): void {
    this.editingId.set(id);
    this.name.set(name);
    this.startDate.set(start);
    this.endDate.set(end);
    this.error.set('');
    setTimeout(() => document.getElementById('stageName')?.focus());
  }

  private run(request: ReturnType<ProjectService['addStage']>): void {
    this.busy.set(true);
    this.error.set('');
    request.subscribe({
      next: (project) => {
        this.busy.set(false);
        this.editingId.set(null);
        this.changed.emit(project);
      },
      error: (error: HttpErrorResponse) => {
        this.busy.set(false);
        const message = error.error?.message;
        this.error.set(Array.isArray(message) ? message.join(', ') : typeof message === 'string' ? message : "The change couldn't be saved. Try again");
      },
    });
  }
}
