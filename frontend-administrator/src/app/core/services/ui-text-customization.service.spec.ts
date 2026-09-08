import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { UiTextCustomizationService } from './ui-text-customization.service';

describe('UiTextCustomizationService', () => {
  let service: UiTextCustomizationService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [UiTextCustomizationService]
    });

    service = TestBed.inject(UiTextCustomizationService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('prefers the override value over the base translation', async () => {
    const override = { id: '1', clave: 'navLabels', texto: 'Etiquetas personalizadas' };

    const promise = service.listScope({ empresaId: '11111111-1111-4111-8111-111111111111', portal: 'customer', idioma: 'es', modulo: 'labels' });

    const req = httpMock.expectOne((request) => request.url.includes('/ui-text-customizations'));
    req.flush({ success: true, data: [override] });

    const result = await promise;
    expect(result).toEqual([override]);

    const resolved = service.resolveText({
      baseCatalog: { navLabels: 'Labels' },
      overrides: { navLabels: 'Etiquetas personalizadas' },
      key: 'navLabels'
    });

    expect(resolved).toBe('Etiquetas personalizadas');
  });
});
