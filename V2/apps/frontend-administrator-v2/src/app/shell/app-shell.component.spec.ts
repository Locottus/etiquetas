import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AppShellComponent } from './app-shell.component';
import { BackendStatusService } from '../core/backend-status.service';
import { DemoAdminService } from '../core/demo-admin.service';
import { ProviderResourcesService } from '../core/provider-resources.service';
import { ProviderConnectionsService } from '../core/provider-connections.service';
import { V2AuthService } from '../auth/v2-auth.service';
import { OperationsService } from '../core/operations.service';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { By } from '@angular/platform-browser';
import { AiChatComponent } from '../ai/ai-chat.component';

describe('AppShellComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppShellComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: ProviderResourcesService, useValue: {} },
        { provide: ProviderConnectionsService, useValue: { companies: vi.fn().mockResolvedValue({ companies: [] }) } },
        { provide: OperationsService, useValue: {
          recent: vi.fn().mockResolvedValue({ operations: [], total: 0, limit: 50, offset: 0, sort: 'startedAt', direction: 'desc' }),
          filters: vi.fn().mockResolvedValue({ companies: [], providers: [] }),
          queueHealth: vi.fn().mockResolvedValue({ enabled: false, reconciliationEnabled: false, counts: {}, checkedAt: '2026-10-22T12:00:00Z' }),
          detail: vi.fn(),
          reconcile: vi.fn()
        } },
        {
          provide: BackendStatusService,
          useValue: {
            apiStatus: signal('online'),
            databaseStatus: signal('online'),
            aiAssistantAvailable: signal(false),
            aiAssistantSupportAvailable: signal(false),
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
            simulatorMode: signal(true),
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
            endReason: signal(null),
            logout: vi.fn()
          }
        }
      ]
    }).compileComponents();
  });

  afterEach(() => window.history.replaceState(null, '', window.location.pathname));

  it('shows AI administration only when the experimental capability is available', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    const status = TestBed.inject(BackendStatusService);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('AI assistant');
    status.aiAssistantAvailable.set(true);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('AI assistant');
    status.aiAssistantAvailable.set(false);
    fixture.componentInstance.setView('aiTitle');
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('app-ai-admin')).toBeNull();
  });

  it('keeps the assistant open and updates its context when navigating', async () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    TestBed.inject(BackendStatusService).aiAssistantAvailable.set(true);
    fixture.componentInstance.assistantOpen.set(true);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('/api/v2/admin/assistant/quota').flush({ enabled: true, monthlyLimitMicros: '1000000', spentMicros: '0', reservedMicros: '0' });
    http.expectOne('/api/v2/admin/assistant/conversations').flush({ conversations: [] });
    await fixture.whenStable();
    const chat = fixture.debugElement.query(By.directive(AiChatComponent)).componentInstance as AiChatComponent;
    expect(chat.context).toEqual({ portal: 'admin', view: 'overview' });
    chat.navigate.emit('routing');
    fixture.detectChanges();
    expect(fixture.componentInstance.activeView()).toBe('routing');
    expect(fixture.debugElement.query(By.directive(AiChatComponent)).componentInstance).toBe(chat);
    expect(chat.context).toEqual({ portal: 'admin', view: 'routing' });
    http.verify();
    fixture.destroy();
  });

  it('opens the provider connection hash route inside the authenticated layout', async () => {
    window.history.replaceState(null, '', '#/admin/provider-connections');
    const fixture = TestBed.createComponent(AppShellComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.activeView()).toBe('providerConnections');
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('main app-provider-connections')).not.toBeNull();
    expect(element.querySelector('[aria-current="page"]')?.textContent).toContain('Provider connections');
    fixture.componentInstance.setView('connections');
    expect(window.location.hash).toBe('');
  });

  it('routes to provider connections when the URL hash changes', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    window.history.replaceState(null, '', '#/admin/provider-connections');
    fixture.componentInstance.onRouteChange();
    expect(fixture.componentInstance.activeView()).toBe('providerConnections');
    window.history.replaceState(null, '', window.location.pathname);
    fixture.componentInstance.onRouteChange();
    expect(fixture.componentInstance.activeView()).toBe('overview');
  });

  it('opens the operations history from its direct hash route', async () => {
    window.history.replaceState(null, '', '#/admin/operations');
    const fixture = TestBed.createComponent(AppShellComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(fixture.componentInstance.activeView()).toBe('operations');
    expect(element.querySelector('main app-operations')).not.toBeNull();
    expect(element.textContent).toContain('Operation history');
    expect(element.textContent).toContain('Return to overview');
    fixture.componentInstance.setView('overview');
    expect(window.location.hash).toBe('');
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
  it.each([
    ['accessPoints', '#/admin/access-points', 'app-access-points', 'Access points'],
    ['providerTemplates', '#/admin/templates', 'app-provider-templates', 'Plantillas'],
    ['providerMedia', '#/admin/media', 'app-provider-media', 'Media'],
    ['providerImport', '#/admin/import', 'app-provider-import', 'Excel import']
  ] as const)('opens %s from its admin hash route and marks the navigation entry', async (view, hash, selector, label) => {
    window.history.replaceState(null, '', hash);
    const fixture = TestBed.createComponent(AppShellComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.activeView()).toBe(view);
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('main ' + selector)).not.toBeNull();
    expect(element.querySelector('[aria-current="page"]')?.textContent).toContain(label);
    fixture.componentInstance.setView('overview');
    fixture.componentInstance.setView(view);
    expect(window.location.hash).toBe(hash);
  });

  it('keeps resource pages behind the existing authenticated shell', () => {
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));
    const auth = TestBed.inject(V2AuthService);
    (auth.isAuthenticated as ReturnType<typeof signal<boolean>>).set(false);
    const fixture = TestBed.createComponent(AppShellComponent);
    fixture.componentInstance.setView('providerMedia');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-provider-media')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-admin-login')).not.toBeNull();
    fixture.destroy();
    vi.unstubAllGlobals();
  });

});