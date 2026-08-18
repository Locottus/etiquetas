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
  fechaCreacion?: string;
  fechaActualizacion?: string;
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
}
