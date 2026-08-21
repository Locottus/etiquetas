import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { API_BASE_URL } from '../config/api.config';
import { AuthService } from './auth.service';

export interface ZkongStore {
  id: number;
  storeId: number;
  storeName: string;
  externalStoreId: string | null;
  status: number;
  agencyId: number | null;
  merchantId: number | null;
  merchantName: string | null;
  contacts: string | null;
  phone: string | null;
  mailbox: string | null;
  address: string | null;
  comment: string | null;
  createdTime: string | null;
}

export interface ZkongStoreCreatePayload {
  storeName: string;
  dataCombination?: 0 | 1;
  externalStoreId?: string | null;
  contacts?: string | null;
  phone?: string | null;
  mailbox?: string | null;
  address?: string | null;
  comment?: string | null;
}

export interface ZkongStoreUpdatePayload {
  storeName: string;
  externalStoreId?: string | null;
  contacts?: string | null;
  phone?: string | null;
  mailbox?: string | null;
  address?: string | null;
  comment?: string | null;
}

export interface ZkongStoreLocalSyncResult {
  storesProcessed: number;
  storesSynchronized: number;
  stores: ZkongStore[];
}

@Injectable({ providedIn: 'root' })
export class ZkongStoreAdminService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);

  async list(): Promise<ZkongStore[]> {
    const token = this.authService.getToken();
    const response = await firstValueFrom(this.http.get<{ success: boolean; data: ZkongStore[] }>(`${API_BASE_URL}/providers/zkong/stores/list`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined
    }));

    return response.data ?? [];
  }

  async syncLocalCompaniesFromZkong(): Promise<ZkongStoreLocalSyncResult> {
    const token = this.authService.getToken();
    const response = await firstValueFrom(this.http.post<{ success: boolean; data: Omit<ZkongStoreLocalSyncResult, 'stores'> }>(`${API_BASE_URL}/providers/zkong/stores/sync-local`, {}, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined
    }));

    return { ...response.data, stores: await this.list() };
  }

  async create(payload: ZkongStoreCreatePayload): Promise<ZkongStore> {
    const token = this.authService.getToken();
    const response = await firstValueFrom(this.http.post<{ success: boolean; data: ZkongStore }>(`${API_BASE_URL}/providers/zkong/stores/create`, payload, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined
    }));

    return response.data;
  }

  async update(id: number, payload: ZkongStoreUpdatePayload): Promise<ZkongStore> {
    const token = this.authService.getToken();
    const response = await firstValueFrom(this.http.put<{ success: boolean; data: ZkongStore }>(`${API_BASE_URL}/providers/zkong/stores/${id}`, payload, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined
    }));

    return response.data;
  }

  async deactivate(id: number): Promise<ZkongStore> {
    const token = this.authService.getToken();
    const response = await firstValueFrom(this.http.delete<{ success: boolean; data: ZkongStore }>(`${API_BASE_URL}/providers/zkong/stores/${id}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined
    }));

    return response.data;
  }
}
