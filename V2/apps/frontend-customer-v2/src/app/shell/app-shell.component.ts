import { Component, inject, signal } from '@angular/core';
import {
  LucideActivity,
  LucideCircleUserRound,
  LucideLink2,
  LucideLayoutDashboard,
  LucideLogOut,
  LucidePackage,
  LucideRefreshCw,
  LucideScanLine
} from '@lucide/angular';
import { BackendStatusService } from '../core/backend-status.service';
import { CustomerWorkspaceService } from '../core/customer-workspace.service';
import { V2AuthService } from '../auth/v2-auth.service';
import { LoginComponent } from '../auth/login.component';
import { BarcodeScannerComponent } from '../scanner/barcode-scanner.component';
import { LocalizationService } from '../core/localization.service';

type CustomerView = 'overview' | 'products' | 'labels' | 'bindings';
type CaptureTarget = 'product' | 'label';

@Component({
  selector: 'app-root',
  imports: [
    LucideActivity,
    LucideCircleUserRound,
    LucideLink2,
    LucideLayoutDashboard,
    LucidePackage,
    LucideRefreshCw,
    LucideScanLine,
    LucideLogOut,
    LoginComponent,
    BarcodeScannerComponent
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
  readonly selectedSupportCompanyId = signal('');
  readonly selectedProductId = signal('');
  readonly selectedLabelIds = signal<string[]>([]);
  readonly bindNotice = signal<string | null>(null);
  readonly scanTarget = signal<CaptureTarget | null>(null);
  readonly scannedProductCode = signal('');
  readonly scannedLabelCode = signal('');

  constructor(status: BackendStatusService, workspace: CustomerWorkspaceService, auth: V2AuthService) {
    this.status = status;
    this.workspace = workspace;
    this.auth = auth;
    if (this.auth.isAuthenticated()) this.initializeWorkspace();
  }

  setView(view: CustomerView): void {
    if (this.isPlatformAdministrator() && !this.selectedSupportCompanyId()) return;
    this.activeView.set(view);
    this.mobileMenuOpen.set(false);
  }

  refresh(): void {
    void this.status.refresh();
    if (this.auth.isAuthenticated()) this.initializeWorkspace();
  }

  selectProduct(productId: string): void {
    this.selectedProductId.set(productId);
  }

  toggleLabel(labelId: string, selected: boolean): void {
    this.selectedLabelIds.update((current) =>
      selected
        ? current.includes(labelId) ? current : [...current, labelId]
        : current.filter((id) => id !== labelId)
    );
  }

  async submitBinding(): Promise<void> {
    const productId = this.selectedProductId();
    const labelIds = this.selectedLabelIds();
    const companyId = this.supportCompanyScope();
    if (!productId || labelIds.length === 0 || (this.isPlatformAdministrator() && !companyId)) return;

    const succeeded = companyId
      ? await this.workspace.bind(productId, labelIds, companyId)
      : await this.workspace.bind(productId, labelIds);
    if (succeeded) {
      const resultCount = this.workspace.lastResults().filter((result) => result.status === 'succeeded').length;
      this.bindNotice.set(`${resultCount} ${this.locale.t('bindingSuccess')}`);
      this.selectedLabelIds.set([]);
    }
  }

  async unbind(bindingId: string): Promise<void> {
    const companyId = this.supportCompanyScope();
    const succeeded = companyId
      ? await this.workspace.unbind(bindingId, companyId)
      : await this.workspace.unbind(bindingId);
    if (succeeded) this.bindNotice.set(this.locale.t('unbindSuccess'));
  }

  onAuthenticated(): void {
    this.activeView.set('overview');
    this.initializeWorkspace();
  }

  logout(): void {
    this.auth.logout();
    this.workspace.clear();
    this.selectedSupportCompanyId.set('');
    this.selectedProductId.set('');
    this.selectedLabelIds.set([]);
    this.bindNotice.set(null);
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
    this.workspace.resetWorkspace();
    this.selectedProductId.set('');
    this.selectedLabelIds.set([]);
    this.scannedProductCode.set('');
    this.scannedLabelCode.set('');
    this.bindNotice.set(null);
    this.activeView.set('overview');
    if (companyId) this.loadWorkspace();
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
    const code = value.trim();
    if (target === 'product') {
      this.scannedProductCode.set(code);
      const product = this.workspace.products().find((entry) =>
        [entry.sku, entry.gtin].some((candidate) => candidate?.toLowerCase() === code.toLowerCase())
      );
      if (product) {
        this.selectedProductId.set(product.id);
        this.bindNotice.set(`${this.locale.t('productFound')}: ${product.title}`);
      } else if (code) {
        this.bindNotice.set(this.locale.t('productMissing'));
      }
      return;
    }

    this.scannedLabelCode.set(code);
    const label = this.workspace.labels().find((entry) => entry.displayCode.toLowerCase() === code.toLowerCase());
    if (!label) {
      if (code) this.bindNotice.set(this.locale.t('labelMissing'));
      return;
    }
    if (label.bindingStatus === 'active' || !label.providerEnabled) {
      this.bindNotice.set(this.locale.t('labelUnavailable'));
      return;
    }
    this.toggleLabel(label.id, true);
    this.bindNotice.set(`${label.displayCode} · ${label.providerName} selected.`);
  }

  unbindScannedLabel(): void {
    const code = this.scannedLabelCode();
    const label = this.workspace.labels().find((entry) => entry.displayCode === code);
    if (label?.bindingId) void this.unbind(label.bindingId);
  }

  productTitle(productId: string | null): string {
    return this.workspace.products().find((product) => product.id === productId)?.title ?? 'Product unavailable';
  }

  changeLanguage(language: string): void {
    this.locale.setLanguage(language);
  }

  activeBindingCount(): number {
    return this.workspace.labels().filter((label) => label.bindingStatus === 'active').length;
  }

  scannedLabelIsBound(): boolean {
    const code = this.scannedLabelCode();
    return this.workspace.labels().some((label) => label.displayCode === code && label.bindingStatus === 'active' && !!label.bindingId);
  }

  private loadWorkspace(): void {
    const companyId = this.supportCompanyScope();
    if (this.isPlatformAdministrator() && !companyId) {
      this.workspace.resetWorkspace();
      return;
    }

    void this.workspace.load(companyId).then(() => {
      if (!this.selectedProductId() && this.workspace.products()[0]) {
        this.selectedProductId.set(this.workspace.products()[0].id);
      }
    });
  }

  private initializeWorkspace(): void {
    if (this.isPlatformAdministrator()) {
      void this.workspace.loadSupportCompanies();
      return;
    }
    this.loadWorkspace();
  }

  private supportCompanyScope(): string | undefined {
    return this.isPlatformAdministrator() ? this.selectedSupportCompanyId() || undefined : undefined;
  }
}