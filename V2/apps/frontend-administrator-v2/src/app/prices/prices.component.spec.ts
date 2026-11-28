import { TestBed } from '@angular/core/testing';
import { PricingService } from '../core/pricing.service';
import { ProviderConnectionsService } from '../core/provider-connections.service';
import { PricesComponent } from './prices.component';

describe('PricesComponent price lists', () => {
  const company = { id: 'company-1', code: 'ACME', name: 'Acme' };
  const createdList = {
    id: 'list-1', companyId: company.id, name: 'Tienda ESL', description: null,
    currency: 'USD', status: 'inactive' as const, items: [], assignments: []
  };

  const companiesApi = {
    companies: vi.fn().mockResolvedValue({ companies: [company] }),
    stores: vi.fn().mockResolvedValue({ stores: [{ id: 'store-1', code: 'S1', name: 'Centro' }] })
  };
  const pricingApi = {
    prices: vi.fn().mockResolvedValue({ prices: [] }),
    promotions: vi.fn().mockResolvedValue({ promotions: [] }),
    priceLists: vi.fn().mockResolvedValue({ priceLists: [createdList] }),
    publicationEvents: vi.fn().mockResolvedValue({ events: [] }),
    scheduled: vi.fn().mockResolvedValue({ schedules: [] }),
    products: vi.fn().mockResolvedValue({ products: [] }),
    createPriceList: vi.fn().mockResolvedValue({ priceList: createdList }),
    createPriceListItem: vi.fn().mockResolvedValue({ item: { id: 'item-1' } }),
    createPriceListAssignment: vi.fn().mockResolvedValue({ assignment: { id: 'assignment-1' } })
  };

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      imports: [PricesComponent],
      providers: [
        { provide: ProviderConnectionsService, useValue: companiesApi },
        { provide: PricingService, useValue: pricingApi }
      ]
    });
  });

  it('creates a draft list, then creates product and store/channel assignments', async () => {
    const fixture = TestBed.createComponent(PricesComponent);
    await fixture.whenStable();
    const component = fixture.componentInstance;

    component.priceListForm.setValue({ name: ' Tienda ESL ', description: '', currency: 'usd' });
    await component.createPriceList();
    expect(pricingApi.createPriceList).toHaveBeenCalledWith(company.id, {
      name: 'Tienda ESL', description: null, currency: 'USD'
    });
    expect(component.priceListItemForm.controls.priceListId.value).toBe(createdList.id);
    expect(component.priceListAssignmentForm.controls.priceListId.value).toBe(createdList.id);

    component.priceListItemForm.setValue({
      priceListId: createdList.id, productId: 'product-1', storeId: 'store-1',
      amount: '7.50', priceType: 'regular', effectiveFrom: '', effectiveTo: '', priority: 500
    });
    await component.createPriceListItem();
    expect(pricingApi.createPriceListItem).toHaveBeenCalledWith(company.id, createdList.id, {
      productId: 'product-1', storeId: 'store-1', amount: '7.50',
      priceType: 'regular', effectiveFrom: undefined, effectiveTo: null, priority: 500
    });

    component.priceListAssignmentForm.setValue({
      priceListId: createdList.id, storeId: 'store-1', channel: 'ESL', priority: 100
    });
    await component.createPriceListAssignment();
    expect(pricingApi.createPriceListAssignment).toHaveBeenCalledWith(company.id, createdList.id, {
      storeId: 'store-1', channel: 'esl', priority: 100
    });
    expect(component.error()).toBeNull();
  });

  it('does not activate a list until it has an active item and assignment', () => {
    const fixture = TestBed.createComponent(PricesComponent);
    expect(fixture.componentInstance.canActivatePriceList(createdList)).toBe(false);
    expect(fixture.componentInstance.canActivatePriceList({
      ...createdList,
      items: [{
        id: 'item-1', productId: 'product-1', productTitle: 'Producto',
        storeId: null, storeName: null, priceType: 'regular', amount: '1.0000',
        effectiveFrom: '2026-01-01T00:00:00.000Z', effectiveTo: null, isActive: true, priority: 100
      }],
      assignments: [{
        id: 'assignment-1', storeId: 'store-1', channel: 'esl', priority: 100, status: 'active'
      }]
    })).toBe(true);
  });
});
