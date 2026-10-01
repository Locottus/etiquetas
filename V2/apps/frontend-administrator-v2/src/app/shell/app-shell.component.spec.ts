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
            loading: signal(false),
            saving: signal(false),
            error: signal(null),
            load: vi.fn(),
            setProviderEnabled: vi.fn(),
            routeLabel: vi.fn()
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

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('No records yet');
  });
});