import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

export interface AccessPoint {
  assignable?: boolean;
  id: string; connectionId: string; storeId: string; externalId: string; mac: string | null;
  name: string | null; model: string | null; serialNumber: string | null; online: boolean;
  operstate: string | null; comment: string | null; lastSeenAt: string | null; syncedAt: string | null;
}
export interface ProviderTemplate {
  assignable?: boolean;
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

export type ImportKind = 'products' | 'labels';
export type ResourceKind = 'template' | 'accessPoint';
export interface AssignmentTarget { id: string; displayCode: string; productTitle: string; }
export interface ResourceOperation { id?: string; labelId: string; resourceId?: string; kind?: ResourceKind; status: string; code?: string; errorCode?: string; commandAccepted?: boolean; }
export interface ImportRowError { row: number; code: string; message?: string }
export interface ImportResult {
  mode: 'preview' | 'commit'; totalRows: number; valid: number;
  created: number; updated?: number; unchanged?: number; existing?: number; inactive?: number;
  errors: number; errorDetails: ImportRowError[]; sample: Record<string, unknown>[];
  providerSync?: { requested: boolean; published: number; failed: number; queued?: number; errorCodes: string[] };
}
export interface ImportJob { id: string; companyId: string; storeId: string; filename: string; status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled'; commitRequested: boolean; totalRows: number | null; processedRows: number; summary: ImportResult | null; errorCode: string | null; createdAt?: string; }
export interface ProductSyncSummary { total: number; pending: number; synced: number; failed: number; lastSyncedAt?: string | null }

@Injectable({ providedIn: 'root' })
export class ProviderResourcesService {
  private readonly http = inject(HttpClient);
  private companyUrl(companyId: string): string { return `/api/v2/admin/companies/${encodeURIComponent(companyId)}`; }
  enqueueImport(companyId: string, file: File, options: { storeId: string; commit: boolean; sync: boolean }, key: string): Promise<ImportJob> {
    return firstValueFrom(this.http.post<ImportJob>(`${this.companyUrl(companyId)}/imports/products`, file,
      { params: { storeId: options.storeId, commit: String(options.commit), sync: String(options.sync) },
        headers: { 'content-type': 'application/octet-stream', 'x-file-name': encodeURIComponent(file.name), 'idempotency-key': key } }));
  }
  importJob(companyId: string, id: string): Promise<ImportJob> { return firstValueFrom(this.http.get<ImportJob>(`${this.companyUrl(companyId)}/imports/${encodeURIComponent(id)}`)); }
  importJobs(companyId: string, storeId: string): Promise<{ jobs: ImportJob[] }> { return firstValueFrom(this.http.get<{ jobs: ImportJob[] }>(`${this.companyUrl(companyId)}/imports`, { params: { storeId } })); }
  confirmImport(companyId: string, id: string, sync: boolean, key: string): Promise<ImportJob> { return firstValueFrom(this.http.post<ImportJob>(`${this.companyUrl(companyId)}/imports/${encodeURIComponent(id)}/commit`, { sync }, { headers: { 'idempotency-key': key } })); }
  controlImport(companyId: string, id: string, action: 'cancel' | 'retry'): Promise<ImportJob> { return firstValueFrom(this.http.post<ImportJob>(`${this.companyUrl(companyId)}/imports/${encodeURIComponent(id)}/${action}`, {})); }
  productSyncSummary(companyId: string, storeId: string): Promise<ProductSyncSummary> {
    return firstValueFrom(this.http.get<ProductSyncSummary>(`${this.companyUrl(companyId)}/product-sync`, { params: { storeId, details: 'false' } }));
  }
  assignmentTargets(companyId: string, connectionId: string, storeId: string, search: string): Promise<{ labels: AssignmentTarget[] }> {
    return firstValueFrom(this.http.get<{ labels: AssignmentTarget[] }>(`${this.companyUrl(companyId)}/label-resource-assignments/targets`, { params: { connectionId, storeId, search } }));
  }
  assignResource(companyId: string, body: { kind: ResourceKind; resourceId: string; labelIds: string[]; idempotencyKey: string }): Promise<{ results: ResourceOperation[] }> {
    return firstValueFrom(this.http.post<{ results: ResourceOperation[] }>(`${this.companyUrl(companyId)}/label-resource-assignments`, body));
  }
  resourceOperations(companyId: string, connectionId: string, storeId: string): Promise<{ operations: ResourceOperation[] }> {
    return firstValueFrom(this.http.get<{ operations: ResourceOperation[] }>(`${this.companyUrl(companyId)}/label-resource-assignments`, { params: { connectionId, storeId } }));
  }
  reconcileResource(companyId: string, id: string): Promise<unknown> {
    return firstValueFrom(this.http.post(`${this.companyUrl(companyId)}/label-resource-assignments/${encodeURIComponent(id)}/reconcile`, {}));
  }
  accessPoints(companyId: string, storeId: string, connectionId?: string): Promise<{ accessPoints: AccessPoint[] }> {
    return firstValueFrom(this.http.get<{ accessPoints: AccessPoint[] }>(`${this.companyUrl(companyId)}/access-points`, { params: { storeId, ...(connectionId ? { connectionId } : {}) } }));
  }
  templates(companyId: string, storeId: string, connectionId?: string): Promise<{ templates: ProviderTemplate[] }> {
    return firstValueFrom(this.http.get<{ templates: ProviderTemplate[] }>(`${this.companyUrl(companyId)}/templates`, { params: { storeId, ...(connectionId ? { connectionId } : {}) } }));
  }
  media(companyId: string, storeId: string, connectionId?: string): Promise<{ media: ProviderMedia[] }> {
    return firstValueFrom(this.http.get<{ media: ProviderMedia[] }>(`${this.companyUrl(companyId)}/media`, { params: { storeId, ...(connectionId ? { connectionId } : {}) } }));
  }
  syncAccessPoints(companyId: string, connectionId: string, storeId: string): Promise<{ synced: number; markedOffline: number }> {
    return firstValueFrom(this.http.post<{ synced: number; markedOffline: number }>(`${this.companyUrl(companyId)}/connections/${encodeURIComponent(connectionId)}/access-points/sync`, { storeId }));
  }
  syncTemplates(companyId: string, connectionId: string, storeId: string): Promise<{ synced: number; disabled: number }> {
    return firstValueFrom(this.http.post<{ synced: number; disabled: number }>(`${this.companyUrl(companyId)}/connections/${encodeURIComponent(connectionId)}/templates/sync`, { storeId }));
  }
  importTemplate(kind: ImportKind): Promise<Blob> {
    return firstValueFrom(this.http.get('/api/v2/admin/import-template', { params: { kind }, responseType: 'blob' }));
  }
  importFile(companyId: string, connectionId: string, kind: ImportKind, file: File,
    options: { storeId: string; commit: boolean; sync: boolean }): Promise<ImportResult> {
    const params: Record<string, string> = { storeId: options.storeId, commit: String(options.commit) };
    if (kind === 'products') params['sync'] = String(options.sync);
    return firstValueFrom(this.http.post<ImportResult>(
      `${this.companyUrl(companyId)}${kind === 'labels' ? `/connections/${encodeURIComponent(connectionId)}` : ''}/import-file/${kind}`, file,
      { params, headers: { 'Content-Type': 'application/octet-stream' } }));
  }
  uploadImage(companyId: string, connectionId: string, body: ProductImage): Promise<Pick<ProviderMedia, 'id' | 'mediaPath' | 'contentType' | 'sizeBytes'>> {
    return firstValueFrom(this.http.post<Pick<ProviderMedia, 'id' | 'mediaPath' | 'contentType' | 'sizeBytes'>>(`${this.companyUrl(companyId)}/connections/${encodeURIComponent(connectionId)}/media/product-image`, body));
  }
}
