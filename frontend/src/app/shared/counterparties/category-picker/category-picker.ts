import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LucideAngularModule, Plus } from 'lucide-angular';
import { TranslatePipe } from '../../../core/i18n/t.pipe';
import { CounterpartyCategory } from '../counterparty.model';
import { CounterpartyService } from '../counterparty.service';

@Component({
  selector: 'app-category-picker',
  imports: [FormsModule, LucideAngularModule, TranslatePipe],
  templateUrl: './category-picker.html',
  styleUrl: './category-picker.css',
})
export class CategoryPicker implements OnInit {
  private readonly counterpartyService = inject(CounterpartyService);

  readonly value = model<string>('');
  readonly inputId = input('counterpartyCategory');

  protected readonly PlusIcon = Plus;
  protected readonly categories = signal<CounterpartyCategory[]>([]);
  protected readonly options = computed(() =>
    this.categories().filter((category) => category.status === 'active' || category.id === this.value()),
  );
  protected readonly adding = signal(false);
  protected readonly newName = signal('');
  protected readonly error = signal('');
  protected readonly saving = signal(false);

  ngOnInit(): void {
    this.counterpartyService.categoryList().subscribe({
      next: (categories) => this.categories.set(categories),
      error: () => this.categories.set([]),
    });
  }

  protected open(): void {
    this.adding.set(true);
    this.newName.set('');
    this.error.set('');
    setTimeout(() => document.getElementById(`${this.inputId()}New`)?.focus());
  }

  protected close(): void {
    this.adding.set(false);
    this.error.set('');
  }

  protected add(): void {
    const name = this.newName().trim();
    if (!name) {
      this.error.set('Enter the category name');
      return;
    }
    this.saving.set(true);
    this.counterpartyService.createCategory(name).subscribe({
      next: (category) => {
        this.saving.set(false);
        this.categories.update((list) => [...list, category].sort((a, b) => a.name.localeCompare(b.name)));
        this.value.set(category.id);
        this.adding.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.saving.set(false);
        const message = error.error?.message;
        this.error.set(
          Array.isArray(message) ? message.join(', ') : typeof message === 'string' ? message : 'Could not add the category.',
        );
      },
    });
  }
}
