import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom, timeout } from 'rxjs';

import { AuthService } from './auth.service';
import { API_BASE_URL } from '../config/api.config';

export type LabelRecord = {
  id: string;
  isLocal?: boolean;
  source?: 'local' | 'zkong';
  empresaId: string | null;
  empresaNombre: string | null;
  tiendaId: string | null;
  tiendaNombre: string | null;
  tiendaCodigo: string | null;
  articuloId?: string | null;
  syncStatus: 'pendiente' | 'sincronizado' | 'error' | 'desvinculada';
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
  accessPointId?: string | null;
  accessPointMac?: string | null;
  accessPointName?: string | null;
  accessPointOnline?: number | null;
  accessPointSyncStatus?: string | null;
  accessPointFechaSincronizacion?: string | null;
  zkongStoreId: string | null;
  priceTagBarCode: string | null;
  zkongTemplateId?: number | null;
  zkongTemplateName?: string | null;
  fechaCreacion: string;
  fechaActualizacion: string;
  fechaSincronizacion: string | null;
};

export type ZkongStoreRecord = {
  storeId: number;
  storeName: string;
  externalStoreId: string | null;
  agencyId: number | null;
  merchantId: number | null;
  status: number;
};

export type ZkongDiagnostics = {
  effective?: {
    agencyId?: string;
    merchantId?: string;
    agencyIdSource?: string;
    merchantIdSource?: string;
  };
  storeResolution?: {
    storeId?: string;
    source?: string;
  };
};

export type BulkSyncStartResult = {
  jobId: string;
  status: string;
  total: number;
  createdAt: string;
};

export type BulkSyncStatusResult = {
  id: string;
  status: 'queued' | 'running' | 'completed' | 'completed_with_errors' | 'failed';
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  total: number;
  processed: number;
  successCount: number;
  failCount: number;
  results: Array<{
    labelId: string | null;
    success: boolean;
    warnings?: string[];
    batchCode?: number | null;
    errorCode?: string;
    message?: string;
  }>;
};

export type LocalSyncFromZkongResult = {
  empresaId: string;
  tiendaId: string | null;
  storesProcessed: number;
  processed: number;
  remoteProcessed?: number;
  created: number;
  updated: number;
  unchanged?: number;
  deactivated?: number;
  skipped: number;
};

export type BindLabelPayload = {
  labelId?: string | null;
  storeId?: string | null;
  productCode?: string | null;
  itemBarCode?: string | null;
  priceTagCode?: string | null;
  shelfNum?: string | null;
  apMac?: string | null;
};

export type UnbindLabelPayload = {
  labelId?: string | null;
  storeId?: string | null;
  priceTagCodes?: string[];
};

export type BatchBindingRow = {
  productCode: string;
  priceTagCode: string;
  storeId?: string | null;
  shelfNum?: string | null;
  apMac?: string | null;
  [key: string]: unknown;
};

export type BatchBindingResult = {
  rowIndex: number;
  productCode: string;
  priceTagCode: string;
  status: 'success' | 'error';
  message: string;
  zkongResponse?: unknown;
};

export type BatchBindingResponse = {
  validations: { errors: Array<{ rowIndex: number; productCode: string | null; priceTagCode: string | null; messages: string[] }> };
  results: BatchBindingResult[];
  summary: {
    totalRows: number;
    validRows: number;
    errorRows: number;
    status: string;
    successCount?: number;
    failureCount?: number;
    message: string;
  };
};

export type ImportPreviewRow = {
  productCode: string;
  productSku: string | null;
  itemTitle: string | null;
  price: string | null;
  syncStatus: string | null;
};

export type ImportFilePreview = {
  dryRun: true;
  fileName: string;
  sheetName: string;
  headers: string[];
  totalRows: number;
  validRows: number;
  invalidRows: number;
  preview: ImportPreviewRow[];
};

export type ImportFileSyncSummary = {
  enabled: boolean;
  attempted: number;
  success: number;
  failed: number;
  skipped: number;
  credentialsError: string | null;
};

