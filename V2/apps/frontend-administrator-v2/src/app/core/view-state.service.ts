import { Injectable, inject } from '@angular/core';
import { V2AuthService } from '../auth/v2-auth.service';

// Per-administrator UI state (filters, acknowledged alerts) in localStorage; never tokens or business data.
@Injectable({ providedIn: 'root' })
export class ViewStateService {
  private readonly auth = inject(V2AuthService);

  read<T extends object>(scope: string): Partial<T> | null {
    const key = this.key(scope);
    if (!key) return null;
    try {
      const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
      return value && typeof value === 'object' && !Array.isArray(value) ? value as Partial<T> : null;
    } catch {
      return null;
    }
  }

  write(scope: string, value: object): void {
    const key = this.key(scope);
    if (!key) return;
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage may be disabled or full */ }
  }

  private key(scope: string): string | null {
    const userId = this.auth.user()?.id;
    return userId ? `fast-price-v2.admin.view.${userId}.${scope}` : null;
  }
}
