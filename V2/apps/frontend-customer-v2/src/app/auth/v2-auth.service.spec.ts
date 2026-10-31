import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { V2AuthService } from './v2-auth.service';

function makeToken(role: 'platform_admin' | 'customer', companyId: string | null): string {
  const payload = btoa(JSON.stringify({
    sub: 'user-1',
    role,
    companyId,
    exp: Math.floor(Date.now() / 1000) + 3600
  })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  return `header.${payload}.signature`;
}

describe('Customer V2AuthService', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    sessionStorage.clear();
  });

  it('accepts a platform administrator for explicit company-scoped support', async () => {
    const service = TestBed.inject(V2AuthService);
    const token = makeToken('platform_admin', null);
    const loginPromise = service.login('admin@fast-price.local', 'test-password-123');
    TestBed.inject(HttpTestingController).expectOne('/api/v2/auth/login').flush({
      accessToken: token,
      tokenType: 'Bearer',
      expiresIn: '8h',
      user: {
        id: 'user-1', email: 'admin@fast-price.local', displayName: 'Platform admin',
        role: 'platform_admin', companyId: null, companyName: null
      }
    });

    expect(await loginPromise).toEqual({ success: true });
    expect(service.isAuthenticated()).toBe(true);
    expect(service.isPlatformAdministrator()).toBe(true);
    expect(service.getToken()).toBe(token);
  });

  it('rejects a platform administrator token with an unexpected company scope', async () => {
    const service = TestBed.inject(V2AuthService);
    const loginPromise = service.login('admin@fast-price.local', 'test-password-123');
    TestBed.inject(HttpTestingController).expectOne('/api/v2/auth/login').flush({
      accessToken: makeToken('platform_admin', 'company-1'),
      tokenType: 'Bearer',
      expiresIn: '8h',
      user: {
        id: 'user-1', email: 'admin@fast-price.local', displayName: 'Platform admin',
        role: 'platform_admin', companyId: 'company-1', companyName: 'Demo company'
      }
    });

    expect(await loginPromise).toEqual({ success: false, message: 'This account cannot access the customer portal.', failure: 'role' });
    expect(service.isAuthenticated()).toBe(false);
    expect(sessionStorage.length).toBe(0);
  });
});
