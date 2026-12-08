import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

export interface V2AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: 'platform_admin' | 'customer';
  companyId: string | null;
  companyName: string | null;
}

interface AuthSession {
  accessToken: string;
  user: V2AuthUser;
}

interface LoginResponse extends AuthSession {
  tokenType: 'Bearer';
  expiresIn: string;
}

const STORAGE_KEY = 'fast-price-v2.customer.session';

function isTokenExpired(token: string): boolean {
  try {
    const encoded = token.split('.')[1];
    if (!encoded) return true;
    const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='))) as { exp?: number };
    return typeof payload.exp !== 'number' || Date.now() >= payload.exp * 1000;
  } catch {
    return true;
  }
}

function decodeClaims(token: string): { sub?: string; role?: string; companyId?: string | null } | null {
  try {
    const encoded = token.split('.')[1];
    if (!encoded) return null;
    const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='))) as { sub?: string; role?: string; companyId?: string | null };
  } catch {
    return null;
  }
}

function hasValidRoleScope(session: AuthSession, claims: ReturnType<typeof decodeClaims>): boolean {
  const isPlatformAdmin = session.user.role === 'platform_admin' && session.user.companyId === null;
  const isCustomer = session.user.role === 'customer' && !!session.user.companyId;
  return (isPlatformAdmin || isCustomer) &&
    claims?.sub === session.user.id &&
    claims.role === session.user.role &&
    claims.companyId === session.user.companyId;
}

function restoreSession(): AuthSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as AuthSession;
    const claims = session?.accessToken ? decodeClaims(session.accessToken) : null;
    if (!session.accessToken || !session.user || isTokenExpired(session.accessToken) ||
      !hasValidRoleScope(session, claims)) {
      sessionStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return session;
  } catch {
    sessionStorage.removeItem(STORAGE_KEY);
    return null;
  }
}

export type SessionEndReason = 'expired' | 'revoked';
export type LoginFailure = 'credentials' | 'network' | 'rateLimited' | 'role';

@Injectable({ providedIn: 'root' })
export class V2AuthService {
  private readonly http = inject(HttpClient);
  private readonly session = signal<AuthSession | null>(restoreSession());
  readonly endReason = signal<SessionEndReason | null>(null);

  constructor() {
    // Signals do not tick with time: end an expired session proactively instead of on the next failed request.
    if (typeof window !== 'undefined') window.setInterval(() => {
      const session = this.session();
      if (session && isTokenExpired(session.accessToken)) this.logout('expired');
    }, 30_000);
  }

  readonly user = computed(() => this.session()?.user ?? null);
  readonly isAuthenticated = computed(() => {
    const session = this.session();
    return !!session && !isTokenExpired(session.accessToken) &&
      hasValidRoleScope(session, decodeClaims(session.accessToken));
  });
  readonly isPlatformAdministrator = computed(() => this.user()?.role === 'platform_admin');

  async login(email: string, password: string): Promise<{ success: boolean; message?: string; failure?: LoginFailure }> {
    this.endReason.set(null);
    try {
      const result = await firstValueFrom(
        this.http.post<LoginResponse>('/api/v2/auth/login', { email, password })
      );
      const hasSupportedRole = (result.user.role === 'platform_admin' && result.user.companyId === null) ||
        (result.user.role === 'customer' && !!result.user.companyId);
      if (!hasSupportedRole) {
        this.logout();
        return { success: false, message: 'This account cannot access the customer portal.', failure: 'role' };
      }

      const session = { accessToken: result.accessToken, user: result.user };
      this.session.set(session);
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
      return { success: true };
    } catch (error) {
      this.logout();
      const status = error instanceof HttpErrorResponse ? error.status : -1;
      return { success: false, message: this.errorMessage(error), failure: status === 0 ? 'network' : status === 429 ? 'rateLimited' : 'credentials' };
    }
  }

  async requestPasswordReset(email: string): Promise<void> {
    await firstValueFrom(this.http.post('/api/v2/auth/password/forgot', { email }));
  }

  async resetPassword(token: string, newPassword: string): Promise<void> {
    await firstValueFrom(this.http.post('/api/v2/auth/password/reset', { token, newPassword }));
  }

  getToken(): string | null {
    const session = this.session();
    const claims = session?.accessToken ? decodeClaims(session.accessToken) : null;
    if (!session || isTokenExpired(session.accessToken) || !hasValidRoleScope(session, claims)) {
      if (session) this.logout('expired');
      return null;
    }
    return session.accessToken;
  }

  logout(reason: SessionEndReason | null = null): void {
    if (reason && this.session()) this.endReason.set(reason);
    else if (!reason) this.endReason.set(null);
    this.session.set(null);
    if (typeof window !== 'undefined') sessionStorage.removeItem(STORAGE_KEY);
  }

  private errorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const message = error.error?.detail ?? error.error?.title;
      if (typeof message === 'string') return message;
    }
    return 'Sign-in failed. Check your email and password.';
  }

}