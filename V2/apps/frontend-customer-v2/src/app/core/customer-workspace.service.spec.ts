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

  it('replaces catalog pages and discards late results from an older search', async () => {
    const first = service.queryCatalog('products', { search: 'old' }, undefined, 0);
    const old = http.expectOne('/api/v2/customer/workspace?include=products&productOffset=0&productSearch=old');
    const second = service.queryCatalog('products', { search: 'new' }, undefined, 50);
    http.expectOne('/api/v2/customer/workspace?include=products&productOffset=50&productSearch=new').flush({ ...workspace,
      products: [{ id: 'new-product', title: 'New', sku: 'N', gtin: 'N', price: 1, currency: null }],
      pagination: { pageSize: 50, products: { offset: 50, hasMore: false, nextOffset: null }, labels: { offset: 0, hasMore: false, nextOffset: null } } });
    await second;
    old.flush({ ...workspace, products: [] });
    await first;
    expect(service.products().map((product) => product.id)).toEqual(['new-product']);
    expect(service.pagination()?.products.offset).toBe(50);
  });

  it('looks up codes on the server without replacing the visible page', async () => {
    const pending = service.lookupCode('product', 'OUTSIDE-PAGE', {});
    http.expectOne('/api/v2/customer/workspace?include=products&productCode=OUTSIDE-PAGE&pageSize=100').flush({ ...workspace,
      products: [{ id: 'outside', title: 'Outside', sku: 'OUTSIDE-PAGE', gtin: '', price: 1, currency: null }] });
    expect((await pending)?.products[0].id).toBe('outside');
    expect(service.products()).toEqual([]);
  });

  it('preserves the current search and page after saving a price', async () => {
    const page = service.queryCatalog('products', { search: 'coffee' }, undefined, 50);
    http.expectOne('/api/v2/customer/workspace?include=products&productOffset=50&productSearch=coffee').flush(workspace);
    await page;
    const saved = service.updatePrice('product-1', 2);
    http.expectOne('/api/v2/customer/products/product-1/price').flush({});
    await Promise.resolve();
    http.expectOne('/api/v2/customer/workspace?productOffset=50&productSearch=coffee').flush(workspace);
    expect(await saved).toBe(true);
  });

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
    retryRequest.flush({ status: 'unbound' });
    await Promise.resolve();
    http.expectOne('/api/v2/customer/workspace').flush(workspace);
    expect(await retry).toBe(true);
  });

  it('updates all labels without accepting a connection or provider selection', async () => {
    const pending = service.synchronizeLabels();
    const request = http.expectOne('/api/v2/customer/product-sync');
    expect(request.request.body).toEqual({});
    request.flush({ queued: 2 });
    await Promise.resolve();
    http.expectOne('/api/v2/customer/product-sync').flush({ total: 2, pending: 2, synced: 0, failed: 0 });
    expect(await pending).toBe(true);
    expect(service.syncState()?.pending).toBe(2);
  });

  it('retains a pending unbind outcome instead of claiming business success', async () => {
    const pending = service.unbind('binding-1');
    http.expectOne('/api/v2/customer/bindings/binding-1/unbind').flush({ status: 'pending' });
    await Promise.resolve();
    http.expectOne('/api/v2/customer/workspace').flush(workspace);
    expect(await pending).toBe(true);
    expect(service.lastUnbindStatus()).toBe('pending');
  });

  it('does not present a zero-destination request as a completed update', async () => {
    const pending = service.synchronizeLabels();
    http.expectOne('/api/v2/customer/product-sync').flush({ queued: 0 });
    await Promise.resolve();
    http.expectOne('/api/v2/customer/product-sync').flush({ total: 0, pending: 0, synced: 0, failed: 0 });
    expect(await pending).toBe(false);
    expect(service.error()).toBeTruthy();
  });
});
