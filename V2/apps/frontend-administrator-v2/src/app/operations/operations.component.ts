import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, effect, inject, OnDestroy, output, signal } from '@angular/core';
import { LocalizationService } from '../core/localization.service';
import { OperationRecord, OperationsService, QueueHealth, OperationalHealth } from '../core/operations.service';
import { ViewStateService } from '../core/view-state.service';

type OperationStatusFilter = '' | 'pending' | 'succeeded' | 'failed';
type OperationSort = 'startedAt' | 'company' | 'provider' | 'operation' | 'status';
type OperationalAlert = OperationalHealth['alerts'][number];
interface PersistedFilters { search: string; status: OperationStatusFilter; company: string; provider: string; from: string; to: string; sort: OperationSort; direction: 'asc' | 'desc' }
const SORTS: OperationSort[] = ['startedAt', 'company', 'provider', 'operation', 'status'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

@Component({
  selector: 'app-operations',
  templateUrl: './operations.component.html',
  styleUrl: './operations.component.css'
})
export class OperationsComponent implements OnDestroy {
  readonly locale = inject(LocalizationService);
  private readonly api = inject(OperationsService);
  private readonly viewState = inject(ViewStateService);
  readonly dismissedAlerts = signal<string[]>([]);
  readonly visibleAlerts = computed(() => (this.operational()?.alerts ?? []).filter((alert) => !this.dismissedAlerts().includes(this.alertKey(alert))));
  readonly hiddenAlertCount = computed(() => (this.operational()?.alerts.length ?? 0) - this.visibleAlerts().length);
  readonly returnOverview = output<void>();
  readonly providerConnections = output<void>();
  readonly operations = signal<OperationRecord[]>([]);
  readonly companies = signal<{ id: string; name: string }[]>([]);
  readonly providers = signal<{ code: string; displayName: string }[]>([]);
  readonly queue = signal<QueueHealth | null>(null);
  readonly operational = signal<OperationalHealth | null>(null);
  readonly operationalError = signal(false);
  readonly operationalLoading = signal(false);
  private operationalTimer: ReturnType<typeof setInterval> | null = null;
  private destroyed = false;
  readonly total = signal(0);
  readonly limit = signal(50);
  readonly offset = signal(0);
  readonly sort = signal<OperationSort>('startedAt');
  readonly direction = signal<'asc' | 'desc'>('desc');
  readonly loading = signal(false);
  readonly error = signal(false);
  readonly filtersError = signal(false);
  readonly queueError = signal(false);
  readonly search = signal('');
  readonly statusFilter = signal<OperationStatusFilter>('');
  readonly companyFilter = signal('');
  readonly providerFilter = signal('');
  readonly fromDate = signal('');
  readonly toDate = signal('');
  readonly selectedOperation = signal<OperationRecord | null>(null);
  readonly detailLoading = signal(false);
  readonly detailError = signal(false);
  readonly reconcilePrompt = signal(false);
  readonly reconcileBusy = signal(false);
  readonly reconcileError = signal(false);
  readonly reconcileErrorCode = signal<string | null>(null);
  readonly reconcileMessage = signal<string | null>(null);
  readonly copyMessage = signal<string | null>(null);
  readonly page = computed(() => Math.floor(this.offset() / this.limit()) + 1);
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.total() / this.limit())));
  readonly firstResult = computed(() => this.total() === 0 ? 0 : this.offset() + 1);
  readonly lastResult = computed(() => Math.min(this.offset() + this.limit(), this.total()));
  readonly canReconcile = computed(() => {
    const operation = this.selectedOperation();
    return this.queue()?.reconciliationEnabled === true && operation?.status === 'pending' &&
      operation.normalizedCode === 'OPERATION_OUTCOME_UNKNOWN' &&
      ['bind', 'unbind'].includes(operation.operationType);
  });
  readonly hasFilters = computed(() => Boolean(
    this.search().trim() || this.statusFilter() || this.companyFilter() || this.providerFilter() || this.fromDate() || this.toDate()
  ));
  readonly dateRangeInvalid = computed(() => Boolean(this.fromDate() && this.toDate() && this.fromDate() > this.toDate()));

  private requestVersion = 0;
  private detailRequestVersion = 0;
  private copyTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnDestroy(): void {
    this.destroyed = true;
    if (this.operationalTimer) clearInterval(this.operationalTimer);
    if (this.copyTimer) clearTimeout(this.copyTimer);
  }

  constructor() {
    this.restoreFilters();
    effect(() => {
      const filters: PersistedFilters = { search: this.search(), status: this.statusFilter(), company: this.companyFilter(), provider: this.providerFilter(),
        from: this.fromDate(), to: this.toDate(), sort: this.sort(), direction: this.direction() };
      this.viewState.write('operations.filters', filters);
    });
    void this.refreshOperational();
    this.operationalTimer = setInterval(() => { if (!document.hidden) void this.refreshOperational(); }, 15000);
    void this.loadFilters();
    void this.refreshQueue();
    void this.refresh();
  }

  async refreshOperational(): Promise<void> {
    if (this.operationalLoading()) return;
    this.operationalLoading.set(true);
    try {
      const health = await this.api.operationalHealth();
      if (!this.destroyed) {
        this.operational.set(health);
        this.operationalError.set(false);
        // Acknowledgements expire once the condition clears, so a recurrence is shown again.
        const current = new Set(health.alerts.map((alert) => this.alertKey(alert)));
        const kept = this.dismissedAlerts().filter((key) => current.has(key));
        if (kept.length !== this.dismissedAlerts().length) this.setDismissed(kept);
      }
    }
    catch { if (!this.destroyed) this.operationalError.set(true); }
    finally { if (!this.destroyed) this.operationalLoading.set(false); }
  }

  alertKey(alert: OperationalAlert): string {
    return [alert.code, alert.queue ?? '', alert.worker ?? ''].join('|');
  }

  alertTarget(alert: OperationalAlert): string {
    return alert.queue ? this.locale.code('queueName', alert.queue) : alert.worker ? this.locale.code('workerName', alert.worker) : '';
  }

  acknowledgeAlert(alert: OperationalAlert): void {
    this.setDismissed([...new Set([...this.dismissedAlerts(), this.alertKey(alert)])]);
  }

  showAcknowledgedAlerts(): void {
    this.setDismissed([]);
  }

  alertAction(alert: OperationalAlert): 'pending' | 'failed' | 'connections' | null {
    if (alert.queue === 'bindings' && alert.code === 'OUTCOME_UNKNOWN') return 'pending';
    if (alert.queue === 'bindings' && alert.code === 'QUEUE_FAILED') return 'failed';
    if (alert.queue === 'productSync' || alert.queue === 'resources') return 'connections';
    return null;
  }

  runAlertAction(alert: OperationalAlert): void {
    const action = this.alertAction(alert);
    if (action === 'connections') { this.providerConnections.emit(); return; }
    if (!action) return;
    this.statusFilter.set(action);
    this.applyFilters();
  }

  private setDismissed(keys: string[]): void {
    this.dismissedAlerts.set(keys);
    this.viewState.write('operations.acknowledgedAlerts', { keys });
  }

  private restoreFilters(): void {
    const saved = this.viewState.read<PersistedFilters>('operations.filters');
    if (saved) {
      if (typeof saved.search === 'string') this.search.set(saved.search.slice(0, 200));
      if (saved.status === 'pending' || saved.status === 'succeeded' || saved.status === 'failed') this.statusFilter.set(saved.status);
      if (typeof saved.company === 'string') this.companyFilter.set(saved.company);
      if (typeof saved.provider === 'string') this.providerFilter.set(saved.provider);
      if (typeof saved.from === 'string' && DATE.test(saved.from)) this.fromDate.set(saved.from);
      if (typeof saved.to === 'string' && DATE.test(saved.to)) this.toDate.set(saved.to);
      if (saved.sort && SORTS.includes(saved.sort)) this.sort.set(saved.sort);
      if (saved.direction === 'asc' || saved.direction === 'desc') this.direction.set(saved.direction);
    }
    const acknowledged = this.viewState.read<{ keys: string[] }>('operations.acknowledgedAlerts');
    if (Array.isArray(acknowledged?.keys)) this.dismissedAlerts.set(acknowledged.keys.filter((key): key is string => typeof key === 'string').slice(0, 50));
  }

  clearFilters(): void {
    this.statusFilter.set('');
    this.companyFilter.set('');
    this.providerFilter.set('');
    this.fromDate.set('');
    this.toDate.set('');
    this.search.set('');
    this.applyFilters();
  }

  async loadFilters(): Promise<void> {
    this.filtersError.set(false);
    try {
      const filters = await this.api.filters();
      this.companies.set(filters.companies);
      this.providers.set(filters.providers);
    } catch {
      this.filtersError.set(true);
    }
  }

  async refreshQueue(): Promise<void> {
    this.queueError.set(false);
    try {
      this.queue.set(await this.api.queueHealth());
    } catch {
      this.queueError.set(true);
    }
  }

  async refresh(): Promise<void> {
    if (this.dateRangeInvalid()) {
      this.requestVersion += 1;
      this.loading.set(false);
      this.error.set(true);
      return;
    }
    const requestVersion = ++this.requestVersion;
    this.loading.set(true);
    this.error.set(false);
    try {
      const result = await this.api.recent({
        limit: this.limit(),
        offset: this.offset(),
        status: this.statusFilter() || undefined,
        companyId: this.companyFilter() || undefined,
        providerCode: this.providerFilter() || undefined,
        from: this.fromDate() || undefined,
        to: this.toDate() || undefined,
        q: this.search().trim() || undefined,
        sort: this.sort(),
        direction: this.direction()
      });
      if (requestVersion !== this.requestVersion) return;
      this.operations.set(result.operations);
      this.total.set(result.total);
      this.limit.set(result.limit);
      this.offset.set(result.offset);
      this.sort.set(result.sort as OperationSort);
      this.direction.set(result.direction);
    } catch {
      if (requestVersion === this.requestVersion) this.error.set(true);
    } finally {
      if (requestVersion === this.requestVersion) this.loading.set(false);
    }
  }

  applyFilters(): void {
    this.offset.set(0);
    this.operations.set([]);
    this.total.set(0);
    this.closeDetails();
    void this.refresh();
  }

  changeSort(column: OperationSort): void {
    if (this.sort() === column) this.direction.set(this.direction() === 'asc' ? 'desc' : 'asc');
    else {
      this.sort.set(column);
      this.direction.set(column === 'startedAt' ? 'desc' : 'asc');
    }
    this.offset.set(0);
    this.operations.set([]);
    this.total.set(0);
    this.closeDetails();
    void this.refresh();
  }

  changePage(offset: number): void {
    if (offset < 0 || offset >= this.total() || this.loading()) return;
    this.offset.set(offset);
    this.operations.set([]);
    this.closeDetails();
    void this.refresh();
  }

  async openDetails(operation: OperationRecord): Promise<void> {
    const requestVersion = ++this.detailRequestVersion;
    this.selectedOperation.set(operation);
    this.detailLoading.set(true);
    this.detailError.set(false);
    this.reconcilePrompt.set(false);
    this.reconcileError.set(false);
    this.reconcileMessage.set(null);
    try {
      const result = await this.api.detail(operation.id);
      if (requestVersion === this.detailRequestVersion && this.selectedOperation()?.id === operation.id) {
        this.selectedOperation.set(result.operation);
      }
    } catch {
      if (requestVersion === this.detailRequestVersion && this.selectedOperation()?.id === operation.id) this.detailError.set(true);
    } finally {
      if (requestVersion === this.detailRequestVersion && this.selectedOperation()?.id === operation.id) this.detailLoading.set(false);
    }
  }

  closeDetails(): void {
    this.detailRequestVersion += 1;
    this.selectedOperation.set(null);
    this.detailLoading.set(false);
    this.detailError.set(false);
    this.reconcilePrompt.set(false);
    this.reconcileError.set(false);
    this.reconcileErrorCode.set(null);
    this.reconcileMessage.set(null);
  }

  sortDirection(column: OperationSort): 'ascending' | 'descending' | 'none' {
    if (this.sort() !== column) return 'none';
    return this.direction() === 'asc' ? 'ascending' : 'descending';
  }

  async reconcileSelected(): Promise<void> {
    const operation = this.selectedOperation();
    if (!operation || !this.canReconcile() || this.reconcileBusy()) return;
    this.reconcileBusy.set(true);
    this.reconcileError.set(false);
    this.reconcileErrorCode.set(null);
    this.reconcileMessage.set(null);
    try {
      const result = await this.api.reconcile(operation.id);
      const detail = result.details[0];
      const message = detail
        ? `${this.locale.t('operationReconcileResult')}: ${this.locale.t(`operationOutcome_${detail.outcome}`)} (${this.locale.code('errorCode', detail.reason)})`
        : this.locale.t('operationReconcileNoResult');
      this.reconcilePrompt.set(false);
      await Promise.all([this.refresh(), this.openDetails(operation)]);
      this.reconcileMessage.set(message);
    } catch (error) {
      this.reconcileError.set(true);
      this.reconcileErrorCode.set(this.problemCode(error));
    } finally {
      this.reconcileBusy.set(false);
    }
  }

  async copyCorrelationId(operation: OperationRecord): Promise<void> {
    try {
      await navigator.clipboard.writeText(operation.correlationId);
      this.copyMessage.set(this.locale.t('operationCopied'));
    } catch {
      this.copyMessage.set(this.locale.t('operationCopyFailed'));
    }
    if (this.copyTimer) clearTimeout(this.copyTimer);
    this.copyTimer = setTimeout(() => this.copyMessage.set(null), 3000);
  }

  statusLabel(status: string): string {
    return this.locale.code('operationStatus', status);
  }

  private problemCode(error: unknown): string | null {
    if (!(error instanceof HttpErrorResponse) || typeof error.error !== 'object' || error.error === null) return null;
    if (!('code' in error.error)) return null;
    const code = error.error.code;
    return typeof code === 'string' ? code : null;
  }

  statusClass(status: string): string {
    return ['pending', 'succeeded', 'failed'].includes(status) ? `operation-status-${status}` : '';
  }

  formatDate(value: string | null): string {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    const languages: Record<string, string> = { en: 'en-US', es: 'es-MX', fr: 'fr-FR', pt: 'pt-BR' };
    return new Intl.DateTimeFormat(languages[this.locale.currentLanguage()] ?? 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short'
    }).format(date);
  }
}
