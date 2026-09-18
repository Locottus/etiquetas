import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { API_BASE_URL } from '../config/api.config';
import { AuthService } from './auth.service';

export type TemplateRecord = {
  id: string;
  empresaId: string;
  tiendaId: string;
  zkongStoreId: string | null;
  templateId: number;
  templateName: string | null;
  sceneNumber: number | null;
  templateSize: string | null;
  resolution: string | null;
  itemNum: number | null;
  isEnable: number | null;
  activo: boolean;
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

export type MultiProductBindResult = {
  labelId: string;
  templateId: number;
  templateName: string | null;
  sceneNumber: number;
  productCodes: string[];
  bindResponse?: {
    code?: number | null;
    message?: string | null;
  };
};

@Injectable({ providedIn: 'root' })
export class TemplateService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  async list(empresaId: string, tiendaId: string): Promise<TemplateRecord[]> {
    const response = await firstValueFrom(
      this.http.get<{ success: boolean; data: TemplateRecord[] }>(`${API_BASE_URL}/templates`, {
        headers: this.authHeaders(),
        params: { empresaId, tiendaId }
      })
    );

    return response.data ?? [];
  }

  async syncMultiProductTemplates(empresaId: string, tiendaId: string): Promise<SyncTemplateResult> {
    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: SyncTemplateResult }>(`${API_BASE_URL}/templates/zkong/sync-local`, {
        empresaId,
        tiendaId,
        sceneNumber: 4,
        page: 0,
        size: 100
      }, {
        headers: this.authHeaders()
      })
    );

    return response.data;
  }

  async bindMultiProductTemplate(payload: {
    labelId: string;
    templateId: number;
    templateName?: string | null;
    priceTagCode: string;
    shelfNum?: string | null;
    productCodes: string[];
  }): Promise<MultiProductBindResult> {
    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: MultiProductBindResult }>(`${API_BASE_URL}/templates/zkong/bind-multi`, payload, {
        headers: this.authHeaders()
      })
    );

    return response.data;
  }

  private authHeaders(): Record<string, string> | undefined {
    const token = this.auth.getToken();
    return token ? { Authorization: `Bearer ${token}` } : undefined;
  }
}