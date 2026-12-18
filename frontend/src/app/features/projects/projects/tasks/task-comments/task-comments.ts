import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, HostListener, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { Ellipsis, LucideAngularModule } from 'lucide-angular';
import { Observable } from 'rxjs';
import { I18nService } from '../../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../../core/i18n/t.pipe';
import { TaskComment, TaskPerson } from '../task.model';
import { TaskService } from '../task.service';
import { TaskStore } from '../task-store';

interface Piece {
  text: string;
  mention: boolean;
}

const MENTION = /(?:^|\s)@([^@\n]{0,40})$/;

@Component({
  selector: 'app-task-comments',
  imports: [DatePipe, LucideAngularModule, TranslatePipe],
  templateUrl: './task-comments.html',
  styleUrl: './task-comments.css',
})
export class TaskComments {
  readonly taskId = input.required<string>();

  protected readonly store = inject(TaskStore);
  private readonly service = inject(TaskService);
  private readonly i18n = inject(I18nService);
  private readonly box = viewChild<ElementRef<HTMLTextAreaElement>>('box');

  protected readonly MenuIcon = Ellipsis;

  protected readonly comments = signal<TaskComment[] | null>(null);
  protected readonly error = signal('');
  protected readonly text = signal('');
  protected readonly editing = signal<string | null>(null);
  protected readonly editText = signal('');
  protected readonly menuFor = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly mention = signal<string | null>(null);

  protected readonly suggestions = computed(() => {
    const words = this.mention()?.toLocaleLowerCase();
    return words === undefined ? [] : this.store.people().filter((person) => person.name.toLocaleLowerCase().startsWith(words));
  });

  constructor() {
    effect(() => {
      const taskId = this.taskId();
      untracked(() => {
        this.comments.set(null);
        this.error.set('');
        this.text.set('');
        this.editing.set(null);
        this.mention.set(null);
        this.service.comments(this.store.project()!.id, taskId).subscribe({
          next: (comments) => {
            if (this.taskId() === taskId) this.comments.set(comments);
          },
          error: (error: HttpErrorResponse) => this.error.set(this.store.messageOf(error)),
        });
      });
    });
  }

  @HostListener('document:click')
  protected closeMenu(): void {
    this.menuFor.set(null);
  }

  protected pieces(text: string): Piece[] {
    const names = this.store.people().map((person) => `@${person.name}`);
    const pieces: Piece[] = [];
    let rest = text;
    while (rest) {
      const next = names
        .map((name) => ({ name, at: rest.indexOf(name) }))
        .filter((found) => found.at >= 0)
        .sort((a, b) => a.at - b.at || b.name.length - a.name.length)[0];
      if (!next) {
        pieces.push({ text: rest, mention: false });
        break;
      }
      if (next.at) pieces.push({ text: rest.slice(0, next.at), mention: false });
      pieces.push({ text: next.name, mention: true });
      rest = rest.slice(next.at + next.name.length);
    }
    return pieces;
  }

  protected typed(event: Event): void {
    const field = event.target as HTMLTextAreaElement;
    this.text.set(field.value);
    this.mention.set(MENTION.exec(field.value.slice(0, field.selectionStart))?.[1] ?? null);
  }

  protected insert(person: TaskPerson): void {
    const field = this.box()!.nativeElement;
    const before = field.value.slice(0, field.selectionStart);
    const start = before.lastIndexOf('@');
    const head = `${before.slice(0, start)}@${person.name} `;
    this.text.set(head + field.value.slice(field.selectionStart));
    this.mention.set(null);
    setTimeout(() => {
      field.focus();
      field.setSelectionRange(head.length, head.length);
    });
  }

  protected escape(event: Event): void {
    if (this.mention() !== null) {
      event.stopPropagation();
      this.mention.set(null);
    }
  }

  protected openMenu(event: Event, comment: TaskComment): void {
    event.stopPropagation();
    this.menuFor.set(this.menuFor() === comment.id ? null : comment.id);
  }

  protected send(): void {
    const text = this.text().trim();
    if (!text || this.busy()) return;
    this.run(this.service.addComment(this.projectId(), this.taskId(), text), () => this.text.set(''));
  }

  protected startEdit(comment: TaskComment): void {
    this.menuFor.set(null);
    this.editing.set(comment.id);
    this.editText.set(comment.text);
  }

  protected saveEdit(): void {
    const id = this.editing();
    const text = this.editText().trim();
    if (!id || !text || this.busy()) return;
    this.run(this.service.updateComment(this.projectId(), this.taskId(), id, text), () => this.editing.set(null));
  }

  protected cancelEdit(event: Event): void {
    event.stopPropagation();
    this.editing.set(null);
  }

  protected remove(comment: TaskComment): void {
    this.menuFor.set(null);
    if (!this.i18n.confirm('Delete this comment?')) return;
    this.run(this.service.removeComment(this.projectId(), this.taskId(), comment.id));
  }

  private projectId(): string {
    return this.store.project()!.id;
  }

  private run(request: Observable<TaskComment[]>, done?: () => void): void {
    const taskId = this.taskId();
    this.busy.set(true);
    this.error.set('');
    request.subscribe({
      next: (comments) => {
        this.busy.set(false);
        this.store.setComments(taskId, comments.length);
        if (this.taskId() !== taskId) return;
        this.comments.set(comments);
        done?.();
      },
      error: (error: HttpErrorResponse) => {
        this.busy.set(false);
        this.error.set(this.store.messageOf(error));
      },
    });
  }
}
