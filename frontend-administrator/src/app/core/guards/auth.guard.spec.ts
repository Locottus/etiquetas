import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { vi } from 'vitest';

import { authGuard } from './auth.guard';
import { AuthService } from '../services/auth.service';

const STORAGE_KEY = 'esl-admin-auth';

@Component({ template: '' })
class DummyComponent {}

function encodeBase64Url(value: unknown): string {
  return btoa(JSON.stringify(value))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function createJwt(expirationSecondsFromNow: number): string {
  const header = encodeBase64Url({ alg: 'HS256', typ: 'JWT' });
  const payload = encodeBase64Url({ exp: Math.floor(Date.now() / 1000) + expirationSecondsFromNow });
  return `${header}.${payload}.signature`;
}

function createUser() {
  return {
    id: 'u-1',
    usuario: 'admin@esl.local',
    tipoUsuarioId: 'tipo-1',
    tipoUsuarioDescripcion: 'Administrador',
    activo: true,
    esAdministrador: true,
    fechaInicio: null,
    fechaExpiracion: null
  };
}

function seedSession(token: string): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ token, user: createUser() }));
}

describe('authGuard', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();

    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        provideRouter([
          { path: 'login', component: DummyComponent },
          { path: 'dashboard', component: DummyComponent }
        ])
      ]
    });
  });

  it('should allow route activation for authenticated administrators', () => {
    seedSession(createJwt(3600));

    const result = TestBed.runInInjectionContext(() => authGuard({} as never, {} as never));

    expect(result).toBe(true);
  });

  it('should logout and redirect to /login for expired session', () => {
    seedSession(createJwt(-3600));

    const authService = TestBed.inject(AuthService);
    const router = TestBed.inject(Router);
    const logoutSpy = vi.spyOn(authService, 'logout');

    const result = TestBed.runInInjectionContext(() => authGuard({} as never, {} as never));

    expect(logoutSpy).toHaveBeenCalledTimes(1);
    expect(result instanceof UrlTree).toBe(true);
    expect(router.serializeUrl(result as UrlTree)).toBe('/login');
  });
});
