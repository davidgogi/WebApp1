import { Component, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { Modal } from '../../../../shared/modal/modal';

export interface CancelTarget {
  code: string;
  name: string;
}

@Component({
  selector: 'app-cancel-dialog',
  imports: [FormsModule, Modal, TranslatePipe],
  templateUrl: './cancel-dialog.html',
  styleUrl: './cancel-dialog.css',
})
export class CancelDialog {
  readonly projects = input.required<CancelTarget[]>();
  readonly busy = input(false);
  readonly confirmed = output<string>();
  readonly closed = output<void>();

  protected readonly reason = signal('');
  protected readonly touched = signal(false);

  protected confirm(): void {
    this.touched.set(true);
    const reason = this.reason().trim();
    if (reason) {
      this.confirmed.emit(reason);
    }
  }
}
