import { Component, ElementRef, HostListener, inject, input, signal } from '@angular/core';
import { Columns3, GripVertical, LucideAngularModule } from 'lucide-angular';
import { TranslatePipe } from '../../../core/i18n/t.pipe';
import { ColumnSet } from './column-set';

@Component({
  selector: 'app-columns-menu',
  imports: [LucideAngularModule, TranslatePipe],
  templateUrl: './columns-menu.html',
  styleUrl: './columns-menu.css',
})
export class ColumnsMenu {
  readonly columns = input.required<ColumnSet>();

  private readonly host = inject(ElementRef<HTMLElement>);

  protected readonly ColumnsIcon = Columns3;
  protected readonly GripIcon = GripVertical;
  protected readonly open = signal(false);
  protected readonly dragging = signal<string | null>(null);
  protected readonly over = signal<string | null>(null);

  @HostListener('document:click', ['$event'])
  protected outside(event: MouseEvent): void {
    if (!this.host.nativeElement.contains(event.target as Node)) {
      this.open.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  protected escape(): void {
    this.open.set(false);
  }

  protected dragStart(event: DragEvent, key: string): void {
    this.dragging.set(key);
    event.dataTransfer?.setData('text/plain', key);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
    }
  }

  protected dragOver(event: DragEvent, key: string): void {
    if (this.dragging()) {
      event.preventDefault();
      this.over.set(key);
    }
  }

  protected drop(event: DragEvent, key: string): void {
    event.preventDefault();
    const moving = this.dragging();
    if (moving) {
      this.columns().move(moving, key);
    }
    this.dragEnd();
  }

  protected dragEnd(): void {
    this.dragging.set(null);
    this.over.set(null);
  }
}
