import { HttpErrorResponse } from '@angular/common/http';
import { ErrorHandler, Injectable, Injector, inject } from '@angular/core';
import { API_BASE_URL } from './api';
import { AuthService } from './auth/auth.service';

const MAX_REPORTS = 20;

@Injectable()
export class ErrorReporter implements ErrorHandler {
  private readonly injector = inject(Injector);
  private readonly sent = new Set<string>();

  handleError(error: unknown): void {
    console.error(error);
    if (error instanceof HttpErrorResponse) return;
    const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    if (this.sent.has(message) || this.sent.size >= MAX_REPORTS) return;
    const token = this.injector.get(AuthService).token();
    if (!token) return;
    this.sent.add(message);
    fetch(`${API_BASE_URL}/client-errors`, {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        message: message.slice(0, 500),
        stack: error instanceof Error ? error.stack?.slice(0, 4000) : undefined,
        page: location.pathname,
      }),
    }).catch(() => undefined);
  }
}
