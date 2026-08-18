import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { API_BASE_URL } from '../config/api.config';

export type ArticleRecord = {
  id: string;
  empresaId: string;
  productCode: string;
  productSku: string | null;
  itemTitle: string | null;
  barCode: string | null;
  price: string | null;
  originalPrice: string | null;
  unitName: number | null;
  zkongStoreId: string | null;
  priceTagBarCode: string | null;
  activo: boolean;
};

@Injectable({ providedIn: 'root' })
export class ArticleService {
  private readonly http = inject(HttpClient);

  async list(empresaId?: string | null): Promise<ArticleRecord[]> {
    const params = empresaId ? { empresaId } : undefined;

    const response = await firstValueFrom(
      this.http.get<{ success: boolean; data: ArticleRecord[] }>(`${API_BASE_URL}/articles`, { params })
    );

    return response.data ?? [];
  }
}
