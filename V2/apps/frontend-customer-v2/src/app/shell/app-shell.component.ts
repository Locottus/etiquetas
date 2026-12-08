import { afterRenderEffect, Component, computed, DestroyRef, effect, ElementRef, HostListener, inject, signal, untracked, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import {
  LucideActivity,
  LucideCircleUserRound,
  LucideLink2,
  LucideLayoutDashboard,
  LucideLogOut,
  LucidePackage,
  LucideRefreshCw,
  LucideScanLine,
  LucideSave,
  LucideChevronLeft, LucideChevronRight
} from '@lucide/angular';
import { BackendStatusService } from '../core/backend-status.service';
import { CustomerLabel, CustomerProduct, CustomerWorkspaceService } from '../core/customer-workspace.service';
import { V2AuthService } from '../auth/v2-auth.service';
import { LoginComponent } from '../auth/login.component';
import { BarcodeScannerComponent } from '../scanner/barcode-scanner.component';
import { LocalizationService } from '../core/localization.service';
import { ViewStateService } from '../core/view-state.service';
import { AssistantComponent } from '../assistant/assistant.component';
import { NotificationPreferencesComponent } from '../notifications/notification-preferences.component';

type CustomerView = 'overview' | 'products' | 'labels' | 'bindings' | 'notifications';
type CaptureTarget = 'product' | 'label';
interface PersistedView { view: CustomerView; search: string; provider: string; connection: string; state: string }
const VIEWS: CustomerView[] = ['overview', 'products', 'labels', 'bindings', 'notifications'];

@Component({
  selector: 'app-root',
  imports: [
    NgTemplateOutlet,
    LucideActivity,
    LucideCircleUserRound,
    LucideLink2,
    LucideLayoutDashboard,
    LucidePackage,
    LucideRefreshCw,
    LucideScanLine,
    LucideLogOut,
    LucideSave,
    LucideChevronLeft, LucideChevronRight,
    LoginComponent,
    BarcodeScannerComponent,
    AssistantComponent,
    NotificationPreferencesComponent
  ],
  templateUrl: './app-shell.component.html',
  styleUrl: './app-shell.component.css'
})
export class AppShellComponent {
  readonly status: BackendStatusService;
  readonly workspace: CustomerWorkspaceService;
  readonly auth: V2AuthService;
  readonly locale = inject(LocalizationService);
  readonly activeView = signal<CustomerView>('overview');
  readonly mobileMenuOpen = signal(false);
  readonly assistantOpen = signal(false);
  readonly selectedSupportCompanyId = signal('');
  readonly selectedProductId = signal('');
  readonly selectedLabelIds = signal<string[]>([]);
  readonly selectedProduct = signal<CustomerProduct | null>(null);
  readonly selectedLabels = signal<CustomerLabel[]>([]);
  readonly scannedLabels = signal<CustomerLabel[]>([]);
  readonly productCandidates = signal<CustomerProduct[]>([]);
  readonly labelCandidates = signal<CustomerLabel[]>([]);
  private readonly viewState = inject(ViewStateService);
  private viewStateReady = false;
  private queryTimer: ReturnType<typeof setTimeout> | null = null;
  private scanVersion = 0;
  readonly bindNotice = signal<string | null>(null);
  readonly scanTarget = signal<CaptureTarget | null>(null);
  readonly scannedProductCode = signal('');
  readonly scannedLabelCode = signal('');
  readonly searchQuery = signal('');
  readonly providerFilter = signal('');
  readonly connectionFilter = signal('');
  readonly statusFilter = signal('');
  readonly displayLimit = signal(50);
  readonly priceDrafts = signal<Partial<Record<string, string>>>({});
  readonly pinnedProduct = computed(() => this.selectedProduct() && !this.workspace.products().some((product) => product.id === this.selectedProduct()?.id) ? this.selectedProduct() : null);
  private readonly destroyRef = inject(DestroyRef);
  private readonly navigation = viewChild<ElementRef<HTMLElement>>('navigation');
  private readonly menuButton = viewChild<ElementRef<HTMLButtonElement>>('menuButton');
  private readonly content = viewChild<ElementRef<HTMLElement>>('content');
  private restoreMenuFocus = false;
  private focusContent = false;
  readonly providers = computed(() => [...new Map(this.workspace.connections().map((connection) =>
    [connection.providerCode, connection.providerName])).entries()]);
  readonly filteredProducts = computed(() => {
    const query = this.searchQuery().trim().toLocaleLowerCase();
    return this.workspace.products().filter((product) =>
      [product.title, product.sku, product.gtin].some((value) => value?.toLocaleLowerCase().includes(query)));
  });
  readonly filteredLabels = computed(() => {
    const query = this.searchQuery().trim().toLocaleLowerCase();
    return this.workspace.labels().filter((label) =>
      (!this.providerFilter() || label.providerCode === this.providerFilter()) &&
      (!this.connectionFilter() || label.connectionId === this.connectionFilter()) &&
      (!this.statusFilter() || this.labelState(label) === this.statusFilter()) &&
      [label.displayCode, label.connectionName, label.providerName, label.storeName,
        label.boundProductTitle, label.suggestedProductTitle].some((value) => value?.toLocaleLowerCase().includes(query)));
  });
  readonly selectedConnections = computed(() => new Set([...this.workspace.labels(), ...this.selectedLabels()]
    .filter((label) => this.selectedLabelIds().includes(label.id)).map((label) => label.connectionId)).size);
  readonly selectedLabelItems = computed(() => {
    const known = new Map([...this.workspace.labels(), ...this.scannedLabels(), ...this.selectedLabels()].map((label) => [label.id, label]));
    return this.selectedLabelIds().map((id) => known.get(id)).filter((label): label is CustomerLabel => !!label);
  });

  constructor(status: BackendStatusService, workspace: CustomerWorkspaceService, auth: V2AuthService) {
    this.status = status;
    this.workspace = workspace;
    this.auth = auth;
    let checking = false;
    const timer = setInterval(async () => {
      if (checking || !this.auth.isAuthenticated() || !this.workspace.syncState()?.pending || this.workspace.busy() || this.workspace.loading()) return;
      checking = true;
      try { await this.workspace.refreshSync(this.supportCompanyScope()); } finally { checking = false; }
    }, 3000);
    this.destroyRef.onDestroy(() => { clearInterval(timer); if (this.queryTimer) clearTimeout(this.queryTimer); });
    afterRenderEffect(() => {
      this.activeView();
      if (this.mobileMenuOpen()) {
        this.navigation()?.nativeElement.querySelector<HTMLButtonElement>('button')?.focus();
      } else if (this.restoreMenuFocus) {
        this.menuButton()?.nativeElement.focus();
        this.restoreMenuFocus = false;
      } else if (this.focusContent) {
        this.content()?.nativeElement.focus();
        this.focusContent = false;
      }
    });
    if (this.auth.isAuthenticated()) this.initializeWorkspace();
    effect(() => {
      const state: PersistedView = { view: this.activeView(), search: this.searchQuery(), provider: this.providerFilter(), connection: this.connectionFilter(), state: this.statusFilter() };
      if (untracked(() => this.viewStateReady && this.auth.isAuthenticated())) this.viewState.write(this.viewScope(), state);
    });
  }

  private viewScope(): string {
    return this.isPlatformAdministrator() ? `support.${this.selectedSupportCompanyId() || 'none'}` : 'workspace';
  }

  private restoreViewState(): void {
    const saved = this.viewState.read<PersistedView>(this.viewScope());
    if (saved && VIEWS.includes(saved.view as CustomerView)) {
      this.activeView.set(saved.view as CustomerView);
      this.searchQuery.set(typeof saved.search === 'string' ? saved.search.slice(0, 100) : '');
      this.providerFilter.set(typeof saved.provider === 'string' ? saved.provider : '');
      this.connectionFilter.set(typeof saved.connection === 'string' ? saved.connection : '');
      this.statusFilter.set(typeof saved.state === 'string' ? saved.state : '');
    }
    this.viewStateReady = true;
  }

  private hasFilters(): boolean {
    return !!(this.searchQuery() || this.providerFilter() || this.connectionFilter() || this.statusFilter());
  }

  setView(view: CustomerView): void {
    if (this.isPlatformAdministrator() && !this.selectedSupportCompanyId()) return;
    this.focusContent = true;
    this.activeView.set(view);
    this.mobileMenuOpen.set(false);
    this.clearFilters();
  }

  closeNavigation(): void {
    this.restoreMenuFocus = true;
    this.mobileMenuOpen.set(false);
  }

  @HostListener('window:resize')
  onViewportResize(): void {
    if (window.innerWidth > 640 && this.mobileMenuOpen()) {
      this.focusContent = true;
      this.mobileMenuOpen.set(false);
    }
  }

  trapNavigation(event: KeyboardEvent): void {
    if (!this.mobileMenuOpen() || event.key !== 'Tab') return;
    const buttons = Array.from(this.navigation()?.nativeElement.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []);
    const target = event.target;
    if ((event.shiftKey && target === buttons[0]) || (!event.shiftKey && target === buttons.at(-1))) {
      event.preventDefault();
      (event.shiftKey ? buttons.at(-1) : buttons[0])?.focus();
    }
  }

  clearFilters(): void {
    this.searchQuery.set('');
    this.providerFilter.set('');
    this.connectionFilter.set('');
    this.statusFilter.set('');
    this.displayLimit.set(50);
    this.catalogChanged(false);
  }

  showMore(): void {
    if (this.workspace.pagination()) { this.changePage(1); return; }
    this.displayLimit.update((limit) => limit + 50);
  }

  catalogChanged(debounce = true): void {
    if (this.queryTimer) clearTimeout(this.queryTimer);
    if (!this.workspace.pagination() || ['overview', 'notifications'].includes(this.activeView())) return;
    if (debounce) this.queryTimer = setTimeout(() => this.changePage(0), 300);
    else this.changePage(0);
  }

  changePage(direction: number): void {
    const kind = this.activeView() === 'products' ? 'products' : 'labels';
    const pagination = this.workspace.pagination();
    if (!pagination || this.workspace.busy()) return;
    const offset = direction === 0 ? 0 : Math.max(0, pagination[kind].offset + direction * pagination.pageSize);
    void this.workspace.queryCatalog(kind, this.catalogFilters(), this.supportCompanyScope(), offset);
  }
  currentPage() { const pagination = this.workspace.pagination(); return pagination ? pagination[this.activeView() === 'products' ? 'products' : 'labels'] : null; }
  pageNumber(): number { return Math.floor((this.currentPage()?.offset ?? 0) / (this.workspace.pagination()?.pageSize ?? 50)) + 1; }
  totalProducts(): number { return this.workspace.counts()?.products ?? this.workspace.products().length; }
  totalLabels(): number { return this.workspace.counts()?.labels ?? this.workspace.labels().length; }
  clearLabelSelection(): void { this.selectedLabelIds.set([]); this.selectedLabels.set([]); }
  clearProductSelection(): void { this.selectedProductId.set(''); this.selectedProduct.set(null); }

  chooseProductCandidate(product: CustomerProduct): void {
    this.selectedProduct.set(product);
    this.selectedProductId.set(product.id);
    this.productCandidates.set([]);
    this.bindNotice.set(`${this.locale.t('productFound')}: ${product.title}`);
  }

  chooseLabelCandidate(label: CustomerLabel): void {
    if (!this.canBindLabel(label)) {
      this.bindNotice.set(this.locale.t('labelUnavailable'));
      return;
    }
    this.scannedLabels.update((labels) => labels.some((entry) => entry.id === label.id) ? labels : [...labels, label]);
    this.toggleLabel(label.id, true);
    this.labelCandidates.set([]);
    this.bindNotice.set(`${this.locale.t('labelSelected')}: ${label.displayCode} · ${label.providerName}`);
  }

  unbindCandidate(label: CustomerLabel): void {
    if (!label.bindingId || !this.canUnbindLabel(label)) return;
    this.labelCandidates.set([]);
    void this.unbind(label.bindingId);
  }

  private catalogFilters() { return { search: this.searchQuery(), providerCode: this.providerFilter(), connectionId: this.connectionFilter(), state: this.statusFilter() }; }

  canBindLabel(label: CustomerLabel): boolean {
    const connection = this.workspace.connections().find((entry) => entry.id === label.connectionId);
    return label.status === 'available' && !label.bindingStatus && label.storeMapped !== false && label.providerEnabled && !!connection && connection.canBind !== false &&
      connection.status === 'active' && connection.providerEnabled && connection.capabilities['bindings'] === true;
  }

  canUnbindLabel(label: CustomerLabel): boolean {
    const connection = this.workspace.connections().find((entry) => entry.id === label.connectionId);
    return !label.unbindPending && label.bindingStatus === 'active' && !!label.bindingId && !!connection && connection.canUnbind !== false &&
      connection.status === 'active' && connection.providerEnabled && connection.capabilities['unbinding'] === true;
  }

  labelState(label: CustomerLabel): string {
    if (label.unbindPending) return 'pending';
    if (label.bindingStatus === 'active') return 'bound';
    if (label.bindingStatus) return 'pending';
    return this.canBindLabel(label) ? 'available' : 'unavailable';
  }

  refresh(): void {
    void this.status.refresh();
    if (this.auth.isAuthenticated()) this.initializeWorkspace();
  }

  selectProduct(productId: string): void {
    this.selectedProductId.set(productId);
    this.selectedProduct.set(this.workspace.products().find((product) => product.id === productId) ?? null);
  }

  toggleLabel(labelId: string, selected: boolean): void {
    const label = [...this.workspace.labels(), ...this.scannedLabels(), ...this.selectedLabels()].find((entry) => entry.id === labelId);
    if (this.workspace.busy() || this.workspace.loading() || (selected && (!label || !this.canBindLabel(label)))) return;
    if (selected && !this.selectedLabelIds().includes(labelId) && this.selectedLabelIds().length >= 20) {
      this.bindNotice.set(this.locale.t('batchLimit'));
      return;
    }
    this.selectedLabelIds.update((current) =>
      selected
        ? current.includes(labelId) ? current : [...current, labelId]
        : current.filter((id) => id !== labelId)
    );
      this.selectedLabels.update((labels) => selected && label ? [...labels.filter((entry) => entry.id !== labelId), label] : labels.filter((entry) => entry.id !== labelId));
  }

  async submitBinding(): Promise<void> {
    const productId = this.selectedProductId();
    const labelIds = this.selectedLabelIds();
    const companyId = this.supportCompanyScope();
    if (this.workspace.busy() || this.workspace.loading()) return;
    this.bindNotice.set(null);
    if (!(this.workspace.products().some((product) => product.id === productId) || this.selectedProduct()?.id === productId) || labelIds.length === 0 || labelIds.length > 20 ||
      labelIds.some((id) => ![...this.workspace.labels(), ...this.selectedLabels()].some((label) => label.id === id && this.canBindLabel(label))) ||
      (this.isPlatformAdministrator() && !companyId)) {
      this.bindNotice.set(this.locale.t('selectionHelp'));
      return;
    }

    const succeeded = companyId
      ? await this.workspace.bind(productId, labelIds, companyId)
      : await this.workspace.bind(productId, labelIds);
    if (succeeded) {
      const successfulIds = new Set(this.workspace.lastResults()
        .filter((result) => result.status === 'succeeded').map((result) => result.labelId));
      this.selectedLabelIds.set(labelIds.filter((id) => !successfulIds.has(id)));
      this.selectedLabels.update((labels) => labels.filter((label) => !successfulIds.has(label.id)));
      this.bindNotice.set(successfulIds.size === labelIds.length
        ? `${successfulIds.size} ${this.locale.t('bindingSuccess')}`
        : this.locale.t('partialBinding'));
    }
  }

  async unbind(bindingId: string): Promise<void> {
    if (this.workspace.busy() || this.workspace.loading()) return;
    const label = [...this.workspace.labels(), ...this.scannedLabels(), ...this.labelCandidates()].find((entry) => entry.bindingId === bindingId);
    if (!label || !this.canUnbindLabel(label)) {
      this.bindNotice.set(this.locale.t('unbindUnavailable'));
      return;
    }
    this.bindNotice.set(null);
    const companyId = this.supportCompanyScope();
    const succeeded = companyId
      ? await this.workspace.unbind(bindingId, companyId)
      : await this.workspace.unbind(bindingId);
    if (succeeded) this.bindNotice.set(this.locale.t(this.workspace.lastUnbindStatus() === 'pending' ? 'pending' : 'unbindSuccess'));
  }

  synchronizeLabels(): void {
    void this.workspace.synchronizeLabels(this.supportCompanyScope());
  }

  exportProducts(): void {
    void this.workspace.downloadExport('products', this.supportCompanyScope());
  }

  exportLabels(): void {
    void this.workspace.downloadExport('labels', this.supportCompanyScope());
  }

  setPriceDraft(productId: string, value: string): void {
    this.priceDrafts.update((drafts) => ({ ...drafts, [productId]: value }));
  }

  validPriceDraft(product: CustomerProduct): boolean {
    const value = this.priceDrafts()[product.id];
    return value !== undefined && value.trim() !== '' && Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 9999999 && Number(value) !== product.price;
  }

  async savePrice(product: CustomerProduct): Promise<void> {
    if (!this.validPriceDraft(product)) return;
    if (await this.workspace.updatePrice(product.id, Number(this.priceDrafts()[product.id]), this.supportCompanyScope(), product.price)) {
      this.priceDrafts.update((drafts) => { const next = { ...drafts }; delete next[product.id]; return next; });
    }
  }

  onAuthenticated(): void {
    this.activeView.set('overview');
    this.initializeWorkspace();
  }

  logout(): void {
    this.viewStateReady = false;
    this.auth.logout();
    this.assistantOpen.set(false);
    this.workspace.clear();
    this.clearSelectionCache();
    this.selectedSupportCompanyId.set('');
    this.selectedProductId.set('');
    this.selectedLabelIds.set([]);
    this.bindNotice.set(null);
    this.clearFilters();
    this.mobileMenuOpen.set(false);
    this.scanTarget.set(null);
    this.scannedProductCode.set('');
    this.scannedLabelCode.set('');
  }

  isPlatformAdministrator(): boolean {
    return this.auth.isPlatformAdministrator();
  }

  needsSupportCompanySelection(): boolean {
    return this.isPlatformAdministrator() &&
      (!this.selectedSupportCompanyId() || this.workspace.company()?.id !== this.selectedSupportCompanyId());
  }

  companyDisplayName(): string {
    if (!this.isPlatformAdministrator()) {
      return this.workspace.company()?.name ?? this.locale.t('loadingCompany');
    }

    return this.workspace.supportCompanies().find((company) => company.id === this.selectedSupportCompanyId())?.name ??
      this.locale.t('selectCompany');
  }

  selectSupportCompany(companyId: string): void {
    if (!this.isPlatformAdministrator()) return;
    if (companyId && !this.workspace.supportCompanies().some((company) => company.id === companyId)) return;

    this.selectedSupportCompanyId.set(companyId);
    this.viewStateReady = false;
    this.workspace.resetWorkspace();
    this.clearSelectionCache();
    this.selectedProductId.set('');
    this.selectedLabelIds.set([]);
    this.scannedProductCode.set('');
    this.scannedLabelCode.set('');
    this.bindNotice.set(null);
    this.clearFilters();
    this.activeView.set('overview');
    if (companyId) {
      this.restoreViewState();
      this.loadWorkspace();
    }
  }

  openScanner(target: CaptureTarget): void {
    this.scanTarget.set(target);
  }

  closeScanner(): void {
    this.scanTarget.set(null);
  }

  onScanned(code: string): void {
    const target = this.scanTarget();
    this.scanTarget.set(null);
    if (target) this.captureCode(target, code);
  }

  captureCode(target: CaptureTarget, value: string): void {
    if (this.workspace.busy() || this.workspace.loading()) return;
    const code = value.trim();
    if (code && this.workspace.pagination()) { void this.captureRemote(target, code); return; }
    if (target === 'product') {
      this.scannedProductCode.set(code);
      this.productCandidates.set([]);
      const products = this.workspace.products().filter((entry) =>
        [entry.sku, entry.gtin].some((candidate) => candidate?.toLowerCase() === code.toLowerCase())
      );
      if (products.length > 1) {
        this.clearProductSelection();
        this.productCandidates.set(products);
        this.bindNotice.set(this.locale.t('productAmbiguous'));
        return;
      }
      const product = products[0];
      if (product) {
        this.selectedProductId.set(product.id);
        this.bindNotice.set(`${this.locale.t('productFound')}: ${product.title}`);
      } else if (code) {
        this.selectedProductId.set('');
        this.bindNotice.set(this.locale.t('productMissing'));
      } else {
        this.selectedProductId.set('');
        this.bindNotice.set(null);
      }
      return;
    }

    this.scannedLabelCode.set(code);
    this.labelCandidates.set([]);
    const labels = this.labelsForCode(code);
    if (labels.length > 1) {
      this.labelCandidates.set(labels);
      this.bindNotice.set(this.locale.t('labelAmbiguous'));
      return;
    }
    const label = labels[0];
    if (!label) {
      if (code) this.bindNotice.set(this.locale.t('labelMissing'));
      return;
    }
    if (!this.canBindLabel(label)) {
      this.bindNotice.set(this.locale.t('labelUnavailable'));
      return;
    }
    this.toggleLabel(label.id, true);
    this.bindNotice.set(`${this.locale.t('labelSelected')}: ${label.displayCode} · ${label.providerName}`);
  }

  unbindScannedLabel(): void {
    const code = this.scannedLabelCode();
    const labels = this.labelsForCode(code);
    const label = labels.length === 1 ? labels[0] : undefined;
    if (label?.bindingId) void this.unbind(label.bindingId);
  }

  productTitle(productId: string | null): string {
    return this.workspace.products().find((product) => product.id === productId)?.title ?? (this.selectedProduct()?.id === productId ? this.selectedProduct()?.title : null)
      ?? [...this.workspace.labels(), ...this.scannedLabels()].find((label) => label.boundProductId === productId)?.boundProductTitle ?? this.locale.t('productUnavailable');
  }

  formatPrice(product: CustomerProduct): string {
    if (product.price === null) return '—';
    const currency = product.currency?.toUpperCase();
    return currency && /^[A-Z]{3}$/.test(currency)
      ? new Intl.NumberFormat(this.locale.currentLanguage(), { style: 'currency', currency }).format(product.price)
      : `${new Intl.NumberFormat(this.locale.currentLanguage(), { maximumFractionDigits: 4 }).format(product.price)} ${product.currency ?? this.locale.t('currencyUnknown')}`;
  }

  changeLanguage(language: string): void {
    this.locale.setLanguage(language);
  }

  activeBindingCount(): number {
    return this.workspace.counts()?.bindings ?? this.workspace.labels().filter((label) => label.bindingStatus === 'active').length;
  }

  scannedLabelIsBound(): boolean {
    const code = this.scannedLabelCode();
    const labels = this.labelsForCode(code);
    return labels.length === 1 && labels[0].bindingStatus === 'active' && !!labels[0].bindingId;
  }

  scannedLabelCanUnbind(): boolean {
    const labels = this.labelsForCode(this.scannedLabelCode());
    return labels.length === 1 && this.canUnbindLabel(labels[0]);
  }

  private labelsForCode(code: string): CustomerLabel[] {
    return [...new Map([...this.workspace.labels(), ...this.scannedLabels()].map((label) => [label.id, label])).values()].filter((label) => label.displayCode.toLowerCase() === code.toLowerCase() &&
      (!this.providerFilter() || label.providerCode === this.providerFilter()) &&
      (!this.connectionFilter() || label.connectionId === this.connectionFilter()));
  }

  private loadWorkspace(): void {
    const companyId = this.supportCompanyScope();
    if (this.isPlatformAdministrator() && !companyId) {
      this.workspace.resetWorkspace();
      return;
    }

    void this.workspace.load(companyId).then(() => {
      if (!this.workspace.products().some((product) => product.id === this.selectedProductId()) && this.selectedProduct()?.id !== this.selectedProductId()) this.selectedProductId.set('');
      this.selectedLabelIds.update((ids) => ids.filter((id) =>
        [...this.workspace.labels(), ...this.selectedLabels()].some((label) => label.id === id && this.canBindLabel(label))));
      // Restored filters must also reach the server when the catalog is paginated.
      if (this.hasFilters()) this.catalogChanged(false);
    });
  }

  private initializeWorkspace(): void {
    if (this.isPlatformAdministrator()) {
      void this.workspace.loadSupportCompanies();
      return;
    }
    this.restoreViewState();
    this.loadWorkspace();
  }

  private supportCompanyScope(): string | undefined {
    return this.isPlatformAdministrator() ? this.selectedSupportCompanyId() || undefined : undefined;
  }

  private clearSelectionCache(): void {
    this.scanVersion++;
    this.selectedProduct.set(null);
    this.selectedLabels.set([]);
    this.scannedLabels.set([]);
    this.productCandidates.set([]);
    this.labelCandidates.set([]);
  }

  private async captureRemote(target: CaptureTarget, code: string): Promise<void> {
    const version = ++this.scanVersion;
    const response = await this.workspace.lookupCode(target, code, this.catalogFilters(), this.supportCompanyScope());
    if (!response || version !== this.scanVersion) return;
    if (target === 'product') {
      this.scannedProductCode.set(code);
      this.productCandidates.set([]);
      if (response.products.length !== 1) {
        this.clearProductSelection();
        if (response.products.length > 1) this.productCandidates.set(response.products);
        this.bindNotice.set(this.locale.t(response.products.length ? 'productAmbiguous' : 'productMissing'));
        return;
      }
      this.selectedProduct.set(response.products[0]); this.selectedProductId.set(response.products[0].id);
      this.bindNotice.set(`${this.locale.t('productFound')}: ${response.products[0].title}`);
    } else {
      this.scannedLabelCode.set(code); this.scannedLabels.set(response.labels); this.labelCandidates.set([]);
      if (response.labels.length !== 1) {
        if (response.labels.length > 1) this.labelCandidates.set(response.labels);
        this.bindNotice.set(this.locale.t(response.labels.length ? 'labelAmbiguous' : 'labelMissing'));
        return;
      }
      if (!this.canBindLabel(response.labels[0])) { this.bindNotice.set(this.locale.t('labelUnavailable')); return; }
      this.toggleLabel(response.labels[0].id, true);
    }
  }
}