import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom, timeout } from 'rxjs';

import { API_BASE_URL } from '../config/api.config';
import { AuthService } from './auth.service';
import { ZkongCredentialsService } from './zkong-credentials.service';

export type LabelRecord = {
  id: string;
  empresaId: string | null;
  empresaNombre?: string | null;
  tiendaId: string | null;
  tiendaNombre?: string | null;
  tiendaCodigo?: string | null;
  articuloId?: string | null;
  syncStatus: 'pendiente' | 'sincronizado' | 'error' | 'desvinculada';
  productCode: string;
  productSku: string | null;
  itemTitle: string | null;
  promotionText?: string | null;
  barCode: string | null;
  originalPrice?: string | null;
  price?: string | null;
  unitName?: number | null;
  attrCategory?: string | null;
  attrName?: string | null;
  custFeature1?: string | null;
  custFeature2?: string | null;
  zkongStoreId: string | null;
  priceTagBarCode: string | null;
  isLocal?: boolean;
  source?: 'local' | 'zkong';
  fechaSincronizacion?: string | null;
  fechaCreacion?: string;
  fechaActualizacion?: string;
  accessPointMac?: string | null;
  accessPointName?: string | null;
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

export type LabelProviderActionResult = {
  success: boolean;
  message?: string;
};

export type LabelSaveResult = {
  data: LabelRecord;
  sync?: { attempted: boolean; success: boolean; message: string | null; errorCode: string | null };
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

export type ImportJobDetail = {
  productCode: string | null;
  operation: string;
  status: 'success' | 'error' | 'skipped';
  code: string | number | null;
  message: string;
};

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
  details: ImportJobDetail[];
};

@Injectable({ providedIn: 'root' })
export class LabelsService {
  private static readonly PROVIDER_TIMEOUT_MS = 85000;
  private static readonly IMPORT_TIMEOUT_MS = 10 * 60 * 1000;

  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);
  private readonly zkong = inject(ZkongCredentialsService);

  private getCurrentEmpresaId(): string {
    const empresaId = this.authService.currentEmpresa()?.id ?? null;
    if (!empresaId) {
      throw new Error('No active company selected.');
    }

    return empresaId;
  }

  private scopePayload(payload: Partial<LabelRecord>): Partial<LabelRecord> {
    return {
      ...payload,
      empresaId: this.getCurrentEmpresaId()
    };
  }

  async list(empresaId?: string | null): Promise<LabelRecord[]> {
    const params = empresaId ? { empresaId } : undefined;

    const response = await firstValueFrom(
      this.http.get<{ success: boolean; data: LabelRecord[] }>(`${API_BASE_URL}/labels`, { params })
        .pipe(timeout(LabelsService.PROVIDER_TIMEOUT_MS))
    );

    return response.data ?? [];
  }

  async syncLocalFromZkong(empresaId: string, tiendaId?: string | null): Promise<LocalSyncFromZkongResult> {
    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: LocalSyncFromZkongResult }>(`${API_BASE_URL}/labels/zkong/sync-local`, {
        empresaId,
        tiendaId: tiendaId || null
      }).pipe(timeout(LabelsService.PROVIDER_TIMEOUT_MS))
    );

    if (!response?.success || !response.data) {
      throw new Error(this.extractMessage(response) || 'No se pudo sincronizar la base local de etiquetas.');
    }

    return response.data;
  }

  async create(payload: Partial<LabelRecord>): Promise<LabelSaveResult> {
    const scopedPayload = this.scopePayload(payload);
    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: LabelRecord; sync?: LabelSaveResult['sync'] }>(`${API_BASE_URL}/labels`, scopedPayload)
    );

    return { data: response.data, sync: response.sync };
  }

  async update(id: string, payload: Partial<LabelRecord>): Promise<LabelSaveResult> {
    const scopedPayload = this.scopePayload(payload);
    const response = await firstValueFrom(
      this.http.patch<{ success: boolean; data: LabelRecord; sync?: LabelSaveResult['sync'] }>(`${API_BASE_URL}/labels/${id}`, scopedPayload)
    );

    return { data: response.data, sync: response.sync };
  }

  async remove(id: string): Promise<void> {
    await firstValueFrom(
      this.http.delete<{ success: boolean }>(`${API_BASE_URL}/labels/${id}`)
    );
  }

  async importFromExcel(
    rows: Array<Record<string, unknown>>,
    fallbackCompanyId: string,
    companyName: string,
    stores: Array<{ id: string; empresaId: string | null; nombre: string; codigo?: string | null }> = [],
    syncToZkong = true
  ): Promise<LabelRecord[]> {
    const companies = [{ id: fallbackCompanyId, nombre: companyName }];

    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: LabelRecord[] }>(`${API_BASE_URL}/labels/import`, {
        rows,
        companies,
        fallbackCompanyId,
        stores,
        syncToZkong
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
        { timeout: LabelsService.PROVIDER_TIMEOUT_MS }
      ).pipe(timeout(LabelsService.PROVIDER_TIMEOUT_MS))
    );

    return response.data;
  }

  /** Uploads the spreadsheet and runs the real import server-side. */
  async importFile(file: File, empresaId: string, syncToZkong = true): Promise<ImportFileResult> {
    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: Omit<ImportFileResult, 'sync'>; sync: ImportFileSyncSummary }>(
        `${API_BASE_URL}/labels/import-file`,
        this.buildImportFormData(file, empresaId, { dryRun: false, syncToZkong }),
        { timeout: LabelsService.IMPORT_TIMEOUT_MS }
      ).pipe(timeout(LabelsService.IMPORT_TIMEOUT_MS))
    );

    return { ...response.data, sync: response.sync };
  }

  /** Starts the import as a background job so long files do not hit the request timeout. */
  async startImportFileJob(file: File, empresaId: string, syncToZkong = true): Promise<ImportJob> {
    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: ImportJob }>(
        `${API_BASE_URL}/labels/import-file`,
        this.buildImportFormData(file, empresaId, { dryRun: false, syncToZkong, async: true }),
        { timeout: LabelsService.PROVIDER_TIMEOUT_MS }
      ).pipe(timeout(LabelsService.PROVIDER_TIMEOUT_MS))
    );

    return response.data;
  }

  async getImportJob(jobId: string): Promise<ImportJob> {
    const response = await firstValueFrom(
      this.http.get<{ success: boolean; data: ImportJob }>(`${API_BASE_URL}/labels/import-jobs/${jobId}`)
    );

    return response.data;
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

  async syncToZkong(label: LabelRecord): Promise<{ success: boolean; message?: string }> {
    try {
      const response = await firstValueFrom(
        this.http.post<{
          success: boolean;
          data?: { warnings?: string[]; batchImport?: { message?: string } };
          error?: { message?: string };
          message?: string;
        }>(
          `${API_BASE_URL}/providers/zkong/sync-label`,
          this.zkong.withCredentials({ label }),
          { timeout: LabelsService.PROVIDER_TIMEOUT_MS }
        ).pipe(timeout(LabelsService.PROVIDER_TIMEOUT_MS))
      );

      if (!response.success) {
        return { success: false, message: this.extractMessage(response) || 'No se pudo sincronizar la etiqueta.' };
      }

      const warningMessage = response.data?.warnings?.length
        ? response.data.warnings.join(' | ')
        : response.data?.batchImport?.message;

      return { success: true, message: warningMessage || 'Sincronizacion enviada.' };
    } catch (error) {
      return { success: false, message: this.extractMessage(error) || 'No se pudo sincronizar la etiqueta.' };
    }
  }

  async bindLabel(payload: BindLabelPayload): Promise<LabelProviderActionResult> {
    try {
      const response = await firstValueFrom(
        this.http.post<{
          success: boolean;
          data?: { response?: { code?: number; message?: string } };
          error?: { message?: string };
          message?: string;
        }>(
          `${API_BASE_URL}/providers/zkong/bind-label`,
          this.zkong.withCredentials(payload),
          { timeout: LabelsService.PROVIDER_TIMEOUT_MS }
        ).pipe(timeout(LabelsService.PROVIDER_TIMEOUT_MS))
      );

      if (!response.success) {
        return { success: false, message: this.extractMessage(response) || 'No se pudo vincular la etiqueta.' };
      }

      return { success: true, message: this.formatProviderResponse(response.data?.response) || 'Vinculacion enviada.' };
    } catch (error) {
      return { success: false, message: this.extractMessage(error) || 'No se pudo vincular la etiqueta.' };
    }
  }

  async unbindLabel(payload: UnbindLabelPayload): Promise<LabelProviderActionResult> {
    try {
      const response = await firstValueFrom(
        this.http.post<{
          success: boolean;
          data?: { response?: { code?: number; message?: string } };
          error?: { message?: string };
          message?: string;
        }>(
          `${API_BASE_URL}/providers/zkong/unbind-label`,
          this.zkong.withCredentials(payload),
          { timeout: LabelsService.PROVIDER_TIMEOUT_MS }
        ).pipe(timeout(LabelsService.PROVIDER_TIMEOUT_MS))
      );

      if (!response.success) {
        return { success: false, message: this.extractMessage(response) || 'No se pudo desvincular la etiqueta.' };
      }

      return { success: true, message: this.formatProviderResponse(response.data?.response) || 'Desvinculacion enviada.' };
    } catch (error) {
      return { success: false, message: this.extractMessage(error) || 'No se pudo desvincular la etiqueta.' };
    }
  }

  findByScannedProduct(labels: LabelRecord[], scannedCode: string): LabelRecord | null {
    const normalizedTarget = normalizeScanCode(scannedCode);
    if (!normalizedTarget) {
      return null;
    }

    return labels.find((label) => {
      const candidates = [label.productCode, label.productSku, label.barCode];
      return candidates.some((candidate) => normalizeScanCode(candidate) === normalizedTarget);
    }) ?? null;
  }

  private extractMessage(errorLike: unknown): string | undefined {
    if (!errorLike) {
      return undefined;
    }

    if (typeof errorLike === 'string') {
      const trimmed = errorLike.trim();
      return trimmed || undefined;
    }

    if (errorLike instanceof HttpErrorResponse) {
      if (errorLike.status === 403) {
        return 'Tu usuario no tiene permisos para provisonar etiquetas.';
      }

      const fromBody = this.extractMessage(errorLike.error);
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
      response?: unknown;
      code?: unknown;
    };

    if (typeof candidate.message === 'string' && candidate.message.trim()) {
      return candidate.message.trim();
    }

    const nestedSources = [candidate.error, candidate.details, candidate.data, candidate.response];
    for (const source of nestedSources) {
      const nested = this.extractMessage(source);
      if (nested) {
        return nested;
      }
    }

    if (typeof candidate.code === 'number') {
      return `Error codigo ${candidate.code}`;
    }

    return undefined;
  }

  private formatProviderResponse(response?: { code?: number; message?: string }): string | undefined {
    if (!response?.message) {
      return undefined;
    }

    return response.code !== undefined
      ? `ZKONG ${response.code}: ${response.message}`
      : response.message;
  }
}

function normalizeScanCode(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}
