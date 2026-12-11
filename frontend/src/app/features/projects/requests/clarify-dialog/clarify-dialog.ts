import { Component, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { Modal } from '../../../../shared/modal/modal';

@Component({
  selector: 'app-clarify-dialog',
  imports: [FormsModule, Modal, TranslatePipe],
  templateUrl: './clarify-dialog.html',
  styleUrl: '../../projects/cancel-dialog/cancel-dialog.css',
})
export class ClarifyDialog {
  readonly code = input.required<string>();
  readonly name = input.required<string>();
  readonly busy = input(false);
  readonly confirmed = output<string>();
  readonly closed = output<void>();

  protected readonly note = signal('');
  protected readonly touched = signal(false);

  protected confirm(): void {
    this.touched.set(true);
    const note = this.note().trim();
    if (note) {
      this.confirmed.emit(note);
    }
  }
}
