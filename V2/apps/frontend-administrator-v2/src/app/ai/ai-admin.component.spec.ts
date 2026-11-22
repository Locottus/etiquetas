import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AiAdminComponent, dollarsToMicros, microsToDollars } from './ai-admin.component';

describe('AiAdminComponent', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    sessionStorage.removeItem('fast-price-v2.ai.pending-topup');
    await TestBed.configureTestingModule({
      imports: [AiAdminComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()]
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    sessionStorage.removeItem('fast-price-v2.ai.pending-topup');
  });

  it('converts USD exactly and rejects excessive precision and range', () => {
    expect(dollarsToMicros('20.000001')).toBe('20000001');
    expect(microsToDollars('9007199254740991')).toBe('9007199254.740991');
    expect(() => dollarsToMicros('0.0000001')).toThrow();
    expect(() => dollarsToMicros('9007199254.740992')).toThrow();
  });

  it('never sends an existing provider key and clears a newly entered key', async () => {
    const component = TestBed.createComponent(AiAdminComponent).componentInstance;
    component.providerForm.apiKey = 'new-secret';
    const first = component.saveProvider();
    const request = http.expectOne('/api/v2/admin/ai/provider');
    expect(request.request.body.apiKey).toBe('new-secret');
    expect(component.providerForm.apiKey).toBe('');
    request.flush({ enabled: true, configured: true, model: 'deepseek-flash', maxOutputTokens: 512, timeoutMs: 30000 });
    await first;
    const second = component.saveProvider();
    const next = http.expectOne('/api/v2/admin/ai/provider');
    expect(next.request.body).not.toHaveProperty('apiKey');
    next.flush({ enabled: true, configured: true });
    await second;
  });

  it('updates rates from the successful save without a second request', async () => {
    const component = TestBed.createComponent(AiAdminComponent).componentInstance;
    component.prices = { providerInputMicros: '1', providerCachedInputMicros: '0.5', providerOutputMicros: '2',
      commercialInputMicros: '3', commercialCachedInputMicros: '1', commercialOutputMicros: '4' };
    const action = component.savePricing();
    const request = http.expectOne('/api/v2/admin/ai/pricing/deepseek-flash');
    expect(request.request.body.providerCachedInputMicros).toBe('500000');
    request.flush(request.request.body);
    await action;
    expect(component.prices.providerCachedInputMicros).toBe('0.500000');
    expect(component.notice()).toBe('aiSaved');
  });

  it('reuses a pending top-up key across company selection and warns if refresh fails', async () => {
    const component = TestBed.createComponent(AiAdminComponent).componentInstance;
    component.selectedCompanyId = 'c1';
    component.topupAmount = '20';
    const first = component.topup();
    const firstRequest = http.expectOne('/api/v2/admin/ai/companies/c1/topups');
    const key = firstRequest.request.headers.get('Idempotency-Key');
    firstRequest.error(new ProgressEvent('error'));
    await first;
    expect(component.pendingTopup()?.key).toBe(key);

    await component.selectCompany('');
    const selecting = component.selectCompany('c1');
    http.expectOne('/api/v2/admin/ai/companies/c1/entitlement').flush({
      companyId: 'c1', name: 'Company', enabled: true, monthlyLimitMicros: '0',
      spentMicros: '0', reservedMicros: '0', topupMicros: '0', totalTokens: '0', supportContact: 'Support'
    });
    http.expectOne('/api/v2/admin/ai/companies/c1/usage').flush({ usage: [] });
    await selecting;
    expect(component.topupAmount).toBe('20.000000');
    const retry = component.topup();
    const retryRequest = http.expectOne('/api/v2/admin/ai/companies/c1/topups');
    expect(retryRequest.request.headers.get('Idempotency-Key')).toBe(key);
    retryRequest.flush({ replayed: true });
    await Promise.resolve();
    http.expectOne('/api/v2/admin/ai/companies/c1/entitlement').flush({}, { status: 500, statusText: 'Error' });
    http.expectOne('/api/v2/admin/ai/companies/c1/usage').flush({ usage: [] });
    await retry;
    expect(component.pendingTopup()).toBeNull();
    expect(component.notice()).toBe('aiTopupApplied');
    expect(component.error()).toBe('aiError');
  });

  it('restores a pending top-up after reopening the panel', () => {
    const pending = { companyId: 'c1', amount: '20000000', key: '12345678', period: new Date().toISOString().slice(0, 7) };
    sessionStorage.setItem('fast-price-v2.ai.pending-topup', JSON.stringify(pending));
    const component = TestBed.createComponent(AiAdminComponent).componentInstance;
    vi.spyOn(component, 'refresh').mockResolvedValue();
    component.ngOnInit();
    expect(component.pendingTopup()).toEqual(pending);
  });

  it('does not retry a pending top-up in a different UTC month', async () => {
    const component = TestBed.createComponent(AiAdminComponent).componentInstance;
    component.pendingTopup.set({ companyId: 'c1', amount: '20000000', key: '12345678', period: '2000-01' });
    component.selectedCompanyId = 'c1';
    component.topupAmount = '20';
    await component.topup();
    expect(component.error()).toBe('aiPendingPeriod');
    http.expectNone('/api/v2/admin/ai/companies/c1/topups');
  });

  it('reconciles only unknown requests with explicitly entered token usage', async () => {
    const component = TestBed.createComponent(AiAdminComponent).componentInstance;
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    component.uncertain.set([{ id: 'r1', companyId: null, status: 'reserved', periodStart: '2026-01-01',
      reservedProviderMicros: '10', reservedCommercialMicros: '0', providerRequestId: null }]);
    component.reconcileId = 'r1';
    await component.reconcile();
    http.expectNone('/api/v2/admin/ai/requests/r1/reconcile');
    component.uncertain.update((requests) => [{ ...requests[0], status: 'unknown' }]);
    component.reconciliation = { promptTokens: '100', cachedPromptTokens: '50', completionTokens: '20', reason: 'Provider evidence' };
    const action = component.reconcile();
    const request = http.expectOne('/api/v2/admin/ai/requests/r1/reconcile');
    expect(request.request.body).toEqual({ promptTokens: 100, cachedPromptTokens: 50, completionTokens: 20, reason: 'Provider evidence' });
    request.flush({ ok: true });
    await Promise.resolve();
    http.expectOne('/api/v2/admin/ai/requests/uncertain').flush({ requests: [] });
    await Promise.resolve();
    http.expectOne('/api/v2/admin/ai/budget').flush({ enabled: true, monthlyLimitMicros: '100', spentMicros: '0', reservedMicros: '0' });
    await action;
    expect(component.notice()).toBe('aiSaved');
    vi.restoreAllMocks();
  });
});
