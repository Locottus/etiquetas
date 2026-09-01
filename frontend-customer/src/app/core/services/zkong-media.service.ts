import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { API_BASE_URL } from '../config/api.config';
import { AuthService } from './auth.service';

export type ZkongMediaMode = 'picture-product' | 'product-image' | 'delete-product-images' | 'merchant-asset' | 'merchant-video';

export type ZkongMediaResponse = {
  providerCode: number | string | null;
  providerMessage: string | null;
  providerOriginalMessage: string | null;
  mediaPath: string | null;
  endpointUsed: string;
  requestSummary: Record<string, unknown>;
  rawResponse: unknown;
};

type MediaParams = Record<string, string | number | boolean | Array<string | number> | null | undefined>;

@Injectable({ providedIn: 'root' })
export class ZkongMediaService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  async uploadPictureProduct(file: File, params: MediaParams): Promise<ZkongMediaResponse> {
    return this.uploadMultipart('/providers/zkong/media/picture-products', file, params);
  }

  async uploadProductImage(file: File, params: MediaParams): Promise<ZkongMediaResponse> {
    return this.uploadMultipart('/providers/zkong/media/product-images', file, params);
  }

  async deleteProductImages(params: MediaParams): Promise<ZkongMediaResponse> {
    const token = this.auth.getToken();
    const response = await firstValueFrom(
      this.http.request<{ success: boolean; data: ZkongMediaResponse }>('DELETE', `${API_BASE_URL}/providers/zkong/media/product-images`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: this.toJsonBody(params)
      })
    );

    return response.data;
  }

  async uploadMerchantAsset(file: File, params: MediaParams): Promise<ZkongMediaResponse> {
    return this.uploadMultipart('/providers/zkong/media/merchant-assets', file, params);
  }

  async uploadMerchantVideo(file: File, params: MediaParams): Promise<ZkongMediaResponse> {
    return this.uploadMultipart('/providers/zkong/media/merchant-videos', file, params);
  }

  private async uploadMultipart(path: string, file: File, params: MediaParams): Promise<ZkongMediaResponse> {
    const token = this.auth.getToken();
    const formData = new FormData();
    formData.append('multipartFile', file, file.name);

    const response = await firstValueFrom(
      this.http.post<{ success: boolean; data: ZkongMediaResponse }>(`${API_BASE_URL}${path}`, formData, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        params: this.toHttpParams(params)
      })
    );

    return response.data;
  }

  private toHttpParams(params: MediaParams): HttpParams {
    let httpParams = new HttpParams();

    Object.entries(params).forEach(([key, value]) => {
      if (value === null || value === undefined || value === '') {
        return;
      }

      if (Array.isArray(value)) {
        httpParams = httpParams.set(key, value.join(','));
        return;
      }

      httpParams = httpParams.set(key, String(value));
    });

    return httpParams;
  }

  private toJsonBody(params: MediaParams): Record<string, string | number | boolean | Array<string | number>> {
    return Object.entries(params).reduce<Record<string, string | number | boolean | Array<string | number>>>((result, [key, value]) => {
      if (value === null || value === undefined || value === '') {
        return result;
      }

      result[key] = value;
      return result;
    }, {});
  }
}