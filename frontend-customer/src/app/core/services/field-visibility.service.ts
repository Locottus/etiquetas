import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { API_BASE_URL } from '../config/api.config';
import { AuthService } from './auth.service';

export type FieldVisibilityComponent = 'products' | 'labels' | 'dashboard' | 'stores' | 'users' | 'settings' | 'audit' | 'files' | 'handheld';

@Injectable({ providedIn: 'root' })
export class FieldVisibilityService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);

  async list(empresaId: string, componente: FieldVisibilityComponent): Promise<Record<string, boolean>> {
    const token = this.authService.getToken();
    const response = await firstValueFrom(
      this.http.get<{ success: boolean; data: { empresaId: string; componente: string; fields: Array<{ campo: string; visible: boolean }> } }>(`${API_BASE_URL}/field-visibility`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        params: { empresaId, componente }
      })
    );

    const fields = response?.data?.fields ?? [];
    return Object.fromEntries(fields.map((field) => [field.campo, field.visible]));
  }
}
