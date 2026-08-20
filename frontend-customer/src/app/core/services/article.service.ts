import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { API_BASE_URL } from '../config/api.config';
import { AuthService } from './auth.service';

export interface ArticleRecord {
  id: string;
  empresaId: string;
  empresaNombre: string | null;
  productCode: string;
  productSku: string | null;
  itemTitle: string | null;
  promotionText: string | null;
  barCode: string | null;
  originalPrice: string | null;
  price: string | null;
  unitName: number | null;
  attrCategory: string | null;
  attrName: string | null;
  custFeature1: string | null;
  custFeature2: string | null;
  syncStatus: 'pendiente' | 'sincronizado' | 'error' | 'desvinculada';
  zkongStoreId: string | null;
  priceTagBarCode: string | null;
  zkongTemplateId?: number | null;
  zkongTemplateName?: string | null;
  source?: 'local' | 'zkong';
  fechaSincronizacion?: string | null;
  isLocal?: boolean;
  activo: boolean;
  fechaCreacion?: string;
  fechaActualizacion?: string;
}

export type ArticlePayload = Partial<Omit<ArticleRecord, 'id' | 'empresaNombre' | 'fechaCreacion' | 'fechaActualizacion'>>;

@Injectable({ providedIn: 'root' })
export class ArticleService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);

  async list(empresaId?: string | null): Promise<ArticleRecord[]> {
    const token = this.authService.getToken();
    const params = empresaId ? { empresaId } : undefined;

    const response = await firstValueFrom(
      this.http.get<{ success: boolean; data: ArticleRecord[] }>(`${API_BASE_URL}/articles`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        params
      })
    );

    return response.data ?? [];
  }

  async listLiveFromZkong(empresaId: string, tiendaId?: string | null): Promise<ArticleRecord[]> {
    const token = this.authService.getToken();
    const params: Record<string, string> = { empresaId };
    if (tiendaId) {
      params['tiendaId'] = tiendaId;
    }

    const response = await firstValueFrom(
      this.http.get<{ success: boolean; data: ArticleRecord[] }>(`${API_BASE_URL}/articles/zkong/live`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        params
      })
    );

    return response.data ?? [];
  }

  async syncLocalFromZkong(empresaId: string, tiendaId?: string | null): Promise<{
    processed: number;
    remoteProcessed?: number;
    created: number;
    updated: number;
    unchanged?: number;
    deactivated?: number;
    createdOrUpdated: number;
    skipped: number;
  }> {
    const token = this.authService.getToken();
    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: {
        processed: number;
        remoteProcessed?: number;
        created: number;
        updated: number;
        unchanged?: number;
        deactivated?: number;
        createdOrUpdated: number;
        skipped: number;
      } }>(`${API_BASE_URL}/articles/zkong/sync-local`, {
        empresaId,
        tiendaId: tiendaId ?? null
      }, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined
      })
    );

    return response.data;
  }

  async importFromExcel(
    empresaId: string,
    rows: Array<Record<string, unknown>>,
    syncToZkong = true
  ): Promise<{ processed: number; imported: number; synced: number; failed: number; skipped: number }> {
    const token = this.authService.getToken();
    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: { processed: number; imported: number; synced: number; failed: number; skipped: number } }>(`${API_BASE_URL}/articles/import`, {
        empresaId,
        rows,
        syncToZkong
      }, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined
      })
    );

    return response.data;
  }

  async create(payload: ArticlePayload): Promise<ArticleRecord> {
    const token = this.authService.getToken();
    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: ArticleRecord }>(`${API_BASE_URL}/articles`, payload, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined
      })
    );

    return response.data;
  }

  async update(id: string, payload: ArticlePayload): Promise<ArticleRecord> {
    const token = this.authService.getToken();
    const response = await firstValueFrom(
      this.http.patch<{ success: boolean; data: ArticleRecord }>(`${API_BASE_URL}/articles/${id}`, payload, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined
      })
    );

    return response.data;
  }

  async deactivate(id: string): Promise<void> {
    const token = this.authService.getToken();
    await firstValueFrom(
      this.http.delete<{ success: boolean }>(`${API_BASE_URL}/articles/${id}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined
      })
    );
  }
}
