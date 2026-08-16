import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { API_BASE_URL } from '../config/api.config';

export interface StoreRecord {
  id: string;
  empresaId: string | null;
  empresaNombre: string | null;
  nombre: string;
  codigo: string | null;
  direccion: string | null;
  activo: boolean;
  zkongStoreId?: string | number | null;
  fechaCreacion: string;
  fechaActualizacion: string;
}

@Injectable({ providedIn: 'root' })
export class StoreService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);

  async list(empresaId?: string | null): Promise<StoreRecord[]> {
    const token = this.authService.getToken();
    const params = empresaId ? { empresaId } : undefined;
    const response = await firstValueFrom(this.http.get<{ success: boolean; data: StoreRecord[] }>(`${API_BASE_URL}/stores`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      params
    }));
    return response.data ?? [];
  }

  async create(payload: Partial<StoreRecord>): Promise<StoreRecord> {
    const token = this.authService.getToken();
    const response = await firstValueFrom(this.http.post<{ success: boolean; data: StoreRecord }>(`${API_BASE_URL}/stores`, payload, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined
    }));
    return response.data;
  }

  async update(id: string, payload: Partial<StoreRecord>): Promise<StoreRecord> {
    const token = this.authService.getToken();
    const response = await firstValueFrom(this.http.patch<{ success: boolean; data: StoreRecord }>(`${API_BASE_URL}/stores/${id}`, payload, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined
    }));
    return response.data;
  }
}
