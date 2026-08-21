import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { API_BASE_URL } from '../config/api.config';
import { AuthService } from './auth.service';

export interface StoreRecord {
  id: string;
  empresaId: string | null;
  empresaNombre: string | null;
  nombre: string;
  codigo: string | null;
  direccion: string | null;
  activo: boolean;
  zkongStoreId?: string | number | null;
  externalStoreId?: string | null;
  contacts?: string | null;
  phone?: string | null;
  mailbox?: string | null;
  comment?: string | null;
  zkongStatus?: number | null;
  fechaSincronizacion?: string | null;
  fechaCreacion?: string;
  fechaActualizacion?: string;
}

export interface StoreLocalSyncResult {
  storesProcessed: number;
  storesSynchronized: number;
}

@Injectable({ providedIn: 'root' })
export class StoreService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);

  async list(empresaId?: string | null): Promise<StoreRecord[]> {
    const token = this.authService.getToken();
    const params = empresaId ? { empresaId } : undefined;
    const response = await firstValueFrom(
      this.http.get<{ success: boolean; data: StoreRecord[] }>(`${API_BASE_URL}/stores`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        params
      })
    );
    return response.data ?? [];
  }

  async syncLocalFromZkong(): Promise<StoreLocalSyncResult> {
    const token = this.authService.getToken();
    const response = await firstValueFrom(this.http.post<{ success: boolean; data: StoreLocalSyncResult }>(`${API_BASE_URL}/providers/zkong/stores/sync-local`, {}, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined
    }));
    return response.data;
  }
}
