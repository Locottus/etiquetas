import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from '../config/api.config';

export interface AdminUser {
  id: string;
  usuario: string;
  activo: boolean;
  esAdministrador: boolean;
  tipoUsuarioId: string;
  tipoUsuarioDescripcion: string;
  empresaId: string | null;
  empresaNombre: string | null;
  fechaInicio: string | null;
  fechaExpiracion: string | null;
}

export interface TipoUsuario {
  id: string;
  descripcion: string;
}

export interface CreateUserPayload {
  usuario: string;
  password: string;
  tipoUsuarioDescripcion: string;
  activo?: boolean;
  esAdministrador?: boolean;
  empresaId?: string | null;
}

export interface UpdateUserPayload {
  activo?: boolean;
  esAdministrador?: boolean;
  tipoUsuarioDescripcion?: string;
  empresaId?: string | null;
  fechaInicio?: string | null;
  fechaExpiracion?: string | null;
}

@Injectable({ providedIn: 'root' })
export class UsersAdminService {
  private readonly http = inject(HttpClient);

  async list(empresaId?: string | null): Promise<AdminUser[]> {
    const qs = empresaId ? `?empresaId=${empresaId}` : '';
    const r = await firstValueFrom(
      this.http.get<{ data: AdminUser[] }>(`${API_BASE_URL}/auth/users${qs}`)
    );
    return r.data;
  }

  async listTipoUsuarios(): Promise<TipoUsuario[]> {
    const r = await firstValueFrom(
      this.http.get<{ data: TipoUsuario[] }>(`${API_BASE_URL}/auth/tipo-usuarios`)
    );
    return r.data;
  }

  async create(payload: CreateUserPayload): Promise<AdminUser> {
    const r = await firstValueFrom(
      this.http.post<{ data: AdminUser }>(`${API_BASE_URL}/auth/users`, payload)
    );
    return r.data;
  }

  async update(id: string, payload: UpdateUserPayload): Promise<AdminUser> {
    const r = await firstValueFrom(
      this.http.patch<{ data: AdminUser }>(`${API_BASE_URL}/auth/users/${id}`, payload)
    );
    return r.data;
  }

  async resetPassword(id: string, newPassword: string): Promise<void> {
    await firstValueFrom(
      this.http.patch(`${API_BASE_URL}/auth/users/${id}/password`, { newPassword })
    );
  }
}
