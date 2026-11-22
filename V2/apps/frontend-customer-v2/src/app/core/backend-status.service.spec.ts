import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { BackendStatusService } from './backend-status.service';

describe('BackendStatusService assistant capability', () => {
  it('keeps the last capability through a transient health failure and honors explicit disable', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const service = TestBed.inject(BackendStatusService);
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('/api/v2/health').flush({ status: 'ok', features: { aiAssistant: true, aiAssistantSupport: false } });
    http.expectOne('/api/v2/ready').flush({ status: 'ready', database: 'ok' });
    await vi.waitFor(() => expect(service.aiAssistantAvailable()).toBe(true));
    const failed = service.refresh();
    http.expectOne('/api/v2/health').flush({}, { status: 503, statusText: 'Unavailable' });
    http.expectOne('/api/v2/ready').flush({ status: 'ready', database: 'ok' });
    await failed;
    expect(service.aiAssistantAvailable()).toBe(true);
    const disabled = service.refresh();
    http.expectOne('/api/v2/health').flush({ status: 'ok', features: { aiAssistant: false } });
    http.expectOne('/api/v2/ready').flush({ status: 'ready', database: 'ok' });
    await disabled;
    expect(service.aiAssistantAvailable()).toBe(false);
    http.verify();
  });
});
