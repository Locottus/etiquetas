import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { API_BASE_URL } from '../config/api.config';
import { AuthService } from './auth.service';

export type TemplateRecord = {
  id: string;
  empresaId: string;
  empresaNombre: string | null;
  tiendaId: string;
  tiendaNombre: string | null;
  tiendaCodigo: string | null;
  zkongStoreId: string | null;
  templateId: number;
  templateName: string | null;
  sceneNumber: number | null;
  hardwareType: number | null;
  templateSize: string | null;
  resolution: string | null;
  attrCategory: string | null;
  attrName: string | null;
  itemNum: number | null;
  isEnable: number | null;
  activo: boolean;
  fechaSincronizacion: string | null;
  fechaCreacion: string;
  fechaActualizacion: string;
  isLocal?: boolean;
};

export type SyncTemplateResult = {
  empresaId: string;
  tiendaId: string | null;
  storesProcessed: number;
  processed: number;
  created: number;
  updated: number;
  skipped: number;
};

export type TemplateBindingRecord = {
  id: string;
  labelId: string;
  empresaId: string | null;
  empresaNombre: string | null;
  tiendaId: string | null;
  tiendaNombre: string | null;
  zkongStoreId: string | null;
  templateId: number | null;
  templateName: string | null;
  sceneNumber: number | null;
  operation: string;
  status: 'success' | 'failed' | string;
  priceTagCode: string | null;
  itemBarCode: string | null;
  productCodes: string[];
  providerCode: number | null;
  providerMessage: string | null;
  providerPayload: unknown;
  errorCode: string | null;
  errorMessage: string | null;
  createdBy: string | null;
  createdAt: string;
};

@Injectable({ providedIn: 'root' })
export class TemplateService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);

  async list(empresaId: string, tiendaId?: string | null): Promise<TemplateRecord[]> {
    const token = this.authService.getToken();
    const params: Record<string, string> = { empresaId };
    if (tiendaId) {
      params['tiendaId'] = tiendaId;
    }

    const response = await firstValueFrom(
      this.http.get<{ success: boolean; data: TemplateRecord[] }>(`${API_BASE_URL}/templates`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        params
      })
    );

    return response.data ?? [];
  }

  async listLiveFromZkong(
    empresaId: string,
    tiendaId?: string | null,
    filters: {
      sceneNumber?: number | null;
      hardwareType?: string | null;
      templateSize?: string | null;
      page?: number;
      size?: number;
    } = {}
  ): Promise<TemplateRecord[]> {
    const token = this.authService.getToken();
    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: TemplateRecord[] }>(`${API_BASE_URL}/templates/zkong/live`, {
        empresaId,
        tiendaId: tiendaId || null,
        sceneNumber: filters.sceneNumber ?? undefined,
        hardwareType: filters.hardwareType ?? undefined,
        templateSize: filters.templateSize ?? undefined,
        page: filters.page ?? 0,
        size: filters.size ?? 100
      }, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined
      })
    );

    return response.data ?? [];
  }

  async syncLocalFromZkong(
    empresaId: string,
    tiendaId?: string | null,
    filters: {
      sceneNumber?: number | null;
      hardwareType?: string | null;
      templateSize?: string | null;
      page?: number;
      size?: number;
    } = {}
  ): Promise<SyncTemplateResult> {
    const token = this.authService.getToken();
    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: SyncTemplateResult }>(`${API_BASE_URL}/templates/zkong/sync-local`, {
        empresaId,
        tiendaId: tiendaId || null,
        sceneNumber: filters.sceneNumber ?? undefined,
        hardwareType: filters.hardwareType ?? undefined,
        templateSize: filters.templateSize ?? undefined,
        page: filters.page ?? 0,
        size: filters.size ?? 100
      }, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined
      })
    );

    return response.data;
  }

  async bindMultiTemplate(payload: {
    labelId: string;
    templateId: number;
    templateName?: string | null;
    storeId?: string | null;
    priceTagCode?: string | null;
    shelfNum?: string | null;
    productCodes: string[];
  }): Promise<{ success: boolean; data?: unknown }> {
    const token = this.authService.getToken();
    return firstValueFrom(
      this.http.post<{ success: boolean; data?: unknown }>(`${API_BASE_URL}/templates/zkong/bind-multi`, payload, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined
      })
    );
  }

  async listBindingsByLabel(labelId: string, limit = 30): Promise<TemplateBindingRecord[]> {
    const token = this.authService.getToken();
    const response = await firstValueFrom(
      this.http.get<{ success: boolean; data: TemplateBindingRecord[] }>(`${API_BASE_URL}/templates/bindings`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        params: {
          labelId,
          limit: String(limit)
        }
      })
    );

    return response.data ?? [];
  }
}
