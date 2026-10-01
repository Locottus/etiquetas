import { HttpInterceptorFn } from '@angular/common/http';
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
      if (error && typeof error === 'object' && 'status' in error && error.status === 401) {
        auth.logout();
      }
      return throwError(() => error);
    })
  );
};