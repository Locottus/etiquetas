import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { LocalizationService } from './localization.service';

export interface CustomerCompany {
  id: string;
  code: string;
  name: string;
}

export interface CustomerProduct {
  id: string;
  sku: string;
  gtin: string;
  title: string;
  price: number | null;
  currency: string | null;
  storeId?: string | null;
  storeName?: string | null;
}

export interface CustomerConnection {
  id: string;
  name: string;
  status: string;
  providerCode: string;
  providerName: string;
  providerEnabled: boolean;
  capabilities: Record<string, boolean>;
  canBind?: boolean;
  canUnbind?: boolean;
}

export interface CustomerLabel {
  id: string;
  displayCode: string;
  status: string;
  connectionId: string;
  connectionName: string;
  providerCode: string;
  providerName: string;
  providerEnabled: boolean;
  storeName: string | null;
  suggestedProductId: string | null;
  suggestedProductTitle: string | null;
  bindingId: string | null;
  bindingStatus: string | null;
  boundProductId: string | null;
  boundProductTitle: string | null;
  storeMapped?: boolean;
  unbindPending?: boolean;
}

export interface LabelSynchronization { total: number; pending: number; synced: number; failed: number; lastSyncedAt?: string | null; }

export interface BindingResult {
  labelId: string;
  displayCode: string;
  connectionId: string;
  connectionName: string;
  providerCode: string;
  providerName: string;
  status: string;
  code?: string;
  bindingId?: string;
}

interface WorkspaceResponse {
  counts?: { products: number; labels: number; bindings: number };
  pagination?: CatalogPagination;
  company: CustomerCompany;
  connections: CustomerConnection[];
  products: CustomerProduct[];
  labels: CustomerLabel[];
  synchronization?: LabelSynchronization | null;
}

export interface CatalogFilters { search?: string; providerCode?: string; connectionId?: string; state?: string; }
export interface CatalogPagination { pageSize: number; products: { offset: number; hasMore: boolean; nextOffset: number | null }; labels: { offset: number; hasMore: boolean; nextOffset: number | null }; }

@Injectable({ providedIn: 'root' })
export class CustomerWorkspaceService {
  private readonly http = inject(HttpClient);
  private readonly locale = inject(LocalizationService);
  private readonly apiBase = '/api/v2';
  private workspaceVersion = 0;
  private loadVersion = 0;
  private pendingBinding: { signature: string; key: string } | null = null;
  private readonly pendingUnbindKeys = new Map<string, string>();
  private readonly pendingPriceKeys = new Map<string, string>();

  readonly company = signal<CustomerCompany | null>(null);
  readonly supportCompanies = signal<CustomerCompany[]>([]);
  readonly connections = signal<CustomerConnection[]>([]);
  readonly products = signal<CustomerProduct[]>([]);
  readonly labels = signal<CustomerLabel[]>([]);
  readonly lastResults = signal<BindingResult[]>([]);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly syncState = signal<LabelSynchronization | null>(null);
  readonly lastUnbindStatus = signal<'unbound' | 'pending' | null>(null);
  readonly priceConflict = signal<{ productId: string; previousPrice: number | null } | null>(null);
  readonly pagination = signal<CatalogPagination | null>(null);
  readonly counts = signal<{ products: number; labels: number; bindings: number } | null>(null);
  private catalogQueries: Partial<Record<'products' | 'labels', { filters: CatalogFilters; offset: number; companyId?: string }>> = {};

  clear(): void {
    this.supportCompanies.set([]);
    this.resetWorkspace();
  }

  resetWorkspace(): void {
    this.workspaceVersion++;
    this.loadVersion++;
    this.pendingBinding = null;
    this.pendingUnbindKeys.clear();
    this.pendingPriceKeys.clear();
    this.company.set(null);
    this.connections.set([]);
    this.products.set([]);
    this.labels.set([]);
    this.lastResults.set([]);
    this.syncState.set(null);
    this.lastUnbindStatus.set(null);
    this.priceConflict.set(null);
    this.pagination.set(null);
    this.counts.set(null);
    this.catalogQueries = {};
    this.error.set(null);
    this.loading.set(false);
    this.busy.set(false);
  }

  async loadSupportCompanies(): Promise<void> {
    const version = ++this.loadVersion;
    this.loading.set(true);
    this.error.set(null);
    try {
      const response = await firstValueFrom(
        this.http.get<{ companies: CustomerCompany[] }>(`${this.apiBase}/admin/companies`)
      );
      if (version === this.loadVersion) this.supportCompanies.set(response.companies);
    } catch (error) {
      if (version === this.loadVersion) this.error.set(this.getErrorMessage(error));
    } finally {
      if (version === this.loadVersion) this.loading.set(false);
    }
  }

