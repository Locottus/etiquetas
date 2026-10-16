import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AppShellComponent } from './app-shell.component';
import { BackendStatusService } from '../core/backend-status.service';
import { DemoAdminService } from '../core/demo-admin.service';
import { V2AuthService } from '../auth/v2-auth.service';

describe('AppShellComponent', () => {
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
          provide: DemoAdminService,
          useValue: {
            summary: signal({ companyName: 'Demo Company', products: 7, labels: 7, connections: 2, enabledProviders: 2 }),
            providers: signal([
              { id: 'provider-1', code: 'zkong', displayName: 'ZKONG', adapterKey: 'zkong', adapterVersion: '1.0.0-simulator', enabled: true, adapterInstalled: true, simulated: true },
              { id: 'provider-2', code: 'zkong2', displayName: 'ZKONG2 Simulator', adapterKey: 'zkong2-simulator', adapterVersion: '1.0.0-simulator', enabled: true, adapterInstalled: true, simulated: true }
            ]),
            connections: signal([]),
            labels: signal([]),
            adapters: signal([]),
            stores: signal([]),
            loading: signal(false),
            saving: signal(false),
            error: signal(null),
            load: vi.fn(),
            setProviderEnabled: vi.fn(),
            routeLabel: vi.fn(),
            enrollAndRouteLabel: vi.fn().mockResolvedValue(true)
          }
        },
        {
          provide: V2AuthService,
          useValue: {
            isAuthenticated: signal(true),
            isAdministrator: signal(true),
            user: signal({ id: 'admin-1', email: 'admin@fast-price.local', displayName: 'Admin', role: 'platform_admin', companyId: null, companyName: null }),
            getToken: vi.fn().mockReturnValue('test-token'),
            logout: vi.fn()
          }
        }
      ]
    }).compileComponents();
  });

  it('shows the platform overview and live service state', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Overview');
    expect(text).toContain('online');
    expect(text).toContain('Demo Company');
    expect(text).toContain('7 products / 7 labels');
    expect(text).toContain('2 ENABLED');
  });

  it('opens the company view without inventing records', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    fixture.componentInstance.setView('companies');
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Section in development');
    expect(text).not.toContain('0 RECORDS');
  });

  it('filters providers and marks the current navigation destination', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    fixture.componentInstance.setView('providers');
    fixture.componentInstance.searchQuery.set('zkong2');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelectorAll('.provider-management-row')).toHaveLength(1);
    expect(element.querySelector('[aria-current="page"]')?.textContent).toContain('Provider catalog');
  });

  it('does not reload the entire catalog when changing sections', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    const demo = TestBed.inject(DemoAdminService);
    fixture.componentInstance.setView('providers');
    fixture.componentInstance.setView('connections');
    expect(demo.load).toHaveBeenCalledTimes(1);
  });

  it('shows request errors in connections and offers a retry action', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    const demo = TestBed.inject(DemoAdminService);
    fixture.componentInstance.setView('connections');
    demo.error.set('Connection request failed');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('Connection request failed');
    expect(element.querySelector('[role="alert"] button')?.textContent).toContain('Try again');
  });

  it('requires explicit identity and confirmation instead of rerouting on select change', async () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    const demo = TestBed.inject(DemoAdminService);
    const component = fixture.componentInstance;
    const label = {
      id: 'label-1', displayCode: 'TAG-1', status: 'available', connectionId: 'connection-1',
      connectionName: 'Account 1', providerCode: 'zkong', providerName: 'ZKONG', providerEnabled: true,
      externalStoreId: 'store-ext', suggestedProductId: null, suggestedProductTitle: null, hasActiveBinding: false
    };
    component.chooseRoute(label.id, 'connection-2');
    expect(demo.routeLabel).not.toHaveBeenCalled();
    await component.confirmRoute(label);
    expect(demo.enrollAndRouteLabel).not.toHaveBeenCalled();
    component.setRouteIdentity(label.id, ' remote-identity ');
    await component.confirmRoute(label);
    expect(demo.enrollAndRouteLabel).toHaveBeenCalledWith('label-1', 'connection-2', 'remote-identity');
  });
});