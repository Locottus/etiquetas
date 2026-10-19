import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ProviderResourcesService } from './provider-resources.service';

describe('ProviderResourcesService', () => {
  let api: ProviderResourcesService;
  let http: HttpTestingController;
  const company = '/api/v2/admin/companies/company';
  const connection = `${company}/connections/connection`;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(ProviderResourcesService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('queries all resource lists with the mapped store ID', async () => {
    const points = api.accessPoints('company', 'store');
    const pointRequest = http.expectOne(`${company}/access-points?storeId=store`);
    expect(pointRequest.request.method).toBe('GET');
    pointRequest.flush({ accessPoints: [] });
    expect(await points).toEqual({ accessPoints: [] });
    const templates = api.templates('company', 'store');
    http.expectOne(`${company}/templates?storeId=store`).flush({ templates: [] });
    expect(await templates).toEqual({ templates: [] });
    const media = api.media('company', 'store');
    http.expectOne(`${company}/media?storeId=store`).flush({ media: [] });
    expect(await media).toEqual({ media: [] });
  });

  it('posts sync requests scoped to connection and mapped store', async () => {
    const points = api.syncAccessPoints('company', 'connection', 'store');
    const request = http.expectOne(`${connection}/access-points/sync`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ storeId: 'store' });
    request.flush({ synced: 3, markedOffline: 1 });
    expect((await points).markedOffline).toBe(1);
    const templates = api.syncTemplates('company', 'connection', 'store');
    const templateRequest = http.expectOne(`${connection}/templates/sync`);
    expect(templateRequest.request.body).toEqual({ storeId: 'store' });
    templateRequest.flush({ synced: 2, disabled: 1 });
    expect((await templates).disabled).toBe(1);
  });

  it('uploads JSON with no data URL prefix', async () => {
    const body = { storeId: 'store', barCode: '123', picNum: 2, contentType: 'image/png', dataBase64: 'aW1hZ2U=' };
    const uploaded = api.uploadImage('company', 'connection', body);
    const request = http.expectOne(`${connection}/media/product-image`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(body);
    request.flush({ id: 'image', mediaPath: '/image', contentType: 'image/png', sizeBytes: 5 }, { status: 201, statusText: 'Created' });
    expect((await uploaded).id).toBe('image');
  });
});
