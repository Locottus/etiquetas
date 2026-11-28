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
  afterEach(() => { http.verify(); vi.unstubAllGlobals(); document.querySelectorAll('.guidance-test-target').forEach((el) => el.remove()); });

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

  it('proposes only an allowed section and navigates after confirmation', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      'data: {"type":"delta","text":"Abrir usuarios"}\n\ndata: {"type":"completed","navigation":"users"}\n\n',
      { status: 200, headers: { 'content-type': 'text/event-stream' } }));
    vi.stubGlobal('fetch', fetchMock);
    const fixture = TestBed.createComponent(AiChatComponent);
    fixture.componentRef.setInput('apiBase', '/api/v2/admin/assistant');
    fixture.componentRef.setInput('context', { portal: 'admin', view: 'companies' });
    fixture.detectChanges();
    http.expectOne('/api/v2/admin/assistant/quota').flush(quota);
    http.expectOne('/api/v2/admin/assistant/conversations').flush({ conversations: [] });
    await vi.waitFor(() => expect(fixture.componentInstance.busy()).toBe(false));
    const created = fixture.componentInstance.create();
    http.expectOne('/api/v2/admin/assistant/conversations').flush({ id: 'one', title: 'New' });
    await created;
    fixture.componentInstance.draft = 'Abrir usuarios';
    fixture.componentInstance.send();
    await vi.waitFor(() => expect(fixture.componentInstance.sending()).toBe(false));
    http.expectOne('/api/v2/admin/assistant/conversations/one').flush({
      conversation: { id: 'one', title: 'New' }, messages: [{ id: 'assistant', role: 'assistant', content: 'Abrir usuarios' }]
    });
    const refreshedQuota = await vi.waitFor(() => http.expectOne('/api/v2/admin/assistant/quota'));
    refreshedQuota.flush(quota);
    http.expectOne('/api/v2/admin/assistant/conversations').flush({ conversations: [{ id: 'one', title: 'New' }] });
    await vi.waitFor(() => expect(fixture.componentInstance.proposedView()).toBe('users'));
    expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string).context).toEqual({ portal: 'admin', view: 'companies', controls: [] });
    const navigate = vi.fn();
    fixture.componentInstance.navigate.subscribe(navigate);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    fixture.componentInstance.confirmNavigation();
    expect(navigate).not.toHaveBeenCalled();
    fixture.componentInstance.confirmNavigation();
    expect(navigate).toHaveBeenCalledWith('users');
    confirm.mockRestore();
    fixture.destroy();
  });

  it('highlights an approved control only while its original section is visible', async () => {
    const target = document.createElement('input');
    target.dataset['aiTarget'] = 'adminOperationSearch';
    target.className = 'guidance-test-target';
    Object.defineProperty(target, 'getClientRects', { value: () => ({ length: 1 }) });
    target.scrollIntoView = vi.fn();
    document.body.appendChild(target);
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      'data: {"type":"delta","text":"Aquí"}\n\ndata: {"type":"completed","highlight":"adminOperationSearch"}\n\n',
      { status: 200, headers: { 'content-type': 'text/event-stream' } }));
    vi.stubGlobal('fetch', fetchMock);
    const fixture = TestBed.createComponent(AiChatComponent);
    fixture.componentRef.setInput('apiBase', '/api/v2/admin/assistant');
    fixture.componentRef.setInput('context', { portal: 'admin', view: 'operations' });
    fixture.detectChanges();
    http.expectOne('/api/v2/admin/assistant/quota').flush(quota);
    http.expectOne('/api/v2/admin/assistant/conversations').flush({ conversations: [] });
    await vi.waitFor(() => expect(fixture.componentInstance.busy()).toBe(false));
    const created = fixture.componentInstance.create();
    http.expectOne('/api/v2/admin/assistant/conversations').flush({ id: 'one', title: 'New' });
    await created;
    fixture.componentInstance.draft = 'Mostrar búsqueda';
    fixture.componentInstance.send();
    await vi.waitFor(() => expect(fixture.componentInstance.sending()).toBe(false));
    expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string).context.controls)
      .toEqual([{ id: 'adminOperationSearch', enabled: true }]);
    http.expectOne('/api/v2/admin/assistant/conversations/one').flush({
      conversation: { id: 'one', title: 'New' }, messages: [{ id: 'assistant', role: 'assistant', content: 'Aquí' }]
    });
    (await vi.waitFor(() => http.expectOne('/api/v2/admin/assistant/quota'))).flush(quota);
    http.expectOne('/api/v2/admin/assistant/conversations').flush({ conversations: [{ id: 'one', title: 'New' }] });
    await vi.waitFor(() => expect(fixture.componentInstance.proposedHighlight()?.id).toBe('adminOperationSearch'));
    target.remove();
    fixture.componentInstance.showHighlight();
    expect(fixture.componentInstance.error()).toBe('aiHighlightUnavailable');
    expect(target.classList.contains('ai-guidance-highlight')).toBe(false);
    fixture.destroy();
  });
});
