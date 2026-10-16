import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { DemoAdminService } from './demo-admin.service';

describe('DemoAdminService', () => {
  let service: DemoAdminService;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(DemoAdminService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('loads server-installed adapters and company stores with the catalog', async () => {
    const pending = service.load();
    http.expectOne('/api/v2/admin/summary').flush({ companyName: 'Demo', products: 0, labels: 0, connections: 0, enabledProviders: 0 });
    http.expectOne('/api/v2/admin/providers').flush({ providers: [] });
    http.expectOne('/api/v2/admin/connections').flush({ connections: [] });
    http.expectOne('/api/v2/admin/labels').flush({ labels: [] });
    http.expectOne('/api/v2/admin/adapters').flush({ adapters: [{ adapterKey: 'sim', version: '1', simulated: true, capabilities: {} }] });
    http.expectOne('/api/v2/admin/stores').flush({ stores: [{ id: 's1', code: 'S1', name: 'Store' }] });
    await pending;
    expect(service.adapters()[0].adapterKey).toBe('sim');
    expect(service.stores()[0].id).toBe('s1');
  });

  it('keeps onboarding errors visible and does not pretend creation succeeded', async () => {
    const pending = service.createConnection({ providerId: 'p1', name: 'Account', storeId: 's1', externalStoreId: 'ext1' });
    http.expectOne('/api/v2/admin/connections').flush({ title: 'Duplicate connection name' }, { status: 409, statusText: 'Conflict' });
    expect(await pending).toBe(false);
    expect(service.error()).toBe('Duplicate connection name');
    expect(service.saving()).toBe(false);
  });

  it('does not reload a signed-out workspace after a mutation completes', async () => {
    const pending = service.createLabel({ connectionId: 'c1', storeId: 's1', displayCode: 'TAG' });
    const request = http.expectOne('/api/v2/admin/labels');
    service.clear();
    request.flush({ id: 'l1' });
    expect(await pending).toBe(false);
    http.expectNone('/api/v2/admin/summary');
    expect(service.labels()).toEqual([]);
  });

  it('establishes explicit target identity before requesting reassignment', async () => {
    vi.spyOn(service, 'load').mockResolvedValue(undefined);
    const pending = service.enrollAndRouteLabel('label-1', 'connection-2', 'remote-label-1');
    http.expectNone('/api/v2/admin/labels/label-1/connection');
    const enrollment = http.expectOne('/api/v2/admin/labels/label-1/enroll-target');
    expect(enrollment.request.body).toEqual({ connectionId: 'connection-2', externalId: 'remote-label-1' });
    enrollment.flush({ labelId: 'label-1', connectionId: 'connection-2' });
    await Promise.resolve();
    const reroute = http.expectOne('/api/v2/admin/labels/label-1/connection');
    expect(reroute.request.body).toEqual({ connectionId: 'connection-2' });
    reroute.flush({ labelId: 'label-1', connectionId: 'connection-2' });
    expect(await pending).toBe(true);
  });

  it('never requests reassignment when target identity enrollment fails', async () => {
    const pending = service.enrollAndRouteLabel('label-1', 'connection-2', 'remote-label-1');
    http.expectOne('/api/v2/admin/labels/label-1/enroll-target').flush(
      { title: 'Target identity conflict' }, { status: 409, statusText: 'Conflict' }
    );
    expect(await pending).toBe(false);
    http.expectNone('/api/v2/admin/labels/label-1/connection');
    expect(service.error()).toBe('Target identity conflict');
  });
});
