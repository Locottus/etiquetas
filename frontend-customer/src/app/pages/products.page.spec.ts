import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { AuthService } from '../core/services/auth.service';
import { ArticleService, type ArticleRecord } from '../core/services/article.service';
import { FieldVisibilityService } from '../core/services/field-visibility.service';
import { LabelsService, type LabelRecord } from '../core/services/labels.service';
import { LocalizationService } from '../core/services/localization.service';
import { StoreService, type StoreRecord } from '../core/services/store.service';
import { TemplateService, type TemplateRecord } from '../core/services/template.service';
import { ProductsPageComponent } from './products.page';

const COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const STORE_ID = '22222222-2222-4222-8222-222222222222';
const LABEL_ID = '33333333-3333-4333-8333-333333333333';

function article(productCode: string, itemTitle: string): ArticleRecord {
  return {
    id: productCode,
    empresaId: COMPANY_ID,
    empresaNombre: 'Demo',
    productCode,
    productSku: productCode,
    itemTitle,
    promotionText: null,
    barCode: productCode,
    originalPrice: '10',
    price: '9',
    unitName: null,
    attrCategory: null,
    attrName: null,
    custFeature1: null,
    custFeature2: null,
    custFeature3: null,
    custFeature4: null,
    custFeature5: null,
    custFeature6: null,
    custFeature7: null,
    custFeature8: null,
    custFeature9: null,
    custFeature10: null,
    custFeature11: null,
    custFeature12: null,
    syncStatus: 'sincronizado',
    zkongStoreId: '1584608946868',
    priceTagBarCode: null,
    activo: true
  };
}

describe('ProductsPageComponent multi-product combo', () => {
  const products = [
    article('000', 'AUMENTO DE CAPACIDAD 128 GB'),
    article('022241', 'CHOCORISAS COOKIE CHOCO FRESA 12')
  ];
  const store: StoreRecord = {
    id: STORE_ID,
    empresaId: COMPANY_ID,
    empresaNombre: 'Demo',
    nombre: 'Main store',
    codigo: 'MAIN',
    direccion: null,
    activo: true,
    zkongStoreId: '1584608946868'
  };
  const template: TemplateRecord = {
    id: 'template-local',
    empresaId: COMPANY_ID,
    tiendaId: STORE_ID,
    zkongStoreId: '1584608946868',
    templateId: 1523,
    templateName: 'Two products',
    sceneNumber: 4,
    templateSize: '2.13',
    resolution: '250*122',
    itemNum: 2,
    isEnable: 1,
    activo: true
  };
  const label: LabelRecord = {
    id: LABEL_ID,
    empresaId: COMPANY_ID,
    tiendaId: STORE_ID,
    syncStatus: 'sincronizado',
    productCode: '000',
    productSku: '000',
    itemTitle: 'AUMENTO DE CAPACIDAD 128 GB',
    barCode: '000',
    zkongStoreId: '1584608946868',
    priceTagBarCode: '100005939'
  };

  const bindMultiProductTemplate = vi.fn(async (payload: {
    labelId: string;
    templateId: number;
    priceTagCode: string;
    productCodes: string[];
  }) => ({
    labelId: payload.labelId,
    templateId: payload.templateId,
    templateName: template.templateName,
    sceneNumber: 4,
    productCodes: payload.productCodes
  }));

  beforeEach(async () => {
    bindMultiProductTemplate.mockClear();

    await TestBed.configureTestingModule({
      imports: [ProductsPageComponent],
      providers: [
        {
          provide: AuthService,
          useValue: {
            currentEmpresa: signal({ id: COMPANY_ID, nombre: 'Demo', zkongStoreId: '1584608946868' }),
            getToken: () => 'token'
          }
        },
        {
          provide: ArticleService,
          useValue: {
            list: vi.fn(async () => products)
          }
        },
        {
          provide: StoreService,
          useValue: {
            list: vi.fn(async () => [store])
          }
        },
        {
          provide: LabelsService,
          useValue: {
            list: vi.fn(async () => [label])
          }
        },
        {
          provide: TemplateService,
          useValue: {
            list: vi.fn(async () => [template]),
            syncMultiProductTemplates: vi.fn(),
            bindMultiProductTemplate
          }
        },
        {
          provide: FieldVisibilityService,
          useValue: {
            list: vi.fn(async () => ({ multiProductCombo: true }))
          }
        },
        {
          provide: LocalizationService,
          useValue: {
            t: (key: string) => key,
            currentLanguage: () => 'en',
            loadOverridesForScope: vi.fn(async () => undefined)
          }
        }
      ]
    }).compileComponents();
  });

  it('prepares an ordered example and binds two existing products', async () => {
    const fixture = TestBed.createComponent(ProductsPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const component = fixture.componentInstance as unknown as {
      prepareComboExample(): Promise<void>;
      bindCombo(): Promise<void>;
      comboProductCodes(): string[];
      selectedComboTemplateId(): number | null;
      selectedComboLabelId(): string | null;
    };

    await component.prepareComboExample();

    expect(component.comboProductCodes()).toEqual(['000', '022241']);
    expect(component.selectedComboTemplateId()).toBe(1523);
    expect(component.selectedComboLabelId()).toBe(LABEL_ID);

    await component.bindCombo();

    expect(bindMultiProductTemplate).toHaveBeenCalledWith(expect.objectContaining({
      labelId: LABEL_ID,
      templateId: 1523,
      priceTagCode: '100005939',
      productCodes: ['000', '022241']
    }));
  });
});