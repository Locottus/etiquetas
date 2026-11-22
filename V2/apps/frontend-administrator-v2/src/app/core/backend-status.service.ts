import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

type ServiceState = 'checking' | 'online' | 'offline';

interface HealthResponse {
  status: string;
  service: string;
  features?: { aiAssistant?: boolean; aiAssistantSupport?: boolean };
}

interface ReadinessResponse {
  status: string;
  database: string;
}

@Injectable({ providedIn: 'root' })
export class BackendStatusService {
  private readonly http = inject(HttpClient);
  private readonly apiBase = '/api/v2';

  readonly apiStatus = signal<ServiceState>('checking');
  readonly databaseStatus = signal<ServiceState>('checking');
  readonly checkedAt = signal<string | null>(null);
  readonly aiAssistantAvailable = signal(false);
  readonly aiAssistantSupportAvailable = signal(false);

  constructor() {
    void this.refresh();
  }

  async refresh(): Promise<void> {
    this.apiStatus.set('checking');
    this.databaseStatus.set('checking');

    const [health, readiness] = await Promise.allSettled([
      firstValueFrom(this.http.get<HealthResponse>(`${this.apiBase}/health`)),
      firstValueFrom(this.http.get<ReadinessResponse>(`${this.apiBase}/ready`))
    ]);

    this.apiStatus.set(
      health.status === 'fulfilled' && health.value.status === 'ok' ? 'online' : 'offline'
    );
    if (health.status === 'fulfilled' && health.value.status === 'ok') {
      this.aiAssistantAvailable.set(health.value.features?.aiAssistant === true);
      this.aiAssistantSupportAvailable.set(health.value.features?.aiAssistantSupport === true);
    }
    this.databaseStatus.set(
      readiness.status === 'fulfilled' && readiness.value.database === 'ok'
        ? 'online'
        : 'offline'
    );
    this.checkedAt.set(new Date().toLocaleTimeString());
  }
}