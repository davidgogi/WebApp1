import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { Modal } from '../../../../shared/modal/modal';
import { OTHER_REASON, RequestReason } from '../../../../shared/request-reasons/reason.model';
import { ReasonService } from '../../../../shared/request-reasons/reason.service';

export interface Decision {
  reasonId: string;
  comment: string | null;
}

@Component({
  selector: 'app-decision-dialog',
  imports: [FormsModule, Modal, TranslatePipe],
  templateUrl: './decision-dialog.html',
  styleUrls: ['../../projects/cancel-dialog/cancel-dialog.css', './decision-dialog.css'],
})
export class DecisionDialog implements OnInit {
  readonly kind = input.required<'rejected' | 'lost'>();
  readonly code = input.required<string>();
  readonly name = input.required<string>();
  readonly busy = input(false);
  readonly confirmed = output<Decision>();
  readonly closed = output<void>();

  private readonly reasonService = inject(ReasonService);

  protected readonly other = OTHER_REASON;
  protected readonly reasons = signal<RequestReason[]>([]);
  protected readonly loadError = signal('');
  protected readonly reasonId = signal('');
  protected readonly comment = signal('');
  protected readonly touched = signal(false);

  protected readonly choices = computed(() => {
    const kind = this.kind() === 'rejected' ? 'rejection' : 'loss';
    return this.reasons()
      .filter((reason) => reason.kind === kind && reason.status === 'active')
      .sort((a, b) => a.position - b.position);
  });
  protected readonly needsComment = computed(() => this.reasonId() === OTHER_REASON);
  protected readonly reasonMissing = computed(() => this.touched() && !this.reasonId());
  protected readonly commentMissing = computed(() => this.touched() && this.needsComment() && !this.comment().trim());

  ngOnInit(): void {
    this.reasonService.list().subscribe({
      next: (reasons) => this.reasons.set(reasons),
      error: (error: HttpErrorResponse) =>
        this.loadError.set(typeof error.error?.message === 'string' ? error.error.message : 'Could not load the reasons.'),
    });
  }

  protected confirm(): void {
    this.touched.set(true);
    if (!this.reasonId() || (this.needsComment() && !this.comment().trim())) {
      return;
    }
    this.confirmed.emit({ reasonId: this.reasonId(), comment: this.comment().trim() || null });
  }
}
