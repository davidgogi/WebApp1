import { DestroyRef, inject, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { CounterpartyService } from './counterparty.service';
import { OrganizationType } from './counterparty.model';

export const normalizeCode = (value: string) => value.replace(/\s+/g, '').toUpperCase();

export function codeProblem(code: string): string {
  if (!code) {
    return 'The identification code is required.';
  }
  return /^[A-Z0-9]{1,30}$/.test(code) ? '' : 'The identification code has up to 30 letters and digits.';
}

export function georgianCodeHint(code: string, type: OrganizationType): string {
  if (!/^\d+$/.test(code)) {
    return '';
  }
  if (type === 'company' && code.length !== 9) {
    return 'A Georgian company code has 9 digits. Check it if this is a Georgian company.';
  }
  if (type === 'individual' && code.length !== 11) {
    return 'A Georgian personal ID has 11 digits. Check it if this is a Georgian citizen.';
  }
  return '';
}

export class CodeOwnerCheck {
  readonly owner = signal<string | null>(null);
  private readonly service = inject(CounterpartyService);
  private timer?: ReturnType<typeof setTimeout>;
  private request?: Subscription;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  check(raw: string, exceptId?: string): void {
    this.stop();
    this.owner.set(null);
    const code = normalizeCode(raw);
    if (codeProblem(code)) {
      return;
    }
    this.timer = setTimeout(() => {
      this.request = this.service.codeOwner(code, exceptId).subscribe({
        next: (owner) => this.owner.set(owner?.name ?? null),
        error: () => this.owner.set(null),
      });
    }, 300);
  }

  stop(): void {
    clearTimeout(this.timer);
    this.request?.unsubscribe();
  }
}
