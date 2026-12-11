import { HttpErrorResponse } from '@angular/common/http';
import { Component, effect, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { ProjectRequest } from '../request.model';
import { RequestService } from '../request.service';
import { RequestDetail } from '../request-detail/request-detail';

@Component({
  selector: 'app-request-page',
  imports: [RequestDetail, TranslatePipe],
  template: `
    @if (loadError()) {
      <p class="field-error">{{ loadError() | t }}</p>
    } @else if (request(); as current) {
      <app-request-detail
        layout="page"
        [request]="current"
        (changed)="request.set($event)"
        (removed)="toList()"
      />
    } @else {
      <p class="page-description">{{ 'Loading…' | t }}</p>
    }
  `,
})
export class RequestPage {
  readonly id = input.required<string>();

  private readonly router = inject(Router);
  private readonly requestService = inject(RequestService);

  protected readonly request = signal<ProjectRequest | null>(null);
  protected readonly loadError = signal('');

  constructor() {
    effect(() => {
      const id = this.id();
      this.request.set(null);
      this.loadError.set('');
      this.requestService.get(id).subscribe({
        next: (request) => this.request.set(request),
        error: (error: HttpErrorResponse) =>
          this.loadError.set(error.status === 404 ? 'This request does not exist or you cannot see it.' : 'Could not load the request.'),
      });
    });
  }

  protected toList(): void {
    void this.router.navigate(['/projects/requests']);
  }
}
