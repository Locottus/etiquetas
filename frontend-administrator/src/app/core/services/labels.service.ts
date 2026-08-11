import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { AuthService } from './auth.service';

const API_BASE_URL = 'http://localhost:5000/api/v1';

export type LabelRecord = {
  id: string;
  empresaId: string | null;
  empresaNombre: string | null;
  codigo: string;
  codigoZkong: string | null;
  nombre: string | null;
  descripcion: string | null;
  estado: 'pendiente' | 'sincronizado' | 'error' | 'desvinculada';
  itemBarcode: string | null;
  storeId: string | null;
  metadata: Record<string, unknown>;
  fechaCreacion: string;
  fechaActualizacion: string;
  fechaSincronizacion: string | null;
};

@Injectable({ providedIn: 'root' })
export class LabelsService {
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

  async create(payload: Partial<LabelRecord>): Promise<LabelRecord> {
    const token = this.authService.getToken();

    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: LabelRecord }>(`${API_BASE_URL}/labels`, payload, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined
      })
    );

    return response.data;
  }

  async importFromExcel(rows: Array<Record<string, unknown>>, companies: Array<{ id: string; nombre: string }>, fallbackCompanyId?: string | null): Promise<LabelRecord[]> {
    const token = this.authService.getToken();

    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: LabelRecord[] }>(`${API_BASE_URL}/labels/import`, { rows, companies, fallbackCompanyId }, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined
      })
    );

    return response.data ?? [];
  }
}
