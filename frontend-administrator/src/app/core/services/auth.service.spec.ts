import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { vi } from 'vitest';

import { AuthService } from './auth.service';

const STORAGE_KEY = 'esl-admin-auth';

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

describe('AuthService', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();

    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule]
    });
  });

  it('getToken should return the token when it is valid', () => {
    const token = createJwt(3600);
    seedSession(token);

    const service = TestBed.inject(AuthService);

    expect(service.getToken()).toBe(token);
  });

  it('getToken should not trigger logout or mutate storage when token is expired', () => {
    const expiredToken = createJwt(-3600);
    seedSession(expiredToken);

    const service = TestBed.inject(AuthService);
    const logoutSpy = vi.spyOn(service, 'logout');
    const sessionBefore = localStorage.getItem(STORAGE_KEY);

    const token = service.getToken();

    expect(token).toBeNull();
    expect(logoutSpy).not.toHaveBeenCalled();
    expect(localStorage.getItem(STORAGE_KEY)).toBe(sessionBefore);
    expect(service.currentUser()).not.toBeNull();
  });

  it('isAuthenticated should be true for valid session', () => {
    seedSession(createJwt(3600));

    const service = TestBed.inject(AuthService);

    expect(service.isAuthenticated()).toBe(true);
  });

  it('isAuthenticated should be false for expired session', () => {
    seedSession(createJwt(-3600));

    const service = TestBed.inject(AuthService);

    expect(service.isAuthenticated()).toBe(false);
  });

  it('logout should clear session and reactive auth state', () => {
    seedSession(createJwt(3600));

    const service = TestBed.inject(AuthService);
    service.logout();

    expect(service.getToken()).toBeNull();
    expect(service.currentUser()).toBeNull();
    expect(service.isAuthenticated()).toBe(false);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });
});
