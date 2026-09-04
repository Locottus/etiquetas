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
  custFeature3: string | null;
  custFeature4: string | null;
  custFeature5: string | null;
  custFeature6: string | null;
  custFeature7: string | null;
  custFeature8: string | null;
  custFeature9: string | null;
  custFeature10: string | null;
  custFeature11: string | null;
  custFeature12: string | null;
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

export type ArticleImportPreviewRow = {
  productCode: string;
  productSku: string | null;
  itemTitle: string | null;
  price: string | null;
  syncStatus: string | null;
};

export type ArticleImportFilePreview = {
  dryRun: true;
  fileName: string;
  sheetName: string;
  headers: string[];
  totalRows: number;
  validRows: number;
  invalidRows: number;
  preview: ArticleImportPreviewRow[];
};

export type ArticleImportFileResult = {
  dryRun: false;
  fileName: string;
  empresaId: string;
  totalRows: number;
  processed: number;
  imported: number;
  synced: number;
  failed: number;
  skipped: number;
};

export type ArticleImportJobStatus =
  | 'queued'
  | 'running'
  | 'completed'
  | 'completed_with_errors'
  | 'failed';

export type ArticleImportJobDetail = {
  productCode: string | null;
  operation: string;
  status: 'success' | 'error' | 'skipped';
  code: string | number | null;
  message: string;
};

export type ArticleImportJob = {
  id: string;
  module: 'labels' | 'articles';
  fileName: string;
  status: ArticleImportJobStatus;
  totalRows: number;
  syncEnabled: boolean;
  processed: number;
  imported: number;
  synced: number;
  failed: number;
  skipped: number;
  credentialsError: string | null;
  error: { code: string; message: string } | null;
  details: ArticleImportJobDetail[];
};

export type ArticleSaveResult = {
  data: ArticleRecord;
  sync?: { attempted: boolean; success: boolean; message: string | null; errorCode: string | null };
};

@Injectable({ providedIn: 'root' })
export class ArticleService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);

  private getCurrentEmpresaId(): string {
    const empresaId = this.authService.currentEmpresa()?.id ?? null;
    if (!empresaId) {
      throw new Error('No active company selected.');
    }

    return empresaId;
  }

  private scopePayload(payload: ArticlePayload): ArticlePayload {
    return {
      ...payload,
      empresaId: this.getCurrentEmpresaId()
    };
  }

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

  /** Uploads the spreadsheet and asks the backend to validate it without persisting anything. */
  async previewImportFile(file: File, empresaId: string): Promise<ArticleImportFilePreview> {
    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: ArticleImportFilePreview }>(
        `${API_BASE_URL}/articles/import-file`,
        this.buildImportFormData(file, empresaId, { dryRun: true }),
        { headers: this.authHeaders() }
      )
    );

    return response.data;
  }

  /** Uploads the spreadsheet and runs the real import server-side. */
  async importFile(file: File, empresaId: string, syncToZkong = true): Promise<ArticleImportFileResult> {
    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: ArticleImportFileResult }>(
        `${API_BASE_URL}/articles/import-file`,
        this.buildImportFormData(file, empresaId, { dryRun: false, syncToZkong }),
        { headers: this.authHeaders() }
      )
    );

    return response.data;
  }

  /** Starts the import as a background job so long files do not hit the request timeout. */
  async startImportFileJob(file: File, empresaId: string, syncToZkong = true): Promise<ArticleImportJob> {
    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: ArticleImportJob }>(
        `${API_BASE_URL}/articles/import-file`,
        this.buildImportFormData(file, empresaId, { dryRun: false, syncToZkong, async: true }),
        { headers: this.authHeaders() }
      )
    );

    return response.data;
  }

  async getImportJob(jobId: string): Promise<ArticleImportJob> {
    const response = await firstValueFrom(
      this.http.get<{ success: boolean; data: ArticleImportJob }>(
        `${API_BASE_URL}/articles/import-jobs/${jobId}`,
        { headers: this.authHeaders() }
      )
    );

    return response.data;
  }

  private authHeaders(): Record<string, string> | undefined {
    const token = this.authService.getToken();
    return token ? { Authorization: `Bearer ${token}` } : undefined;
  }

  private buildImportFormData(
    file: File,
    empresaId: string,
    options: { dryRun: boolean; syncToZkong?: boolean; async?: boolean }
  ): FormData {
    const formData = new FormData();
    formData.append('file', file, file.name);
    formData.append('empresaId', empresaId);
    formData.append('dryRun', String(options.dryRun));

    if (options.syncToZkong !== undefined) {
      formData.append('syncToZkong', String(options.syncToZkong));
    }

    if (options.async) {
      formData.append('async', 'true');
    }

    return formData;
  }

  async create(payload: ArticlePayload): Promise<ArticleSaveResult> {
    const token = this.authService.getToken();
    const scopedPayload = this.scopePayload(payload);
    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: ArticleRecord; sync?: ArticleSaveResult['sync'] }>(`${API_BASE_URL}/articles`, scopedPayload, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined
      })
    );

    return { data: response.data, sync: response.sync };
  }

  async update(id: string, payload: ArticlePayload): Promise<ArticleSaveResult> {
    const token = this.authService.getToken();
    const scopedPayload = this.scopePayload(payload);
    const response = await firstValueFrom(
      this.http.patch<{ success: boolean; data: ArticleRecord; sync?: ArticleSaveResult['sync'] }>(`${API_BASE_URL}/articles/${id}`, scopedPayload, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined
      })
    );

    return { data: response.data, sync: response.sync };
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
