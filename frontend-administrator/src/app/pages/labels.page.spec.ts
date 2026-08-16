import { ComponentFixture, TestBed } from '@angular/core/testing';
import * as XLSX from 'xlsx';
import { vi } from 'vitest';

import { LabelsPageComponent } from './labels.page';
import { LocalizationService } from '../core/services/localization.service';
import { LabelsService, type LabelRecord, type ZkongStoreRecord } from '../core/services/labels.service';
import { EmpresaService, type Empresa } from '../core/services/empresa.service';
import { StoreService, type StoreRecord } from '../core/services/store.service';

const COMPANY: Empresa = {
  id: 'empresa-1',
  nombre: 'Fast-Price.com',
  direccion: 'Direccion 1',
  telefono: '0000',
  paginaWeb: null,
  activo: true,
  fechaInicio: null,
  fechaExpiracion: null
};

const STORE: StoreRecord = {
  id: 'store-1',
  empresaId: 'empresa-1',
  empresaNombre: 'Fast-Price.com',
  nombre: 'Aldana',
  codigo: 'ALD',
  direccion: 'Piso 1',
  activo: true,
  fechaCreacion: '2026-08-15T00:00:00.000Z',
  fechaActualizacion: '2026-08-15T00:00:00.000Z'
};

const ZKONG_STORES: ZkongStoreRecord[] = [
  {
    storeId: 1760015968050,
    storeName: 'Aldana',
    externalStoreId: null,
    agencyId: null,
    merchantId: null,
    status: 1
  }
];

function createCanonicalLabel(overrides: Partial<LabelRecord> = {}): LabelRecord {
  return {
    id: overrides.id ?? 'label-1',
    empresaId: overrides.empresaId ?? COMPANY.id,
    empresaNombre: overrides.empresaNombre ?? COMPANY.nombre,
    tiendaId: overrides.tiendaId ?? STORE.id,
    tiendaNombre: overrides.tiendaNombre ?? STORE.nombre,
    tiendaCodigo: overrides.tiendaCodigo ?? STORE.codigo,
    syncStatus: overrides.syncStatus ?? 'pendiente',
    productCode: overrides.productCode ?? '816753723',
    productSku: overrides.productSku ?? '816753723',
    itemTitle: overrides.itemTitle ?? 'ZKONG 2.9 ESL-BWRY',
    promotionText: overrides.promotionText ?? 'Promocion',
    barCode: overrides.barCode ?? '816753723',
    originalPrice: overrides.originalPrice ?? '157.90',
    price: overrides.price ?? '157.90',
    unitName: overrides.unitName ?? 1,
    attrCategory: overrides.attrCategory ?? 'default',
    attrName: overrides.attrName ?? 'default',
    custFeature1: overrides.custFeature1 ?? COMPANY.nombre,
    custFeature2: overrides.custFeature2 ?? STORE.nombre,
    zkongStoreId: overrides.zkongStoreId ?? '1760015968050',
    priceTagBarCode: overrides.priceTagBarCode ?? '816753723',
    fechaCreacion: overrides.fechaCreacion ?? '2026-08-15T00:00:00.000Z',
    fechaActualizacion: overrides.fechaActualizacion ?? '2026-08-15T00:00:00.000Z',
    fechaSincronizacion: overrides.fechaSincronizacion ?? null
  };
}

