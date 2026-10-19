import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

export interface AccessPoint {
  id: string; connectionId: string; storeId: string; externalId: string; mac: string | null;
  name: string | null; model: string | null; serialNumber: string | null; online: boolean;
  operstate: string | null; comment: string | null; lastSeenAt: string | null; syncedAt: string | null;
}
export interface ProviderTemplate {
  id: string; connectionId: string; storeId: string; externalId: string; name: string;
  sceneNumber: number | null; hardwareType: string | null; size: string | null; resolution: string | null;
  attrCategory: string | null; attrName: string | null; itemCount: number; enabled: boolean; syncedAt: string | null;
}
export interface ProviderMedia {
  id: string; connectionId: string; storeId: string; kind: string; productCode: string;
  mediaPath: string; contentType: string; sizeBytes: number; createdAt: string;
}
export interface ProductImage {
  storeId: string; barCode: string; picNum?: number; contentType: string; dataBase64: string;
}

@Injectable({ providedIn: 'root' })
export class ProviderResourcesService {
  private readonly http = inject(HttpClient);
  private companyUrl(companyId: string): string { return `/api/v2/admin/companies/${encodeURIComponent(companyId)}`; }
  accessPoints(companyId: string, storeId: string): Promise<{ accessPoints: AccessPoint[] }> {
    return firstValueFrom(this.http.get<{ accessPoints: AccessPoint[] }>(`${this.companyUrl(companyId)}/access-points`, { params: { storeId } }));
  }
  templates(companyId: string, storeId: string): Promise<{ templates: ProviderTemplate[] }> {
    return firstValueFrom(this.http.get<{ templates: ProviderTemplate[] }>(`${this.companyUrl(companyId)}/templates`, { params: { storeId } }));
  }
  media(companyId: string, storeId: string): Promise<{ media: ProviderMedia[] }> {
    return firstValueFrom(this.http.get<{ media: ProviderMedia[] }>(`${this.companyUrl(companyId)}/media`, { params: { storeId } }));
  }
  syncAccessPoints(companyId: string, connectionId: string, storeId: string): Promise<{ synced: number; markedOffline: number }> {
    return firstValueFrom(this.http.post<{ synced: number; markedOffline: number }>(`${this.companyUrl(companyId)}/connections/${encodeURIComponent(connectionId)}/access-points/sync`, { storeId }));
  }
  syncTemplates(companyId: string, connectionId: string, storeId: string): Promise<{ synced: number; disabled: number }> {
    return firstValueFrom(this.http.post<{ synced: number; disabled: number }>(`${this.companyUrl(companyId)}/connections/${encodeURIComponent(connectionId)}/templates/sync`, { storeId }));
  }
  uploadImage(companyId: string, connectionId: string, body: ProductImage): Promise<Pick<ProviderMedia, 'id' | 'mediaPath' | 'contentType' | 'sizeBytes'>> {
    return firstValueFrom(this.http.post<Pick<ProviderMedia, 'id' | 'mediaPath' | 'contentType' | 'sizeBytes'>>(`${this.companyUrl(companyId)}/connections/${encodeURIComponent(connectionId)}/media/product-image`, body));
  }
}
