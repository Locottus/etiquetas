import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { API_BASE_URL } from '../config/api.config';

const STORAGE_KEY = 'esl-admin-auth';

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

type ProviderAuthResponse = {
  success: boolean;
  data?: Record<string, unknown>;
  error?: {
    code: string;
    message: string;
  };
};

type ProviderSettingResponse = {
  success: boolean;
  data?: {
    id: string;
    name: string;
    value: string | null;
  };
  error?: {
    code: string;
    message: string;
  };
};

type ProviderSettingBulkResponse = {
  success: boolean;
  data?: Array<{
    id: string;
    name: string;
    value: string | null;
  }>;
  error?: {
    code: string;
    message: string;
  };
};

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
  private readonly currentUserSignal = signal<AuthUser | null>(this.restoreSessionFromStorage());
  private readonly authTokenSignal = signal<string | null>(this.restoreTokenFromStorage());

  readonly currentUser = computed(() => this.currentUserSignal());
  readonly isAuthenticated = computed(() => {
    const token = this.authTokenSignal();
    const user = this.currentUserSignal();

    return token !== null && user !== null && !this.isTokenExpired(token);
  });
  readonly isAdministrator = computed(
    () => this.currentUserSignal()?.esAdministrador === true
  );

  constructor() {
    this.persistSession();
  }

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
      this.persistSession();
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

  async authenticateZkong(payload: { account: string; password: string; baseUrl?: string; language?: string }): Promise<ProviderAuthResponse> {
    const token = this.getToken();
    if (!token) {
      return {
        success: false,
        error: { code: 'AUTH_MISSING_TOKEN', message: 'Please sign in first.' }
      };
    }

    return firstValueFrom(
      this.http.post<ProviderAuthResponse>(`${API_BASE_URL}/providers/zkong/auth`, payload, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      })
    );
  }

  async loadProviderSetting(name: string): Promise<string | null> {
    const token = this.getToken();
    if (!token) {
      return null;
    }

    try {
      const response = await firstValueFrom(this.http.get<ProviderSettingResponse>(`${API_BASE_URL}/provider-settings/${name}`, {
        headers: { Authorization: `Bearer ${token}` }
      }));
      return response.data?.value ?? null;
    } catch {
      return null;
    }
  }

  async saveProviderSetting(name: string, value: string): Promise<boolean> {
    const token = this.getToken();
    if (!token) {
      return false;
    }

    try {
      await firstValueFrom(this.http.put<ProviderSettingResponse>(`${API_BASE_URL}/provider-settings/${name}`, { value }, {
        headers: { Authorization: `Bearer ${token}` }
      }));
      return true;
    } catch {
      return false;
    }
  }

  async saveProviderSettings(settings: Array<{ name: string; value: string }>): Promise<boolean> {
    const token = this.getToken();
    if (!token) {
      return false;
    }

    try {
      await firstValueFrom(this.http.put<ProviderSettingBulkResponse>(`${API_BASE_URL}/provider-settings`, { settings }, {
        headers: { Authorization: `Bearer ${token}` }
      }));
      return true;
    } catch {
      return false;
    }
  }

  logout(): void {
    this.authTokenSignal.set(null);
    this.currentUserSignal.set(null);
    this.clearSession();
    this.clearBrowserClientState();
  }

  private persistSession(): void {
    const token = this.authTokenSignal();
    const user = this.currentUserSignal();

    if (!token || !user) {
      this.clearSession();
      return;
    }

    localStorage.setItem(STORAGE_KEY, JSON.stringify({ token, user }));
  }

  private clearSession(): void {
    localStorage.removeItem(STORAGE_KEY);
  }

  private clearBrowserClientState(): void {
    try {
      localStorage.clear();
      sessionStorage.clear();
    } catch {
      // Ignore storage cleanup errors to avoid blocking logout.
    }

    if (typeof caches !== 'undefined') {
      void caches.keys()
        .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
        .catch(() => undefined);
    }

    if (typeof navigator !== 'undefined' && navigator.serviceWorker) {
      void navigator.serviceWorker.getRegistrations()
        .then((registrations) => Promise.all(registrations.map((registration) => registration.unregister())))
        .catch(() => undefined);
    }

    const indexedDbAny = indexedDB as IDBFactory & {
      databases?: () => Promise<Array<{ name?: string }>>;
    };

    if (indexedDbAny.databases) {
      void indexedDbAny.databases()
        .then((databases) => {
          for (const database of databases) {
            if (database.name) {
              indexedDB.deleteDatabase(database.name);
            }
          }
        })
        .catch(() => undefined);
    }
  }

  private restoreSessionFromStorage(): AuthUser | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return null;
      }

      const parsed = JSON.parse(raw) as { user?: AuthUser };
      return parsed.user ?? null;
    } catch {
      return null;
    }
  }

  private restoreTokenFromStorage(): string | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return null;
      }

      const parsed = JSON.parse(raw) as { token?: string };
      return parsed.token ?? null;
    } catch {
      return null;
    }
  }

  getToken(): string | null {
    const token = this.authTokenSignal();
    if (!token) {
      return null;
    }

    if (this.isTokenExpired(token)) {
      return null;
    }

    return token;
  }

  isTokenExpired(token: string): boolean {
    return isJwtExpired(token);
  }
}