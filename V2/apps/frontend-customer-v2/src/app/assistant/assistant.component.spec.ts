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
  afterEach(() => { http.verify(); vi.unstubAllGlobals(); });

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
        controller.enqueue(encoder.encode('la"}\n\ndata: {"type":"completed","status":"completed"}\n\n'));
        controller.close();
      }
    }), { status: 200, headers: { 'content-type': 'text/event-stream; charset=utf-8' } }));
    vi.stubGlobal('fetch', fetchMock);
    const fixture = TestBed.createComponent(AssistantComponent);
    fixture.componentRef.setInput('apiBase', '/api/v2/customer/assistant');
    fixture.componentRef.setInput('context', { view: 'overview' });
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
    expect(fixture.componentInstance.balance()).toBe('$18.000000 USD');
    expect(fixture.componentInstance.retryAvailable()).toBe(false);
    expect((fetchMock.mock.calls[0][1] as RequestInit).headers).toMatchObject({ authorization: 'Bearer synthetic-token' });
    fixture.destroy();
  });
});
