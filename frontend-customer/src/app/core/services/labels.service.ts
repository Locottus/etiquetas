import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom, timeout } from 'rxjs';

import { API_BASE_URL } from '../config/api.config';
import { ZkongCredentialsService } from './zkong-credentials.service';

export type LabelRecord = {
  id: string;
  empresaId: string | null;
  tiendaId: string | null;
  syncStatus: 'pendiente' | 'sincronizado' | 'error' | 'desvinculada';
  productCode: string;
  productSku: string | null;
  itemTitle: string | null;
  barCode: string | null;
  zkongStoreId: string | null;
  priceTagBarCode: string | null;
  accessPointMac?: string | null;
};

export type BindLabelPayload = {
  labelId: string;
  storeId?: string | null;
  itemBarCode?: string | null;
  priceTagCode?: string | null;
  shelfNum?: string | null;
  apMac?: string | null;
};

@Injectable({ providedIn: 'root' })
export class LabelsService {
  private static readonly PROVIDER_TIMEOUT_MS = 85000;

  private readonly http = inject(HttpClient);
  private readonly zkong = inject(ZkongCredentialsService);

  async list(empresaId?: string | null): Promise<LabelRecord[]> {
    const params = empresaId ? { empresaId } : undefined;

    const response = await firstValueFrom(
      this.http.get<{ success: boolean; data: LabelRecord[] }>(`${API_BASE_URL}/labels`, { params })
    );

    return response.data ?? [];
  }

  async bindLabel(payload: BindLabelPayload): Promise<{ success: boolean; message?: string }> {
    try {
      const response = await firstValueFrom(
        this.http.post<{
          success: boolean;
          data?: { response?: { message?: string } };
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

      return { success: true, message: response.data?.response?.message || 'Vinculacion enviada a ZKONG.' };
    } catch (error) {
      return { success: false, message: this.extractMessage(error) || 'No se pudo vincular la etiqueta.' };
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
}

function normalizeScanCode(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}
