import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { API_BASE_URL } from './api';
import { I18nService } from './i18n/i18n.service';

export const errorCodeInterceptor: HttpInterceptorFn = (request, next) => {
  const i18n = inject(I18nService);
  if (!request.url.startsWith(API_BASE_URL)) return next(request);
  return next(request).pipe(
    catchError((error: unknown) => {
      const requestId = error instanceof HttpErrorResponse ? error.headers.get('X-Request-Id') : null;
      if (!(error instanceof HttpErrorResponse) || !requestId || error.error instanceof Blob || error.error?.message) {
        return throwError(() => error);
      }
      return throwError(
        () =>
          new HttpErrorResponse({
            error: {
              message: i18n.t('Something went wrong on our side. Code: {code}', { code: requestId.slice(0, 8) }),
            },
            headers: error.headers,
            status: error.status,
            statusText: error.statusText,
            url: error.url ?? undefined,
          }),
      );
    }),
  );
};
