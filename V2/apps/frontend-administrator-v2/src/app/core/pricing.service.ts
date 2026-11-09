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
}

@Injectable({ providedIn: 'root' })
export class PricingService {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/v2/companies';

  prices(companyId: string): Promise<{ prices: ProductPrice[] }> {
    return firstValueFrom(this.http.get<{ prices: ProductPrice[] }>(`${this.base}/${encodeURIComponent(companyId)}/prices`));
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
    return firstValueFrom(this.http.post<{ price: ProductPrice }>(`${this.base}/${encodeURIComponent(companyId)}/prices`, payload));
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
      payload
    ));
  }

  bulk(companyId: string, payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    return firstValueFrom(this.http.post<Record<string, unknown>>(`${this.base}/${encodeURIComponent(companyId)}/prices/bulk`, payload));
  }

  promotions(companyId: string): Promise<{ promotions: unknown[] }> {
    return firstValueFrom(this.http.get<{ promotions: unknown[] }>(`${this.base}/${encodeURIComponent(companyId)}/promotions`));
  }

  createPromotion(companyId: string, payload: Record<string, unknown>): Promise<{ promotion: unknown }> {
    return firstValueFrom(this.http.post<{ promotion: unknown }>(`${this.base}/${encodeURIComponent(companyId)}/promotions`, payload));
  }

  publish(companyId: string, priceId: string): Promise<{ publication: { priceId: string; events: unknown[] } }> {
    return firstValueFrom(this.http.post<{ publication: { priceId: string; events: unknown[] } }>(
      `${this.base}/${encodeURIComponent(companyId)}/prices/${encodeURIComponent(priceId)}/publish`,
      {}
    ));
  }

  publicationEvents(companyId: string): Promise<{ events: PricePublicationEvent[] }> {
    return firstValueFrom(this.http.get<{ events: PricePublicationEvent[] }>(`${this.base}/${encodeURIComponent(companyId)}/price-publication-events`));
  }
}
