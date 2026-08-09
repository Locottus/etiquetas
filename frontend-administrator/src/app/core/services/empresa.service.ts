import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

export interface Empresa {
  id: string;
  nombre: string;
  direccion: string;
  telefono: string;
  paginaWeb: string | null;
  activo: boolean;
  fechaInicio: string | null;
  fechaExpiracion: string | null;
  totalUsuarios?: number;
}

export type EmpresaPayload = Omit<Empresa, 'id' | 'totalUsuarios'>;

const API = 'http://localhost:5000/api/v1';

@Injectable({ providedIn: 'root' })
export class EmpresaService {
  private readonly http = inject(HttpClient);

  async list(): Promise<Empresa[]> {
    const r = await firstValueFrom(
      this.http.get<{ data: Empresa[] }>(`${API}/empresas`)
    );
    return r.data;
  }

  async create(payload: EmpresaPayload): Promise<Empresa> {
    const r = await firstValueFrom(
      this.http.post<{ data: Empresa }>(`${API}/empresas`, payload)
    );
    return r.data;
  }

  async update(id: string, payload: Partial<EmpresaPayload>): Promise<Empresa> {
    const r = await firstValueFrom(
      this.http.patch<{ data: Empresa }>(`${API}/empresas/${id}`, payload)
    );
    return r.data;
  }
}
