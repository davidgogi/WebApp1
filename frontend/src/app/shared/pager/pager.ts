import { Component, input } from '@angular/core';
import { PAGE_SIZES, PagerState } from './pagination';
import { TranslatePipe } from '../../core/i18n/t.pipe';

@Component({
  selector: 'app-pager',
  imports: [TranslatePipe],
  templateUrl: './pager.html',
  styleUrl: './pager.css',
})
export class Pager {
  readonly pagination = input.required<PagerState>();
  readonly sizes = input<readonly number[]>(PAGE_SIZES);

  protected changeSize(event: Event): void {
    this.pagination().setPageSize(Number((event.target as HTMLSelectElement).value));
  }
}
