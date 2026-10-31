import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { CompaniesComponent } from './companies.component';

describe('CompaniesComponent', () => {
  let http: HttpTestingController;
  const company = { id: 'c1', code: 'DAMAS', name: 'Damas', status: 'active' as const };

  beforeEach(async () => {
    localStorage.setItem('fast-price-v2.language', 'en');
    await TestBed.configureTestingModule({
      imports: [CompaniesComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()]
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  async function selectedCompany() {
    const fixture = TestBed.createComponent(CompaniesComponent);
    http.expectOne('/api/v2/admin/companies?status=all').flush({ companies: [company, { id: 'c2', code: 'OLD', name: 'Old', status: 'inactive' }] });
    await fixture.whenStable();
    const selecting = fixture.componentInstance.select(company);
    http.expectOne('/api/v2/admin/companies/c1/stores?status=all').flush({ stores: [{ id: 's1', code: 'S1', name: 'Centro', status: 'active' }] });
    http.expectOne('/api/v2/admin/companies/c1/products?search=&status=all&offset=0').flush({
      products: [
        { id: 'p1', storeId: 's1', storeName: 'Centro', sku: 'A1', gtin: '750', title: 'Arroz', price: 10, status: 'active', bound: false },
        { id: 'p2', storeId: 's1', storeName: 'Centro', sku: 'B1', gtin: '751', title: 'Bound', price: 5, status: 'active', bound: true }
      ], hasMore: true
    });
    await selecting;
    fixture.detectChanges();
    return fixture;
  }

  it('lists inactive companies too and requires a reason before deactivating a store', async () => {
    const fixture = await selectedCompany();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Old');
    expect(element.textContent).toContain('Inactive');

    const storeButton = element.querySelector<HTMLButtonElement>('button[aria-label="Deactivate Centro"]')!;
    storeButton.click();
    fixture.detectChanges();
    const confirm = () => [...element.querySelectorAll<HTMLButtonElement>('.status-confirm button')].find((button) => button.textContent?.trim() === 'Deactivate')!;
    expect(confirm().disabled).toBe(true);
    const reason = element.querySelector<HTMLTextAreaElement>('.status-confirm textarea')!;
    reason.value = 'Cierre definitivo';
    reason.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(confirm().disabled).toBe(false);
    confirm().click();

    const request = http.expectOne('/api/v2/admin/companies/c1/stores/s1/status');
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ active: false, reason: 'Cierre definitivo' });
    request.flush({ id: 's1', code: 'S1', name: 'Centro', status: 'inactive', changed: true });
    await fixture.whenStable();
    expect(fixture.componentInstance.stores()[0].status).toBe('inactive');
    expect(fixture.componentInstance.message()).toBe('Store deactivated.');
  });

  it('blocks deactivating bound products and explains in-flight work returned by the API', async () => {
    const fixture = await selectedCompany();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector<HTMLButtonElement>('button[aria-label="Deactivate Bound"]')!.disabled).toBe(true);

    const pending = fixture.componentInstance.changeCompany(company, { active: false, reason: 'cierre' });
    http.expectOne('/api/v2/admin/companies/c1/status').flush(
      { code: 'ENTITY_HAS_ACTIVE_WORK', title: 'busy', details: { imports: 1, pendingBindings: 2, activeBindings: 0 } },
      { status: 409, statusText: 'Conflict' }
    );
    await pending;
    expect(fixture.componentInstance.error()).toContain('1 imports, 2 pending bindings');
  });

  it('pages and filters products on the server', async () => {
    const fixture = await selectedCompany();
    fixture.componentInstance.setProductSearch('arroz');
    const next = fixture.componentInstance.searchProducts(50);
    http.expectOne('/api/v2/admin/companies/c1/products?search=arroz&status=all&offset=50').flush({ products: [], hasMore: false });
    await next;
    expect(fixture.componentInstance.productOffset()).toBe(50);
    fixture.componentInstance.setProductStatus('inactive');
    http.expectOne('/api/v2/admin/companies/c1/products?search=arroz&status=inactive&offset=0').flush({ products: [], hasMore: false });
  });
});
