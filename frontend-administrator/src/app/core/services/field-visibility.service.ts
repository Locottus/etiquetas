import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { API_BASE_URL } from '../config/api.config';
import { AuthService } from './auth.service';

export type FieldVisibilityComponent = 'products' | 'labels' | 'dashboard' | 'stores' | 'users' | 'settings' | 'audit' | 'files' | 'handheld';

export type FieldVisibilityEntry = {
  campo: string;
  visible: boolean;
};

export type FieldVisibilityCatalog = {
  empresaId: string;
  componente: FieldVisibilityComponent;
  fields: FieldVisibilityEntry[];
};

@Injectable({ providedIn: 'root' })
export class FieldVisibilityService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);

  async list(empresaId: string, componente: FieldVisibilityComponent): Promise<FieldVisibilityCatalog> {
    const token = this.authService.getToken();
    const response = await firstValueFrom(
      this.http.get<{ success: boolean; data: FieldVisibilityCatalog }>(`${API_BASE_URL}/field-visibility`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        params: { empresaId, componente }
      })
    );

    return response.data ?? { empresaId, componente, fields: [] };
  }

  async upsert(input: {
    empresaId: string;
    componente: FieldVisibilityComponent;
    campo: string;
    visible: boolean;
  }): Promise<{ id: string; empresaId: string; componente: string; campo: string; visible: boolean }> {
    const token = this.authService.getToken();
    const response = await firstValueFrom(
      this.http.put<{ success: boolean; data: { id: string; empresaId: string; componente: string; campo: string; visible: boolean } }>(
        `${API_BASE_URL}/field-visibility`,
        input,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined
        }
      )
    );

    return response.data;
  }
}
