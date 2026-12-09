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

describe('Admin V2AuthService', () => {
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

  it('rejects a customer account even when the backend issues a valid customer token', async () => {
    const service = TestBed.inject(V2AuthService);
    const loginPromise = service.login('customer@fast-price.local', 'test-password-123');
    TestBed.inject(HttpTestingController).expectOne('/api/v2/auth/login').flush({
      accessToken: makeToken('customer', 'company-1'),
      tokenType: 'Bearer',
      expiresIn: '8h',
      user: {
        id: 'user-1', email: 'customer@fast-price.local', displayName: 'Customer',
        role: 'customer', companyId: 'company-1', companyName: 'Demo company'
      }
    });

    expect(await loginPromise).toEqual({ success: false, message: 'This account does not have administrator access.', failure: 'role' });
    expect(service.isAuthenticated()).toBe(false);
    expect(sessionStorage.length).toBe(0);
  });

  it('accepts a platform administrator account', async () => {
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
    expect(service.isAdministrator()).toBe(true);
  });

  it('requests and submits password recovery through the auth endpoints', async () => {
    const service = TestBed.inject(V2AuthService);
    const requestPromise = service.requestPasswordReset('admin@fast-price.local');
    TestBed.inject(HttpTestingController).expectOne('/api/v2/auth/password/forgot').flush({ accepted: true });
    await requestPromise;

    const resetPromise = service.resetPassword('single-use-token', 'new-secure-password');
    const resetRequest = TestBed.inject(HttpTestingController).expectOne('/api/v2/auth/password/reset');
    expect(resetRequest.request.body).toEqual({
      token: 'single-use-token',
      newPassword: 'new-secure-password',
    });
    resetRequest.flush(null, { status: 204, statusText: 'No Content' });
    await resetPromise;
  });
});
