import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { V2AuthService } from '../auth/v2-auth.service';
import { AiChatComponent } from './ai-chat.component';

describe('AiChatComponent', () => {
  let http: HttpTestingController;
  const quota = { enabled: true, monthlyLimitMicros: '20000000', spentMicros: '1000000', reservedMicros: '500000' };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [AiChatComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(),
        { provide: V2AuthService, useValue: { getToken: () => 'synthetic-token', logout: vi.fn() } }]
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => { http.verify(); vi.unstubAllGlobals(); });

  it('discards late platform data after switching to an explicitly selected company', async () => {
    const fixture = TestBed.createComponent(AiChatComponent);
    fixture.componentRef.setInput('apiBase', '/api/v2/admin/assistant');
    fixture.detectChanges();
    const oldQuota = http.expectOne('/api/v2/admin/assistant/quota');
    const oldList = http.expectOne('/api/v2/admin/assistant/conversations');
    fixture.componentRef.setInput('apiBase', '/api/v2/admin/ai/companies/company-1/assistant');
    fixture.detectChanges();
    http.expectOne('/api/v2/admin/ai/companies/company-1/assistant/quota').flush({ ...quota, topupMicros: '1000000' });
    http.expectOne('/api/v2/admin/ai/companies/company-1/assistant/conversations').flush({ conversations: [{ id: 'company', title: 'Company' }] });
    await vi.waitFor(() => expect(fixture.componentInstance.conversations()[0]?.id).toBe('company'));
    oldQuota.flush(quota);
    oldList.flush({ conversations: [{ id: 'platform', title: 'Platform' }] });
    await Promise.resolve();
    expect(fixture.componentInstance.conversations().map((item) => item.id)).toEqual(['company']);
    expect(fixture.componentInstance.balance()).toBe('$19.500000 USD');
    fixture.destroy();
  });

  it('retries the same support request with its original idempotency key', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      'data: {"type":"error","code":"AI_PROVIDER_ERROR","requiresReconciliation":true}\n\n',
      { status: 200, headers: { 'content-type': 'text/event-stream' } }));
    vi.stubGlobal('fetch', fetchMock);
    const fixture = TestBed.createComponent(AiChatComponent);
    fixture.componentRef.setInput('apiBase', '/api/v2/admin/ai/companies/company-1/assistant');
    fixture.detectChanges();
    http.expectOne('/api/v2/admin/ai/companies/company-1/assistant/quota').flush(quota);
    http.expectOne('/api/v2/admin/ai/companies/company-1/assistant/conversations').flush({ conversations: [] });
    await vi.waitFor(() => expect(fixture.componentInstance.busy()).toBe(false));
    const create = fixture.componentInstance.create();
    http.expectOne('/api/v2/admin/ai/companies/company-1/assistant/conversations').flush({ id: 'one', title: 'New' });
    await create;
    fixture.componentInstance.draft = 'Why did the operation fail?';
    fixture.componentInstance.send();
    await vi.waitFor(() => expect(fixture.componentInstance.retryAvailable()).toBe(true));
    fixture.componentInstance.retry();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(fixture.componentInstance.sending()).toBe(false));
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v2/admin/ai/companies/company-1/assistant/conversations/one/messages');
    expect(fetchMock.mock.calls[0][1].headers).toEqual(fetchMock.mock.calls[1][1].headers);
    expect(fetchMock.mock.calls[0][1].body).toEqual(fetchMock.mock.calls[1][1].body);
    expect(fixture.componentInstance.error()).toBe('aiChatUnknown');
    fixture.destroy();
  });
});
