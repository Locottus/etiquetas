import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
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
  companyName: string;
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
  suggestedProductId: string | null;
  suggestedProductTitle: string | null;
  hasActiveBinding: boolean;
}

@Injectable({ providedIn: 'root' })
export class DemoAdminService {
  private readonly http = inject(HttpClient);
  private readonly apiBase = '/api/v2';

  readonly providers = signal<DemoProvider[]>([]);
  readonly summary = signal<DemoSummary | null>(null);
  readonly connections = signal<DemoConnection[]>([]);
  readonly labels = signal<RoutedLabel[]>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

  clear(): void {
    this.summary.set(null);
    this.providers.set([]);
    this.connections.set([]);
    this.labels.set([]);
    this.error.set(null);
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);

    try {
      const [summary, providers, connections, labels] = await Promise.all([
        firstValueFrom(this.http.get<DemoSummary>(`${this.apiBase}/admin/summary`)),
        firstValueFrom(this.http.get<{ providers: DemoProvider[] }>(`${this.apiBase}/admin/providers`)),
        firstValueFrom(this.http.get<{ connections: DemoConnection[] }>(`${this.apiBase}/admin/connections`)),
        firstValueFrom(this.http.get<{ labels: RoutedLabel[] }>(`${this.apiBase}/admin/labels`))
      ]);

      this.summary.set(summary);
      this.providers.set(providers.providers);
      this.connections.set(connections.connections);
      this.labels.set(labels.labels);
    } catch (error) {
      this.error.set(this.getErrorMessage(error));
    } finally {
      this.loading.set(false);
    }
  }

  async setProviderEnabled(provider: DemoProvider, enabled: boolean): Promise<void> {
    this.saving.set(true);
    this.error.set(null);
    try {
      await firstValueFrom(this.http.patch(`${this.apiBase}/admin/providers/${provider.id}`, { active: enabled }));
      await this.load();
    } catch (error) {
      this.error.set(this.getErrorMessage(error));
    } finally {
      this.saving.set(false);
    }
  }

  async routeLabel(labelId: string, connectionId: string): Promise<void> {
    this.saving.set(true);
    this.error.set(null);
    try {
      await firstValueFrom(
        this.http.post(`${this.apiBase}/admin/labels/${labelId}/connection`, { connectionId })
      );
      await this.load();
    } catch (error) {
      this.error.set(this.getErrorMessage(error));
    } finally {
      this.saving.set(false);
    }
  }

  private getErrorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse && typeof error.error?.detail === 'string') {
      return error.error.detail;
    }

    return 'The V2 API could not complete this request.';
  }
}