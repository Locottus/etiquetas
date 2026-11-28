import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AssistantComponent } from './assistant.component';
import { V2AuthService } from '../auth/v2-auth.service';

describe('AssistantComponent', () => {
  const quota = { enabled: true, monthlyLimitMicros: '20000000', spentMicros: '1000000', reservedMicros: '500000', topupMicros: '0', totalTokens: '42', supportContact: 'Support' };
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [AssistantComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(),
        { provide: V2AuthService, useValue: { getToken: () => 'synthetic-token', logout: vi.fn() } }]
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => { http.verify(); vi.unstubAllGlobals(); document.querySelectorAll('.guidance-test-target').forEach((el) => el.remove()); });

  it('discards late data after switching support companies', async () => {
    const fixture = TestBed.createComponent(AssistantComponent);
    fixture.componentRef.setInput('apiBase', '/api/v2/admin/ai/companies/first/assistant');
    fixture.detectChanges();
    const oldQuota = http.expectOne('/api/v2/admin/ai/companies/first/assistant/quota');
    const oldList = http.expectOne('/api/v2/admin/ai/companies/first/assistant/conversations');
    fixture.componentRef.setInput('apiBase', '/api/v2/admin/ai/companies/second/assistant');
    fixture.detectChanges();
    http.expectOne('/api/v2/admin/ai/companies/second/assistant/quota').flush(quota);
    http.expectOne('/api/v2/admin/ai/companies/second/assistant/conversations').flush({ conversations: [{ id: 'new', title: 'New' }] });
    await vi.waitFor(() => expect(fixture.componentInstance.conversations()[0]?.id).toBe('new'));
    oldQuota.flush({ ...quota, supportContact: 'Old company' });
    oldList.flush({ conversations: [{ id: 'old', title: 'Old' }] });
    await Promise.resolve();
    expect(fixture.componentInstance.conversations().map((item) => item.id)).toEqual(['new']);
    expect(fixture.componentInstance.quota()?.supportContact).toBe('Support');
    expect(fixture.componentInstance.balance()).toBe('$18.500000 USD');
    fixture.destroy();
  });

  it('reuses the idempotency key and original context after a failed stream', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response('data: {"type":"error","code":"AI_PROVIDER_ERROR","requiresReconciliation":true}\n\n', {
      status: 200, headers: { 'content-type': 'text/event-stream' }
    }));
    vi.stubGlobal('fetch', fetchMock);
    const fixture = TestBed.createComponent(AssistantComponent);
    fixture.componentRef.setInput('apiBase', '/api/v2/customer/assistant');
    fixture.componentRef.setInput('context', { view: 'products', search: 'coffee' });
    fixture.detectChanges();
    http.expectOne('/api/v2/customer/assistant/quota').flush(quota);
    http.expectOne('/api/v2/customer/assistant/conversations').flush({ conversations: [] });
    await vi.waitFor(() => expect(fixture.componentInstance.busy()).toBe(false));
    const created = fixture.componentInstance.create();
    http.expectOne('/api/v2/customer/assistant/conversations').flush({ id: 'conversation-1', title: 'New' });
    await created;
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('select')?.value).toBe('conversation-1');
    fixture.componentInstance.draft.set('Question');
    fixture.componentInstance.send();
    await vi.waitFor(() => expect(fixture.componentInstance.retryAvailable()).toBe(true));
    fixture.componentRef.setInput('context', { view: 'labels' });
    fixture.detectChanges();
    fixture.componentInstance.retry();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(fixture.componentInstance.sending()).toBe(false));
    const first = fetchMock.mock.calls[0][1] as RequestInit;
    const second = fetchMock.mock.calls[1][1] as RequestInit;
    expect(first.headers).toEqual(second.headers);
    expect(first.body).toEqual(second.body);
    expect(JSON.parse(first.body as string)).toEqual({ message: 'Question', context: { view: 'products', search: 'coffee' } });
    expect(fixture.componentInstance.error()).toBe('aiUnknown');
    fixture.destroy();
  });

  it('renders fragmented streaming events and reloads the persisted response and quota', async () => {
    const encoder = new TextEncoder();
    const fetchMock = vi.fn().mockImplementation(async () => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"type":"delta","text":"Ho'));
        controller.enqueue(encoder.encode('la"}\n\ndata: {"type":"completed","status":"completed","navigation":"labels"}\n\n'));
        controller.close();
      }
    }), { status: 200, headers: { 'content-type': 'text/event-stream; charset=utf-8' } }));
    vi.stubGlobal('fetch', fetchMock);
    const fixture = TestBed.createComponent(AssistantComponent);
    fixture.componentRef.setInput('apiBase', '/api/v2/customer/assistant');
    fixture.componentRef.setInput('context', { portal: 'customer', view: 'overview' });
    fixture.detectChanges();
    http.expectOne('/api/v2/customer/assistant/quota').flush(quota);
    http.expectOne('/api/v2/customer/assistant/conversations').flush({ conversations: [] });
    await vi.waitFor(() => expect(fixture.componentInstance.busy()).toBe(false));
    const created = fixture.componentInstance.create();
    http.expectOne('/api/v2/customer/assistant/conversations').flush({ id: 'one', title: 'New' });
    await created;
    fixture.componentInstance.draft.set('Hola');
    fixture.componentInstance.send();
    await vi.waitFor(() => expect(fixture.componentInstance.sending()).toBe(false));
    expect(fixture.componentInstance.messages().at(-1)?.content).toBe('Hola');
    http.expectOne('/api/v2/customer/assistant/conversations/one').flush({
      conversation: { id: 'one', title: 'New' },
      messages: [{ id: 'user', role: 'user', content: 'Hola' }, { id: 'assistant', role: 'assistant', content: 'Hola' }]
    });
    const refreshedQuota = await vi.waitFor(() => http.expectOne('/api/v2/customer/assistant/quota'));
    refreshedQuota.flush({ ...quota, spentMicros: '1500000' });
    http.expectOne('/api/v2/customer/assistant/conversations').flush({ conversations: [{ id: 'one', title: 'New' }] });
    await vi.waitFor(() => expect(fixture.componentInstance.busy()).toBe(false));
    await vi.waitFor(() => expect(fixture.componentInstance.proposedView()).toBe('labels'));
    expect(fixture.componentInstance.balance()).toBe('$18.000000 USD');
    expect(fixture.componentInstance.retryAvailable()).toBe(false);
    expect((fetchMock.mock.calls[0][1] as RequestInit).headers).toMatchObject({ authorization: 'Bearer synthetic-token' });
    expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string).context).toEqual({ portal: 'customer', view: 'overview', controls: [] });
    const navigate = vi.fn();
    fixture.componentInstance.navigate.subscribe(navigate);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    fixture.componentInstance.confirmNavigation();
    expect(navigate).not.toHaveBeenCalled();
    fixture.componentInstance.confirmNavigation();
    expect(navigate).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith('labels');
    expect(fixture.componentInstance.proposedView()).toBeNull();
    confirm.mockRestore();
    fixture.destroy();
  });

  it('rejects a navigation proposal outside the customer portal', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(
      'data: {"type":"delta","text":"Abrir"}\n\ndata: {"type":"completed","navigation":"users"}\n\n',
      { status: 200, headers: { 'content-type': 'text/event-stream' } })));
    const fixture = TestBed.createComponent(AssistantComponent);
    fixture.componentRef.setInput('apiBase', '/api/v2/customer/assistant');
    fixture.componentRef.setInput('context', { portal: 'customer', view: 'overview' });
    fixture.detectChanges();
    http.expectOne('/api/v2/customer/assistant/quota').flush(quota);
    http.expectOne('/api/v2/customer/assistant/conversations').flush({ conversations: [] });
    await vi.waitFor(() => expect(fixture.componentInstance.busy()).toBe(false));
    const created = fixture.componentInstance.create();
    http.expectOne('/api/v2/customer/assistant/conversations').flush({ id: 'one', title: 'New' });
    await created;
    const navigate = vi.fn();
    fixture.componentInstance.navigate.subscribe(navigate);
    fixture.componentInstance.draft.set('Ayuda');
    fixture.componentInstance.send();
    await vi.waitFor(() => expect(fixture.componentInstance.sending()).toBe(false));
    expect(fixture.componentInstance.proposedView()).toBeNull();
    expect(fixture.componentInstance.error()).toBe('aiError');
    expect(navigate).not.toHaveBeenCalled();
    fixture.destroy();
  });

  it('shares only approved visible control metadata and highlights without activating it', async () => {
    const target = document.createElement('input');
    target.dataset['aiTarget'] = 'customerSearch';
    target.className = 'guidance-test-target';
    target.value = 'private-search-value';
    target.disabled = true;
    Object.defineProperty(target, 'getClientRects', { value: () => ({ length: 1 }) });
    const scroll = vi.fn();
    target.scrollIntoView = scroll;
    document.body.appendChild(target);
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      'data: {"type":"delta","text":"Aquí"}\n\ndata: {"type":"completed","highlight":"customerSearch"}\n\n',
      { status: 200, headers: { 'content-type': 'text/event-stream' } }));
    vi.stubGlobal('fetch', fetchMock);
    const fixture = TestBed.createComponent(AssistantComponent);
    fixture.componentRef.setInput('apiBase', '/api/v2/customer/assistant');
    fixture.componentRef.setInput('context', { portal: 'customer', view: 'products' });
    fixture.detectChanges();
    http.expectOne('/api/v2/customer/assistant/quota').flush(quota);
    http.expectOne('/api/v2/customer/assistant/conversations').flush({ conversations: [] });
    await vi.waitFor(() => expect(fixture.componentInstance.busy()).toBe(false));
    const created = fixture.componentInstance.create();
    http.expectOne('/api/v2/customer/assistant/conversations').flush({ id: 'one', title: 'New' });
    await created;
    fixture.componentInstance.draft.set('Mostrar búsqueda');
    fixture.componentInstance.send();
    await vi.waitFor(() => expect(fixture.componentInstance.sending()).toBe(false));
    const body = (fetchMock.mock.calls[0][1] as RequestInit).body as string;
    expect(JSON.parse(body).context.controls).toEqual([{ id: 'customerSearch', enabled: false }]);
    expect(body).not.toContain('private-search-value');
    http.expectOne('/api/v2/customer/assistant/conversations/one').flush({
      conversation: { id: 'one', title: 'New' }, messages: [{ id: 'assistant', role: 'assistant', content: 'Aquí' }]
    });
    (await vi.waitFor(() => http.expectOne('/api/v2/customer/assistant/quota'))).flush(quota);
    http.expectOne('/api/v2/customer/assistant/conversations').flush({ conversations: [{ id: 'one', title: 'New' }] });
    await vi.waitFor(() => expect(fixture.componentInstance.proposedHighlight()?.id).toBe('customerSearch'));
    fixture.componentInstance.showHighlight();
    expect(target.classList.contains('ai-guidance-highlight')).toBe(true);
    expect(scroll).toHaveBeenCalledOnce();
    expect(target.value).toBe('private-search-value');
    fixture.destroy();
    expect(target.classList.contains('ai-guidance-highlight')).toBe(false);
  });
});