export type ImportFileResult = {
  fileName: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  created: number;
  updated: number;
  processed: number;
  sync: ImportFileSyncSummary;
};

export type ImportJobStatus =
  | 'queued'
  | 'running'
  | 'completed'
  | 'completed_with_errors'
  | 'failed';

export type ImportJob = {
  id: string;
  module: 'labels' | 'articles';
  fileName: string;
  status: ImportJobStatus;
  totalRows: number;
  syncEnabled: boolean;
  processed: number;
  imported: number;
  created: number;
  updated: number;
  synced: number;
  failed: number;
  skipped: number;
  credentialsError: string | null;
  error: { code: string; message: string } | null;
};

@Injectable({ providedIn: 'root' })
export class LabelsService {
  private static readonly PROVIDER_TIMEOUT_MS = 85000;
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);

  async list(empresaId?: string | null): Promise<LabelRecord[]> {
    const token = this.authService.getToken();
    const params = empresaId ? { empresaId } : undefined;

    const response = await firstValueFrom(
      this.http.get<{ success: boolean; data: LabelRecord[] }>(`${API_BASE_URL}/labels`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        params
      })
    );

    return response.data ?? [];
  }

  async listLiveFromZkong(empresaId: string, tiendaId?: string | null): Promise<LabelRecord[]> {
    const token = this.authService.getToken();

    if (!token) {
      return [];
    }

    const params: Record<string, string> = { empresaId };
    if (tiendaId) {
      params['tiendaId'] = tiendaId;
    }

    const response = await firstValueFrom(
      this.http.get<{ success: boolean; data: LabelRecord[] }>(`${API_BASE_URL}/labels/zkong/live`, {
        headers: { Authorization: `Bearer ${token}` },
        params
      }).pipe(timeout(LabelsService.PROVIDER_TIMEOUT_MS))
    );

    return response.data ?? [];
  }

  async syncLocalFromZkong(empresaId: string, tiendaId?: string | null): Promise<LocalSyncFromZkongResult> {
    const token = this.authService.getToken();
    if (!token) {
      throw new Error('Missing auth token');
    }

    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: LocalSyncFromZkongResult }>(`${API_BASE_URL}/labels/zkong/sync-local`, {
        empresaId,
        tiendaId: tiendaId || null
      }, {
        headers: { Authorization: `Bearer ${token}` }
      }).pipe(timeout(LabelsService.PROVIDER_TIMEOUT_MS))
    );

    return response.data;
  }

  async create(payload: Partial<LabelRecord>): Promise<LabelRecord> {
    const token = this.authService.getToken();

    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: LabelRecord }>(`${API_BASE_URL}/labels`, payload, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined
      })
    );

    return response.data;
  }

  async update(id: string, payload: Partial<LabelRecord>): Promise<LabelRecord> {
    const token = this.authService.getToken();

    const response = await firstValueFrom(
      this.http.patch<{ success: boolean; data: LabelRecord }>(`${API_BASE_URL}/labels/${id}`, payload, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined
      })
    );

    return response.data;
  }

  async remove(id: string): Promise<void> {
    const token = this.authService.getToken();

    await firstValueFrom(
      this.http.delete<{ success: boolean }>(`${API_BASE_URL}/labels/${id}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined
      })
    );
  }

  async importFromExcel(
    rows: Array<Record<string, unknown>>,
    companies: Array<{ id: string; nombre: string }>,
    fallbackCompanyId?: string | null,
    stores: Array<{ id: string; empresaId: string | null; nombre: string; codigo?: string | null }> = [],
    syncToZkong = true
  ): Promise<LabelRecord[]> {
    const token = this.authService.getToken();

    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: LabelRecord[] }>(`${API_BASE_URL}/labels/import`, {
        rows,
        companies,
        fallbackCompanyId,
        stores,
        syncToZkong
      }, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined
      })
    );

    return response.data ?? [];
  }

  /** Uploads the spreadsheet and asks the backend to validate it without persisting anything. */
  async previewImportFile(file: File, empresaId: string): Promise<ImportFilePreview> {
    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: ImportFilePreview }>(
        `${API_BASE_URL}/labels/import-file`,
        this.buildImportFormData(file, empresaId, { dryRun: true }),
        { headers: this.authHeaders() }
      )
    );

    return response.data;
  }

  /** Uploads the spreadsheet and runs the real import server-side. */
  async importFile(file: File, empresaId: string, syncToZkong = true): Promise<ImportFileResult> {
    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: Omit<ImportFileResult, 'sync'>; sync: ImportFileSyncSummary }>(
        `${API_BASE_URL}/labels/import-file`,
        this.buildImportFormData(file, empresaId, { dryRun: false, syncToZkong }),
        { headers: this.authHeaders() }
      )
    );

    return { ...response.data, sync: response.sync };
  }

  /** Starts the import as a background job so long files do not hit the request timeout. */
  async startImportFileJob(file: File, empresaId: string, syncToZkong = true): Promise<ImportJob> {
    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: ImportJob }>(
        `${API_BASE_URL}/labels/import-file`,
        this.buildImportFormData(file, empresaId, { dryRun: false, syncToZkong, async: true }),
        { headers: this.authHeaders() }
      )
    );

    return response.data;
  }

  async getImportJob(jobId: string): Promise<ImportJob> {
    const response = await firstValueFrom(
      this.http.get<{ success: boolean; data: ImportJob }>(`${API_BASE_URL}/labels/import-jobs/${jobId}`, {
        headers: this.authHeaders()
      })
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

  async listZkongStores(): Promise<ZkongStoreRecord[]> {
    const token = this.authService.getToken();

    if (!token) {
      return [];
    }

    const [account, password, baseUrl, language] = await Promise.all([
      this.authService.loadProviderSetting('zkong.account'),
      this.authService.loadProviderSetting('zkong.password'),
      this.authService.loadProviderSetting('zkong.baseUrl'),
      this.authService.loadProviderSetting('zkong.language')
    ]);

    try {
      const response = await firstValueFrom(
        this.http.post<{ success: boolean; data?: ZkongStoreRecord[] }>(`${API_BASE_URL}/providers/zkong/stores`, {
          credentials: {
            account: account ?? '',
            password: password ?? '',
            baseUrl: baseUrl ?? '',
            language: language ?? ''
          }
        }, {
          headers: { Authorization: `Bearer ${token}` }
        }).pipe(timeout(LabelsService.PROVIDER_TIMEOUT_MS))
      );

      return response.data ?? [];
    } catch {
      return [];
    }
  }

  async runZkongDiagnostics(label: LabelRecord): Promise<ZkongDiagnostics | null> {
    const token = this.authService.getToken();
    if (!token) {
      return null;
    }

    const [account, password, baseUrl, language] = await Promise.all([
      this.authService.loadProviderSetting('zkong.account'),
      this.authService.loadProviderSetting('zkong.password'),
      this.authService.loadProviderSetting('zkong.baseUrl'),
      this.authService.loadProviderSetting('zkong.language')
    ]);

    try {
      const response = await firstValueFrom(
        this.http.post<{ success: boolean; data?: ZkongDiagnostics }>(`${API_BASE_URL}/providers/zkong/diagnostics`, {
          label,
          credentials: {
            account: account ?? '',
            password: password ?? '',
            baseUrl: baseUrl ?? '',
            language: language ?? ''
          }
        }, {
          headers: { Authorization: `Bearer ${token}` }
        }).pipe(timeout(LabelsService.PROVIDER_TIMEOUT_MS))
      );

      return response.data ?? null;
    } catch {
      return null;
    }
  }

  async startBulkSync(labelIds: string[]): Promise<BulkSyncStartResult> {
    const token = this.authService.getToken();
    if (!token) {
      throw new Error('Missing auth token');
    }

    const [account, password, baseUrl, language] = await Promise.all([
      this.authService.loadProviderSetting('zkong.account'),
      this.authService.loadProviderSetting('zkong.password'),
      this.authService.loadProviderSetting('zkong.baseUrl'),
      this.authService.loadProviderSetting('zkong.language')
    ]);

    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: BulkSyncStartResult }>(`${API_BASE_URL}/providers/zkong/sync-labels-batch`, {
        labelIds,
        credentials: {
          account: account ?? '',
          password: password ?? '',
          baseUrl: baseUrl ?? '',
          language: language ?? ''
        }
      }, {
        headers: { Authorization: `Bearer ${token}` }
      }).pipe(timeout(LabelsService.PROVIDER_TIMEOUT_MS))
    );

    return response.data;
  }

  async getBulkSyncStatus(jobId: string): Promise<BulkSyncStatusResult> {
    const token = this.authService.getToken();
    if (!token) {
      throw new Error('Missing auth token');
    }

    const response = await firstValueFrom(
      this.http.get<{ success: boolean; data: BulkSyncStatusResult }>(`${API_BASE_URL}/providers/zkong/sync-labels-batch/${jobId}`, {
        headers: { Authorization: `Bearer ${token}` }
      }).pipe(timeout(LabelsService.PROVIDER_TIMEOUT_MS))
    );

    return response.data;
  }

  async syncToZkong(label: LabelRecord): Promise<{ success: boolean; message?: string }> {
    const token = this.authService.getToken();

    try {
      const [account, password, baseUrl, language] = await Promise.all([
        this.authService.loadProviderSetting('zkong.account'),
        this.authService.loadProviderSetting('zkong.password'),
        this.authService.loadProviderSetting('zkong.baseUrl'),
        this.authService.loadProviderSetting('zkong.language')
      ]);

      const response = await firstValueFrom(
        this.http.post<{ success: boolean; data?: { warnings?: string[]; batchImport?: { message?: string; code?: number } }; error?: { message?: string; details?: unknown }; message?: string; details?: unknown }>(`${API_BASE_URL}/providers/zkong/sync-label`, {
          label,
          credentials: {
            account: account ?? '',
            password: password ?? '',
            baseUrl: baseUrl ?? '',
            language: language ?? ''
          }
        }, {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined
        }).pipe(timeout(LabelsService.PROVIDER_TIMEOUT_MS))
      );

      if (!response.success) {
        const detailed = this.extractSyncMessage(response);
        return { success: false, message: detailed || 'Unable to sync label' };
      }

      const warningMessage = response.data?.warnings?.length
        ? response.data.warnings.join(' | ')
        : response.data?.batchImport?.message || undefined;

      return { success: true, message: warningMessage };
    } catch (error: unknown) {
      if (error && typeof error === 'object' && 'name' in error && (error as { name?: string }).name === 'TimeoutError') {
        return { success: false, message: 'La sincronización excedió el tiempo máximo. Reintenta en unos segundos.' };
      }

      const errorMessage = this.extractSyncMessage(error) || 'Unable to sync label';

      return { success: false, message: errorMessage };
    }
  }

  async bindLabel(payload: BindLabelPayload): Promise<{ success: boolean; message?: string }> {
    const token = this.authService.getToken();
    if (!token) {
      return { success: false, message: 'Missing auth token' };
    }

    try {
      const [account, password, baseUrl, language] = await Promise.all([
        this.authService.loadProviderSetting('zkong.account'),
        this.authService.loadProviderSetting('zkong.password'),
        this.authService.loadProviderSetting('zkong.baseUrl'),
        this.authService.loadProviderSetting('zkong.language')
      ]);

      const response = await firstValueFrom(
        this.http.post<{ success: boolean; data?: { response?: { message?: string } }; error?: { message?: string }; message?: string }>(`${API_BASE_URL}/providers/zkong/bind-label`, {
          ...payload,
          credentials: {
            account: account ?? '',
            password: password ?? '',
            baseUrl: baseUrl ?? '',
            language: language ?? ''
          }
        }, {
          headers: { Authorization: `Bearer ${token}` }
        }).pipe(timeout(LabelsService.PROVIDER_TIMEOUT_MS))
      );

      if (!response.success) {
        return { success: false, message: this.extractSyncMessage(response) || 'No se pudo vincular la etiqueta' };
      }

      const providerMessage = response.data?.response?.message;
      return { success: true, message: providerMessage || 'Vinculacion enviada a la plataforma' };
    } catch (error) {
      return { success: false, message: this.extractSyncMessage(error) || 'No se pudo vincular la etiqueta' };
    }
  }

  async unbindLabel(payload: UnbindLabelPayload): Promise<{ success: boolean; message?: string }> {
    const token = this.authService.getToken();
    if (!token) {
      return { success: false, message: 'Missing auth token' };
    }

    try {
      const [account, password, baseUrl, language] = await Promise.all([
        this.authService.loadProviderSetting('zkong.account'),
        this.authService.loadProviderSetting('zkong.password'),
        this.authService.loadProviderSetting('zkong.baseUrl'),
        this.authService.loadProviderSetting('zkong.language')
      ]);

      const response = await firstValueFrom(
        this.http.post<{ success: boolean; data?: { response?: { message?: string } }; error?: { message?: string }; message?: string }>(`${API_BASE_URL}/providers/zkong/unbind-label`, {
          ...payload,
          credentials: {
            account: account ?? '',
            password: password ?? '',
            baseUrl: baseUrl ?? '',
            language: language ?? ''
          }
        }, {
          headers: { Authorization: `Bearer ${token}` }
        }).pipe(timeout(LabelsService.PROVIDER_TIMEOUT_MS))
      );

      if (!response.success) {
        return { success: false, message: this.extractSyncMessage(response) || 'No se pudo desvincular la etiqueta' };
      }

      const providerMessage = response.data?.response?.message;
      return { success: true, message: providerMessage || 'Desvinculacion enviada a la plataforma' };
    } catch (error) {
      return { success: false, message: this.extractSyncMessage(error) || 'No se pudo desvincular la etiqueta' };
    }
  }

  private extractSyncMessage(errorLike: unknown): string | undefined {
    if (!errorLike) {
      return undefined;
    }

    if (typeof errorLike === 'string') {
      const trimmed = errorLike.trim();
      return trimmed || undefined;
    }

    if (errorLike instanceof HttpErrorResponse) {
      const fromBody = this.extractSyncMessage(errorLike.error);
      if (fromBody) {
        return fromBody;
      }

      return errorLike.status
        ? `Error HTTP ${errorLike.status}${errorLike.statusText ? `: ${errorLike.statusText}` : ''}`
        : errorLike.message;
    }

    if (typeof errorLike !== 'object') {
      return undefined;
    }

    const candidate = errorLike as {
      message?: unknown;
      error?: unknown;
      details?: unknown;
      data?: unknown;
      batchImport?: unknown;
      code?: unknown;
    };

    if (typeof candidate.message === 'string' && candidate.message.trim()) {
      return candidate.message.trim();
    }

    const nestedSources = [candidate.error, candidate.details, candidate.data, candidate.batchImport];
    for (const source of nestedSources) {
      const nested = this.extractSyncMessage(source);
      if (nested) {
        return nested;
      }
    }

    if (typeof candidate.code === 'number') {
      return `Error código ${candidate.code}`;
    }

    return undefined;
  }

  async batchBind(rows: BatchBindingRow[], defaultStoreId?: string | null): Promise<BatchBindingResponse> {
    const token = this.authService.getToken();

    if (!token) {
      throw new Error('Not authenticated');
    }

    return firstValueFrom(
      this.http.post<BatchBindingResponse>(`${API_BASE_URL}/labels/batch-bind`, {
        rows,
        defaultStoreId: defaultStoreId || null
      }, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: LabelsService.PROVIDER_TIMEOUT_MS
      }),
      { defaultValue: { validations: { errors: [] }, results: [], summary: { totalRows: 0, validRows: 0, errorRows: 0, status: 'failed', message: 'Unknown error' } } }
    ).then((response) => response as BatchBindingResponse);
  }
}
