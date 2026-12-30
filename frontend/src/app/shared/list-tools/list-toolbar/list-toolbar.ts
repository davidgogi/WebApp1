import { Component, WritableSignal, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Filter, LucideAngularModule, Search, X } from 'lucide-angular';
import { TranslatePipe } from '../../../core/i18n/t.pipe';
import { ListFilter, ListGrouping, isFilterActive } from '../list-tools';

@Component({
  selector: 'app-list-toolbar',
  imports: [FormsModule, LucideAngularModule, TranslatePipe],
  templateUrl: './list-toolbar.html',
  styleUrl: './list-toolbar.css',
})
export class ListToolbar {
  readonly search = input<WritableSignal<string> | null>(null);
  readonly placeholder = input('Search…');
  readonly searchWidth = input(300);
  readonly filters = input<ListFilter[]>([]);
  readonly grouping = input<ListGrouping<any> | null>(null);
  readonly extraActive = input(false);
  readonly cleared = output<void>();

  protected readonly SearchIcon = Search;
  protected readonly FilterIcon = Filter;
  protected readonly XIcon = X;
  protected readonly open = signal(false);

  protected readonly shownFilters = computed(() => this.filters().filter((filter) => filter.shown?.() ?? true));
  protected readonly chips = computed(() =>
    this.shownFilters()
      .filter(isFilterActive)
      .map((filter) => {
        const choice = filter.choices().find((c) => c.value === filter.value());
        return { filter, label: choice?.label ?? filter.value(), raw: !!choice?.raw };
      }),
  );
  protected readonly anything = computed(() => this.chips().length > 0 || !!this.search()?.() || this.extraActive());

  protected change(filter: ListFilter, value: string): void {
    if (filter.set) {
      filter.set(value);
    } else {
      filter.value.set(value);
    }
  }

  protected removeChip(filter: ListFilter): void {
    this.change(filter, filter.all ?? '');
  }

  protected clear(): void {
    this.search()?.set('');
    for (const filter of this.filters()) {
      filter.value.set(filter.all ?? '');
    }
    this.cleared.emit();
  }
}
