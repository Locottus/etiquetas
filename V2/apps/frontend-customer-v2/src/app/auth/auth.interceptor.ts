import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { V2AuthService } from './v2-auth.service';

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(V2AuthService);
  const token = auth.getToken();
  const authenticatedRequest = token && request.url.startsWith('/api/v2/')
    ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : request;

  return next(authenticatedRequest).pipe(
    catchError((error: unknown) => {
      if (authenticatedRequest !== request && error instanceof HttpErrorResponse && error.status === 401) {
        auth.logout(error.error?.code === 'AUTH_SESSION_REVOKED' ? 'revoked' : 'expired');
      }
      return throwError(() => error);
    })
  );
};