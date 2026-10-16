import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ProviderSetupComponent } from './provider-setup.component';
import { DemoAdminService } from '../core/demo-admin.service';

describe('ProviderSetupComponent', () => {
  const demo = {
    adapters: signal([{ adapterKey: 'new-simulator', version: '1', simulated: true, capabilities: { bindings: true } }]),
    providers: signal([{ id: 'provider-1', adapterKey: 'existing', enabled: true, adapterInstalled: true, simulated: true, displayName: 'Provider' }]),
    connections: signal([{ id: 'connection-1', status: 'active', providerEnabled: true, name: 'Account', providerName: 'Provider' }]),
    stores: signal([{ id: 'store-1', code: 'S1', name: 'Store' }]),
    loading: signal(false), saving: signal(false),
    createProvider: vi.fn(), createConnection: vi.fn(), createLabel: vi.fn()
  };

  beforeEach(() => {
    vi.clearAllMocks();
    demo.createProvider.mockResolvedValue(true);
    demo.createConnection.mockResolvedValue(true);
    demo.createLabel.mockResolvedValue(true);
    TestBed.configureTestingModule({
      imports: [ProviderSetupComponent],
      providers: [{ provide: DemoAdminService, useValue: demo }]
    });
  });

  it('registers only the selected installed adapter and leaves capabilities server-controlled', async () => {
    const fixture = TestBed.createComponent(ProviderSetupComponent);
    fixture.componentRef.setInput('mode', 'providers');
    fixture.componentInstance.providerForm.setValue({ code: 'provider-b', displayName: 'Provider B', adapterKey: 'new-simulator' });
    await fixture.componentInstance.create();
    expect(demo.createProvider).toHaveBeenCalledWith({ code: 'provider-b', displayName: 'Provider B', adapterKey: 'new-simulator' });
    expect(fixture.componentInstance.providerForm.controls.code.value).toBe('');
  });

  it('creates independent connection and store mapping without accepting secrets', async () => {
    const fixture = TestBed.createComponent(ProviderSetupComponent);
    fixture.componentRef.setInput('mode', 'connections');
    fixture.componentInstance.connectionForm.setValue({ providerId: 'provider-1', name: ' Account B ', storeId: 'store-1', externalStoreId: ' ext-store ' });
    await fixture.componentInstance.create();
    expect(demo.createConnection).toHaveBeenCalledWith({ providerId: 'provider-1', name: 'Account B', storeId: 'store-1', externalStoreId: 'ext-store' });
  });

  it('preserves form values when registration fails', async () => {
    demo.createLabel.mockResolvedValue(false);
    const fixture = TestBed.createComponent(ProviderSetupComponent);
    fixture.componentRef.setInput('mode', 'routing');
    fixture.componentInstance.labelForm.setValue({ connectionId: 'connection-1', storeId: 'store-1', displayCode: 'LABEL-1' });
    await fixture.componentInstance.create();
    expect(fixture.componentInstance.labelForm.controls.displayCode.value).toBe('LABEL-1');
    expect(fixture.componentInstance.message()).toBeNull();
  });

  it('does not submit an invalid provider form', async () => {
    const fixture = TestBed.createComponent(ProviderSetupComponent);
    fixture.componentRef.setInput('mode', 'providers');
    await fixture.componentInstance.create();
    expect(demo.createProvider).not.toHaveBeenCalled();
    expect(fixture.componentInstance.providerForm.touched).toBe(true);
  });
});
