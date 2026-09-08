import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { API_BASE_URL } from '../config/api.config';
import { AuthService } from './auth.service';

export type UiTextCustomizationPortal = 'customer' | 'administrator';
export type UiTextCustomizationLanguage = 'en' | 'es' | 'fr' | 'pt';
export type UiTextCustomizationModule = 'labels' | 'products' | 'stores' | 'dashboard' | 'files';

export type UiTextCustomizationRecord = {
  id: string;
  empresaId: string;
  portal: UiTextCustomizationPortal;
  idioma: UiTextCustomizationLanguage;
  modulo: UiTextCustomizationModule;
  clave: string;
  texto: string;
};

@Injectable({ providedIn: 'root' })
export class UiTextCustomizationService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);

  async listScope(params: {
    empresaId: string;
    portal?: UiTextCustomizationPortal;
    idioma?: UiTextCustomizationLanguage;
    modulo?: UiTextCustomizationModule;
  }): Promise<Record<string, string>> {
    const token = this.authService.getToken();
    const response = await firstValueFrom(
      this.http.get<{ success: boolean; data?: UiTextCustomizationRecord[] }>(`${API_BASE_URL}/ui-text-customizations`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        params: {
          empresaId: params.empresaId,
          portal: params.portal ?? 'customer',
          idioma: params.idioma ?? 'es',
          modulo: params.modulo ?? 'products'
        }
      })
    );

    return Object.fromEntries((response.data ?? []).map((row) => [row.clave, row.texto]));
  }
}
