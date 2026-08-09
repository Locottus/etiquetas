import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

type LoginPayload = {
  email: string;
  password: string;
};

type LoginResponse = {
  success: boolean;
  data: {
    token: string;
    user: {
      id: string;
      usuario: string;
      tipoUsuarioId: string;
      tipoUsuarioDescripcion: string;
      activo: boolean;
      esAdministrador: boolean;
      fechaInicio: string | null;
      fechaExpiracion: string | null;
    };
  };
  error?: {
    code: string;
    message: string;
  };
};

const API_BASE_URL = 'http://localhost:5000/api/v1';

type AuthUser = LoginResponse['data']['user'];

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const tokenParts = token.split('.');
    if (tokenParts.length < 2) {
      return null;
    }

    const base64Url = tokenParts[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const normalizedBase64 = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const decoded = atob(normalizedBase64);
    return JSON.parse(decoded) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function isJwtExpired(token: string): boolean {
  const payload = decodeJwtPayload(token);
  const exp = payload?.['exp'];

  if (typeof exp !== 'number') {
    return true;
  }

  return Date.now() >= exp * 1000;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly currentUserSignal = signal<AuthUser | null>(null);
  private readonly authTokenSignal = signal<string | null>(null);

  readonly currentUser = computed(() => this.currentUserSignal());
  readonly isAuthenticated = computed(() => this.getToken() !== null && this.currentUserSignal() !== null);
  readonly isAdministrator = computed(
    () => this.currentUserSignal()?.esAdministrador === true
  );

  async login(payload: LoginPayload, options?: { requireAdministrator?: boolean }): Promise<{ success: boolean; message?: string }> {
    try {
      const response = await firstValueFrom(
        this.http.post<LoginResponse>(`${API_BASE_URL}/auth/login`, payload)
      );

      if (!response.success || !response.data?.token) {
        this.authTokenSignal.set(null);
        this.currentUserSignal.set(null);
        return { success: false, message: response.error?.message || 'Unable to sign in.' };
      }

      if (options?.requireAdministrator && !response.data.user.esAdministrador) {
        this.authTokenSignal.set(null);
        this.currentUserSignal.set(null);
        return { success: false, message: 'Only administrators can access this portal.' };
      }

      this.authTokenSignal.set(response.data.token);
      this.currentUserSignal.set(response.data.user);
      return { success: true };
    } catch (error: unknown) {
      const message = error && typeof error === 'object' && 'error' in error && error.error && typeof error.error === 'object' && 'message' in error.error
        ? String((error as { error?: { message?: string } }).error?.message)
        : 'Invalid credentials. Please try again.';

      this.authTokenSignal.set(null);
      this.currentUserSignal.set(null);
      return { success: false, message };
    }
  }

  logout(): void {
    this.authTokenSignal.set(null);
    this.currentUserSignal.set(null);
  }

  getToken(): string | null {
    const token = this.authTokenSignal();
    if (!token) {
      return null;
    }

    if (isJwtExpired(token)) {
      this.logout();
      return null;
    }

    return token;
  }
}