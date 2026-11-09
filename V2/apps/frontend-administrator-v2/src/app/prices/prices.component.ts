import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { JsonPipe } from '@angular/common';
import { ProviderConnectionsService, ProviderCompany } from '../core/provider-connections.service';
import { PricingService, ProductPrice, PricePublicationEvent, ScheduledPriceChange } from '../core/pricing.service';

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
  readonly promotions = signal<unknown[]>([]);
  readonly events = signal<PricePublicationEvent[]>([]);
  readonly schedules = signal<ScheduledPriceChange[]>([]);
  readonly bulkResult = signal<Record<string, unknown> | null>(null);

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
        await this.refresh();
      }
    });
  }

  async refresh(): Promise<void> {
    if (!this.companyId()) return;
    await this.run(async () => {
      const [prices, promotions, events, schedules] = await Promise.all([
        this.pricingApi.prices(this.companyId()),
        this.pricingApi.promotions(this.companyId()),
        this.pricingApi.publicationEvents(this.companyId()),
        this.pricingApi.scheduled(this.companyId()),
      ]);
      this.prices.set(prices.prices);
      this.promotions.set(promotions.promotions);
      this.events.set(events.events);
      this.schedules.set(schedules.schedules ?? []);
    });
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
      await this.refresh();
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
      await this.refresh();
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
        assignments: [],
      });
      await this.refresh();
    });
  }

  async previewBulkPercent(): Promise<void> {
    if (!this.companyId()) return;
    await this.run(async () => {
      const result = await this.pricingApi.bulk(this.companyId(), {
        preview: true,
        scope: {},
        operation: { mode: 'percentage', direction: 'decrease', value: 5, roundTo: 2, priceType: 'regular' },
      });
      this.bulkResult.set(result);
    });
  }

  async publish(price: ProductPrice): Promise<void> {
    if (!this.companyId()) return;
    await this.run(async () => {
      await this.pricingApi.publish(this.companyId(), price.id);
      await this.refresh();
    });
  }

  async retrySchedule(schedule: ScheduledPriceChange): Promise<void> {
    if (!this.companyId() || schedule.status !== 'failed') return;
    await this.run(async () => {
      await this.pricingApi.retryScheduled(this.companyId(), schedule.id);
      await this.refresh();
    });
  }

  async onCompanyChange(value: string): Promise<void> {
    this.companyId.set(value);
    this.bulkResult.set(null);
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
