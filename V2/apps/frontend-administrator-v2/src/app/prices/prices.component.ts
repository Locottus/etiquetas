import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { JsonPipe } from '@angular/common';
import { CompanyStore, ProviderConnectionsService, ProviderCompany } from '../core/provider-connections.service';
import {
  EffectivePrice, PriceList, PriceListHistoryEntry, PricingProduct, PricingService,
  ProductPrice, PricePublicationEvent, Promotion, PromotionHistoryEntry, ScheduledPriceChange
} from '../core/pricing.service';

@Component({
  selector: 'app-prices',
  imports: [ReactiveFormsModule, JsonPipe],
  templateUrl: './prices.component.html',
  styleUrl: './prices.component.css'
})
export class PricesComponent {
  private readonly companiesApi = inject(ProviderConnectionsService);
  private readonly pricingApi = inject(PricingService);

  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly companies = signal<ProviderCompany[]>([]);
  readonly companyId = signal('');
  readonly prices = signal<ProductPrice[]>([]);
  readonly priceLists = signal<PriceList[]>([]);
  readonly expandedPriceListId = signal<string | null>(null);
  readonly priceListHistory = signal<PriceListHistoryEntry[]>([]);
  readonly promotions = signal<Promotion[]>([]);
  readonly expandedPromotionId = signal<string | null>(null);
  readonly promotionHistory = signal<PromotionHistoryEntry[]>([]);
  readonly events = signal<PricePublicationEvent[]>([]);
  readonly schedules = signal<ScheduledPriceChange[]>([]);
  readonly bulkResult = signal<Record<string, unknown> | null>(null);
  readonly stores = signal<CompanyStore[]>([]);
  readonly products = signal<PricingProduct[]>([]);
  readonly effective = signal<EffectivePrice | null>(null);

  readonly createForm = new FormGroup({
    productId: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    storeId: new FormControl('', { nonNullable: true }),
    amount: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    currency: new FormControl('USD', { nonNullable: true, validators: [Validators.required] }),
    priceType: new FormControl('regular', { nonNullable: true, validators: [Validators.required] }),
  });

  readonly scheduleForm = new FormGroup({
    productId: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    storeId: new FormControl('', { nonNullable: true }),
    amount: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    currency: new FormControl('USD', { nonNullable: true, validators: [Validators.required] }),
    scheduledFor: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    timezone: new FormControl('UTC', { nonNullable: true, validators: [Validators.required] }),
  });

