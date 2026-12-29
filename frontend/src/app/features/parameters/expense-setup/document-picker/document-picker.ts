import { Component, ElementRef, computed, inject, input, model, signal } from '@angular/core';
import { ChevronDown, LucideAngularModule } from 'lucide-angular';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { DocumentTypeRef } from '../expense-setup.model';

@Component({
  selector: 'app-document-picker',
  imports: [LucideAngularModule, TranslatePipe],
  host: {
    class: 'document-picker',
    '(document:click)': 'outside($event)',
    '(document:keydown.escape)': 'open.set(false)',
    '(window:resize)': 'open.set(false)',
    '(window:scroll)': 'open.set(false)',
  },
  template: `
    <button
      type="button"
      class="text-input document-picker__button"
      [attr.aria-expanded]="open()"
      [attr.aria-label]="'Required documents' | t"
      (click)="toggle($event)"
    >
      <span class="document-picker__text" [class.muted]="!selected().length">{{ summary() }}</span>
      <lucide-icon [img]="ChevronIcon" [size]="14"></lucide-icon>
    </button>
    @if (open()) {
      <div class="document-picker__panel" role="listbox" aria-multiselectable="true" [style.top.px]="top()" [style.left.px]="left()" [style.width.px]="width()">
        @for (option of options(); track option.id) {
          <label class="document-picker__option">
            <input type="checkbox" [checked]="value().includes(option.id)" (change)="flip(option.id)" />
            <span>{{ option.name }}{{ option.status === 'inactive' ? ' (' + ('inactive' | t) + ')' : '' }}</span>
          </label>
        } @empty {
          <p class="muted document-picker__empty">{{ 'No active document types yet' | t }}</p>
        }
      </div>
    }
  `,
  styles: `
    :host { display: block; }
    .document-picker__button { display: flex; align-items: center; justify-content: space-between; gap: 6px; width: 100%; text-align: left; cursor: pointer; }
    .document-picker__text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .document-picker__panel { position: fixed; z-index: 50; display: grid; max-height: 260px; overflow-y: auto; padding: 4px 0; background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); box-shadow: 0 8px 24px rgba(15, 23, 42, 0.16); }
    .document-picker__option { display: flex; align-items: center; gap: 8px; padding: 5px 10px; cursor: pointer; }
    .document-picker__option:hover { background: var(--surface-muted); }
    .document-picker__empty { margin: 0; padding: 6px 10px; }
  `,
})
export class DocumentPicker {
  private readonly host = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
  private readonly i18n = inject(I18nService);

  readonly types = input<DocumentTypeRef[]>([]);
  readonly selected = input<DocumentTypeRef[]>([]);
  readonly value = model<string[]>([]);

  protected readonly ChevronIcon = ChevronDown;
  protected readonly open = signal(false);
  protected readonly top = signal(0);
  protected readonly left = signal(0);
  protected readonly width = signal(0);

  protected readonly options = computed(() => {
    const active = this.types().filter((type) => type.status === 'active');
    const kept = this.selected().filter((type) => !active.some((entry) => entry.id === type.id));
    return [...active, ...kept].sort((a, b) => a.name.localeCompare(b.name));
  });

  protected readonly summary = computed(() => {
    this.i18n.language();
    const names = this.options()
      .filter((option) => this.value().includes(option.id))
      .map((option) => option.name);
    return names.length ? names.join(', ') : this.i18n.t('None');
  });

  toggle(event: MouseEvent): void {
    event.stopPropagation();
    if (this.open()) {
      this.open.set(false);
      return;
    }
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.top.set(rect.bottom + 2);
    this.left.set(rect.left);
    this.width.set(rect.width);
    this.open.set(true);
  }

  outside(event: MouseEvent): void {
    if (this.open() && !this.host.contains(event.target as Node)) {
      this.open.set(false);
    }
  }

  flip(id: string): void {
    this.value.update((ids) => (ids.includes(id) ? ids.filter((entry) => entry !== id) : [...ids, id]));
  }
}
