import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

export interface ProviderCompany { id: string; code: string; name: string; }
export interface ConnectionTest { status: 'ready' | 'action_required'; errorCode?: string | null; }
export interface ProvisionedConnection { id: string; name: string; test: ConnectionTest; }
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

  createConnection(companyId: string, body: { providerCode: 'zkong'; name: string; config: { account: string; baseUrl?: string }; password: string }): Promise<ProvisionedConnection> {
    return firstValueFrom(this.http.post<ProvisionedConnection>(`${this.base}/${companyId}/connections`, body));
  }

  connections(companyId: string): Promise<{ connections: ManagedProviderConnection[] }> {
    return firstValueFrom(this.http.get<{ connections: ManagedProviderConnection[] }>(`${this.base}/${encodeURIComponent(companyId)}/connections`));
  }

  saveCredentials(companyId: string, connectionId: string, body: { account?: string; baseUrl?: string; password?: string }): Promise<{ secretVersion: number; test: ConnectionTest }> {
    return firstValueFrom(this.http.put<{ secretVersion: number; test: ConnectionTest }>(`${this.connectionUrl(companyId, connectionId)}/credentials`, body));
  }

  test(companyId: string, connectionId: string): Promise<ConnectionTest> {
    return firstValueFrom(this.http.post<ConnectionTest>(`${this.connectionUrl(companyId, connectionId)}/test`, {}));
  }

  discover(companyId: string, connectionId: string): Promise<{ stores: ExternalStore[] }> {
    return firstValueFrom(this.http.get<{ stores: ExternalStore[] }>(`${this.connectionUrl(companyId, connectionId)}/external-stores`));
  }

  mapStore(companyId: string, connectionId: string, body: { externalStoreId: string; name?: string }): Promise<{ storeId: string; externalStoreId: string }> {
    return firstValueFrom(this.http.post<{ storeId: string; externalStoreId: string }>(`${this.connectionUrl(companyId, connectionId)}/stores`, body));
  }

  importStore(companyId: string, connectionId: string, body: { storeId: string; maxPages?: number }): Promise<ImportSummary> {
    return firstValueFrom(this.http.post<ImportSummary>(`${this.connectionUrl(companyId, connectionId)}/import`, body));
  }

  reconcile(companyId: string): Promise<ReconcileSummary> {
    return firstValueFrom(this.http.post<ReconcileSummary>(`${this.base}/${companyId}/reconcile`, {}));
  }

  private connectionUrl(companyId: string, connectionId: string): string {
    return `${this.base}/${encodeURIComponent(companyId)}/connections/${encodeURIComponent(connectionId)}`;
  }
}
