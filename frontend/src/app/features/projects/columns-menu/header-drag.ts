import { signal } from '@angular/core';
import { ColumnSet } from './column-set';

export class HeaderDrag {
  readonly dragging = signal<string | null>(null);
  readonly target = signal<string | null>(null);
  readonly after = signal(false);

  constructor(private readonly columns: ColumnSet) {}

  start(event: DragEvent, key: string): void {
    event.stopPropagation();
    this.dragging.set(key);
    event.dataTransfer?.setData('application/x-column', key);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
    }
  }

  over(event: DragEvent, key: string): void {
    if (!this.dragging()) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.target.set(key);
    this.after.set(event.clientX > box.left + box.width / 2);
  }

  drop(event: DragEvent, key: string): void {
    const moving = this.dragging();
    if (!moving) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.columns.place(moving, key, this.after());
    this.end();
  }

  end(): void {
    this.dragging.set(null);
    this.target.set(null);
  }

  markBefore(key: string): boolean {
    return this.target() === key && !this.after() && this.dragging() !== key;
  }

  markAfter(key: string): boolean {
    return this.target() === key && this.after() && this.dragging() !== key;
  }
}
