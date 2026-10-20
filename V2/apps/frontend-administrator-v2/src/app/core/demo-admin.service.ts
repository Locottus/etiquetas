import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

export interface DemoProvider {
  id: string;
  code: string;
  displayName: string;
  adapterKey: string;
  adapterVersion: string;
  enabled: boolean;
  adapterInstalled: boolean;
  simulated: boolean;
}

export interface DemoSummary {
  companyName: string | null;
  companies?: number;
  products: number;
  labels: number;
  connections: number;
  enabledProviders: number;
}

export interface DemoConnection {
  id: string;
  name: string;
  status: string;
  providerCode: string;
  providerName: string;
  providerEnabled: boolean;
  adapterKey: string;
  simulationProfile: string | null;
  companyId?: string;
  companyName?: string;
}

export interface RoutedLabel {
  id: string;
  displayCode: string;
  status: string;
  connectionId: string;
  connectionName: string;
  providerCode: string;
  providerName: string;
  providerEnabled: boolean;
  externalStoreId: string | null;
  companyId?: string;
  companyName?: string;
  suggestedProductId: string | null;
  suggestedProductTitle: string | null;
  hasActiveBinding: boolean;
}

export interface InstalledAdapter {
  adapterKey: string;
  version: string;
  simulated: boolean;
  capabilities: Record<string, boolean>;
}

export interface DemoStore {
  id: string;
  code: string | null;
  name: string;
}

@Injectable({ providedIn: 'root' })
export class DemoAdminService {
  private readonly http = inject(HttpClient);
  private readonly apiBase = '/api/v2';
  private workspaceVersion = 0;
  private loadVersion = 0;

  readonly providers = signal<DemoProvider[]>([]);
  readonly summary = signal<DemoSummary | null>(null);
  readonly connections = signal<DemoConnection[]>([]);
  readonly labels = signal<RoutedLabel[]>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly adapters = signal<InstalledAdapter[]>([]);
  readonly stores = signal<DemoStore[]>([]);
  /** Simulator onboarding only exists when the backend runs simulated adapters (demo mode). */
  readonly simulatorMode = computed(() => this.adapters().some((adapter) => adapter.simulated));

  clear(): void {
    this.workspaceVersion++;
    this.loadVersion++;
    this.summary.set(null);
    this.providers.set([]);
    this.connections.set([]);
    this.labels.set([]);
    this.error.set(null);
    this.adapters.set([]);
    this.stores.set([]);
    this.loading.set(false);
    this.saving.set(false);
  }

  async load(): Promise<void> {
    const version = ++this.loadVersion;
    this.loading.set(true);
    this.error.set(null);

    try {
      const [summary, providers, connections, labels, adapters, stores] = await Promise.all([
        firstValueFrom(this.http.get<DemoSummary>(`${this.apiBase}/admin/summary`)),
        firstValueFrom(this.http.get<{ providers: DemoProvider[] }>(`${this.apiBase}/admin/providers`)),
        firstValueFrom(this.http.get<{ connections: DemoConnection[] }>(`${this.apiBase}/admin/connections`)),
        firstValueFrom(this.http.get<{ labels: RoutedLabel[] }>(`${this.apiBase}/admin/labels`)),
        firstValueFrom(this.http.get<{ adapters: InstalledAdapter[] }>(`${this.apiBase}/admin/adapters`)),
        firstValueFrom(this.http.get<{ stores: DemoStore[] }>(`${this.apiBase}/admin/stores`))
      ]);
      if (version !== this.loadVersion) return;

      this.summary.set(summary);
      this.providers.set(providers.providers);
      this.connections.set(connections.connections);
      this.labels.set(labels.labels);
      this.adapters.set(adapters.adapters);
      this.stores.set(stores.stores);
    } catch (error) {
      if (version === this.loadVersion) this.error.set(this.getErrorMessage(error));
    } finally {
      if (version === this.loadVersion) this.loading.set(false);
    }
  }

  async setProviderEnabled(provider: DemoProvider, enabled: boolean): Promise<void> {
    if (this.saving() || this.loading()) return;
    const version = this.workspaceVersion;
    this.saving.set(true);
    this.error.set(null);
    try {
      await firstValueFrom(this.http.patch(`${this.apiBase}/admin/providers/${provider.id}`, { active: enabled }));
      if (version !== this.workspaceVersion) return;
      await this.load();
    } catch (error) {
      if (version === this.workspaceVersion) this.error.set(this.getErrorMessage(error));
    } finally {
      if (version === this.workspaceVersion) this.saving.set(false);
    }
  }

  async routeLabel(labelId: string, connectionId: string): Promise<void> {
    if (this.saving() || this.loading()) return;
    const version = this.workspaceVersion;
    this.saving.set(true);
    this.error.set(null);
    try {
      await firstValueFrom(
        this.http.post(`${this.apiBase}/admin/labels/${labelId}/connection`, { connectionId })
      );
      if (version !== this.workspaceVersion) return;
      await this.load();
    } catch (error) {
      if (version === this.workspaceVersion) this.error.set(this.getErrorMessage(error));
    } finally {
      if (version === this.workspaceVersion) this.saving.set(false);
    }
  }

  createProvider(body: { code: string; displayName: string; adapterKey: string }): Promise<boolean> {
    return this.createResource('providers', body);
  }

  createConnection(body: { providerId: string; name: string; storeId: string; externalStoreId: string }): Promise<boolean> {
    return this.createResource('connections', body);
  }

  createLabel(body: { connectionId: string; storeId: string; displayCode: string }): Promise<boolean> {
    return this.createResource('labels', body);
  }

  async enrollAndRouteLabel(labelId: string, connectionId: string, externalId: string): Promise<boolean> {
    if (this.saving() || this.loading()) return false;
    const version = this.workspaceVersion;
    this.saving.set(true);
    this.error.set(null);
    try {
      await firstValueFrom(this.http.post(`${this.apiBase}/admin/labels/${labelId}/enroll-target`, { connectionId, externalId }));
      if (version !== this.workspaceVersion) return false;
      await firstValueFrom(this.http.post(`${this.apiBase}/admin/labels/${labelId}/connection`, { connectionId }));
      if (version !== this.workspaceVersion) return false;
      await this.load();
      return true;
    } catch (error) {
      if (version === this.workspaceVersion) this.error.set(this.getErrorMessage(error));
      return false;
    } finally {
      if (version === this.workspaceVersion) this.saving.set(false);
    }
  }

  private async createResource(resource: string, body: object): Promise<boolean> {
    if (this.saving() || this.loading()) return false;
    const version = this.workspaceVersion;
    this.saving.set(true);
    this.error.set(null);
    try {
      await firstValueFrom(this.http.post(`${this.apiBase}/admin/${resource}`, body));
      if (version !== this.workspaceVersion) return false;
      await this.load();
      return true;
    } catch (error) {
      if (version === this.workspaceVersion) this.error.set(this.getErrorMessage(error));
      return false;
    } finally {
      if (version === this.workspaceVersion) this.saving.set(false);
    }
  }

  private getErrorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse && typeof error.error?.detail === 'string') {
      return error.error.detail;
    }
    if (error instanceof HttpErrorResponse && typeof error.error?.title === 'string') return error.error.title;

    return 'The V2 API could not complete this request.';
  }
}