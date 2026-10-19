import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ProviderConnectionsService } from './provider-connections.service';

describe('ProviderConnectionsService', () => {
  let api: ProviderConnectionsService;
  let http: HttpTestingController;
  const company = '/api/v2/admin/companies/company-1';
  const connection = `${company}/connections/connection-1`;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(ProviderConnectionsService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('lists and creates companies using the existing company response envelope', async () => {
    const list = api.companies();
    http.expectOne('/api/v2/admin/companies').flush({ companies: [{ id: 'company-1', code: 'ACME', name: 'Acme' }] });
    expect((await list).companies[0].code).toBe('ACME');
    const created = api.createCompany({ code: 'ACME', name: 'Acme' });
    const request = http.expectOne('/api/v2/admin/companies');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ code: 'ACME', name: 'Acme' });
    request.flush({ id: 'company-1', code: 'ACME', name: 'Acme' }, { status: 201, statusText: 'Created' });
    await created;
  });

  it('sends creation and credential secrets only in request bodies', async () => {
    const body = { providerCode: 'zkong' as const, name: 'Account', config: { account: 'user' }, password: 'secret' };
    const created = api.createConnection('company-1', body);
    const request = http.expectOne(`${company}/connections`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(body);
    request.flush({ id: 'connection-1', name: 'Account', test: { status: 'ready' } });
    await created;
    const rotated = api.saveCredentials('company-1', 'connection-1', { account: 'updated-user', password: 'new-secret' });
    const rotation = http.expectOne(`${connection}/credentials`);
    expect(rotation.request.method).toBe('PUT');
    expect(rotation.request.body).toEqual({ account: 'updated-user', password: 'new-secret' });
    rotation.flush({ secretVersion: 2, test: { status: 'ready' } });
    expect((await rotated).secretVersion).toBe(2);
  });

  it('uses company-scoped test, discovery, mapping, import and reconciliation endpoints', async () => {
    const tested = api.test('company-1', 'connection-1');
    const test = http.expectOne(`${connection}/test`);
    expect(test.request.method).toBe('POST');
    test.flush({ status: 'action_required', errorCode: 'ZKONG_AUTH_FAILED' });
    expect((await tested).errorCode).toBe('ZKONG_AUTH_FAILED');
    const discovery = api.discover('company-1', 'connection-1');
    const stores = http.expectOne(`${connection}/external-stores`);
    expect(stores.request.method).toBe('GET');
    stores.flush({ stores: [] });
    await discovery;
    const mapping = api.mapStore('company-1', 'connection-1', { externalStoreId: 'ext' });
    const mapped = http.expectOne(`${connection}/stores`);
    expect(mapped.request.body).toEqual({ externalStoreId: 'ext' });
    mapped.flush({ storeId: 'store-1', externalStoreId: 'ext' });
    await mapping;
    const imported = api.importStore('company-1', 'connection-1', { storeId: 'store-1', maxPages: 10 });
    const importing = http.expectOne(`${connection}/import`);
    expect(importing.request.body).toEqual({ storeId: 'store-1', maxPages: 10 });
    importing.flush({ products: { created: 1, updated: 2, skipped: 3 }, labels: { created: 4, existing: 5 }, bindings: 6 });
    expect((await imported).bindings).toBe(6);
    const reconciled = api.reconcile('company-1');
    const reconcile = http.expectOne(`${company}/reconcile`);
    expect(reconcile.request.method).toBe('POST');
    reconcile.flush({ checked: 4, confirmed: 1, released: 2, unresolved: 1 });
    expect((await reconciled).checked).toBe(4);
  });
  it('lists persisted connections and allows credential updates without a password', async () => {
    const listing = api.connections('company-1');
    const request = http.expectOne(`${company}/connections`);
    expect(request.request.method).toBe('GET');
    request.flush({ connections: [{ id: 'connection-1', account: 'saved-user' }] });
    expect((await listing).connections[0].account).toBe('saved-user');
    const saved = api.saveCredentials('company-1', 'connection-1', { account: 'updated-user', baseUrl: '' });
    const update = http.expectOne(`${connection}/credentials`);
    expect(update.request.method).toBe('PUT');
    expect(update.request.body).toEqual({ account: 'updated-user', baseUrl: '' });
    expect(update.request.body.password).toBeUndefined();
    update.flush({ secretVersion: 1, test: { status: 'ready' } });
    await saved;
  });

});
