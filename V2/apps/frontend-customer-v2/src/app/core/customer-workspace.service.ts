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
  company: CustomerCompany;
  connections: CustomerConnection[];
  products: CustomerProduct[];
  labels: CustomerLabel[];
  synchronization?: LabelSynchronization | null;
}

@Injectable({ providedIn: 'root' })
export class CustomerWorkspaceService {
  private readonly http = inject(HttpClient);
  private readonly locale = inject(LocalizationService);
  private readonly apiBase = '/api/v2';
  private workspaceVersion = 0;
  private loadVersion = 0;
  private pendingBinding: { signature: string; key: string } | null = null;
  private readonly pendingUnbindKeys = new Map<string, string>();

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

  clear(): void {
    this.supportCompanies.set([]);
    this.resetWorkspace();
  }

  resetWorkspace(): void {
    this.workspaceVersion++;
    this.loadVersion++;
    this.pendingBinding = null;
    this.pendingUnbindKeys.clear();
    this.company.set(null);
    this.connections.set([]);
    this.products.set([]);
    this.labels.set([]);
    this.lastResults.set([]);
    this.syncState.set(null);
    this.lastUnbindStatus.set(null);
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
    try {
      const workspace = await firstValueFrom(
        this.http.get<WorkspaceResponse>(`${this.apiBase}/customer/workspace`,
          companyId ? { params: { companyId } } : {})
      );
      if (version !== this.loadVersion) return;
      this.company.set(workspace.company);
      this.connections.set(workspace.connections);
      this.products.set(workspace.products);
      this.labels.set(workspace.labels);
      this.syncState.set(workspace.synchronization ?? null);
    } catch (error) {
      if (version === this.loadVersion) this.error.set(this.getErrorMessage(error));
    } finally {
      if (version === this.loadVersion) this.loading.set(false);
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

  async updatePrice(productId: string, price: number, companyId?: string): Promise<boolean> {
    if (this.busy() || this.loading()) return false;
    const version = this.workspaceVersion;
    this.busy.set(true);
    this.error.set(null);
    try {
      await firstValueFrom(this.http.put(`${this.apiBase}/customer/products/${encodeURIComponent(productId)}/price`, { price, ...(companyId ? { companyId } : {}) }));
      if (version !== this.workspaceVersion) return false;
      await this.load(companyId);
      return true;
    } catch (error) {
      if (version === this.workspaceVersion) this.error.set(this.getErrorMessage(error));
      return false;
    } finally { if (version === this.workspaceVersion) this.busy.set(false); }
  }

  private getErrorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse && typeof error.error?.detail === 'string') {
      return error.error.detail;
    }
    if (error instanceof HttpErrorResponse && typeof error.error?.title === 'string') return error.error.title;

    return 'The V2 API could not complete this request.';
  }
}