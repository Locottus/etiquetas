import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { API_BASE_URL } from '../config/api.config';

export interface DepartmentRecord {
  id: string;
  empresaId: string | null;
  empresaNombre: string | null;
  nombre: string;
  codigo: string | null;
  activo: boolean;
  fechaCreacion: string;
  fechaActualizacion: string;
}

@Injectable({ providedIn: 'root' })
export class DepartmentService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);

  async list(): Promise<DepartmentRecord[]> {
    const token = this.authService.getToken();
    const response = await firstValueFrom(this.http.get<{ success: boolean; data: DepartmentRecord[] }>(`${API_BASE_URL}/departments`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined
    }));
    return response.data ?? [];
  }

  async create(payload: Partial<DepartmentRecord>): Promise<DepartmentRecord> {
    const token = this.authService.getToken();
    const response = await firstValueFrom(this.http.post<{ success: boolean; data: DepartmentRecord }>(`${API_BASE_URL}/departments`, payload, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined
    }));
    return response.data;
  }

  async update(id: string, payload: Partial<DepartmentRecord>): Promise<DepartmentRecord> {
    const token = this.authService.getToken();
    const response = await firstValueFrom(this.http.patch<{ success: boolean; data: DepartmentRecord }>(`${API_BASE_URL}/departments/${id}`, payload, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined
    }));
    return response.data;
  }
}
