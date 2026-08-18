import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from '../config/api.config';

type LoginPayload = {
  email: string;
  password: string;
};

export type AuthUser = {
  id: string;
  usuario: string;
  tipoUsuarioId: string;
  tipoUsuarioDescripcion: string;
  activo: boolean;
  esAdministrador: boolean;
  empresaId: string | null;
  fechaCreacion: string | null;
  fechaInicio: string | null;
  fechaExpiracion: string | null;
};

export type AuthEmpresa = {
  id: string;
  nombre: string;
  direccion: string | null;
  telefono: string | null;
  paginaWeb: string | null;
  activo: boolean;
  fechaCreacion: string | null;
  fechaInicio: string | null;
  fechaExpiracion: string | null;
  zkongStoreId: string | null;
  externalStoreId: string | null;
  agencyId: string | null;
  merchantId: string | null;
  merchantName: string | null;
  fechaSincronizacion: string | null;
};

type LoginResponse = {
  success: boolean;
  data: {
    token: string;
    user: AuthUser;
    empresa: AuthEmpresa | null;
  };
  error?: {
    code: string;
    message: string;
  };
};

type ProfileResponse = {
  success: boolean;
  data: {
    user: AuthUser;
    empresa: AuthEmpresa | null;
  };
  error?: {
    code: string;
    message: string;
  };
};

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
  private readonly currentEmpresaSignal = signal<AuthEmpresa | null>(null);
  private readonly authTokenSignal = signal<string | null>(null);

  readonly currentUser = computed(() => this.currentUserSignal());
  readonly currentEmpresa = computed(() => this.currentEmpresaSignal());
  readonly isAuthenticated = computed(() => this.getToken() !== null && this.currentUserSignal() !== null);

  async login(payload: LoginPayload): Promise<{ success: boolean; message?: string }> {
    try {
      const response = await firstValueFrom(
        this.http.post<LoginResponse>(`${API_BASE_URL}/auth/login`, payload)
      );

      if (!response.success || !response.data?.token) {
        this.clearSession();
        return { success: false, message: response.error?.message || 'Unable to sign in.' };
      }

      this.authTokenSignal.set(response.data.token);
      this.currentUserSignal.set(response.data.user);
      this.currentEmpresaSignal.set(response.data.empresa ?? null);
      return { success: true };
    } catch (error: unknown) {
      const message = error && typeof error === 'object' && 'error' in error && error.error && typeof error.error === 'object' && 'message' in error.error
        ? String((error as { error?: { message?: string } }).error?.message)
        : 'Invalid credentials. Please try again.';

      this.clearSession();
      return { success: false, message };
    }
  }

  async loadProfile(): Promise<boolean> {
    if (!this.getToken()) {
      return false;
    }

    try {
      const response = await firstValueFrom(
        this.http.get<ProfileResponse>(`${API_BASE_URL}/auth/me`)
      );

      if (!response.success || !response.data?.user) {
        return false;
      }

      this.currentUserSignal.set(response.data.user);
      this.currentEmpresaSignal.set(response.data.empresa ?? null);
      return true;
    } catch {
      return false;
    }
  }

  logout(): void {
    this.clearSession();
  }

  private clearSession(): void {
    this.authTokenSignal.set(null);
    this.currentUserSignal.set(null);
    this.currentEmpresaSignal.set(null);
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