  async load(companyId?: string): Promise<void> {
    const version = ++this.loadVersion;
    this.loading.set(true);
    this.error.set(null);
    const params: Record<string, string> = companyId ? { companyId } : {};
    for (const kind of ['products', 'labels'] as const) {
      const query = this.catalogQueries[kind];
      if (!query || query.companyId !== companyId) continue;
      const prefix = kind === 'products' ? 'product' : 'label';
      params[`${prefix}Offset`] = String(query.offset);
      if (query.filters.search) params[`${prefix}Search`] = query.filters.search;
      if (kind === 'labels') for (const field of ['providerCode', 'connectionId', 'state'] as const) if (query.filters[field]) params[field] = query.filters[field]!;
    }
    try {
      const workspace = await firstValueFrom(
        this.http.get<WorkspaceResponse>(`${this.apiBase}/customer/workspace`,
          { params })
      );
      if (version !== this.loadVersion) return;
      this.company.set(workspace.company);
      this.connections.set(workspace.connections);
      this.products.set(workspace.products);
      this.labels.set(workspace.labels);
      this.syncState.set(workspace.synchronization ?? null);
      this.pagination.set(workspace.pagination ?? null);
      this.counts.set(workspace.counts ?? null);
    } catch (error) {
      if (version === this.loadVersion) this.error.set(this.getErrorMessage(error));
    } finally {
      if (version === this.loadVersion) this.loading.set(false);
    }
  }

  async queryCatalog(kind: 'products' | 'labels', filters: CatalogFilters, companyId?: string, offset = 0): Promise<void> {
    const version = ++this.loadVersion;
    this.loading.set(true);
    this.error.set(null);
    const params: Record<string, string> = { include: kind, [`${kind === 'products' ? 'product' : 'label'}Offset`]: String(offset) };
    if (companyId) params['companyId'] = companyId;
    if (filters.search) params[kind === 'products' ? 'productSearch' : 'labelSearch'] = filters.search;
    if (kind === 'labels') for (const field of ['providerCode', 'connectionId', 'state'] as const) if (filters[field]) params[field] = filters[field]!;
    try {
      const response = await firstValueFrom(this.http.get<WorkspaceResponse>(`${this.apiBase}/customer/workspace`, { params }));
      if (version !== this.loadVersion) return;
      this.catalogQueries[kind] = { filters: { ...filters }, offset, companyId };
      if (kind === 'products') this.products.set(response.products); else this.labels.set(response.labels);
      this.connections.set(response.connections);
      this.counts.set(response.counts ?? this.counts());
      if (response.pagination) this.pagination.update((current) => ({ ...response.pagination!, ...(current ?? {}), [kind]: response.pagination![kind] }));
    } catch (error) { if (version === this.loadVersion) this.error.set(this.getErrorMessage(error)); }
    finally { if (version === this.loadVersion) this.loading.set(false); }
  }

  async lookupCode(kind: 'product' | 'label', code: string, filters: CatalogFilters, companyId?: string): Promise<WorkspaceResponse | null> {
    const version = this.workspaceVersion;
    const params: Record<string, string> = { include: kind === 'product' ? 'products' : 'labels', [`${kind}Code`]: code, pageSize: '100' };
    if (companyId) params['companyId'] = companyId;
    if (kind === 'label') for (const field of ['providerCode', 'connectionId'] as const) if (filters[field]) params[field] = filters[field]!;
    try {
      const response = await firstValueFrom(this.http.get<WorkspaceResponse>(`${this.apiBase}/customer/workspace`, { params }));
      return version === this.workspaceVersion ? response : null;
    } catch (error) {
      if (version === this.workspaceVersion) this.error.set(this.getErrorMessage(error));
      return null;
    }
  }

  async bind(productId: string, labelIds: string[], companyId?: string): Promise<boolean> {
    if (this.busy() || this.loading()) return false;
    const version = this.workspaceVersion;
    const signature = JSON.stringify([companyId ?? null, productId, [...labelIds].sort()]);
    if (this.pendingBinding?.signature !== signature) {
      this.pendingBinding = { signature, key: globalThis.crypto.randomUUID() };
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      const response = await firstValueFrom(
        this.http.post<{ results: BindingResult[] }>(`${this.apiBase}/customer/bindings`, {
          productId,
          labelIds,
          idempotencyKey: this.pendingBinding.key,
          ...(companyId ? { companyId } : {})
        })
      );
      if (version !== this.workspaceVersion) return false;
      this.pendingBinding = null;
      this.lastResults.set(response.results);
      await this.load(companyId);
      return true;
    } catch (error) {
      if (version === this.workspaceVersion) this.error.set(this.getErrorMessage(error));
      return false;
    } finally {
      if (version === this.workspaceVersion) this.busy.set(false);
    }
  }

