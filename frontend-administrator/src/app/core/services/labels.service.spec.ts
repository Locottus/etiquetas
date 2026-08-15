import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { LabelsService } from './labels.service';
import { API_BASE_URL } from '../config/api.config';

describe('LabelsService', () => {
  let service: LabelsService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule]
    });

    service = TestBed.inject(LabelsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('should create a label via POST', async () => {
    const payload = {
      productCode: 'FP-202',
      itemTitle: 'Nueva etiqueta',
      syncStatus: 'pendiente' as const
    };

    const response = {
      success: true,
      data: {
        id: '1',
        empresaId: null,
        empresaNombre: null,
        tiendaId: null,
        tiendaNombre: null,
        tiendaCodigo: null,
        syncStatus: 'pendiente',
        productCode: 'FP-202',
        productSku: null,
        itemTitle: 'Nueva etiqueta',
        promotionText: null,
        barCode: null,
        originalPrice: null,
        price: null,
        unitName: null,
        attrCategory: null,
        attrName: null,
        custFeature1: null,
        custFeature2: null,
        zkongStoreId: null,
        priceTagBarCode: null,
        fechaCreacion: '2024-01-01',
        fechaActualizacion: '2024-01-01',
        fechaSincronizacion: null
      }
    };

    const promise = service.create(payload);

    const req = httpMock.expectOne(`${API_BASE_URL}/labels`);
    expect(req.request.method).toBe('POST');
    req.flush(response);

    await expect(promise).resolves.toBeDefined();
  });
});
