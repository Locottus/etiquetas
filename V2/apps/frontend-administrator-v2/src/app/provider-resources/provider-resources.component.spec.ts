import { HttpErrorResponse } from '@angular/common/http';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ProviderConnectionsService } from '../core/provider-connections.service';
import { ProviderResourcesService } from '../core/provider-resources.service';
import { AccessPointsComponent } from './access-points.component';
import { ProviderTemplatesComponent } from './provider-templates.component';
import { ProviderMediaComponent } from './provider-media.component';
import { LabelResourceAssignmentComponent } from './label-resource-assignment.component';

describe('Provider resource pages', () => {
  const connections = { companies: vi.fn(), connections: vi.fn(), discover: vi.fn() };
  const api = { accessPoints: vi.fn(), templates: vi.fn(), media: vi.fn(), syncAccessPoints: vi.fn(), syncTemplates: vi.fn(), uploadImage: vi.fn(),
    assignmentTargets: vi.fn(), assignResource: vi.fn(), resourceOperations: vi.fn(), reconcileResource: vi.fn() };
  const point = { id: 'ap1', connectionId: 'connection', storeId: 'store', externalId: 'external-ap', name: 'Access point', mac: '00:11:22', model: 'AP', serialNumber: 'serial', online: true, operstate: 'up', comment: 'Main', lastSeenAt: '2026-10-19', syncedAt: '2026-10-19' };
  const template = { id: 't1', connectionId: 'connection', storeId: 'store', externalId: 'external-t', name: 'Template', sceneNumber: 1, hardwareType: 'ESL', size: '2.9', resolution: '296x128', attrCategory: 'product', attrName: 'price', itemCount: 2, enabled: true, syncedAt: '2026-10-19' };

  beforeEach(() => {
    vi.resetAllMocks();
    connections.companies.mockResolvedValue({ companies: [{ id: 'company', code: 'ACME', name: 'Empresa' }] });
    connections.connections.mockResolvedValue({ connections: [{ id: 'connection', name: 'ZKONG', providerCode: 'zkong' }] });
    connections.discover.mockResolvedValue({ stores: [
      { externalId: 'external-store', name: 'Mapped', storeId: 'store', enabled: true },
      { externalId: 'unmapped', name: 'Unmapped', storeId: null, enabled: true }
    ] });
    api.accessPoints.mockResolvedValue({ accessPoints: [point] });
    api.templates.mockResolvedValue({ templates: [template] });
    api.media.mockResolvedValue({ media: [] });
    api.assignmentTargets.mockResolvedValue({ labels: [{ id: 'label1', displayCode: 'TAG', productTitle: 'Product' }] });
    api.resourceOperations.mockResolvedValue({ operations: [] });
    api.syncAccessPoints.mockResolvedValue({ synced: 2, markedOffline: 1 });
    api.syncTemplates.mockResolvedValue({ synced: 3, disabled: 1 });
    api.uploadImage.mockResolvedValue({ id: 'image', mediaPath: '/image', contentType: 'image/png', sizeBytes: 5 });
    TestBed.configureTestingModule({ providers: [
      { provide: ProviderConnectionsService, useValue: connections },
      { provide: ProviderResourcesService, useValue: api }
    ] });
  });

  async function setup<T extends AccessPointsComponent | ProviderTemplatesComponent | ProviderMediaComponent>(type: Type<T>) {
    const fixture = TestBed.createComponent(type);
    await fixture.whenStable();
    const page = fixture.componentInstance;
    await page.scope.selectCompany('company');
    await fixture.whenStable();
    await page.scope.selectConnection('connection');
    await fixture.whenStable();
    page.scope.selectStore('store');
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, page };
  }

  it('selects companies, connections and only mapped stores, then resets dependent state', async () => {
    const { fixture, page } = await setup(AccessPointsComponent);
    expect(connections.connections).toHaveBeenCalledWith('company');
    expect(connections.discover).toHaveBeenCalledWith('company', 'connection');
    expect(page.scope.stores()).toHaveLength(1);
    expect(fixture.nativeElement.textContent).not.toContain('Unmapped');
    expect(api.accessPoints).toHaveBeenCalledWith('company', 'store', 'connection');
    expect(fixture.nativeElement.textContent).toContain('En línea');
    await page.scope.selectCompany('other-company');
    await fixture.whenStable();
    expect(page.scope.connectionId()).toBe('');
    expect(page.scope.storeId()).toBe('');
    expect(page.list.rows()).toEqual([]);
  });

  it('syncs access points, reloads the table and shows offline counts and badges', async () => {
    const { fixture, page } = await setup(AccessPointsComponent);
    api.accessPoints.mockResolvedValue({ accessPoints: [{ ...point, online: false }] });
    await page.sync();
    fixture.detectChanges();
    expect(api.syncAccessPoints).toHaveBeenCalledWith('company', 'connection', 'store');
    expect(api.accessPoints).toHaveBeenCalledTimes(2);
    expect(page.list.message()).toContain('Sincronizados: 2');
    expect(page.list.message()).toContain('fuera de línea: 1');
    expect(fixture.nativeElement.querySelector('.badge').textContent).toContain('Fuera de línea');
  });

  it('filters templates by size and enabled status and exposes assignment history', async () => {
    api.templates.mockResolvedValue({ templates: [template, { ...template, id: 't2', size: '4.2', enabled: false }] });
    const { fixture, page } = await setup(ProviderTemplatesComponent);
    page.sizeFilter.set('4.2');
    page.enabledFilter.set('disabled');
    expect(page.filtered()).toHaveLength(1);
    page.enabledFilter.set('enabled');
    expect(page.filtered()).toHaveLength(0);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Asignacion a etiquetas');
    expect(fixture.nativeElement.textContent).toContain('No hay plantillas');
    await page.sync();
    expect(api.syncTemplates).toHaveBeenCalledWith('company', 'connection', 'store');
    expect(page.list.message()).toContain('Deshabilitadas: 1');
  });

  it('queues an access point assignment by canonical label IDs and preserves its key after transport failure', async () => {
    const { fixture, page } = await setup(AccessPointsComponent);
    page.assignmentResourceId.set('ap1');
    await fixture.whenStable();
    const assignment = fixture.debugElement.query(By.directive(LabelResourceAssignmentComponent)).componentInstance as LabelResourceAssignmentComponent;
    assignment.toggle('label1', true);
    api.assignResource.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
    await assignment.assign();
    const first = api.assignResource.mock.calls[0][1];
    expect(first.kind).toBe('accessPoint');
    expect(first.resourceId).toBe('ap1');
    expect(first.labelIds).toEqual(['label1']);
    expect(first.connectionId).toBeUndefined();
    api.assignResource.mockResolvedValue({ results: [{ id: 'operation1', labelId: 'label1', status: 'queued' }] });
    await assignment.assign();
    expect(api.assignResource.mock.calls[1][1].idempotencyKey).toBe(first.idempotencyKey);
    expect(assignment.selected()).toEqual([]);
  });

  it('consults unknown assignment state without creating another assignment', async () => {
    const { fixture } = await setup(AccessPointsComponent);
    const assignment = fixture.debugElement.query(By.directive(LabelResourceAssignmentComponent)).componentInstance as LabelResourceAssignmentComponent;
    await assignment.reconcile({ id: 'operation1', labelId: 'label1', status: 'unknown' });
    expect(api.reconcileResource).toHaveBeenCalledWith('company', 'operation1');
    expect(api.assignResource).not.toHaveBeenCalled();
  });

  it('does not show resources for another connection and supports empty and failed lists', async () => {
    api.accessPoints.mockResolvedValue({ accessPoints: [{ ...point, connectionId: 'another' }] });
    const { fixture, page } = await setup(AccessPointsComponent);
    expect(page.list.rows()).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain('No hay access points');
    api.accessPoints.mockRejectedValueOnce(new HttpErrorResponse({ status: 502, error: { code: 'PROVIDER_FAILED', detail: 'sensitive-secret' } }));
    await page.list.reload();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('PROVIDER_FAILED');
    expect(fixture.nativeElement.textContent).not.toContain('sensitive-secret');
    await page.list.reload();
    expect(page.scope.error()).toBeNull();
  });

  it('locks selection and duplicate actions while syncing', async () => {
    const { page } = await setup(AccessPointsComponent);
    let resolve!: (value: { synced: number; markedOffline: number }) => void;
    api.syncAccessPoints.mockReturnValue(new Promise((done) => { resolve = done; }));
    const request = page.sync();
    expect(page.scope.busy()).toBe(true);
    await page.scope.selectCompany('other');
    await page.sync();
    expect(page.scope.companyId()).toBe('company');
    expect(api.syncAccessPoints).toHaveBeenCalledTimes(1);
    resolve({ synced: 0, markedOffline: 0 });
    await request;
    expect(page.scope.busy()).toBe(false);
  });

  it('validates MIME type, nonempty file, size, barcode and picNum before upload', async () => {
    const { page } = await setup(ProviderMediaComponent);
    page.setFile(new File(['gif'], 'image.gif', { type: 'image/gif' }));
    expect(page.fileError()).toContain('PNG o JPEG');
    page.setFile(new File([new Uint8Array(512 * 1024 + 1)], 'large.png', { type: 'image/png' }));
    expect(page.fileError()).toContain('512 KB');
    page.setFile(new File([], 'empty.png', { type: 'image/png' }));
    expect(page.file()).toBeNull();
    page.setFile(new File(['image'], 'ok.jpg', { type: 'image/jpeg' }));
    page.form.setValue({ barCode: 'invalid barcode', picNum: 11 });
    await page.upload();
    expect(api.uploadImage).not.toHaveBeenCalled();
    for (const picNum of [0, 11, 1.5]) {
      page.form.setValue({ barCode: 'A.1_b:c-2', picNum });
      expect(page.form.invalid).toBe(true);
    }
    page.form.setValue({ barCode: 'A.1_b:c-2', picNum: 10 });
    expect(page.form.valid).toBe(true);
  });

  it('uploads raw base64 JSON and optional picNum, reloads and clears the file', async () => {
    const { fixture, page } = await setup(ProviderMediaComponent);
    expect(fixture.nativeElement.textContent).toContain('modifica la imagen real');
    page.form.setValue({ barCode: '123', picNum: null });
    page.setFile(new File(['image'], 'product.png', { type: 'image/png' }));
    await page.upload();
    expect(api.uploadImage).toHaveBeenCalledWith('company', 'connection', {
      storeId: 'store', barCode: '123', contentType: 'image/png', dataBase64: 'aW1hZ2U='
    });
    expect(api.media).toHaveBeenCalledTimes(2);
    expect(page.file()).toBeNull();
    expect(page.list.message()).toContain('Imagen guardada');
    page.form.setValue({ barCode: '123', picNum: 3 });
    page.setFile(new File(['image'], 'product.jpg', { type: 'image/jpeg' }));
    await page.upload();
    expect(api.uploadImage.mock.calls[1][2].picNum).toBe(3);
  });

  it.each([
    ['MEDIA_TYPE_UNSUPPORTED', 415, 'Formato no permitido'], ['MEDIA_TOO_LARGE', 413, '512 KB'],
    ['MEDIA_INVALID', 400, 'no son válidos'], ['STORE_MAPPING_MISSING', 409, 'no está mapeada'],
    ['CAPABILITY_NOT_SUPPORTED', 409, 'no admite'], ['ZKONG_FAILED', 502, 'proveedor']
  ])('shows server problem %s without leaking response details', async (code, status, message) => {
    const { fixture, page } = await setup(ProviderMediaComponent);
    api.uploadImage.mockRejectedValueOnce(new HttpErrorResponse({ status, error: { code, detail: 'sensitive-secret' } }));
    page.form.setValue({ barCode: '123', picNum: 1 });
    page.setFile(new File(['image'], 'product.png', { type: 'image/png' }));
    await page.upload();
    fixture.detectChanges();
    expect(page.scope.error()).toContain(code);
    expect(page.scope.error()).toContain(message);
    expect(fixture.nativeElement.textContent).not.toContain('sensitive-secret');
    expect(page.file()).toBeNull();
    expect(page.scope.busy()).toBe(false);
  });

  it('shows empty companies and recovers from a selector error', async () => {
    connections.companies.mockResolvedValueOnce({ companies: [] });
    const fixture = TestBed.createComponent(AccessPointsComponent);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('No hay empresas');
    const scope = fixture.componentInstance.scope;
    connections.companies.mockRejectedValueOnce(new HttpErrorResponse({ status: 503, error: { code: 'UNAVAILABLE' } }));
    await scope.loadCompanies();
    expect(scope.error()).toContain('UNAVAILABLE');
    await scope.loadCompanies();
    expect(scope.companies()).toHaveLength(1);
  });
});
