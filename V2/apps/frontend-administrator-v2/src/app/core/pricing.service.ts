import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

export interface ProductPrice {
  id: string;
  companyId: string;
  storeId: string | null;
  productId: string;
  productTitle: string;
  priceType: string;
  amount: string;
  currency: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  isActive: boolean;
}

export interface PricePublicationEvent {
  id: string;
  priceId: string;
  productId: string;
  storeId: string | null;
  status: string;
  providerStatus: string | null;
  requestedAt: string;
  publishedAmount: string | null;
  confirmedAt: string | null;
  errorCode: string | null;
}

export interface ScheduledPriceChange {
  id: string;
  companyId: string;
  storeId: string | null;
  productId: string | null;
  priceId: string | null;
  status: string;
  scheduledFor: string;
  timezone: string;
  attempts: number;
  lastAttemptAt: string | null;
  lastErrorCode: string | null;
  lastErrorDetail: string | null;
}

export interface PricingProduct {
  id: string;
  storeId: string | null;
  storeName: string | null;
  sku: string | null;
  gtin: string | null;
  title: string;
  price: number | null;
  currency: string | null;
  status: string;
}

export interface EffectivePrice {
  id: string | null;
  productId: string;
  storeId: string | null;
  amount: string;
  baseAmount: string;
  currency: string;
  appliedPromotions: string[];
  promotionConflicts: string[];
}

@Injectable({ providedIn: 'root' })
export class PricingService {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/v2/companies';
  private readonly requestKeys = new Map<string, string>();

  prices(companyId: string): Promise<{ prices: ProductPrice[] }> {
    return firstValueFrom(this.http.get<{ prices: ProductPrice[] }>(`${this.base}/${encodeURIComponent(companyId)}/prices`));
  }

  products(companyId: string): Promise<{ products: PricingProduct[] }> {
    return firstValueFrom(this.http.get<{ products: PricingProduct[] }>(
      `/api/v2/admin/companies/${encodeURIComponent(companyId)}/products`,
      { params: { status: 'active' } }
    ));
  }

  createPrice(companyId: string, payload: {
    productId: string;
    storeId?: string | null;
    amount: string | number;
    currency: string;
    priceType?: string;
    effectiveFrom?: string;
    effectiveTo?: string;
  }): Promise<{ price: ProductPrice }> {
    return firstValueFrom(this.http.post<{ price: ProductPrice }>(
      `${this.base}/${encodeURIComponent(companyId)}/prices`, payload,
      { headers: { 'Idempotency-Key': this.keyFor('create-price', payload) } }
    ));
  }

  schedule(companyId: string, payload: {
    productId?: string;
    storeId?: string | null;
    priceId?: string;
    scheduledFor: string;
    timezone?: string;
    create?: Record<string, unknown>;
    patch?: Record<string, unknown>;
  }): Promise<{ scheduled: { id: string; status: string; scheduledFor: string; timezone: string } }> {
    return firstValueFrom(this.http.post<{ scheduled: { id: string; status: string; scheduledFor: string; timezone: string } }>(
      `${this.base}/${encodeURIComponent(companyId)}/prices/scheduled`,
      payload,
      { headers: { 'Idempotency-Key': this.keyFor('schedule-price', payload) } }
    ));
  }

  scheduled(companyId: string, status?: string): Promise<{ schedules: ScheduledPriceChange[] }> {
    const params = status ? { status } : undefined;
    return firstValueFrom(this.http.get<{ schedules: ScheduledPriceChange[] }>(
      `${this.base}/${encodeURIComponent(companyId)}/prices/scheduled`,
      { params }
    ));
  }

  retryScheduled(companyId: string, scheduleId: string): Promise<{ scheduled: { id: string; status: string } }> {
    return firstValueFrom(this.http.post<{ scheduled: { id: string; status: string } }>(
      `${this.base}/${encodeURIComponent(companyId)}/prices/scheduled/${encodeURIComponent(scheduleId)}/retry`,
      {}
    ));
  }

