import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AppShellComponent } from './app-shell.component';
import { BackendStatusService } from '../core/backend-status.service';
import { CustomerWorkspaceService } from '../core/customer-workspace.service';
import { V2AuthService } from '../auth/v2-auth.service';

describe('Customer AppShellComponent', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [AppShellComponent],
      providers: [
        {
          provide: BackendStatusService,
          useValue: {
            apiStatus: signal('online'),
            databaseStatus: signal('online'),
            aiAssistantAvailable: signal(false),
            aiAssistantSupportAvailable: signal(false),
            checkedAt: signal('10:30:00'),
            refresh: vi.fn()
          }
        },
        {
          provide: V2AuthService,
          useValue: {
            isAuthenticated: signal(true),
            isPlatformAdministrator: vi.fn().mockReturnValue(false),
            user: signal({ id: 'customer-1', email: 'customer@fast-price.local', displayName: 'Demo customer', role: 'customer', companyId: 'company-1', companyName: 'Demo Company' }),
            getToken: vi.fn().mockReturnValue('test-token'),
            logout: vi.fn()
          }
        },
        {
          provide: CustomerWorkspaceService,
          useValue: {
            company: signal({ id: 'company-1', code: 'DEMO', name: 'Demo Company' }),
            connections: signal([
              { id: 'connection-1', name: 'ZKONG demo', status: 'active', providerCode: 'zkong', providerName: 'ZKONG', providerEnabled: true, capabilities: { bindings: true } },
              { id: 'connection-2', name: 'ZKONG2 demo', status: 'active', providerCode: 'zkong2', providerName: 'ZKONG2 Simulator', providerEnabled: true, capabilities: { bindings: true } }
            ]),
            products: signal([
              { id: 'product-1', sku: 'SKU-1', gtin: 'GTIN-1', title: 'Demo product', price: 12.5, currency: 'USD' }
            ]),
            labels: signal([
              { id: 'label-1', displayCode: 'TAG-1', status: 'available', connectionId: 'connection-1', connectionName: 'ZKONG demo', providerCode: 'zkong', providerName: 'ZKONG', providerEnabled: true, storeName: 'Demo store', suggestedProductId: 'product-1', suggestedProductTitle: 'Demo product', bindingId: null, bindingStatus: null, boundProductId: null, boundProductTitle: null },
              { id: 'label-2', displayCode: 'TAG-2', status: 'available', connectionId: 'connection-2', connectionName: 'ZKONG2 demo', providerCode: 'zkong2', providerName: 'ZKONG2 Simulator', providerEnabled: true, storeName: 'Demo store', suggestedProductId: 'product-1', suggestedProductTitle: 'Demo product', bindingId: null, bindingStatus: null, boundProductId: null, boundProductTitle: null }
            ]),
            lastResults: signal([]),
            loading: signal(false),
            busy: signal(false),
            error: signal(null),
            syncState: signal(null), lastUnbindStatus: signal('unbound'), priceConflict: signal(null), refreshSync: vi.fn(), synchronizeLabels: vi.fn(), updatePrice: vi.fn(),
            pagination: signal(null), counts: signal(null), queryCatalog: vi.fn(), lookupCode: vi.fn(),
            load: vi.fn().mockResolvedValue(undefined),
            bind: vi.fn().mockResolvedValue(true),
            unbind: vi.fn().mockResolvedValue(true)
          }
        }
      ]
    }).compileComponents();
  });

  it('shows the assigned demo company and backend checks', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Demo Company');
    expect(text).toContain('online');
    expect(text).toContain('Workspace data');
    expect(text).toContain('2');
  });

  it('only offers the assistant when the backend advertises the experimental feature', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('AI assistant');
    TestBed.inject(BackendStatusService).aiAssistantAvailable.set(true);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('AI assistant');
  });

  it('shows the provider context for every label', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    fixture.componentInstance.setView('labels');
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('TAG-1');
    expect(text).toContain('ZKONG demo');
    expect(text).toContain('ZKONG2 Simulator');
  });

  it('submits a mixed-provider batch without choosing a connection in the UI', async () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    const component = fixture.componentInstance;
    const workspace = TestBed.inject(CustomerWorkspaceService);
    workspace.lastResults.set(['label-1', 'label-2'].map((labelId) => ({
      labelId, displayCode: labelId, connectionId: 'connection-1', connectionName: 'Demo',
      providerCode: 'zkong', providerName: 'ZKONG', status: 'succeeded'
    })));
    component.selectedProductId.set('product-1');
    component.toggleLabel('label-1', true);
    component.toggleLabel('label-2', true);

    await component.submitBinding();

    expect(workspace.bind).toHaveBeenCalledWith('product-1', ['label-1', 'label-2']);
    expect(component.selectedLabelIds()).toEqual([]);
  });

  it('preserves selected product and labels when the visible page changes', async () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    const component = fixture.componentInstance;
    const workspace = TestBed.inject(CustomerWorkspaceService);
    component.selectProduct('product-1');
    component.toggleLabel('label-1', true);
    workspace.products.set([]);
    workspace.labels.set([]);
    await component.submitBinding();
    expect(workspace.bind).toHaveBeenCalledWith('product-1', ['label-1']);
    expect(component.selectedConnections()).toBe(1);
  });

  it('retains unsuccessful selections instead of reporting complete success', async () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    const component = fixture.componentInstance;
    const workspace = TestBed.inject(CustomerWorkspaceService);
    workspace.lastResults.set([{
      labelId: 'label-1', displayCode: 'TAG-1', connectionId: 'connection-1', connectionName: 'Demo',
      providerCode: 'zkong', providerName: 'ZKONG', status: 'succeeded'
    }]);
    component.selectedProductId.set('product-1');
    component.toggleLabel('label-1', true);
    component.toggleLabel('label-2', true);
    await component.submitBinding();
    expect(component.selectedLabelIds()).toEqual(['label-2']);
    expect(component.bindNotice()).toBe(component.locale.t('partialBinding'));
  });

  it('filters labels by connection, provider and search without clearing selections', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    const component = fixture.componentInstance;
    component.toggleLabel('label-1', true);
    component.searchQuery.set('tag-2');
    component.providerFilter.set('zkong2');
    component.connectionFilter.set('connection-2');
    expect(component.filteredLabels().map((label) => label.id)).toEqual(['label-2']);
    expect(component.selectedLabelIds()).toEqual(['label-1']);
    component.clearFilters();
    expect(component.filteredLabels()).toHaveLength(2);
  });

  it('distinguishes pending and unavailable labels and prevents selecting either', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    const workspace = TestBed.inject(CustomerWorkspaceService);
    workspace.labels.update((labels) => labels.map((label, index) =>
      index === 0 ? { ...label, bindingStatus: 'pending' } : { ...label, providerEnabled: false }));
    const component = fixture.componentInstance;
    expect(component.labelState(workspace.labels()[0])).toBe('pending');
    expect(component.labelState(workspace.labels()[1])).toBe('unavailable');
    component.toggleLabel('label-1', true);
    component.toggleLabel('label-2', true);
    expect(component.selectedLabelIds()).toEqual([]);
  });

  it('does not bind labels when the connection lacks binding capability', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    const workspace = TestBed.inject(CustomerWorkspaceService);
    workspace.connections.update((connections) => connections.map((connection) => ({
      ...connection, capabilities: { bindings: false }
    })));
    fixture.componentInstance.toggleLabel('label-1', true);
    expect(fixture.componentInstance.selectedLabelIds()).toEqual([]);
  });

  it('honors server action flags and missing store mappings', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    const workspace = TestBed.inject(CustomerWorkspaceService);
    workspace.labels.update((labels) => labels.map((label, index) => index === 0 ? { ...label, storeMapped: false } : label));
    workspace.connections.update((connections) => connections.map((connection, index) =>
      index === 1 ? { ...connection, canBind: false } : connection));
    const component = fixture.componentInstance;
    component.toggleLabel('label-1', true);
    component.toggleLabel('label-2', true);
    expect(component.selectedLabelIds()).toEqual([]);
  });

  it('does not submit unbind when the server denies the lifecycle action', async () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    const workspace = TestBed.inject(CustomerWorkspaceService);
    workspace.labels.update((labels) => labels.map((label) => ({
      ...label, bindingId: 'binding-1', bindingStatus: 'active'
    })));
    workspace.connections.update((connections) => connections.map((connection) => ({
      ...connection, canUnbind: false, capabilities: { unbinding: true }
    })));
    await fixture.componentInstance.unbind('binding-1');
    expect(workspace.unbind).not.toHaveBeenCalled();
    expect(fixture.componentInstance.bindNotice()).toBe(fixture.componentInstance.locale.t('unbindUnavailable'));
  });

  it('releases mobile navigation when the viewport grows to desktop size', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    fixture.componentInstance.mobileMenuOpen.set(true);
    fixture.componentInstance.onViewportResize();
    expect(fixture.componentInstance.mobileMenuOpen()).toBe(false);
  });

  it('requires explicit disambiguation for the same code in different connections', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    const workspace = TestBed.inject(CustomerWorkspaceService);
    workspace.labels.update((labels) => labels.map((label) => ({ ...label, displayCode: 'SHARED' })));
    const component = fixture.componentInstance;
    component.captureCode('label', 'shared');
    expect(component.selectedLabelIds()).toEqual([]);
    expect(component.bindNotice()).toBe(component.locale.t('labelAmbiguous'));
    expect(component.labelCandidates().map((label) => label.id)).toEqual(['label-1', 'label-2']);
    component.connectionFilter.set('connection-2');
    component.captureCode('label', 'shared');
    expect(component.selectedLabelIds()).toEqual(['label-2']);
    expect(component.labelCandidates()).toEqual([]);
  });

  it('lets the user pick one of several matching labels from the candidate list', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    const workspace = TestBed.inject(CustomerWorkspaceService);
    workspace.labels.update((labels) => labels.map((label) => ({ ...label, displayCode: 'SHARED' })));
    const component = fixture.componentInstance;
    component.setView('bindings');
    component.captureCode('label', 'SHARED');
    fixture.detectChanges();
    const rows = (fixture.nativeElement as HTMLElement).querySelectorAll('.candidate-row');
    expect(rows).toHaveLength(2);
    expect(rows[1].textContent).toContain('ZKONG2 demo');
    rows[1].querySelector<HTMLButtonElement>('button')!.click();
    expect(component.selectedLabelIds()).toEqual(['label-2']);
    expect(component.labelCandidates()).toEqual([]);
  });

  it('keeps remote product matches from other pages as choices with their store', async () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    const workspace = TestBed.inject(CustomerWorkspaceService);
    const component = fixture.componentInstance;
    workspace.pagination.set({ pageSize: 50, products: { offset: 0, hasMore: true, nextOffset: 50 }, labels: { offset: 0, hasMore: false, nextOffset: null } });
    const matches = [
      { id: 'remote-1', sku: 'X', gtin: '750', title: 'Leche', price: 1, currency: 'USD', storeId: 's1', storeName: 'Centro' },
      { id: 'remote-2', sku: 'X', gtin: '750', title: 'Leche', price: 1.2, currency: 'USD', storeId: 's2', storeName: 'Norte' }
    ];
    vi.mocked(workspace.lookupCode).mockResolvedValue({ products: matches, labels: [] } as never);
    component.setView('bindings');
    component.captureCode('product', '750');
    await vi.waitFor(() => expect(component.productCandidates()).toHaveLength(2));
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.candidate-panel')?.textContent).toContain('Norte');
    component.chooseProductCandidate(component.productCandidates()[1]);
    expect(component.selectedProductId()).toBe('remote-2');
    expect(component.pinnedProduct()?.storeName).toBe('Norte');
  });

  it('shows every selected label, also from other pages, and removes them one by one', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    const workspace = TestBed.inject(CustomerWorkspaceService);
    const component = fixture.componentInstance;
    component.selectProduct('product-1');
    component.toggleLabel('label-1', true);
    component.toggleLabel('label-2', true);
    workspace.labels.set([]);
    workspace.products.set([]);
    component.setView('bindings');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelectorAll('.selection-chips .chip')).toHaveLength(3);
    element.querySelector<HTMLButtonElement>('button[aria-label$="TAG-1"]')!.click();
    fixture.detectChanges();
    expect(component.selectedLabelIds()).toEqual(['label-2']);
    element.querySelector<HTMLButtonElement>('.chip-product button')!.click();
    expect(component.selectedProductId()).toBe('');
  });

  it('restores the last view and filters for the same user only', () => {
    const first = TestBed.createComponent(AppShellComponent);
    first.componentInstance.setView('labels');
    first.componentInstance.searchQuery.set('tag-2');
    first.componentInstance.statusFilter.set('available');
    first.detectChanges();
    first.destroy();

    const again = TestBed.createComponent(AppShellComponent);
    expect(again.componentInstance.activeView()).toBe('labels');
    expect(again.componentInstance.searchQuery()).toBe('tag-2');
    expect(again.componentInstance.statusFilter()).toBe('available');
    again.destroy();

    const auth = TestBed.inject(V2AuthService) as unknown as { user: { set(value: unknown): void } };
    auth.user.set({ id: 'customer-2', email: 'other@x', displayName: 'Other', role: 'customer', companyId: 'company-1', companyName: 'Demo Company' });
    const otherUser = TestBed.createComponent(AppShellComponent);
    expect(otherUser.componentInstance.activeView()).toBe('overview');
    expect(otherUser.componentInstance.searchQuery()).toBe('');
  });

  it('clears a previously selected product when a scanned product is unknown', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    const component = fixture.componentInstance;
    component.captureCode('product', 'SKU-1');
    expect(component.selectedProductId()).toBe('product-1');
    component.captureCode('product', 'wrong');
    expect(component.selectedProductId()).toBe('');
    expect(component.bindNotice()).toBe(component.locale.t('productMissing'));
  });

  it('enforces the backend batch limit before submitting', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    const workspace = TestBed.inject(CustomerWorkspaceService);
    const template = workspace.labels()[0];
    workspace.labels.set(Array.from({ length: 21 }, (_, index) => ({ ...template, id: `label-${index}` })));
    for (const label of workspace.labels()) fixture.componentInstance.toggleLabel(label.id, true);
    expect(fixture.componentInstance.selectedLabelIds()).toHaveLength(20);
    expect(fixture.componentInstance.bindNotice()).toBe(fixture.componentInstance.locale.t('batchLimit'));
  });

  it('shows loading and errors on the overview, not only on operation views', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    const workspace = TestBed.inject(CustomerWorkspaceService);
    workspace.error.set('Request failed');
    workspace.loading.set(true);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('Request failed');
    expect(element.querySelector('.workspace-feedback[role="status"]')?.textContent)
      .toContain(fixture.componentInstance.locale.t('loading'));
    expect(element.querySelector('[aria-current="page"]')?.textContent).toContain('Overview');
  });

  it('renders large inventories in increments of 50', () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    const workspace = TestBed.inject(CustomerWorkspaceService);
    const template = workspace.labels()[0];
    workspace.labels.set(Array.from({ length: 70 }, (_, index) => ({ ...template, id: `label-${index}` })));
    fixture.componentInstance.setView('labels');
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('.label-row')).toHaveLength(50);
    fixture.componentInstance.showMore();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('.label-row')).toHaveLength(70);
  });

  it('shows an explicit bind action and identifies each unbind target', () => {
    const workspace = TestBed.inject(CustomerWorkspaceService);
    workspace.labels.update((labels) => labels.map((label, index) => index === 0
      ? { ...label, bindingId: 'binding-1', bindingStatus: 'active' }
      : label));
    const fixture = TestBed.createComponent(AppShellComponent);
    const component = fixture.componentInstance;
    component.setView('bindings');
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.bind-button')?.textContent).toContain(component.locale.t('bindSelected'));
    expect(element.querySelector('.active-bindings .unbind-button')?.getAttribute('aria-label'))
      .toBe(`${component.locale.t('unbind')} TAG-1`);
  });
});