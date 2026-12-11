import { Component, input, output } from '@angular/core';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { Modal } from '../../../../shared/modal/modal';

@Component({
  selector: 'app-delete-dialog',
  imports: [Modal, TranslatePipe],
  template: `
    <app-modal [open]="true" [title]="'Delete the request' | t" (closed)="closed.emit()">
      <div class="cancel-dialog">
        <p>{{ 'Request {code} "{name}" will be deleted. A deleted request can\\'t be restored.' | t: { code: code(), name: name() } }}</p>
        <div class="cancel-dialog__actions">
          <button type="button" class="button button--secondary" [disabled]="busy()" (click)="closed.emit()">
            {{ 'Close' | t }}
          </button>
          <button type="button" class="button button--danger-outline" [disabled]="busy()" (click)="confirmed.emit()">
            {{ 'Delete' | t }}
          </button>
        </div>
      </div>
    </app-modal>
  `,
  styleUrl: '../../projects/cancel-dialog/cancel-dialog.css',
})
export class DeleteDialog {
  readonly code = input.required<string>();
  readonly name = input.required<string>();
  readonly busy = input(false);
  readonly confirmed = output<void>();
  readonly closed = output<void>();
}
