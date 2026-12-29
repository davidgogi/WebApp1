import { WritableSignal, computed, effect, signal, untracked } from '@angular/core';
import { PagerState } from '../pager/pagination';

export interface FilterChoice {
  value: string;
  label: string;
  raw?: boolean;
}

export interface ListFilter {
  label: string;
  value: WritableSignal<any>;
  all?: string;
  allLabel?: string;
  choices: () => FilterChoice[];
  shown?: () => boolean;
  set?: (value: string) => void;
}

export interface GroupOption<T> {
  value: string;
  label: string;
  key: (row: T) => string | null | undefined;
  title?: (key: string) => string;
  translate?: boolean | ((key: string) => boolean);
  emptyTitle?: string;
  order?: 'alpha' | 'newest' | string[];
  shown?: () => boolean;
}

export interface RowGroup<T> {
  key: string;
  title: string;
  translate: boolean;
  rows: T[];
  shown: T[];
  hidden: number;
  pager: PagerState | null;
}

export interface GroupPaging {
  pageSize: number;
  sizes: readonly number[];
  resetOn?: () => unknown;
}

const GROUP_PAGE = 20;
const NONE = 'none';

export function monthKey(date: string | null | undefined): string | null {
  return date ? localDate(date).slice(0, 7) : null;
}

export function dayKey(date: string | null | undefined): string | null {
  return date ? localDate(date) : null;
}

export function monthTitle(key: string): string {
  const [year, month] = key.split('-');
  return `${month}.${year}`;
}

export function dayTitle(key: string): string {
  const [year, month, day] = key.split('-');
  return `${day}.${month}.${year}`;
}

function rank(order: string[], key: string): number {
  const index = order.indexOf(key.split(',')[0]);
  return index === -1 ? order.length : index;
}

function localDate(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value;
  }
  const date = new Date(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function isFilterActive(filter: ListFilter): boolean {
  return filter.value() !== (filter.all ?? '') && (filter.shown?.() ?? true);
}

export class ListGrouping<T> {
  readonly value: WritableSignal<string>;
  readonly collapsed: WritableSignal<string[]>;
  private readonly expanded = signal<string[]>([]);
  private readonly pageOf = signal<Record<string, number>>({});
  private readonly sizeOf = signal<Record<string, number>>({});

  readonly choices = computed(() => [
    { value: NONE, label: 'No grouping' },
    ...this.options.filter((option) => option.shown?.() ?? true).map(({ value, label }) => ({ value, label })),
  ]);

  readonly active = computed(() => {
    const value = this.value();
    return this.options.find((option) => option.value === value && (option.shown?.() ?? true)) ?? null;
  });

  readonly groups = computed<RowGroup<T>[]>(() => {
    const option = this.active();
    if (!option) {
      return [];
    }
    const buckets = new Map<string, T[]>();
    for (const row of this.rows()) {
      const key = option.key(row) ?? '';
      buckets.set(key, [...(buckets.get(key) ?? []), row]);
    }
    const expanded = this.expanded();
    const pages = this.pageOf();
    const sizes = this.sizeOf();
    const groups = [...buckets.entries()].map(([key, rows]) => {
      let shown = expanded.includes(key) ? rows : rows.slice(0, GROUP_PAGE);
      let pager: PagerState | null = null;
      if (this.paging) {
        const size = sizes[key] ?? this.paging.pageSize;
        const pageCount = Math.max(1, Math.ceil(rows.length / size));
        const current = Math.min(pages[key] ?? 1, pageCount);
        shown = rows.slice((current - 1) * size, current * size);
        if (rows.length >= this.paging.pageSize) {
          pager = {
            pageSize: () => size,
            current: () => current,
            pageCount: () => pageCount,
            goTo: (page) => this.pageOf.update((all) => ({ ...all, [key]: Math.min(Math.max(1, page), pageCount) })),
            setPageSize: (next) => {
              this.sizeOf.update((all) => ({ ...all, [key]: next }));
              this.pageOf.update((all) => ({ ...all, [key]: 1 }));
            },
          };
        }
      }
      return {
        key,
        title: key ? (option.title?.(key) ?? key) : (option.emptyTitle ?? 'Not set'),
        translate: !key || (typeof option.translate === 'function' ? option.translate(key) : !!option.translate),
        rows,
        shown,
        hidden: this.paging ? 0 : rows.length - shown.length,
        pager,
      };
    });
    const order = option.order ?? 'alpha';
    return groups.sort((a, b) => {
      if (!a.key || !b.key) {
        return a.key ? -1 : b.key ? 1 : 0;
      }
      if (Array.isArray(order)) {
        return rank(order, a.key) - rank(order, b.key) || a.key.localeCompare(b.key);
      }
      if (order === 'newest') {
        return b.key.localeCompare(a.key);
      }
      return a.title.localeCompare(b.title);
    });
  });

  constructor(
    private readonly id: string,
    private readonly options: GroupOption<T>[],
    private readonly rows: () => T[],
    defaultValue = NONE,
    readonly paging: GroupPaging | null = null,
  ) {
    const stored = localStorage.getItem(`groupBy:${id}`);
    this.value = signal(stored && (stored === NONE || options.some((o) => o.value === stored)) ? stored : defaultValue);
    this.collapsed = signal(this.storedCollapsed(this.value()));
    effect(() => localStorage.setItem(`groupBy:${this.id}`, this.value()));
    effect(() => localStorage.setItem(`groupBy:${this.id}:collapsed:${this.value()}`, JSON.stringify(this.collapsed())));
    const resetOn = paging?.resetOn;
    if (resetOn) {
      effect(() => {
        resetOn();
        untracked(() => this.pageOf.set({}));
      });
    }
  }

  set(value: string): void {
    this.value.set(value);
    this.collapsed.set(this.storedCollapsed(value));
    this.expanded.set([]);
    this.pageOf.set({});
    this.sizeOf.set({});
  }

  isCollapsed(key: string): boolean {
    return this.collapsed().includes(key);
  }

  toggle(key: string): void {
    this.collapsed.update((keys) => (keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key]));
  }

  showAll(key: string): void {
    this.expanded.update((keys) => [...keys, key]);
  }

  private storedCollapsed(value: string): string[] {
    try {
      const stored = JSON.parse(localStorage.getItem(`groupBy:${this.id}:collapsed:${value}`) ?? '[]');
      return Array.isArray(stored) ? stored : [];
    } catch {
      return [];
    }
  }
}
