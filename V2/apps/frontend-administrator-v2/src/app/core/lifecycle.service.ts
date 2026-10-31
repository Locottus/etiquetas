import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

export type EntityStatus = 'active' | 'inactive';
export interface LifecycleCompany { id: string; code: string; name: string; status: EntityStatus }
export interface LifecycleStore { id: string; code: string | null; name: string; status: EntityStatus }
export interface LifecycleProduct { id: string; storeId: string | null; storeName: string | null; sku: string | null; gtin: string | null; title: string; price: number | null; status: EntityStatus; bound: boolean }
export interface LifecycleHistoryEntry { eventType: string; reason: string | null; createdAt: string; actorEmail: string | null }
export interface StatusChange { active: boolean; reason: string | null }

@Injectable({ providedIn: 'root' })
export class LifecycleService {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/v2/admin';

  companies(): Promise<{ companies: LifecycleCompany[] }> {
    return firstValueFrom(this.http.get<{ companies: LifecycleCompany[] }>(`${this.base}/companies`, { params: { status: 'all' } }));
  }

  stores(companyId: string): Promise<{ stores: LifecycleStore[] }> {
    return firstValueFrom(this.http.get<{ stores: LifecycleStore[] }>(`${this.base}/companies/${encodeURIComponent(companyId)}/stores`, { params: { status: 'all' } }));
  }

  products(companyId: string, filter: { search: string; status: 'all' | EntityStatus; offset: number }): Promise<{ products: LifecycleProduct[]; hasMore: boolean }> {
    return firstValueFrom(this.http.get<{ products: LifecycleProduct[]; hasMore: boolean }>(`${this.base}/companies/${encodeURIComponent(companyId)}/products`, {
      params: { search: filter.search, status: filter.status, offset: filter.offset }
    }));
  }

  setCompanyStatus(companyId: string, change: StatusChange): Promise<LifecycleCompany> {
    return firstValueFrom(this.http.patch<LifecycleCompany>(`${this.base}/companies/${encodeURIComponent(companyId)}/status`, change));
  }

  setStoreStatus(companyId: string, storeId: string, change: StatusChange): Promise<LifecycleStore> {
    return firstValueFrom(this.http.patch<LifecycleStore>(`${this.base}/companies/${encodeURIComponent(companyId)}/stores/${encodeURIComponent(storeId)}/status`, change));
  }

  setProductStatus(companyId: string, productId: string, change: StatusChange): Promise<LifecycleProduct> {
    return firstValueFrom(this.http.patch<LifecycleProduct>(`${this.base}/companies/${encodeURIComponent(companyId)}/products/${encodeURIComponent(productId)}/status`, change));
  }

  setUserStatus(userId: string, change: StatusChange): Promise<{ id: string; active: boolean }> {
    return firstValueFrom(this.http.patch<{ id: string; active: boolean }>(`${this.base}/users/${encodeURIComponent(userId)}/status`, change));
  }

  history(entityType: 'company' | 'store' | 'user' | 'product', entityId: string): Promise<{ history: LifecycleHistoryEntry[] }> {
    return firstValueFrom(this.http.get<{ history: LifecycleHistoryEntry[] }>(`${this.base}/lifecycle/${entityType}/${encodeURIComponent(entityId)}/history`));
  }
}
