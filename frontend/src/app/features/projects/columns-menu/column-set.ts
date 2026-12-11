import { computed, effect, signal } from '@angular/core';

export interface ColumnChoice {
  key: string;
  label: string;
  shown: boolean;
  locked?: boolean;
  allowed?: () => boolean;
}

interface Stored {
  key: string;
  shown: boolean;
}

export class ColumnSet {
  private readonly byKey: Map<string, ColumnChoice>;
  private readonly state = signal<Stored[]>([]);

  readonly choices = computed(() =>
    this.state()
      .map((entry) => ({ ...this.byKey.get(entry.key)!, shown: entry.shown }))
      .filter((column) => column.allowed?.() ?? true),
  );

  readonly visible = computed(() => this.choices().filter((column) => column.shown || column.locked));

  constructor(
    private readonly storageKey: string,
    private readonly defaults: ColumnChoice[],
  ) {
    this.byKey = new Map(defaults.map((column) => [column.key, column]));
    this.state.set(this.restore());
    effect(() => localStorage.setItem(this.storageKey, JSON.stringify(this.state())));
  }

  isShown(key: string): boolean {
    return this.visible().some((column) => column.key === key);
  }

  toggle(key: string): void {
    if (this.byKey.get(key)?.locked) {
      return;
    }
    this.state.update((list) => list.map((entry) => (entry.key === key ? { ...entry, shown: !entry.shown } : entry)));
  }

  move(key: string, beforeKey: string): void {
    if (key === beforeKey) {
      return;
    }
    this.state.update((list) => {
      const moving = list.find((entry) => entry.key === key);
      if (!moving) {
        return list;
      }
      const rest = list.filter((entry) => entry.key !== key);
      const at = rest.findIndex((entry) => entry.key === beforeKey);
      rest.splice(at < 0 ? rest.length : at, 0, moving);
      return rest;
    });
  }

  place(key: string, targetKey: string, after: boolean): void {
    if (key === targetKey) {
      return;
    }
    this.state.update((list) => {
      const moving = list.find((entry) => entry.key === key);
      if (!moving) {
        return list;
      }
      const rest = list.filter((entry) => entry.key !== key);
      const at = rest.findIndex((entry) => entry.key === targetKey);
      rest.splice(at < 0 ? rest.length : at + (after ? 1 : 0), 0, moving);
      return rest;
    });
  }

  reset(): void {
    this.state.set(this.defaults.map(({ key, shown }) => ({ key, shown })));
  }

  private restore(): Stored[] {
    const fallback = this.defaults.map(({ key, shown }) => ({ key, shown }));
    try {
      const saved = JSON.parse(localStorage.getItem(this.storageKey) ?? 'null') as Stored[] | null;
      if (!Array.isArray(saved)) {
        return fallback;
      }
      const known = saved.filter((entry) => this.byKey.has(entry.key));
      const missing = fallback.filter((entry) => !known.some((saved) => saved.key === entry.key));
      return [...known, ...missing];
    } catch {
      return fallback;
    }
  }
}
