import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { LocalizationService } from '../core/localization.service';
import { EntityStatus, LifecycleCompany, LifecycleHistoryEntry, LifecycleProduct, LifecycleService, LifecycleStore, StatusChange } from '../core/lifecycle.service';
import { StatusToggleComponent } from '../shared/status-toggle.component';

const PAGE_SIZE = 50;

@Component({
  selector: 'app-companies',
  imports: [StatusToggleComponent],
  templateUrl: './companies.component.html',
  styleUrl: './companies.component.css'
})
export class CompaniesComponent {
  readonly locale = inject(LocalizationService);
  private readonly lifecycle = inject(LifecycleService);
  private readonly destroyRef = inject(DestroyRef);
  readonly companies = signal<LifecycleCompany[]>([]);
  readonly selected = signal<LifecycleCompany | null>(null);
  readonly stores = signal<LifecycleStore[]>([]);
  readonly products = signal<LifecycleProduct[]>([]);
  readonly productSearch = signal('');
  readonly productStatus = signal<'all' | EntityStatus>('all');
  readonly productOffset = signal(0);
  readonly productsHasMore = signal(false);
  readonly history = signal<{ title: string; entries: LifecycleHistoryEntry[] } | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly message = signal<string | null>(null);

  constructor() {
    void this.loadCompanies();
  }

  async loadCompanies(): Promise<void> {
    await this.run(async () => {
      const { companies } = await this.lifecycle.companies();
      this.companies.set(companies);
      const current = this.selected();
      if (current) this.selected.set(companies.find((company) => company.id === current.id) ?? null);
    });
  }

  async select(company: LifecycleCompany): Promise<void> {
    this.selected.set(company);
    this.history.set(null);
    this.productSearch.set('');
    this.productStatus.set('all');
    await this.run(async () => {
      const [{ stores }] = await Promise.all([this.lifecycle.stores(company.id), this.fetchProducts(0)]);
      this.stores.set(stores);
    });
  }

  async searchProducts(offset = 0): Promise<void> {
    await this.run(() => this.fetchProducts(offset));
  }

  setProductSearch(value: string): void { this.productSearch.set(value.slice(0, 100)); }
  setProductStatus(value: string): void { this.productStatus.set(value === 'active' || value === 'inactive' ? value : 'all'); void this.searchProducts(0); }

  async changeCompany(company: LifecycleCompany, change: StatusChange): Promise<void> {
    await this.mutate(async () => {
      await this.lifecycle.setCompanyStatus(company.id, change);
      const { companies } = await this.lifecycle.companies();
      this.companies.set(companies);
      this.selected.set(companies.find((item) => item.id === this.selected()?.id) ?? null);
    }, change.active ? 'companyReactivated' : 'companyDeactivated');
  }

  async changeStore(store: LifecycleStore, change: StatusChange): Promise<void> {
    const company = this.selected();
    if (!company) return;
    await this.mutate(async () => {
      const updated = await this.lifecycle.setStoreStatus(company.id, store.id, change);
      this.stores.update((stores) => stores.map((item) => (item.id === store.id ? { ...item, status: updated.status } : item)));
    }, change.active ? 'storeReactivated' : 'storeDeactivated');
  }

  async changeProduct(product: LifecycleProduct, change: StatusChange): Promise<void> {
    const company = this.selected();
    if (!company) return;
    await this.mutate(async () => {
      const updated = await this.lifecycle.setProductStatus(company.id, product.id, change);
      this.products.update((products) => products.map((item) => (item.id === product.id ? { ...item, status: updated.status } : item)));
    }, change.active ? 'productReactivated' : 'productDeactivated');
  }

  async showHistory(entityType: 'company' | 'store' | 'product', id: string, title: string): Promise<void> {
    await this.run(async () => {
      const { history } = await this.lifecycle.history(entityType, id);
      this.history.set({ title, entries: history });
    });
  }

  private async fetchProducts(offset: number): Promise<void> {
    const company = this.selected();
    if (!company) return;
    const result = await this.lifecycle.products(company.id, { search: this.productSearch().trim(), status: this.productStatus(), offset });
    if (this.selected()?.id !== company.id) return;
    this.products.set(result.products);
    this.productsHasMore.set(result.hasMore);
    this.productOffset.set(offset);
  }

  readonly pageSize = PAGE_SIZE;

  private async run(action: () => Promise<void>): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      await action();
    } catch (error) {
      if (!this.destroyRef.destroyed) this.setError(error);
    } finally {
      this.loading.set(false);
    }
  }

  private async mutate(action: () => Promise<void>, successKey: string): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    this.message.set(null);
    try {
      await action();
      this.message.set(this.locale.t(successKey));
    } catch (error) {
      if (!this.destroyRef.destroyed) this.setError(error);
    } finally {
      this.saving.set(false);
    }
  }

  private setError(error: unknown): void {
    if (!(error instanceof HttpErrorResponse)) {
      this.error.set(this.locale.t('lifecycleRequestFailed'));
      return;
    }
    const body = error.error as { code?: string; title?: string; details?: { imports?: number; pendingBindings?: number; activeBindings?: number } } | null;
    if (body?.code === 'ENTITY_HAS_ACTIVE_WORK' && body.details) {
      this.error.set(this.locale.t('entityHasActiveWork')
        .replace('{imports}', String(body.details.imports ?? 0))
        .replace('{pending}', String(body.details.pendingBindings ?? 0))
        .replace('{active}', String(body.details.activeBindings ?? 0)));
      return;
    }
    const known = body?.code ? this.locale.t(`lifecycle_${body.code}`) : '';
    this.error.set(known && known !== `lifecycle_${body?.code}` ? known : body?.title ?? (error.status === 0 ? this.locale.t('networkError') : this.locale.t('lifecycleRequestFailed')));
  }
}
