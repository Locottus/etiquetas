import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { authInterceptor } from './auth/auth.interceptor';
import { V2AuthService } from './auth/v2-auth.service';
import { LoginComponent } from './auth/login.component';
import { CompaniesComponent } from './companies/companies.component';

const user = { id: 'admin-1', email: 'a@x.invalid', displayName: 'A', role: 'platform_admin' as const, companyId: null, companyName: null };
const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const token = (secondsLeft: number) => `${encode({ alg: 'HS256' })}.${encode({ sub: user.id, role: 'platform_admin', companyId: null, exp: Math.floor(Date.now() / 1000) + secondsLeft })}.signature`;

// Resilience scenarios for administrators: revocation, idle expiry, network loss and concurrent edits.
describe('Administrator portal resilience', () => {
  let http: HttpTestingController;

  function signIn(secondsLeft = 3600): V2AuthService {
    sessionStorage.setItem('fast-price-v2.admin.session', JSON.stringify({ accessToken: token(secondsLeft), user }));
    const auth = TestBed.inject(V2AuthService);
    expect(auth.isAuthenticated()).toBe(true);
    return auth;
  }

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    localStorage.setItem('fast-price-v2.language', 'en');
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));
    TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => { http.verify(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('signs out a revoked administrator and explains it on the login screen', async () => {
    const auth = signIn();
    const call = firstValueFrom(TestBed.inject(HttpClient).get('/api/v2/admin/companies')).catch(() => null);
    http.expectOne('/api/v2/admin/companies').flush({ code: 'AUTH_SESSION_REVOKED' }, { status: 401, statusText: 'Unauthorized' });
    await call;
    expect(auth.endReason()).toBe('revoked');
    const login = TestBed.createComponent(LoginComponent);
    login.detectChanges();
    expect((login.nativeElement as HTMLElement).textContent).toContain('access changed');
  });

  it('expires an idle session at token end and clears the notice on manual sign-out', () => {
    vi.useFakeTimers();
    const auth = signIn(10);
    vi.advanceTimersByTime(31_000);
    expect(auth.endReason()).toBe('expired');
    auth.logout();
    expect(auth.endReason()).toBeNull();
  });

  it('reports a dropped connection on a lifecycle change without losing the list', async () => {
    signIn();
    const fixture = TestBed.createComponent(CompaniesComponent);
    http.expectOne('/api/v2/admin/companies?status=all').flush({ companies: [{ id: 'c1', code: 'C1', name: 'Uno', status: 'active' }] });
    await fixture.whenStable();
    const change = fixture.componentInstance.changeCompany(fixture.componentInstance.companies()[0], { active: false, reason: 'cierre' });
    http.expectOne('/api/v2/admin/companies/c1/status').error(new ProgressEvent('error'));
    await change;
    expect(fixture.componentInstance.error()).toContain('No connection with the server');
    expect(fixture.componentInstance.companies()).toHaveLength(1);
  });

  it('surfaces a concurrent state conflict with a specific message instead of a generic failure', async () => {
    signIn();
    const fixture = TestBed.createComponent(CompaniesComponent);
    http.expectOne('/api/v2/admin/companies?status=all').flush({ companies: [] });
    await fixture.whenStable();
    const change = fixture.componentInstance.changeCompany({ id: 'c1', code: 'C1', name: 'Uno', status: 'active' }, { active: false, reason: 'cierre' });
    http.expectOne('/api/v2/admin/companies/c1/status').flush({ code: 'COMPANY_INACTIVE', title: 'x' }, { status: 409, statusText: 'Conflict' });
    await change;
    expect(fixture.componentInstance.error()).toBe('Reactivate the company first.');
  });
});
