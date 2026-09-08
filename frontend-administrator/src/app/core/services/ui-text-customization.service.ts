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
  fechaCreacion?: string | null;
  fechaActualizacion?: string | null;
};

export type UiTextCustomizationListResponse = {
  success: boolean;
  data: UiTextCustomizationRecord[];
  error?: { code?: string; message?: string };
};

export type UiTextCustomizationCatalogResponse = {
  success: boolean;
  data: {
    empresaId: string;
    portal: UiTextCustomizationPortal;
    idioma: UiTextCustomizationLanguage;
    modulo: UiTextCustomizationModule;
    allowedModules: UiTextCustomizationModule[];
    keys: string[];
    overrides: Array<{ clave: string; texto: string }>;
  };
  error?: { code?: string; message?: string };
};

export type UiTextCustomizationUpsertPayload = {
  empresaId: string;
  portal: UiTextCustomizationPortal;
  idioma: UiTextCustomizationLanguage;
  modulo: UiTextCustomizationModule;
  clave: string;
  texto: string;
};

export type UiTextCustomizationCatalogRebuildResult = {
  administrator: number;
  customer: number;
  files?: {
    administrator?: string;
    customer?: string;
  };
};

@Injectable({ providedIn: 'root' })
export class UiTextCustomizationService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);

  private readonly cache = new Map<string, UiTextCustomizationRecord[]>();

  private buildScopeKey(empresaId: string, portal: UiTextCustomizationPortal, idioma: UiTextCustomizationLanguage, modulo: UiTextCustomizationModule): string {
    return `${empresaId}:${portal}:${idioma}:${modulo}`;
  }

  async listScope(params: {
    empresaId: string;
    portal: UiTextCustomizationPortal;
    idioma: UiTextCustomizationLanguage;
    modulo: UiTextCustomizationModule;
  }): Promise<UiTextCustomizationRecord[]> {
    const key = this.buildScopeKey(params.empresaId, params.portal, params.idioma, params.modulo);

    if (this.cache.has(key)) {
      return this.cache.get(key) ?? [];
    }

    const token = this.authService.getToken();
    const response = await firstValueFrom(
      this.http.get<UiTextCustomizationListResponse>(`${API_BASE_URL}/ui-text-customizations`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        params: {
          empresaId: params.empresaId,
          portal: params.portal,
          idioma: params.idioma,
          modulo: params.modulo
        }
      })
    );

    const data = response?.data ?? [];
    this.cache.set(key, data);
    return data;
  }

  async getCatalog(params: {
    empresaId: string;
    portal: UiTextCustomizationPortal;
    idioma: UiTextCustomizationLanguage;
    modulo: UiTextCustomizationModule;
  }): Promise<UiTextCustomizationCatalogResponse['data'] | null> {
    const token = this.authService.getToken();
    const response = await firstValueFrom(
      this.http.get<UiTextCustomizationCatalogResponse>(`${API_BASE_URL}/ui-text-customizations/catalog`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        params: {
          empresaId: params.empresaId,
          portal: params.portal,
          idioma: params.idioma,
          modulo: params.modulo
        }
      })
    );

    return response?.data ?? null;
  }

  async rebuildCatalog(): Promise<UiTextCustomizationCatalogRebuildResult | null> {
    const token = this.authService.getToken();
    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: UiTextCustomizationCatalogRebuildResult }>(
        `${API_BASE_URL}/ui-text-customizations/catalog/rebuild`,
        {},
        {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined
        }
      )
    );

    return response?.data ?? null;
  }

  async upsert(payload: UiTextCustomizationUpsertPayload): Promise<UiTextCustomizationRecord> {
    const token = this.authService.getToken();
    const response = await firstValueFrom(
      this.http.put<{ success: boolean; data: UiTextCustomizationRecord }>(`${API_BASE_URL}/ui-text-customizations`, payload, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined
      })
    );

    this.invalidateScope(payload.empresaId, payload.portal, payload.idioma, payload.modulo);
    return response.data;
  }

  async remove(id: string, scope?: {
    empresaId: string;
    portal: UiTextCustomizationPortal;
    idioma: UiTextCustomizationLanguage;
    modulo: UiTextCustomizationModule;
  }): Promise<void> {
    const token = this.authService.getToken();
    await firstValueFrom(
      this.http.delete<{ success: boolean }>(`${API_BASE_URL}/ui-text-customizations/${id}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined
      })
    );

    if (scope) {
      this.invalidateScope(scope.empresaId, scope.portal, scope.idioma, scope.modulo);
    }
  }

  invalidateScope(empresaId: string, portal: UiTextCustomizationPortal, idioma: UiTextCustomizationLanguage, modulo: UiTextCustomizationModule): void {
    this.cache.delete(this.buildScopeKey(empresaId, portal, idioma, modulo));
  }

  resolveText<T extends string>(params: {
    baseCatalog: Record<string, T | undefined>;
    overrides?: Record<string, string | undefined>;
    key: string;
  }): T | string | undefined {
    const overrideValue = params.overrides?.[params.key];
    if (overrideValue !== undefined) {
      return overrideValue;
    }

    return params.baseCatalog[params.key];
  }
}