function makeExcelFile(rows: Array<Record<string, unknown>>): File {
  const workbook = XLSX.utils.book_new();
  const worksheet = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Etiquetas');
  const content = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
  return new File([content], 'aprovisionamiento.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
}

describe('LabelsPageComponent provisioning flow', () => {
  let fixture: ComponentFixture<LabelsPageComponent>;
  let component: LabelsPageComponent;
  let labelsDb: LabelRecord[];

  const labelsServiceMock = {
    list: vi.fn(async (empresaId?: string | null) => {
      if (!empresaId) {
        return [...labelsDb];
      }
      return labelsDb.filter((label) => label.empresaId === empresaId);
    }),
    listLiveFromZkong: vi.fn(async (empresaId: string) => labelsDb.filter((label) => label.empresaId === empresaId)),
    create: vi.fn(async (payload: Partial<LabelRecord>) => createCanonicalLabel(payload as Partial<LabelRecord>)),
    update: vi.fn(async (_id: string, payload: Partial<LabelRecord>) => createCanonicalLabel(payload as Partial<LabelRecord>)),
    remove: vi.fn(async () => undefined),
    importFromExcel: vi.fn(async (rows: Array<Record<string, unknown>>) => {
      const row = rows[0] as Record<string, string>;
      const label = createCanonicalLabel({
        id: 'label-imported-1',
        productCode: row['productCode'],
        productSku: row['productSku'],
        itemTitle: row['itemTitle'],
        promotionText: row['promotionText'],
        barCode: row['barCode'],
        originalPrice: row['originalPrice'],
        price: row['price'],
        syncStatus: (row['syncStatus'] as LabelRecord['syncStatus']) || 'pendiente',
        zkongStoreId: row['zkongStoreId'],
        priceTagBarCode: row['priceTagBarCode'],
        tiendaId: STORE.id,
        tiendaNombre: STORE.nombre,
        tiendaCodigo: STORE.codigo
      });

      labelsDb = [label];
      return [label];
    }),
    listZkongStores: vi.fn(async () => ZKONG_STORES),
    runZkongDiagnostics: vi.fn(async () => null),
    startBulkSync: vi.fn(async () => ({
      jobId: 'job-1',
      status: 'queued',
      total: 1,
      createdAt: new Date().toISOString()
    })),
    getBulkSyncStatus: vi.fn(async () => ({
      id: 'job-1',
      status: 'completed',
      createdAt: new Date().toISOString(),
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      total: 1,
      processed: 1,
      successCount: 1,
      failCount: 0,
      results: []
    })),
    syncLocalFromZkong: vi.fn(async () => ({
      empresaId: COMPANY.id,
      tiendaId: null,
      storesProcessed: 1,
      processed: 0,
      created: 0,
      updated: 0,
      skipped: 0
    })),
    syncToZkong: vi.fn(async () => ({ success: true, message: 'Aprovisionada en ZKONG (code 10000)' }))
  };

  const empresaServiceMock = {
    list: vi.fn(async () => [COMPANY])
  };

  const storeServiceMock = {
    list: vi.fn(async () => [STORE])
  };

  beforeEach(async () => {
    labelsDb = [];
    vi.clearAllMocks();

    await TestBed.configureTestingModule({
      imports: [LabelsPageComponent],
      providers: [
        LocalizationService,
        { provide: LabelsService, useValue: labelsServiceMock },
        { provide: EmpresaService, useValue: empresaServiceMock },
        { provide: StoreService, useValue: storeServiceMock }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(LabelsPageComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('imports from Excel through UI and syncs imported label to ZKONG', async () => {
    const excelFile = makeExcelFile([
      {
        productCode: '816753723',
        productSku: '816753723',
        itemTitle: 'ZKONG 2.9 ESL-BWRY',
        promotionText: 'Carga desde UI',
        originalPrice: '157.90',
        price: '157.90',
        barCode: '816753723',
        syncStatus: 'pendiente',
        tienda: 'Aldana',
        zkongStoreId: '1760015968050',
        priceTagBarCode: '816753723',
        unitName: '1',
        attrCategory: 'default',
        attrName: 'default',
        custFeature1: 'Fast-Price.com',
        custFeature2: 'Aldana'
      }
    ]);

    const fileInput = fixture.nativeElement.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(fileInput, 'files', {
      value: [excelFile],
      configurable: true
    });

    fileInput.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect((component as any).importPreview().length).toBe(1);

    const confirmImportButton = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((button) => (button as HTMLButtonElement).textContent?.includes('Confirmar importacion')) as HTMLButtonElement;

    expect(confirmImportButton).toBeTruthy();

    confirmImportButton.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(labelsServiceMock.importFromExcel).toHaveBeenCalledTimes(1);

    const importCallRows = labelsServiceMock.importFromExcel.mock.calls[0][0] as Array<Record<string, unknown>>;
    expect(importCallRows[0]['productCode']).toBe('816753723');
    expect(importCallRows[0]['productSku']).toBe('816753723');
    expect(importCallRows[0]['itemTitle']).toBe('ZKONG 2.9 ESL-BWRY');

    const syncButton = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((button) => (button as HTMLButtonElement).textContent?.includes('Sincronizar')) as HTMLButtonElement;

    expect(syncButton).toBeTruthy();

    syncButton.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(labelsServiceMock.syncToZkong).toHaveBeenCalledTimes(1);
    const syncedLabel = labelsServiceMock.syncToZkong.mock.calls[0][0] as LabelRecord;
    expect(syncedLabel.id).toBe('label-imported-1');
    expect(syncedLabel.productCode).toBe('816753723');
    expect(syncedLabel.zkongStoreId).toBe('1760015968050');
    expect((component as any).syncStatuses()['label-imported-1']).toBe('Sincronizado');
    expect((component as any).syncDetails()['label-imported-1']).toContain('Aprovisionada en ZKONG');
  });
});
