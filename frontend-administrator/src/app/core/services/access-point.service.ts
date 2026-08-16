import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { AuthService } from './auth.service';
import { API_BASE_URL } from '../config/api.config';

export type AccessPointRecord = {
  id: string;
  empresaId: string;
  empresaNombre: string | null;
  tiendaId: string;
  tiendaNombre: string | null;
  zkongStoreId: string | null;
  apId: number | null;
  apMac: string;
  apName: string | null;
  model: string | null;
  sn: string | null;
  online: number | null;
  operstate: number | null;
  comment: string | null;
  activo: boolean;
  lastSeenAt: string | null;
  fechaCreacion: string;
  fechaActualizacion: string;
};

export type LabelAccessPointAssignment = {
  id: string;
  labelId: string;
  accessPointId: string;
  syncStatus: string;
  lastProviderCode: number | null;
  lastProviderMessage: string | null;
  fechaSincronizacion: string | null;
  accessPoint: {
    id: string;
    apMac: string | null;
    apName: string | null;
    online: number | null;
    operstate: number | null;
    tiendaId: string | null;
    empresaId: string | null;
    zkongStoreId: string | null;
  } | null;
};

export type LabelAccessPointBulkAssignResult = {
  total: number;
  successCount: number;
  failCount: number;
  results: Array<{
    labelId: string;
    success: boolean;
    code?: string;
    message?: string;
  }>;
};

@Injectable({ providedIn: 'root' })
export class AccessPointService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);

  private buildHeaders() {
    const token = this.authService.getToken();
    return token ? { Authorization: `Bearer ${token}` } : undefined;
  }

  async list(empresaId?: string | null, tiendaId?: string | null): Promise<AccessPointRecord[]> {
    const params: Record<string, string> = {};
    if (empresaId) {
      params['empresaId'] = empresaId;
    }

    if (tiendaId) {
      params['tiendaId'] = tiendaId;
    }

    const response = await firstValueFrom(
      this.http.get<{ success: boolean; data: AccessPointRecord[] }>(`${API_BASE_URL}/access-points`, {
        headers: this.buildHeaders(),
        params
      })
    );

    return response.data ?? [];
  }

  async sync(empresaId: string, tiendaId: string): Promise<AccessPointRecord[]> {
    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: AccessPointRecord[] }>(`${API_BASE_URL}/access-points/sync`, {
        empresaId,
        tiendaId
      }, {
        headers: this.buildHeaders()
      })
    );

    return response.data ?? [];
  }

  async assignLabel(labelId: string, accessPointId: string, syncToZkong = true): Promise<LabelAccessPointAssignment> {
    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: LabelAccessPointAssignment }>(`${API_BASE_URL}/access-points/assign`, {
        labelId,
        accessPointId,
        syncToZkong
      }, {
        headers: this.buildHeaders()
      })
    );

    return response.data;
  }

  async assignLabelsBulk(labelIds: string[], accessPointId: string, syncToZkong = true): Promise<LabelAccessPointBulkAssignResult> {
    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: LabelAccessPointBulkAssignResult }>(`${API_BASE_URL}/access-points/assign-bulk`, {
        labelIds,
        accessPointId,
        syncToZkong
      }, {
        headers: this.buildHeaders()
      })
    );

    return response.data;
  }
}
