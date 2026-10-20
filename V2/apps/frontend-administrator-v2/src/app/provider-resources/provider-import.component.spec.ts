import { TestBed } from '@angular/core/testing';
import { ProviderConnectionsService } from '../core/provider-connections.service';
import { ProviderResourcesService } from '../core/provider-resources.service';
import { ProviderImportComponent } from './provider-import.component';

describe('ProviderImportComponent', () => {
  const connections = { companies: vi.fn(), connections: vi.fn(), discover: vi.fn() };
  const api = { importFile: vi.fn(), importTemplate: vi.fn() };
  const preview = { mode: 'preview', totalRows: 3, valid: 2, created: 1, updated: 1, unchanged: 0, errors: 1,
    errorDetails: [{ row: 4, code: 'PRICE_INVALID', message: 'price must be a number' }], sample: [{ code: '1', title: 'Cola', price: 5 }] };

  beforeEach(() => {
    vi.resetAllMocks();
    connections.companies.mockResolvedValue({ companies: [{ id: 'company', code: 'ACME', name: 'Empresa' }] });
    connections.connections.mockResolvedValue({ connections: [{ id: 'connection', name: 'ZKONG', providerCode: 'zkong' }] });
    connections.discover.mockResolvedValue({ stores: [{ externalId: 'ext', name: 'Mapped', storeId: 'store', enabled: true }] });
    api.importFile.mockResolvedValue(preview);
    TestBed.configureTestingModule({ providers: [
      { provide: ProviderConnectionsService, useValue: connections },
      { provide: ProviderResourcesService, useValue: api }
    ] });
  });

  async function setup() {
    const fixture = TestBed.createComponent(ProviderImportComponent);
    await fixture.whenStable();
    const page = fixture.componentInstance;
    await page.scope.selectCompany('company');
    await page.scope.selectConnection('connection');
    page.scope.selectStore('store');
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, page };
  }

  const csv = () => new File(['gtin,nombre,precio\n1,Cola,5'], 'productos.csv', { type: 'text/csv' });

  it('rejects unsupported and empty files without calling the API', async () => {
    const { page } = await setup();
    page.setFile(new File(['x'], 'foto.png', { type: 'image/png' }));
    expect(page.fileError()).toContain('Formato no permitido');
    page.setFile(new File([], 'vacio.csv'));
    expect(page.fileError()).toContain('vacío');
    expect(api.importFile).not.toHaveBeenCalled();
  });

  it('previews on selection, then commits only after confirmation', async () => {
    const { fixture, page } = await setup();
    page.setFile(csv());
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.importFile).toHaveBeenCalledWith('company', 'connection', 'products', expect.any(File),
      { storeId: 'store', commit: false, sync: true });
    expect(page.preview()?.valid).toBe(2);
    expect(fixture.nativeElement.textContent).toContain('todavía no se ha guardado nada');
    expect(fixture.nativeElement.textContent).toContain('El precio no es válido');

    api.importFile.mockResolvedValue({ ...preview, mode: 'commit', providerSync: { requested: true, published: 2, failed: 0, errorCodes: [] } });
    await page.confirm();
    fixture.detectChanges();
    expect(api.importFile).toHaveBeenLastCalledWith('company', 'connection', 'products', expect.any(File),
      { storeId: 'store', commit: true, sync: true });
    expect(page.result()?.mode).toBe('commit');
    expect(page.preview()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Importación completada');
  });

  it('switching type clears the current file and preview', async () => {
    const { fixture, page } = await setup();
    page.setFile(csv());
    await fixture.whenStable();
    page.setKind('labels');
    expect(page.file()).toBeNull();
    expect(page.preview()).toBeNull();
  });
});
