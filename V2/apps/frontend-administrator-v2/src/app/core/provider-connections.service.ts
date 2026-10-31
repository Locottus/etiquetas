import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

export interface ProviderCompany { id: string; code: string; name: string; }
export interface ConnectionTest { status: 'ready' | 'action_required'; errorCode?: string | null; }
export interface ProvisionedConnection { id: string; name: string; test: ConnectionTest; }
export interface ProviderField { type?: string; title?: string; enum?: (string | number)[]; minimum?: number; maximum?: number; maxLength?: number; }
export interface ProviderSchema { properties?: Record<string, ProviderField>; required?: string[]; }
export interface ConfigurableProvider { code: string; displayName: string; adapterKey: string; configSchema: ProviderSchema; secretSchema: ProviderSchema; }
export interface RealAdapterDescriptor { adapterKey: string; version: string; }
export interface CompanyStore { id: string; code: string; name: string; }
export interface ProductSyncState {
  total: number; pending: number; synced: number; failed: number;
  targets?: { id: string; productTitle: string; connectionName: string; providerName: string; storeName: string; status: string; errorCode: string | null }[];
}
export interface ManagedProviderConnection {
  id: string;
  name: string;
  providerCode: string;
  status: string;
  account: string | null;
  baseUrl: string | null;
  secretVersion: number;
  lastTestAt: string | null;
  lastTestStatus: ConnectionTest['status'] | null;
  lastErrorCode: string | null;
  config?: Record<string, unknown>;
}
export interface ExternalStore { externalId: string; name: string; enabled: boolean; storeId: string | null; }
export interface ImportSummary {
  products: { created: number; updated: number; skipped: number };
  labels: { created: number; existing: number };
  bindings: number;
}
export interface ReconcileSummary { checked: number; confirmed: number; released: number; unresolved: number; }

@Injectable({ providedIn: 'root' })
export class ProviderConnectionsService {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/v2/admin/companies';

  companies(): Promise<{ companies: ProviderCompany[] }> {
    return firstValueFrom(this.http.get<{ companies: ProviderCompany[] }>(this.base));
  }

  createCompany(body: { code: string; name: string }): Promise<ProviderCompany> {
    return firstValueFrom(this.http.post<ProviderCompany>(this.base, body));
  }

  createConnection(companyId: string, body: { providerCode: string; name: string; config: Record<string, unknown>; password?: string; secret?: Record<string, unknown> }): Promise<ProvisionedConnection> {
    return firstValueFrom(this.http.post<ProvisionedConnection>(`${this.base}/${companyId}/connections`, body));
  }

  connections(companyId: string): Promise<{ connections: ManagedProviderConnection[] }> {
    return firstValueFrom(this.http.get<{ connections: ManagedProviderConnection[] }>(`${this.base}/${encodeURIComponent(companyId)}/connections`));
  }

  saveCredentials(companyId: string, connectionId: string, body: { account?: string; baseUrl?: string; password?: string; config?: Record<string, unknown>; secret?: Record<string, unknown> }): Promise<{ secretVersion: number; test: ConnectionTest }> {
    return firstValueFrom(this.http.put<{ secretVersion: number; test: ConnectionTest }>(`${this.connectionUrl(companyId, connectionId)}/credentials`, body));
  }

  test(companyId: string, connectionId: string): Promise<ConnectionTest> {
    return firstValueFrom(this.http.post<ConnectionTest>(`${this.connectionUrl(companyId, connectionId)}/test`, {}));
  }

  discover(companyId: string, connectionId: string): Promise<{ stores: ExternalStore[] }> {
    return firstValueFrom(this.http.get<{ stores: ExternalStore[] }>(`${this.connectionUrl(companyId, connectionId)}/external-stores`));
  }

  mapStore(companyId: string, connectionId: string, body: { externalStoreId: string; name?: string; storeId?: string }): Promise<{ storeId: string; externalStoreId: string }> {
    return firstValueFrom(this.http.post<{ storeId: string; externalStoreId: string }>(`${this.connectionUrl(companyId, connectionId)}/stores`, body));
  }

  importStore(companyId: string, connectionId: string, body: { storeId: string; maxPages?: number }): Promise<ImportSummary> {
    return firstValueFrom(this.http.post<ImportSummary>(`${this.connectionUrl(companyId, connectionId)}/import`, body));
  }

  reconcile(companyId: string): Promise<ReconcileSummary> {
    return firstValueFrom(this.http.post<ReconcileSummary>(`${this.base}/${companyId}/reconcile`, {}));
  }

  connectionProviders(): Promise<{ providers: ConfigurableProvider[] }> {
    return firstValueFrom(this.http.get<{ providers: ConfigurableProvider[] }>('/api/v2/admin/connection-providers'));
  }

  adapters(): Promise<{ adapters: RealAdapterDescriptor[] }> {
    return firstValueFrom(this.http.get<{ adapters: RealAdapterDescriptor[] }>('/api/v2/admin/adapters'));
  }

  registerProvider(body: { code: string; displayName: string; adapterKey: string }): Promise<unknown> {
    return firstValueFrom(this.http.post('/api/v2/admin/providers', body));
  }

  setConnectionEnabled(companyId: string, connectionId: string, enabled: boolean): Promise<unknown> {
    return firstValueFrom(this.http.patch(this.connectionUrl(companyId, connectionId), { enabled }));
  }

  stores(companyId: string): Promise<{ stores: CompanyStore[] }> {
    return firstValueFrom(this.http.get<{ stores: CompanyStore[] }>(`${this.base}/${encodeURIComponent(companyId)}/stores`));
  }

  createStore(companyId: string, body: { code: string; name: string }): Promise<CompanyStore> {
    return firstValueFrom(this.http.post<CompanyStore>(`${this.base}/${encodeURIComponent(companyId)}/stores`, body));
  }

  productSyncStatus(companyId: string): Promise<ProductSyncState> {
    return firstValueFrom(this.http.get<ProductSyncState>(`${this.base}/${encodeURIComponent(companyId)}/product-sync`));
  }

  synchronize(companyId: string, retry = false): Promise<{ queued: number }> {
    return firstValueFrom(this.http.post<{ queued: number }>(`${this.base}/${encodeURIComponent(companyId)}/product-sync${retry ? '/retry' : ''}`, {}));
  }

  private connectionUrl(companyId: string, connectionId: string): string {
    return `${this.base}/${encodeURIComponent(companyId)}/connections/${encodeURIComponent(connectionId)}`;
  }
}
