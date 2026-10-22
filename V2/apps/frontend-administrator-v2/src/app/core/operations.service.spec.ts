import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { OperationsService } from './operations.service';

describe('OperationsService', () => {
  let api: OperationsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(OperationsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads server-filtered pages and maps filter values to query parameters', async () => {
    const result = api.recent({
      limit: 10, offset: 20, status: 'failed', companyId: 'company-1', providerCode: 'zkong',
      from: '2026-10-20', to: '2026-10-22', q: 'trace', sort: 'company', direction: 'asc'
    });
    const request = http.expectOne((req) => req.url === '/api/v2/admin/operations');
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('limit')).toBe('10');
    expect(request.request.params.get('offset')).toBe('20');
    expect(request.request.params.get('status')).toBe('failed');
    expect(request.request.params.get('companyId')).toBe('company-1');
    request.flush({ operations: [], total: 45, limit: 10, offset: 20, sort: 'company', direction: 'asc' });
    expect((await result).total).toBe(45);
  });

  it('loads filter facets, queue health, operation details and reconciliation results', async () => {
    const facets = api.filters();
    http.expectOne('/api/v2/admin/operations/filters').flush({ companies: [], providers: [] });
    await facets;
    const queue = api.queueHealth();
    http.expectOne('/api/v2/admin/operations/queue-health').flush({ enabled: true, reconciliationEnabled: true, counts: { queued: 2 }, checkedAt: 'now' });
    expect((await queue).counts['queued']).toBe(2);
    const detail = api.detail('operation-1');
    http.expectOne('/api/v2/admin/operations/operation-1').flush({ operation: { id: 'operation-1' } });
    expect((await detail).operation.id).toBe('operation-1');
    const reconcile = api.reconcile('operation-1');
    const request = http.expectOne('/api/v2/admin/operations/operation-1/reconcile');
    expect(request.request.method).toBe('POST');
    request.flush({ checked: 1, confirmed: 1, released: 0, unresolved: 0, details: [] });
    expect((await reconcile).confirmed).toBe(1);
  });
});
