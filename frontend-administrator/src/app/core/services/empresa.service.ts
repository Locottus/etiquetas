import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from '../config/api.config';

export interface Empresa {
  id: string;
  nombre: string;
  direccion: string;
  telefono: string;
  paginaWeb: string | null;
  activo: boolean;
  fechaInicio: string | null;
  fechaExpiracion: string | null;
  zkongStoreId?: number | null;
  externalStoreId?: string | null;
  agencyId?: number | null;
  merchantId?: number | null;
  merchantName?: string | null;
  contacts?: string | null;
  mailbox?: string | null;
  comment?: string | null;
  zkongStatus?: number | null;
  dataSource?: string | null;
  fechaSincronizacion?: string | null;
  totalUsuarios?: number;
}

export type EmpresaPayload = Omit<Empresa, 'id' | 'totalUsuarios'>;

@Injectable({ providedIn: 'root' })
export class EmpresaService {
  private readonly http = inject(HttpClient);

  async list(): Promise<Empresa[]> {
    const r = await firstValueFrom(
      this.http.get<{ data: Empresa[] }>(`${API_BASE_URL}/empresas`)
    );
    return r.data;
  }

  async create(payload: EmpresaPayload): Promise<Empresa> {
    const r = await firstValueFrom(
      this.http.post<{ data: Empresa }>(`${API_BASE_URL}/empresas`, payload)
    );
    return r.data;
  }

  async update(id: string, payload: Partial<EmpresaPayload>): Promise<Empresa> {
    const r = await firstValueFrom(
      this.http.patch<{ data: Empresa }>(`${API_BASE_URL}/empresas/${id}`, payload)
    );
    return r.data;
  }
}
