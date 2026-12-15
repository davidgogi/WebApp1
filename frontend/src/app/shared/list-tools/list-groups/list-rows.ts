import { Directive, input } from '@angular/core';

@Directive({ selector: 'ng-template[listRows]' })
export class ListRows<T> {
  readonly listRows = input.required<readonly T[]>();

  static ngTemplateContextGuard<T>(_directive: ListRows<T>, context: unknown): context is { $implicit: T[] } {
    return true;
  }
}
