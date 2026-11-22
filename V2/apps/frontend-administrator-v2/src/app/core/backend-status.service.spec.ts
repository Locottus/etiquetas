import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { BackendStatusService } from './backend-status.service';

describe('BackendStatusService AI capability', () => {
  it('only enables AI when a healthy backend explicitly advertises it', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const service = TestBed.inject(BackendStatusService);
    const http = TestBed.inject(HttpTestingController);
    expect(service.aiAssistantAvailable()).toBe(false);
    http.expectOne('/api/v2/health').flush({ status: 'ok', service: 'backend', features: { aiAssistant: true, aiAssistantSupport: true } });
    http.expectOne('/api/v2/ready').flush({ status: 'ok', database: 'ok' });
    await vi.waitFor(() => expect(service.aiAssistantAvailable()).toBe(true));
    expect(service.aiAssistantSupportAvailable()).toBe(true);
    const refresh = service.refresh();
    http.expectOne('/api/v2/health').flush({ status: 'ok', service: 'backend' });
    http.expectOne('/api/v2/ready').flush({ status: 'ok', database: 'ok' });
    await refresh;
    expect(service.aiAssistantAvailable()).toBe(false);
    expect(service.aiAssistantSupportAvailable()).toBe(false);
    http.verify();
  });
});
