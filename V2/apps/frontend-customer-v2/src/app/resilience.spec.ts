import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { authInterceptor } from './auth/auth.interceptor';
import { V2AuthService } from './auth/v2-auth.service';
import { LoginComponent } from './auth/login.component';
import { CustomerWorkspaceService } from './core/customer-workspace.service';

const user = { id: 'customer-1', email: 'c@x.invalid', displayName: 'C', role: 'customer' as const, companyId: 'company-1', companyName: 'Co' };
const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const token = (secondsLeft: number) => `${encode({ alg: 'HS256' })}.${encode({ sub: user.id, role: 'customer', companyId: user.companyId, exp: Math.floor(Date.now() / 1000) + secondsLeft })}.signature`;
const workspace = { company: { id: 'company-1', code: 'C', name: 'Co' }, connections: [], products: [], labels: [] };

// Resilience scenarios: session expiry/revocation, network failures, partial results and concurrent edits.
describe('Customer portal resilience', () => {
  let http: HttpTestingController;

  function signIn(secondsLeft = 3600): V2AuthService {
    sessionStorage.setItem('fast-price-v2.customer.session', JSON.stringify({ accessToken: token(secondsLeft), user }));
    const auth = TestBed.inject(V2AuthService);
    expect(auth.isAuthenticated()).toBe(true);
    return auth;
  }

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.setItem('fast-price-v2.language', 'en');
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));
    TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => { http.verify(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('ends a revoked session and tells the user why on the sign-in screen', async () => {
    const auth = signIn();
    const request = firstValueFrom(TestBed.inject(HttpClient).get('/api/v2/customer/workspace')).catch(() => null);
    const sent = http.expectOne('/api/v2/customer/workspace');
    expect(sent.request.headers.get('Authorization')).toMatch(/^Bearer /);
    sent.flush({ code: 'AUTH_SESSION_REVOKED', title: 'Session revoked' }, { status: 401, statusText: 'Unauthorized' });
    await request;
    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.endReason()).toBe('revoked');
    const login = TestBed.createComponent(LoginComponent);
    login.detectChanges();
    expect((login.nativeElement as HTMLElement).textContent).toContain('access changed');
  });

  it('treats any other 401 on an authenticated call as an expired session, but not a failed sign-in', async () => {
    const auth = signIn();
    const client = TestBed.inject(HttpClient);
    const call = firstValueFrom(client.get('/api/v2/customer/workspace')).catch(() => null);
    http.expectOne('/api/v2/customer/workspace').flush({ code: 'AUTH_INVALID_TOKEN' }, { status: 401, statusText: 'Unauthorized' });
    await call;
    expect(auth.endReason()).toBe('expired');

    const login = auth.login('c@x.invalid', 'wrong-password-123');
    http.expectOne('/api/v2/auth/login').flush({ code: 'AUTH_INVALID_CREDENTIALS' }, { status: 401, statusText: 'Unauthorized' });
    expect(await login).toEqual(expect.objectContaining({ success: false, failure: 'credentials' }));
    expect(auth.endReason()).toBeNull();
  });

  it('expires the session proactively when the token lifetime ends while idle', () => {
    vi.useFakeTimers();
    const auth = signIn(20);
    vi.advanceTimersByTime(31_000);
    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.endReason()).toBe('expired');
  });

  it('reports network loss and rate limiting at sign-in distinctly from bad credentials', async () => {
    const auth = TestBed.inject(V2AuthService);
    const offline = auth.login('c@x.invalid', 'long-password-123');
    http.expectOne('/api/v2/auth/login').error(new ProgressEvent('error'));
    expect((await offline).failure).toBe('network');
    const limited = auth.login('c@x.invalid', 'long-password-123');
    http.expectOne('/api/v2/auth/login').flush({ code: 'RATE_LIMITED' }, { status: 429, statusText: 'Too Many Requests' });
    expect((await limited).failure).toBe('rateLimited');
  });

  it('shows a localized network error and keeps the edit when the connection drops', async () => {
    signIn();
    const service = TestBed.inject(CustomerWorkspaceService);
    const saving = service.updatePrice('product-1', 12, undefined, 10);
    http.expectOne('/api/v2/customer/products/product-1/price').error(new ProgressEvent('error'));
    expect(await saving).toBe(false);
    expect(service.error()).toContain('No connection with the server');
    expect(service.busy()).toBe(false);
  });

  it('warns when another user changed the price between loading and saving', async () => {
    signIn();
    const service = TestBed.inject(CustomerWorkspaceService);
    const saving = service.updatePrice('product-1', 12, undefined, 10);
    http.expectOne('/api/v2/customer/products/product-1/price').flush({ productId: 'product-1', previousPrice: 11, price: 12 });
    await vi.waitFor(() => http.expectOne((request) => request.url === '/api/v2/customer/workspace').flush(workspace));
    expect(await saving).toBe(true);
    expect(service.priceConflict()).toEqual({ productId: 'product-1', previousPrice: 11 });

    const same = service.updatePrice('product-1', 13, undefined, 12);
    http.expectOne('/api/v2/customer/products/product-1/price').flush({ productId: 'product-1', previousPrice: 12, price: 13 });
    await vi.waitFor(() => http.expectOne((request) => request.url === '/api/v2/customer/workspace').flush(workspace));
    await same;
    expect(service.priceConflict()).toBeNull();
  });

  it('keeps per-label results of a partially successful batch', async () => {
    signIn();
    const service = TestBed.inject(CustomerWorkspaceService);
    const binding = service.bind('product-1', ['label-1', 'label-2']);
    http.expectOne('/api/v2/customer/bindings').flush({ results: [
      { labelId: 'label-1', displayCode: 'T1', connectionId: 'c', connectionName: 'C', providerCode: 'zkong', providerName: 'ZKONG', status: 'succeeded' },
      { labelId: 'label-2', displayCode: 'T2', connectionId: 'c', connectionName: 'C', providerCode: 'zkong', providerName: 'ZKONG', status: 'failed', code: 'PROVIDER_REJECTED' }
    ] });
    await vi.waitFor(() => http.expectOne((request) => request.url === '/api/v2/customer/workspace').flush(workspace));
    expect(await binding).toBe(true);
    expect(service.lastResults().map((result) => result.status)).toEqual(['succeeded', 'failed']);
  });
});
