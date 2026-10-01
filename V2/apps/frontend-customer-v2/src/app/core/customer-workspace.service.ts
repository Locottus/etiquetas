import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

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
}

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
}

@Injectable({ providedIn: 'root' })
export class CustomerWorkspaceService {
  private readonly http = inject(HttpClient);
  private readonly apiBase = '/api/v2';

  readonly company = signal<CustomerCompany | null>(null);
  readonly supportCompanies = signal<CustomerCompany[]>([]);
  readonly connections = signal<CustomerConnection[]>([]);
  readonly products = signal<CustomerProduct[]>([]);
  readonly labels = signal<CustomerLabel[]>([]);
  readonly lastResults = signal<BindingResult[]>([]);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  clear(): void {
    this.supportCompanies.set([]);
    this.resetWorkspace();
  }

  resetWorkspace(): void {
    this.company.set(null);
    this.connections.set([]);
    this.products.set([]);
    this.labels.set([]);
    this.lastResults.set([]);
    this.error.set(null);
  }

  async loadSupportCompanies(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const response = await firstValueFrom(
        this.http.get<{ companies: CustomerCompany[] }>(`${this.apiBase}/admin/companies`)
      );
      this.supportCompanies.set(response.companies);
    } catch (error) {
      this.error.set(this.getErrorMessage(error));
    } finally {
      this.loading.set(false);
    }
  }

  async load(companyId?: string): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const workspace = await firstValueFrom(
        this.http.get<WorkspaceResponse>(`${this.apiBase}/customer/workspace`,
          companyId ? { params: { companyId } } : {})
      );
      this.company.set(workspace.company);
      this.connections.set(workspace.connections);
      this.products.set(workspace.products);
      this.labels.set(workspace.labels);
    } catch (error) {
      this.error.set(this.getErrorMessage(error));
    } finally {
      this.loading.set(false);
    }
  }

  async bind(productId: string, labelIds: string[], companyId?: string): Promise<boolean> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const response = await firstValueFrom(
        this.http.post<{ results: BindingResult[] }>(`${this.apiBase}/customer/bindings`, {
          productId,
          labelIds,
          idempotencyKey: globalThis.crypto.randomUUID(),
          ...(companyId ? { companyId } : {})
        })
      );
      this.lastResults.set(response.results);
      await this.load(companyId);
      return true;
    } catch (error) {
      this.error.set(this.getErrorMessage(error));
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  async unbind(bindingId: string, companyId?: string): Promise<boolean> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await firstValueFrom(
        this.http.post(`${this.apiBase}/customer/bindings/${bindingId}/unbind`, companyId ? { companyId } : {})
      );
      await this.load(companyId);
      return true;
    } catch (error) {
      this.error.set(this.getErrorMessage(error));
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  private getErrorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse && typeof error.error?.detail === 'string') {
      return error.error.detail;
    }

    return 'The V2 API could not complete this request.';
  }
}