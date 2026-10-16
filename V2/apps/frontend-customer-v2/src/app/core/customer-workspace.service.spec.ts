import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { CustomerWorkspaceService } from './customer-workspace.service';

describe('CustomerWorkspaceService', () => {
  let service: CustomerWorkspaceService;
  let http: HttpTestingController;
  const workspace = { company: { id: 'company-1', code: 'TEST', name: 'Test Company' }, products: [], labels: [], connections: [] };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(CustomerWorkspaceService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('discards an old company response after the workspace scope is reset', async () => {
    const pending = service.load('company-1');
    const request = http.expectOne('/api/v2/customer/workspace?companyId=company-1');
    service.resetWorkspace();
    request.flush(workspace);
    await pending;
    expect(service.company()).toBeNull();
    expect(service.loading()).toBe(false);
  });

  it('does not let an older load overwrite a newer company', async () => {
    const first = service.load('company-1');
    const firstRequest = http.expectOne('/api/v2/customer/workspace?companyId=company-1');
    const second = service.load('company-2');
    http.expectOne('/api/v2/customer/workspace?companyId=company-2').flush({
      ...workspace, company: { ...workspace.company, id: 'company-2' }
    });
    await second;
    firstRequest.flush(workspace);
    await first;
    expect(service.company()?.id).toBe('company-2');
  });

  it('reuses the same idempotency key after a failed binding transport request', async () => {
    const first = service.bind('product-1', ['label-1'], 'company-1');
    const firstRequest = http.expectOne('/api/v2/customer/bindings');
    const firstKey: string = firstRequest.request.body.idempotencyKey;
    firstRequest.flush({ title: 'Unavailable' }, { status: 503, statusText: 'Unavailable' });
    expect(await first).toBe(false);
    expect(service.error()).toBe('Unavailable');
    const retry = service.bind('product-1', ['label-1'], 'company-1');
    const retryRequest = http.expectOne('/api/v2/customer/bindings');
    expect(retryRequest.request.body.idempotencyKey).toBe(firstKey);
    retryRequest.flush({ results: [] });
    await Promise.resolve();
    http.expectOne('/api/v2/customer/workspace?companyId=company-1').flush(workspace);
    expect(await retry).toBe(true);
  });

  it('does not restore data from an operation completed after sign-out', async () => {
    const pending = service.bind('product-1', ['label-1']);
    const request = http.expectOne('/api/v2/customer/bindings');
    service.clear();
    request.flush({ results: [{ labelId: 'label-1', status: 'succeeded' }] });
    expect(await pending).toBe(false);
    http.expectNone('/api/v2/customer/workspace');
    expect(service.lastResults()).toEqual([]);
    expect(service.busy()).toBe(false);
  });

  it('sends a stable unbind key on retry without accepting a provider route', async () => {
    const first = service.unbind('binding-1');
    const request = http.expectOne('/api/v2/customer/bindings/binding-1/unbind');
    const key: string = request.request.body.idempotencyKey;
    request.flush({}, { status: 503, statusText: 'Unavailable' });
    await first;
    const retry = service.unbind('binding-1');
    const retryRequest = http.expectOne('/api/v2/customer/bindings/binding-1/unbind');
    expect(retryRequest.request.body).toEqual({ idempotencyKey: key });
    retryRequest.flush({});
    await Promise.resolve();
    http.expectOne('/api/v2/customer/workspace').flush(workspace);
    expect(await retry).toBe(true);
  });
});
