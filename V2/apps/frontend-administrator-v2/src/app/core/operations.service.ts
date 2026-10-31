import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

export interface OperationRecord {
  id: string;
  companyName: string;
  providerName: string;
  connectionName: string;
  operationType: string;
  resourceType: string;
  status: string;
  attempt: number;
  durationMs: number | null;
  correlationId: string;
  providerCode: string | null;
  normalizedCode: string | null;
  startedAt: string;
  completedAt: string | null;
  nextRetryAt: string | null;
}

export interface RecentOperations {
  operations: OperationRecord[];
  total: number;
  limit: number;
  offset: number;
  sort: string;
  direction: 'asc' | 'desc';
}

export interface OperationFilters {
  companies: { id: string; name: string }[];
  providers: { code: string; displayName: string }[];
}

export interface QueueHealth {
  enabled: boolean;
  workerRunning: boolean;
  reconciliationEnabled: boolean;
  counts: Record<string, number | undefined>;
  intervalMs: number | null;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  lastErrorCode: string | null;
  checkedAt: string;
}

export interface OperationReconciliation {
  checked: number;
  confirmed: number;
  released: number;
  unresolved: number;
  details: { operationId: string; outcome: string; reason: string }[];
}
export interface OperationalHealth {
  status: string; checkedAt: string;
  queues: { queue: string; pending: number; active: number; failed: number; unknown: number; overdueSeconds: number }[];
  workers: { worker: string; healthy: number; enabled: number; running: boolean; lastHeartbeatAt: string | null; lastSuccessAt: string | null; errors: number }[];
  alerts: { code: string; severity: string; queue?: string; worker?: string; count?: number; seconds?: number }[];
}

@Injectable({ providedIn: 'root' })
export class OperationsService {
  private readonly http = inject(HttpClient);
  operationalHealth(): Promise<OperationalHealth> { return firstValueFrom(this.http.get<OperationalHealth>('/api/v2/admin/observability')); }

  recent(filters: {
    limit: number;
    offset: number;
    status?: string;
    companyId?: string;
    providerCode?: string;
    from?: string;
    to?: string;
    q?: string;
    sort: string;
    direction: 'asc' | 'desc';
  }): Promise<RecentOperations> {
    const params = Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== undefined));
    return firstValueFrom(this.http.get<RecentOperations>('/api/v2/admin/operations', { params }));
  }

  filters(): Promise<OperationFilters> {
    return firstValueFrom(this.http.get<OperationFilters>('/api/v2/admin/operations/filters'));
  }

  queueHealth(): Promise<QueueHealth> {
    return firstValueFrom(this.http.get<QueueHealth>('/api/v2/admin/operations/queue-health'));
  }

  detail(operationId: string): Promise<{ operation: OperationRecord }> {
    return firstValueFrom(this.http.get<{ operation: OperationRecord }>(`/api/v2/admin/operations/${encodeURIComponent(operationId)}`));
  }

  reconcile(operationId: string): Promise<OperationReconciliation> {
    return firstValueFrom(this.http.post<OperationReconciliation>(
      `/api/v2/admin/operations/${encodeURIComponent(operationId)}/reconcile`, {}
    ));
  }
}