  readonly promoForm = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    promotionType: new FormControl('discount', { nonNullable: true, validators: [Validators.required] }),
    discountType: new FormControl('percent', { nonNullable: true, validators: [Validators.required] }),
    discountValue: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    startsAt: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    endsAt: new FormControl('', { nonNullable: true }),
    priority: new FormControl(100, { nonNullable: true, validators: [Validators.required] }),
    productId: new FormControl('', { nonNullable: true }),
    storeId: new FormControl('', { nonNullable: true }),
  });

  readonly priceListForm = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(3)] }),
    description: new FormControl('', { nonNullable: true }),
    currency: new FormControl('USD', { nonNullable: true, validators: [Validators.required] }),
  });

  readonly priceListItemForm = new FormGroup({
    priceListId: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    productId: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    storeId: new FormControl('', { nonNullable: true }),
    amount: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    priceType: new FormControl('regular', { nonNullable: true, validators: [Validators.required] }),
    effectiveFrom: new FormControl('', { nonNullable: true }),
    effectiveTo: new FormControl('', { nonNullable: true }),
    priority: new FormControl(100, { nonNullable: true, validators: [Validators.required, Validators.min(0)] }),
  });

  readonly priceListAssignmentForm = new FormGroup({
    priceListId: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    storeId: new FormControl('', { nonNullable: true }),
    channel: new FormControl('esl', { nonNullable: true }),
    priority: new FormControl(100, { nonNullable: true, validators: [Validators.required, Validators.min(0)] }),
  });

  readonly bulkForm = new FormGroup({
    mode: new FormControl('percentage', { nonNullable: true, validators: [Validators.required] }),
    direction: new FormControl('decrease', { nonNullable: true, validators: [Validators.required] }),
    value: new FormControl(5, { nonNullable: true, validators: [Validators.required, Validators.min(0)] }),
    roundTo: new FormControl(2, { nonNullable: true, validators: [Validators.required, Validators.min(0), Validators.max(4)] }),
    storeId: new FormControl('', { nonNullable: true }),
  });

  constructor() {
    void this.loadCompanies();
  }

  async loadCompanies(): Promise<void> {
    await this.run(async () => {
      const result = await this.companiesApi.companies();
      this.companies.set(result.companies);
      if (!this.companyId() && result.companies.length) {
        this.companyId.set(result.companies[0].id);
        await this.loadCompanyData();
      }
    });
  }

  async refresh(): Promise<void> {
    if (!this.companyId()) return;
    await this.run(() => this.loadCompanyData());
  }

  private async loadCompanyData(): Promise<void> {
    const [prices, promotions, priceLists, events, schedules, stores, products] = await Promise.all([
      this.pricingApi.prices(this.companyId()),
      this.pricingApi.promotions(this.companyId()),
      this.pricingApi.priceLists(this.companyId()),
      this.pricingApi.publicationEvents(this.companyId()),
      this.pricingApi.scheduled(this.companyId()),
      this.companiesApi.stores(this.companyId()),
      this.pricingApi.products(this.companyId()),
    ]);
    this.prices.set(prices.prices);
    this.promotions.set(promotions.promotions);
    this.priceLists.set(priceLists.priceLists);
    this.events.set(events.events);
    this.schedules.set(schedules.schedules ?? []);
    this.stores.set(stores.stores);
    this.products.set(products.products);
  }

  async createPrice(): Promise<void> {
    if (!this.companyId() || this.createForm.invalid) return;
    const raw = this.createForm.getRawValue();
    await this.run(async () => {
      await this.pricingApi.createPrice(this.companyId(), {
        productId: raw.productId.trim(),
        storeId: raw.storeId.trim() || null,
        amount: raw.amount.trim(),
        currency: raw.currency.trim().toUpperCase(),
        priceType: raw.priceType,
      });
      await this.loadCompanyData();
    });
  }

  async schedulePrice(): Promise<void> {
    if (!this.companyId() || this.scheduleForm.invalid) return;
    const raw = this.scheduleForm.getRawValue();
    await this.run(async () => {
      await this.pricingApi.schedule(this.companyId(), {
        productId: raw.productId.trim(),
        storeId: raw.storeId.trim() || null,
        scheduledFor: raw.scheduledFor,
        timezone: raw.timezone,
        create: {
          productId: raw.productId.trim(),
          storeId: raw.storeId.trim() || null,
          amount: raw.amount.trim(),
          currency: raw.currency.trim().toUpperCase(),
          priceType: 'regular',
        },
      });
      await this.loadCompanyData();
    });
  }

  async createPromotion(): Promise<void> {
    if (!this.companyId() || this.promoForm.invalid) return;
    const raw = this.promoForm.getRawValue();
    await this.run(async () => {
      await this.pricingApi.createPromotion(this.companyId(), {
        name: raw.name.trim(),
        promotionType: raw.promotionType,
        discountType: raw.discountType,
        discountValue: raw.discountValue.trim(),
        startsAt: raw.startsAt,
        endsAt: raw.endsAt || null,
        priority: raw.priority,
        assignments: raw.productId || raw.storeId
          ? [{ productId: raw.productId || null, storeId: raw.storeId || null }]
          : [],
      });
      await this.loadCompanyData();
    });
  }

  async createPriceList(): Promise<void> {
    if (!this.companyId() || this.priceListForm.invalid) return;
    const raw = this.priceListForm.getRawValue();
    await this.run(async () => {
      const result = await this.pricingApi.createPriceList(this.companyId(), {
        name: raw.name.trim(),
        description: raw.description.trim() || null,
        currency: raw.currency.trim().toUpperCase(),
      });
      this.priceListItemForm.controls.priceListId.setValue(result.priceList.id);
      this.priceListAssignmentForm.controls.priceListId.setValue(result.priceList.id);
      this.priceListForm.reset({ name: '', description: '', currency: 'USD' });
      await this.loadCompanyData();
    });
  }

  async createPriceListItem(): Promise<void> {
    if (!this.companyId() || this.priceListItemForm.invalid) return;
    const raw = this.priceListItemForm.getRawValue();
    await this.run(async () => {
      await this.pricingApi.createPriceListItem(this.companyId(), raw.priceListId, {
        productId: raw.productId.trim(),
        storeId: raw.storeId.trim() || null,
        amount: raw.amount.trim(),
        priceType: raw.priceType,
        effectiveFrom: raw.effectiveFrom || undefined,
        effectiveTo: raw.effectiveTo || null,
        priority: raw.priority,
      });
      await this.loadCompanyData();
    });
  }

  async createPriceListAssignment(): Promise<void> {
    if (!this.companyId() || this.priceListAssignmentForm.invalid) return;
    const raw = this.priceListAssignmentForm.getRawValue();
    if (!raw.storeId.trim() && !raw.channel.trim()) {
      this.error.set('Indique al menos una sucursal o un canal para asignar la lista.');
      return;
    }
    await this.run(async () => {
      await this.pricingApi.createPriceListAssignment(this.companyId(), raw.priceListId, {
        storeId: raw.storeId.trim() || null,
        channel: raw.channel.trim().toLowerCase() || null,
        priority: raw.priority,
      });
      await this.loadCompanyData();
    });
  }

  async setPriceListStatus(priceList: PriceList, status: PriceList['status'], reason = ''): Promise<void> {
    if (!this.companyId() || priceList.status === status) return;
    await this.run(async () => {
      await this.pricingApi.setPriceListStatus(this.companyId(), priceList.id, status, reason.trim() || undefined);
      await this.loadCompanyData();
    });
  }

  canActivatePriceList(priceList: PriceList): boolean {
    return priceList.items.some((item) => item.isActive)
      && priceList.assignments.some((assignment) => assignment.status === 'active');
  }

  async setPriceListItemStatus(priceList: PriceList, itemId: string, isActive: boolean, reason = ''): Promise<void> {
    if (!this.companyId() || priceList.status === 'active') return;
    await this.run(async () => {
      await this.pricingApi.setPriceListItemStatus(this.companyId(), priceList.id, itemId, isActive ? 'active' : 'inactive', reason.trim() || undefined);
      await this.loadCompanyData();
    });
  }

  async setPriceListAssignmentStatus(priceList: PriceList, assignmentId: string, status: 'active' | 'inactive', reason = ''): Promise<void> {
    if (!this.companyId() || priceList.status === 'active') return;
    await this.run(async () => {
      await this.pricingApi.setPriceListAssignmentStatus(this.companyId(), priceList.id, assignmentId, status, reason.trim() || undefined);
      await this.loadCompanyData();
    });
  }

  async togglePriceListHistory(priceList: PriceList): Promise<void> {
    if (this.expandedPriceListId() === priceList.id) {
      this.expandedPriceListId.set(null);
      this.priceListHistory.set([]);
      return;
    }
    await this.run(async () => {
      const result = await this.pricingApi.priceListHistory(this.companyId(), priceList.id);
      this.priceListHistory.set(result.history);
      this.expandedPriceListId.set(priceList.id);
    });
  }

  async previewBulkPercent(): Promise<void> {
    if (!this.companyId() || this.bulkForm.invalid) return;
    const raw = this.bulkForm.getRawValue();
    await this.run(async () => {
      const result = await this.pricingApi.bulk(this.companyId(), {
        preview: true,
        scope: { ...(raw.storeId ? { storeIds: [raw.storeId] } : {}) },
        operation: { mode: raw.mode, direction: raw.direction, value: raw.value, roundTo: raw.roundTo, priceType: 'regular' },
      });
      this.bulkResult.set(result);
    });
  }

  async commitBulk(): Promise<void> {
    if (!this.companyId() || this.bulkForm.invalid) return;
    const raw = this.bulkForm.getRawValue();
    await this.run(async () => {
      const result = await this.pricingApi.bulk(this.companyId(), {
        preview: false,
        scope: { ...(raw.storeId ? { storeIds: [raw.storeId] } : {}) },
        operation: { mode: raw.mode, direction: raw.direction, value: raw.value, roundTo: raw.roundTo, priceType: 'regular' },
      });
      this.bulkResult.set(result);
      await this.loadCompanyData();
    });
  }

  async previewEffective(product: PricingProduct): Promise<void> {
    if (!this.companyId()) return;
    await this.run(async () => {
      const result = await this.pricingApi.effective(this.companyId(), product.id, product.storeId, 'esl');
      this.effective.set(result.effective);
    });
  }

  async cancelSchedule(schedule: ScheduledPriceChange): Promise<void> {
    if (!this.companyId() || !['pending', 'failed'].includes(schedule.status)) return;
    await this.run(async () => {
      await this.pricingApi.cancelScheduled(this.companyId(), schedule.id);
      await this.loadCompanyData();
    });
  }

  async confirmPublication(event: PricePublicationEvent): Promise<void> {
    if (!this.companyId() || event.status !== 'publication_requires_verification') return;
    await this.run(async () => {
      await this.pricingApi.confirmPublication(this.companyId(), event.id, event.publishedAmount ?? undefined);
      await this.loadCompanyData();
    });
  }

  async publish(price: ProductPrice): Promise<void> {
    if (!this.companyId()) return;
    await this.run(async () => {
      await this.pricingApi.publish(this.companyId(), price.id);
      await this.loadCompanyData();
    });
  }

  async retrySchedule(schedule: ScheduledPriceChange): Promise<void> {
    if (!this.companyId() || schedule.status !== 'failed') return;
    await this.run(async () => {
      await this.pricingApi.retryScheduled(this.companyId(), schedule.id);
      await this.loadCompanyData();
    });
  }

  async setPromotionStatus(promotion: Promotion, status: Promotion['status'], reason = ''): Promise<void> {
    if (!this.companyId() || promotion.status === status) return;
    await this.run(async () => {
      await this.pricingApi.setPromotionStatus(this.companyId(), promotion.id, status, reason.trim() || undefined);
      await this.loadCompanyData();
    });
  }

  async togglePromotionHistory(promotion: Promotion): Promise<void> {
    if (this.expandedPromotionId() === promotion.id) {
      this.expandedPromotionId.set(null);
      this.promotionHistory.set([]);
      return;
    }
    await this.run(async () => {
      const result = await this.pricingApi.promotionHistory(this.companyId(), promotion.id);
      this.promotionHistory.set(result.history);
      this.expandedPromotionId.set(promotion.id);
    });
  }

  async onCompanyChange(value: string): Promise<void> {
    this.companyId.set(value);
    this.bulkResult.set(null);
    this.effective.set(null);
    this.expandedPriceListId.set(null);
    this.priceListHistory.set([]);
    this.expandedPromotionId.set(null);
    this.promotionHistory.set([]);
    await this.refresh();
  }

  async exportProducts(): Promise<void> {
    if (!this.companyId()) return;
    await this.run(async () => {
      await this.pricingApi.downloadProductsExport(this.companyId());
    });
  }

  async exportLabels(): Promise<void> {
    if (!this.companyId()) return;
    await this.run(async () => {
      await this.pricingApi.downloadLabelsExport(this.companyId());
    });
  }

  private async run(action: () => Promise<void>): Promise<void> {
    if (this.loading()) return;
    this.loading.set(true);
    this.error.set(null);
    try {
      await action();
    } catch (error: unknown) {
      const message = typeof error === 'object' && error && 'message' in error ? String(error.message) : 'Request failed';
      this.error.set(message);
    } finally {
      this.loading.set(false);
    }
  }
}
