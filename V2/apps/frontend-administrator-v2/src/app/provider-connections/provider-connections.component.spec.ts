import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ProviderConnectionsService } from '../core/provider-connections.service';
import { LocalizationService } from '../core/localization.service';
import { ProviderConnectionsComponent } from './provider-connections.component';

describe('ProviderConnectionsComponent', () => {
  const api = {
    companies: vi.fn(), createCompany: vi.fn(), createConnection: vi.fn(), saveCredentials: vi.fn(), connections: vi.fn(),
    test: vi.fn(), discover: vi.fn(), mapStore: vi.fn(), importStore: vi.fn(), reconcile: vi.fn(),
    connectionProviders: vi.fn(), stores: vi.fn(), createStore: vi.fn(), productSyncStatus: vi.fn(), synchronize: vi.fn(), adapters: vi.fn(), registerProvider: vi.fn(), setConnectionEnabled: vi.fn()
  };
  const ready = { status: 'ready' as const };
  const connection = { id: 'conn-1', name: 'Account', providerCode: 'zkong', status: 'active', account: 'user', baseUrl: 'https://api.zkong.com', secretVersion: 1, lastTestAt: null, lastTestStatus: 'ready' as const, lastErrorCode: null };

  beforeEach(() => {
    vi.resetAllMocks();
    api.companies.mockResolvedValue({ companies: [{ id: 'company-1', code: 'ACME', name: 'Acme' }] });
    api.createConnection.mockResolvedValue({ id: connection.id, name: connection.name, test: ready });
    api.connections.mockResolvedValue({ connections: [connection] });
    api.connectionProviders.mockResolvedValue({ providers: [{ code: 'zkong', displayName: 'ZKONG', adapterKey: 'zkong', configSchema: {}, secretSchema: {} }] });
    api.adapters.mockResolvedValue({ adapters: [] });
    api.stores.mockResolvedValue({ stores: [] });
    api.productSyncStatus.mockResolvedValue({ total: 0, pending: 0, synced: 0, failed: 0, targets: [] });
    TestBed.configureTestingModule({
      imports: [ProviderConnectionsComponent], providers: [{ provide: ProviderConnectionsService, useValue: api }]
    });
    TestBed.inject(LocalizationService).setLanguage('en');
  });

  async function setup() {
    const fixture = TestBed.createComponent(ProviderConnectionsComponent);
    await fixture.whenStable();
    const page = fixture.componentInstance;
    await page.selectCompany('company-1');
    return { fixture, page };
  }

  it('creates a company, selects it, and clears dependent state when company changes', async () => {
    const { page } = await setup();
    api.createCompany.mockResolvedValue({ id: 'company-2', code: 'NEW', name: 'New' });
    page.companyForm.setValue({ code: 'NEW', name: ' New ' });
    await page.createCompany();
    expect(api.createCompany).toHaveBeenCalledWith({ code: 'NEW', name: 'New' });
    expect(page.companyId()).toBe('company-2');
    expect(page.companies()).toHaveLength(2);
    page.connection.set(connection);
    page.stores.set([{ externalId: 'ext', name: 'Store', enabled: true, storeId: 'store-1' }]);
    page.credentialsForm.controls.password.setValue('sensitive-test-password');
    await page.selectCompany('company-1');
    expect(page.connection()).toBeNull();
    expect(page.stores()).toEqual([]);
    expect(page.credentialsForm.controls.password.value).toBe('');
  });

  it('creates ZKONG connections without an empty base URL and clears the password immediately', async () => {
    const { fixture, page } = await setup();
    page.connectionForm.setValue({ name: ' Account ', account: ' user ', baseUrl: '', password: 'sensitive-test-password' });
    const saving = page.createConnection();
    expect(page.connectionForm.controls.password.value).toBe('');
    await saving;
    expect(api.connections).toHaveBeenCalledWith('company-1');
    expect(api.createConnection).toHaveBeenCalledWith('company-1', { providerCode: 'zkong', name: 'Account', config: { account: 'user' }, password: 'sensitive-test-password' });
    expect(page.testResult()).toEqual(ready);
    fixture.detectChanges();
    const passwords = fixture.nativeElement.querySelectorAll('input[type="password"]');
    expect(passwords.length).toBe(2);
    expect([...passwords].every((input: HTMLInputElement) => input.value === '')).toBe(true);
    expect(fixture.nativeElement.textContent).not.toContain('sensitive-test-password');
  });

  it('shows problem codes, never provider error details, and clears passwords after failure', async () => {
    const { page } = await setup();
    api.createConnection.mockRejectedValue(new HttpErrorResponse({ status: 502, error: { code: 'ZKONG_AUTH_FAILED', detail: 'sensitive-test-password' } }));
    page.connectionForm.setValue({ name: 'Account', account: 'user', baseUrl: 'https://api.zkong.com', password: 'sensitive-test-password' });
    await page.createConnection();
    expect(page.error()).toContain('ZKONG_AUTH_FAILED');
    expect(page.error()).not.toContain('sensitive-test-password');
    expect(page.connectionForm.controls.password.value).toBe('');
    expect(page.busy()).toBe(false);
    expect(page.connection()).toBeNull();
  });

  it('discovers, maps and imports the selected enabled store and renders all counts', async () => {
    const { fixture, page } = await setup();
    page.connection.set(connection);
    api.discover.mockResolvedValue({ stores: [{ externalId: 'ext', name: 'Store', enabled: true, storeId: null }] });
    await page.discover();
    page.selectStore('ext');
    await page.importStore();
    expect(api.importStore).not.toHaveBeenCalled();
    api.mapStore.mockResolvedValue({ storeId: 'store-1', externalStoreId: 'ext' });
    await page.mapStore();
    expect(api.mapStore).toHaveBeenCalledWith('company-1', 'conn-1', { externalStoreId: 'ext' });
    const summary = { products: { created: 11, updated: 12, skipped: 13 }, labels: { created: 14, existing: 15 }, bindings: 16 };
    api.importStore.mockResolvedValue(summary);
    page.importForm.controls.maxPages.setValue(10);
    await page.importStore();
    expect(api.importStore).toHaveBeenCalledWith('company-1', 'conn-1', { storeId: 'store-1', maxPages: 10 });
    expect(page.importResult()).toEqual(summary);
    fixture.detectChanges();
    for (const count of [11, 12, 13, 14, 15, 16]) expect(fixture.nativeElement.textContent).toContain(String(count));
    page.stores.set([{ externalId: 'disabled', name: 'Disabled', enabled: false, storeId: 'store-2' }]);
    page.selectStore('disabled');
    await page.importStore();
    expect(api.importStore).toHaveBeenCalledTimes(1);
  });

  it('saves credentials, retests and reconciles for the selected company', async () => {
    const { page } = await setup();
    page.connection.set(connection);
    api.saveCredentials.mockResolvedValue({ secretVersion: 2, test: { status: 'action_required', errorCode: 'ZKONG_AUTH_FAILED' } });
    page.credentialsForm.patchValue({ account: 'user', baseUrl: 'https://api.zkong.com', password: 'new-secret' });
    await page.saveCredentials();
    expect(api.saveCredentials).toHaveBeenCalledWith('company-1', 'conn-1', { account: 'user', baseUrl: 'https://api.zkong.com', password: 'new-secret' });
    expect(page.credentialsForm.controls.password.value).toBe('');
    expect(page.secretVersion()).toBe(2);
    expect(page.testResult()?.status).toBe('action_required');
    api.test.mockResolvedValue(ready);
    await page.test();
    expect(page.testResult()).toEqual(ready);
    api.reconcile.mockResolvedValue({ checked: 4, confirmed: 1, released: 2, unresolved: 1 });
    await page.reconcile();
    expect(api.reconcile).toHaveBeenCalledWith('company-1');
    expect(page.reconcileResult()?.unresolved).toBe(1);
  });

  it('rejects invalid inputs and blocks duplicate submissions and company changes during requests', async () => {
    const { page } = await setup();
    await page.createConnection();
    expect(api.createConnection).not.toHaveBeenCalled();
    page.busy.set(true);
    page.selectCompany('company-2');
    expect(page.companyId()).toBe('company-1');
    await page.reconcile();
    expect(api.reconcile).not.toHaveBeenCalled();
    page.busy.set(false);
    page.connection.set(connection);
    page.stores.set([{ externalId: 'ext', name: 'Store', enabled: true, storeId: 'store-1' }]);
    page.selectStore('ext');
    page.importForm.controls.maxPages.setValue(1.5);
    await page.importStore();
    expect(api.importStore).not.toHaveBeenCalled();
  });

  it('clears passwords on destruction and after a failed rotation', async () => {
    const { fixture, page } = await setup();
    page.connection.set(connection);
    api.saveCredentials.mockRejectedValue(new HttpErrorResponse({ status: 500, error: { code: 'SECRET_FAILED' } }));
    page.credentialsForm.patchValue({ account: 'user', baseUrl: '', password: 'sensitive-test-password' });
    await page.saveCredentials();
    expect(page.credentialsForm.controls.password.value).toBe('');
    expect(page.error()).toContain('SECRET_FAILED');
    page.connectionForm.controls.password.setValue('sensitive-test-password');
    fixture.destroy();
    expect(page.connectionForm.controls.password.value).toBe('');
  });
  it('loads persisted connections on company selection and selects credentials without a password', async () => {
    const { fixture, page } = await setup();
    expect(page.connections()).toEqual([connection]);
    page.selectConnection('conn-1');
    expect(page.credentialsForm.getRawValue()).toEqual({ account: 'user', baseUrl: 'https://api.zkong.com', password: '' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Saved connections');
    expect(fixture.nativeElement.textContent).toContain('ZKONG credentials');
    expect(fixture.nativeElement.querySelector('input[placeholder="Leave empty to keep the saved password"]').value).toBe('');
    expect(fixture.nativeElement.textContent).not.toContain('Rotate secret');
    api.saveCredentials.mockResolvedValue({ secretVersion: 1, test: ready });
    await page.saveCredentials();
    expect(api.saveCredentials).toHaveBeenCalledWith('company-1', 'conn-1', { account: 'user', baseUrl: 'https://api.zkong.com' });
    expect(api.connections).toHaveBeenCalledTimes(2);
    expect(page.connection()?.id).toBe('conn-1');
    expect(page.credentialsForm.controls.password.value).toBe('');
  });

  it('reloads connections after creation and keeps the new connection selected', async () => {
    const { page } = await setup();
    page.connectionForm.setValue({ name: 'Account', account: 'user', baseUrl: '', password: 'password' });
    await page.createConnection();
    expect(api.connections).toHaveBeenCalledTimes(2);
    expect(page.connection()?.id).toBe('conn-1');
    expect(page.credentialsForm.controls.account.value).toBe('user');
    expect(page.connectionForm.controls.password.value).toBe('');
  });

  it('clears the old company list on load failure and allows retry', async () => {
    const { page } = await setup();
    page.selectConnection('conn-1');
    api.connections.mockRejectedValueOnce(new HttpErrorResponse({ status: 503, error: { code: 'UNAVAILABLE' } }));
    await page.selectCompany('company-2');
    expect(page.connections()).toEqual([]);
    expect(page.connection()).toBeNull();
    expect(page.error()).toContain('UNAVAILABLE');
    await page.loadConnections();
    expect(page.connections()).toEqual([connection]);
  });

  it('resets credentials and store state when selecting another connection', async () => {
    const { page } = await setup();
    page.selectConnection('conn-1');
    page.credentialsForm.controls.password.setValue('unsaved-password');
    page.stores.set([{ externalId: 'ext', name: 'Store', enabled: true, storeId: 'store-1' }]);
    page.discovered.set(true);
    page.connections.update((items) => [...items, { ...connection, id: 'conn-2', account: 'other-user', lastTestStatus: null }]);
    page.selectConnection('conn-2');
    expect(page.credentialsForm.controls.account.value).toBe('other-user');
    expect(page.credentialsForm.controls.password.value).toBe('');
    expect(page.stores()).toEqual([]);
    expect(page.discovered()).toBe(false);
    expect(page.testResult()).toBeNull();
  });

  it('localizes the maintenance form in Spanish and keeps the password optional', async () => {
    const { fixture, page } = await setup();
    TestBed.inject(LocalizationService).setLanguage('es');
    page.selectConnection('conn-1');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Credenciales ZKONG');
    expect(element.textContent).toContain('Guardar');
    expect(page.credentialsForm.controls.password.valid).toBe(true);
    expect(TestBed.inject(LocalizationService).t('pcKeepPassword')).toBe('Dejar vacío para conservar la guardada');
    TestBed.inject(LocalizationService).setLanguage('en');
  });

  it('creates a different installed provider using schema fields and clears its secret', async () => {
    const { fixture, page } = await setup();
    page.providers.update((providers) => [...providers, { code: 'vendor-b', displayName: 'Vendor B', adapterKey: 'vendor-b',
      configSchema: { required: ['tenant'], properties: { tenant: { type: 'string' }, retries: { type: 'integer', minimum: 1 } } },
      secretSchema: { required: ['apiKey'], properties: { apiKey: { type: 'string' } } },
    }]);
    page.selectProvider('vendor-b');
    page.connectionForm.controls.name.setValue('Second provider');
    page.configFields.controls['tenant'].setValue('damas');
    page.configFields.controls['retries'].setValue('2');
    page.secretFields.controls['apiKey'].setValue('test-only-secret');
    fixture.detectChanges();
    await page.createConnection();
    expect(api.createConnection).toHaveBeenCalledWith('company-1', { providerCode: 'vendor-b', name: 'Second provider', config: { tenant: 'damas', retries: 2 }, secret: { apiKey: 'test-only-secret' } });
    expect(page.secretFields.controls['apiKey'].value).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('test-only-secret');
  });

  it('maps a provider store into an existing company branch and queues synchronization', async () => {
    const { page } = await setup();
    page.connection.set(connection);
    page.stores.set([{ externalId: 'external-b', name: 'Vendor B Centro', enabled: true, storeId: null }]);
    page.selectStore('external-b');
    page.canonicalStoreId.set('damas-centro');
    api.mapStore.mockResolvedValue({ storeId: 'damas-centro', externalStoreId: 'external-b' });
    await page.mapStore();
    expect(api.mapStore).toHaveBeenCalledWith('company-1', 'conn-1', { externalStoreId: 'external-b', storeId: 'damas-centro' });
    api.synchronize.mockResolvedValue({ queued: 2 });
    await page.synchronize();
    expect(api.synchronize).toHaveBeenCalledWith('company-1', false);
  });

});