  cancelScheduled(companyId: string, scheduleId: string): Promise<{ scheduled: { id: string; status: string } }> {
    return firstValueFrom(this.http.post<{ scheduled: { id: string; status: string } }>(
      `${this.base}/${encodeURIComponent(companyId)}/prices/scheduled/${encodeURIComponent(scheduleId)}/cancel`,
      {}
    ));
  }

  bulk(companyId: string, payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    return firstValueFrom(this.http.post<Record<string, unknown>>(
      `${this.base}/${encodeURIComponent(companyId)}/prices/bulk`, payload,
      { headers: { 'Idempotency-Key': this.keyFor('bulk-price', payload) } }
    ));
  }

  promotions(companyId: string): Promise<{ promotions: unknown[] }> {
    return firstValueFrom(this.http.get<{ promotions: unknown[] }>(`${this.base}/${encodeURIComponent(companyId)}/promotions`));
  }

  createPromotion(companyId: string, payload: Record<string, unknown>): Promise<{ promotion: unknown }> {
    return firstValueFrom(this.http.post<{ promotion: unknown }>(
      `${this.base}/${encodeURIComponent(companyId)}/promotions`, payload,
      { headers: { 'Idempotency-Key': this.keyFor('create-promotion', payload) } }
    ));
  }

  publish(companyId: string, priceId: string): Promise<{ publication: { priceId: string; events: unknown[] } }> {
    return firstValueFrom(this.http.post<{ publication: { priceId: string; events: unknown[] } }>(
      `${this.base}/${encodeURIComponent(companyId)}/prices/${encodeURIComponent(priceId)}/publish`,
      {},
      { headers: { 'Idempotency-Key': this.keyFor('publish-price', { priceId }) } }
    ));
  }

  publicationEvents(companyId: string): Promise<{ events: PricePublicationEvent[] }> {
    return firstValueFrom(this.http.get<{ events: PricePublicationEvent[] }>(`${this.base}/${encodeURIComponent(companyId)}/price-publication-events`));
  }

  effective(companyId: string, productId: string, storeId?: string | null): Promise<{ effective: EffectivePrice }> {
    const params: Record<string, string> = {};
    if (storeId) params['storeId'] = storeId;
    return firstValueFrom(this.http.get<{ effective: EffectivePrice }>(
      `${this.base}/${encodeURIComponent(companyId)}/products/${encodeURIComponent(productId)}/effective-price`,
      { params }
    ));
  }

  confirmPublication(companyId: string, eventId: string, verifiedAmount?: string): Promise<{ publication: unknown }> {
    return firstValueFrom(this.http.post<{ publication: unknown }>(
      `${this.base}/${encodeURIComponent(companyId)}/price-publication-events/${encodeURIComponent(eventId)}/confirm`,
      verifiedAmount ? { verifiedAmount } : {}
    ));
  }

  async downloadProductsExport(companyId: string): Promise<void> {
    const blob = await firstValueFrom(this.http.get('/api/v2/admin/exports/products.xlsx', {
      params: { companyId },
      responseType: 'blob'
    }));
    this.triggerDownload(blob, `admin-products-${companyId}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.xlsx`);
  }

  async downloadLabelsExport(companyId: string): Promise<void> {
    const blob = await firstValueFrom(this.http.get('/api/v2/admin/exports/labels.xlsx', {
      params: { companyId },
      responseType: 'blob'
    }));
    this.triggerDownload(blob, `admin-labels-${companyId}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.xlsx`);
  }

  private triggerDownload(blob: Blob, fileName: string): void {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  private keyFor(operation: string, payload: unknown): string {
    const signature = `${operation}:${JSON.stringify(payload)}`;
    const existing = this.requestKeys.get(signature);
    if (existing) return existing;
    const key = globalThis.crypto.randomUUID();
    this.requestKeys.set(signature, key);
    return key;
  }
}