  async unbind(bindingId: string, companyId?: string): Promise<boolean> {
    if (this.busy() || this.loading()) return false;
    const version = this.workspaceVersion;
    const idempotencyKey = this.pendingUnbindKeys.get(bindingId) ?? globalThis.crypto.randomUUID();
    this.pendingUnbindKeys.set(bindingId, idempotencyKey);
    this.busy.set(true);
    this.error.set(null);
    this.lastUnbindStatus.set(null);
    try {
      const response = await firstValueFrom(
        this.http.post<{ status: 'unbound' | 'pending' }>(`${this.apiBase}/customer/bindings/${bindingId}/unbind`, { idempotencyKey, ...(companyId ? { companyId } : {}) })
      );
      if (version !== this.workspaceVersion) return false;
      if (!['unbound', 'pending'].includes(response.status)) throw new Error('Invalid unbinding response');
      this.lastUnbindStatus.set(response.status);
      if (response.status === 'unbound') this.pendingUnbindKeys.delete(bindingId);
      await this.load(companyId);
      return true;
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.error?.code === 'RECONCILED_NOT_APPLIED') this.pendingUnbindKeys.delete(bindingId);
      if (version === this.workspaceVersion) this.error.set(this.getErrorMessage(error));
      return false;
    } finally {
      if (version === this.workspaceVersion) this.busy.set(false);
    }
  }

  async refreshSync(companyId?: string): Promise<void> {
    const version = this.workspaceVersion;
    try {
      const state = await firstValueFrom(this.http.get<LabelSynchronization>(`${this.apiBase}/customer/product-sync`, companyId ? { params: { companyId } } : {}));
      if (version === this.workspaceVersion) this.syncState.set(state);
    } catch (error) {
      if (version === this.workspaceVersion) this.error.set(this.getErrorMessage(error));
    }
  }

  async synchronizeLabels(companyId?: string): Promise<boolean> {
    if (this.busy() || this.loading()) return false;
    const version = this.workspaceVersion;
    this.busy.set(true);
    this.error.set(null);
    try {
      const response = await firstValueFrom(this.http.post<{ queued: number }>(`${this.apiBase}/customer/product-sync`, companyId ? { companyId } : {}));
      if (version !== this.workspaceVersion) return false;
      await this.refreshSync(companyId);
      if (!response.queued) {
        this.error.set(this.locale.t('noSyncTargets'));
        return false;
      }
      return true;
    } catch (error) {
      if (version === this.workspaceVersion) this.error.set(this.getErrorMessage(error));
      return false;
    } finally { if (version === this.workspaceVersion) this.busy.set(false); }
  }

  async updatePrice(productId: string, price: number, companyId?: string, expectedPrice?: number | null): Promise<boolean> {
    if (this.busy() || this.loading()) return false;
    const version = this.workspaceVersion;
    this.busy.set(true);
    this.error.set(null);
    this.priceConflict.set(null);
    try {
      const signature = JSON.stringify({ productId, price, companyId: companyId ?? null });
      const idempotencyKey = this.pendingPriceKeys.get(signature) ?? globalThis.crypto.randomUUID();
      this.pendingPriceKeys.set(signature, idempotencyKey);
      const response = await firstValueFrom(this.http.put<{ previousPrice: number | null }>(
        `${this.apiBase}/customer/products/${encodeURIComponent(productId)}/price`,
        { price, ...(companyId ? { companyId } : {}) },
        { headers: { 'Idempotency-Key': idempotencyKey } }
      ));
      if (version !== this.workspaceVersion) return false;
      // Last write wins on the server; tell the user when someone else changed the price after it was loaded.
      if (expectedPrice !== undefined && response?.previousPrice !== undefined && response.previousPrice !== expectedPrice) {
        this.priceConflict.set({ productId, previousPrice: response.previousPrice });
      }
      await this.load(companyId);
      this.pendingPriceKeys.delete(signature);
      return true;
    } catch (error) {
      if (version === this.workspaceVersion) this.error.set(this.getErrorMessage(error));
      return false;
    } finally { if (version === this.workspaceVersion) this.busy.set(false); }
  }

  async downloadExport(kind: 'products' | 'labels', companyId?: string): Promise<void> {
    if (this.busy() || this.loading()) return;
    const version = this.workspaceVersion;
    this.busy.set(true);
    this.error.set(null);
    try {
      const params: Record<string, string> = companyId ? { companyId } : {};
      const blob = await firstValueFrom(
        this.http.get(`${this.apiBase}/customer/exports/${kind}.xlsx`, { params, responseType: 'blob' })
      );
      if (version !== this.workspaceVersion) return;
      this.triggerDownload(blob, `${kind}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.xlsx`);
    } catch (error) {
      if (version === this.workspaceVersion) this.error.set(this.getErrorMessage(error));
    } finally {
      if (version === this.workspaceVersion) this.busy.set(false);
    }
  }

  private getErrorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse && error.status === 0) return this.locale.t('networkError');
    if (error instanceof HttpErrorResponse && error.status === 429) return this.locale.t('rateLimited');
    if (error instanceof HttpErrorResponse && typeof error.error?.detail === 'string') {
      return error.error.detail;
    }
    if (error instanceof HttpErrorResponse && typeof error.error?.title === 'string') return error.error.title;
    if (error instanceof HttpErrorResponse && error.status >= 500) return this.locale.t('serverError');

    return this.locale.t('requestFailed');
  }

  private triggerDownload(blob: Blob, fileName: string): void {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.click();
    URL.revokeObjectURL(url);
  }
}