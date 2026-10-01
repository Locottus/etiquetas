import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AppShellComponent } from './app-shell.component';
import { BackendStatusService } from '../core/backend-status.service';
import { CustomerWorkspaceService } from '../core/customer-workspace.service';
import { V2AuthService } from '../auth/v2-auth.service';

describe('Customer AppShellComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppShellComponent],
      providers: [
        {
          provide: BackendStatusService,
          useValue: {
            apiStatus: signal('online'),
            databaseStatus: signal('online'),
            checkedAt: signal('10:30:00'),
            refresh: vi.fn()
          }
        },
        {
          provide: V2AuthService,
          useValue: {
            isAuthenticated: signal(true),
            isPlatformAdministrator: vi.fn().mockReturnValue(false),
            user: signal({ id: 'customer-1', email: 'customer@fast-price.local', displayName: 'Demo customer', role: 'customer', companyId: 'company-1', companyName: 'Demo Company' }),
            getToken: vi.fn().mockReturnValue('test-token'),
            logout: vi.fn()
          }
        },
        {
          provide: CustomerWorkspaceService,
          useValue: {
            company: signal({ id: 'company-1', code: 'DEMO', name: 'Demo Company' }),
            connections: signal([
              { id: 'connection-1', name: 'ZKONG demo', status: 'active', providerCode: 'zkong', providerName: 'ZKONG', providerEnabled: true, capabilities: { bindings: true } },
              { id: 'connection-2', name: 'ZKONG2 demo', status: 'active', providerCode: 'zkong2', providerName: 'ZKONG2 Simulator', providerEnabled: true, capabilities: { bindings: true } }
            ]),
            products: signal([
              { id: 'product-1', sku: 'SKU-1', gtin: 'GTIN-1', title: 'Demo product', price: 12.5, currency: 'USD' }
            ]),
            labels: signal([
              { id: 'label-1', displayCode: 'TAG-1', status: 'available', connectionId: 'connection-1', connectionName: 'ZKONG demo', providerCode: 'zkong', providerName: 'ZKONG', providerEnabled: true, storeName: 'Demo store', suggestedProductId: 'product-1', suggestedProductTitle: 'Demo product', bindingId: null, bindingStatus: null, boundProductId: null, boundProductTitle: null },
              { id: 'label-2', displayCode: 'TAG-2', status: 'available', connectionId: 'connection-2', connectionName: 'ZKONG2 demo', providerCode: 'zkong2', providerName: 'ZKONG2 Simulator', providerEnabled: true, storeName: 'Demo store', suggestedProductId: 'product-1', suggestedProductTitle: 'Demo product', bindingId: null, bindingStatus: null, boundProductId: null, boundProductTitle: null }
            ]),
            lastResults: signal([]),
            loading: signal(false),
            busy: signal(false),
            error: signal(null),
            load: vi.fn().mockResolvedValue(undefined),
            bind: vi.fn().mockResolvedValue(true),
            unbind: vi.fn().mockResolvedValue(true)
          }
        }
      ]
    }).compileComponents();
  });

  it('shows the assigned demo company and backend checks', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Demo Company');
    expect(text).toContain('online');
    expect(text).toContain('Workspace data');
    expect(text).toContain('2');
  });

  it('shows the provider context for every label', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    fixture.componentInstance.setView('labels');
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('TAG-1');
    expect(text).toContain('ZKONG demo');
    expect(text).toContain('ZKONG2 Simulator');
  });

  it('submits a mixed-provider batch without choosing a connection in the UI', async () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    const component = fixture.componentInstance;
    const workspace = TestBed.inject(CustomerWorkspaceService);
    component.selectedProductId.set('product-1');
    component.toggleLabel('label-1', true);
    component.toggleLabel('label-2', true);

    await component.submitBinding();

    expect(workspace.bind).toHaveBeenCalledWith('product-1', ['label-1', 'label-2']);
    expect(component.selectedLabelIds()).toEqual([]);
  });

  it('shows an explicit bind action and identifies each unbind target', () => {
    const workspace = TestBed.inject(CustomerWorkspaceService);
    workspace.labels.update((labels) => labels.map((label, index) => index === 0
      ? { ...label, bindingId: 'binding-1', bindingStatus: 'active' }
      : label));
    const fixture = TestBed.createComponent(AppShellComponent);
    const component = fixture.componentInstance;
    component.setView('bindings');
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.bind-button')?.textContent).toContain(component.locale.t('bindSelected'));
    expect(element.querySelector('.active-bindings .unbind-button')?.getAttribute('aria-label'))
      .toBe(`${component.locale.t('unbind')} TAG-1`);
  });
});