import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { OperationRecord, OperationsService } from '../core/operations.service';
import { V2AuthService } from '../auth/v2-auth.service';
import { OperationsComponent } from './operations.component';

const operation: OperationRecord = {
  id: 'operation-1',
  companyName: 'Acme',
  providerName: 'ZKONG',
  connectionName: 'Main account',
  operationType: 'bind',
  resourceType: 'label',
  status: 'pending',
  attempt: 1,
  durationMs: null,
  correlationId: 'trace-1',
  providerCode: 'OPERATION_OUTCOME_UNKNOWN',
  normalizedCode: 'OPERATION_OUTCOME_UNKNOWN',
  startedAt: '2026-10-22T12:00:00Z',
  completedAt: null,
  nextRetryAt: null
};

describe('OperationsComponent', () => {
  const api = {
    recent: vi.fn(),
    filters: vi.fn(),
    queueHealth: vi.fn(),
    detail: vi.fn(),
    reconcile: vi.fn(),
    operationalHealth: vi.fn()
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem('fast-price-v2.language', 'en');
    api.recent.mockImplementation(({ limit, offset, sort, direction }) => Promise.resolve({
      operations: [operation], total: 51, limit, offset, sort, direction
    }));
    api.filters.mockResolvedValue({ companies: [{ id: 'company-1', name: 'Acme' }], providers: [{ code: 'zkong', displayName: 'ZKONG' }] });
    api.queueHealth.mockResolvedValue({ enabled: true, reconciliationEnabled: true, counts: { queued: 2, leased: 1, dead: 0, done: 8 }, checkedAt: '2026-10-22T12:00:00Z' });
    api.operationalHealth.mockResolvedValue({ status: 'ok', checkedAt: '2026-10-31T12:00:00Z', queues: [], workers: [], alerts: [] });
    api.detail.mockResolvedValue({ operation });
    api.reconcile.mockResolvedValue({
      checked: 1, confirmed: 1, released: 0, unresolved: 0,
      details: [{ operationId: operation.id, outcome: 'confirmed', reason: 'RECONCILED_CONFIRMED' }]
    });
    await TestBed.configureTestingModule({
      imports: [OperationsComponent],
      providers: [{ provide: OperationsService, useValue: api }, { provide: V2AuthService, useValue: { user: signal({ id: 'admin-1' }) } }]
    }).compileComponents();
  });

  it('uses server-side filters and pagination instead of filtering only the current page', async () => {
    const fixture = TestBed.createComponent(OperationsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.componentInstance.statusFilter.set('failed');
    fixture.componentInstance.companyFilter.set('company-1');
    fixture.componentInstance.search.set('trace-1');
    fixture.componentInstance.applyFilters();
    await fixture.whenStable();

    expect(api.recent).toHaveBeenLastCalledWith(expect.objectContaining({
      status: 'failed', companyId: 'company-1', q: 'trace-1', offset: 0, limit: 50
    }));
    fixture.componentInstance.changePage(50);
    await fixture.whenStable();
    expect(api.recent).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 50 }));
  });

  it('renders operational alerts and workers separately from operation history', async () => {
    api.operationalHealth.mockResolvedValueOnce({ status: 'degraded', checkedAt: '2026-10-31T12:00:00Z',
      queues: [{ queue: 'imports', pending: 2, active: 1, failed: 1, unknown: 0, overdueSeconds: 600 }],
      workers: [{ worker: 'imports', healthy: 0, enabled: 1, lastHeartbeatAt: null, lastSuccessAt: null }],
      alerts: [{ code: 'QUEUE_STALLED', severity: 'critical', queue: 'imports' }] });
    const fixture = TestBed.createComponent(OperationsComponent);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Queue delayed');
    expect(fixture.nativeElement.textContent).toContain('Imports');
    const healthTables = fixture.nativeElement.querySelectorAll('.operational-table');
    expect(healthTables).toHaveLength(2);
    for (const table of healthTables) expect(table.parentElement.classList.contains('operation-table-wrap')).toBe(true);
    expect(fixture.componentInstance.operations()).toHaveLength(1);
  });

  it('acknowledges alerts per administrator until the condition clears, and links them to filtered history', async () => {
    const alerting = { status: 'degraded', checkedAt: '2026-10-31T12:00:00Z', queues: [], workers: [],
      alerts: [{ code: 'OUTCOME_UNKNOWN', severity: 'critical', queue: 'bindings', count: 2 }] };
    api.operationalHealth.mockResolvedValue(alerting);
    const fixture = TestBed.createComponent(OperationsComponent);
    await fixture.whenStable();
    fixture.detectChanges();
    const page = fixture.componentInstance;
    expect(fixture.nativeElement.querySelectorAll('.alert-card.alert-critical')).toHaveLength(1);
    expect(fixture.nativeElement.textContent).toContain('Reconcile before retrying');

    page.runAlertAction(alerting.alerts[0]);
    await fixture.whenStable();
    expect(api.recent).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'pending', offset: 0 }));

    page.acknowledgeAlert(alerting.alerts[0]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.alert-card')).toHaveLength(0);
    expect(fixture.nativeElement.textContent).toContain('1 acknowledged alerts hidden');
    fixture.destroy();

    const again = TestBed.createComponent(OperationsComponent);
    await again.whenStable();
    expect(again.componentInstance.visibleAlerts()).toHaveLength(0);
    expect(again.componentInstance.statusFilter()).toBe('pending');

    api.operationalHealth.mockResolvedValue({ ...alerting, status: 'ok', alerts: [] });
    await again.componentInstance.refreshOperational();
    api.operationalHealth.mockResolvedValue(alerting);
    await again.componentInstance.refreshOperational();
    expect(again.componentInstance.visibleAlerts()).toHaveLength(1);
  });

  it('keeps the selected details aligned with the current query and page', async () => {
    const fixture = TestBed.createComponent(OperationsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const page = fixture.componentInstance;
    await page.openDetails(operation);
    expect(page.selectedOperation()?.id).toBe(operation.id);

    page.changePage(50);
    expect(page.selectedOperation()).toBeNull();
    expect(page.detailLoading()).toBe(false);
    await fixture.whenStable();
    expect(page.offset()).toBe(50);
    expect(page.page()).toBe(2);
  });

  it('returns to the first page when filters or sort order change', async () => {
    const fixture = TestBed.createComponent(OperationsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const page = fixture.componentInstance;

    page.changePage(50);
    await fixture.whenStable();
    expect(page.offset()).toBe(50);

    page.search.set('trace-1');
    page.applyFilters();
    await fixture.whenStable();
    expect(page.offset()).toBe(0);

    page.changePage(50);
    await fixture.whenStable();
    page.changeSort('company');
    await fixture.whenStable();
    expect(page.offset()).toBe(0);
    expect(page.sort()).toBe('company');
  });

  it('does not restore details from a response received after the page changed', async () => {
    let resolveDetail!: (value: { operation: OperationRecord }) => void;
    const fixture = TestBed.createComponent(OperationsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const page = fixture.componentInstance;
    api.detail.mockReturnValueOnce(new Promise((resolve) => { resolveDetail = resolve; }));
    const detailRequest = page.openDetails(operation);

    page.changePage(50);
    resolveDetail({ operation });
    await detailRequest;

    expect(page.selectedOperation()).toBeNull();
    expect(page.detailLoading()).toBe(false);
  });

  it('exposes correct previous/next control states for the current page', async () => {
    const fixture = TestBed.createComponent(OperationsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const page = fixture.componentInstance;
    const buttons = () => Array.from(fixture.nativeElement.querySelectorAll('.operation-pagination button')) as HTMLButtonElement[];

    expect(buttons()[0].disabled).toBe(true);
    expect(buttons()[1].disabled).toBe(false);
    buttons()[1].click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(page.offset()).toBe(50);
    expect(buttons()[0].disabled).toBe(false);
    expect(buttons()[1].disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('.operation-pagination')?.textContent).toContain('2');
  });

  it('ignores an in-flight page response after the date range becomes invalid', async () => {
    let resolveRequest!: (value: {
      operations: OperationRecord[];
      total: number;
      limit: number;
      offset: number;
      sort: string;
      direction: 'asc' | 'desc';
    }) => void;
    const fixture = TestBed.createComponent(OperationsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const page = fixture.componentInstance;
    api.recent.mockReturnValueOnce(new Promise((resolve) => { resolveRequest = resolve; }));
    const olderRequest = page.refresh();
    page.fromDate.set('2026-10-23');
    page.toDate.set('2026-10-22');
    page.applyFilters();
    resolveRequest({ operations: [operation], total: 1, limit: 50, offset: 0, sort: 'startedAt', direction: 'desc' });
    await olderRequest;

    expect(page.error()).toBe(true);
    expect(page.operations()).toEqual([]);
    expect(page.loading()).toBe(false);
  });

  it('loads operation details and requires confirmation before reconciling an ambiguous result', async () => {
    const fixture = TestBed.createComponent(OperationsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const page = fixture.componentInstance;
    await page.openDetails(operation);
    expect(page.canReconcile()).toBe(true);
    expect(api.detail).toHaveBeenCalledWith(operation.id);

    page.reconcilePrompt.set(true);
    await page.reconcileSelected();
    expect(api.reconcile).toHaveBeenCalledWith(operation.id);
    expect(page.reconcileError()).toBe(false);
    expect(page.reconcileMessage()).toContain('Reconciliation result');
    expect(page.reconcilePrompt()).toBe(false);
  });

  it('does not offer reconciliation for completed operations', async () => {
    api.detail.mockResolvedValueOnce({ operation: { ...operation, status: 'succeeded' } });
    const fixture = TestBed.createComponent(OperationsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    await fixture.componentInstance.openDetails(operation);
    expect(fixture.componentInstance.canReconcile()).toBe(false);
  });
});
