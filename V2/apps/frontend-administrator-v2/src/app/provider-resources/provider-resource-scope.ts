import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { ExternalStore, ManagedProviderConnection, ProviderCompany, ProviderConnectionsService } from '../core/provider-connections.service';

@Injectable()
export class ProviderResourceScope {
  private readonly api = inject(ProviderConnectionsService);
  private readonly destroyRef = inject(DestroyRef);
  readonly companies = signal<ProviderCompany[]>([]);
  readonly connections = signal<ManagedProviderConnection[]>([]);
  readonly stores = signal<ExternalStore[]>([]);
  readonly companyId = signal('');
  readonly connectionId = signal('');
  readonly storeId = signal('');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  constructor() { void this.loadCompanies(); }

  loadCompanies(): Promise<void> {
    return this.run(async () => { const result = await this.api.companies(); if (!this.destroyRef.destroyed) this.companies.set(result.companies); });
  }

  selectCompany(id: string, companyOnly = false): Promise<void> {
    if (this.busy()) return Promise.resolve();
    this.companyId.set(id);
    this.connectionId.set('');
    this.storeId.set('');
    this.connections.set([]);
    this.stores.set([]);
    this.error.set(null);
    return id ? this.run(async () => {
      if (companyOnly) {
        const result = await this.api.stores(id);
        if (!this.destroyRef.destroyed) this.stores.set(result.stores.map((store) => ({ externalId: store.id, name: store.name, enabled: true, storeId: store.id })));
        return;
      }
      const result = await this.api.connections(id);
      if (!this.destroyRef.destroyed) this.connections.set(result.connections);
    }) : Promise.resolve();
  }

  selectConnection(id: string): Promise<void> {
    if (this.busy()) return Promise.resolve();
    this.connectionId.set(id);
    this.storeId.set('');
    this.stores.set([]);
    this.error.set(null);
    return id ? this.run(async () => {
      const result = await this.api.discover(this.companyId(), id);
      if (!this.destroyRef.destroyed) this.stores.set(result.stores.filter((store) => store.storeId !== null));
    }) : Promise.resolve();
  }

  selectStore(id: string): void {
    if (this.busy()) return;
    this.error.set(null);
    this.storeId.set(this.stores().some((store) => store.storeId === id) ? id : '');
  }

  async run(action: () => Promise<void>): Promise<void> {
    if (this.busy() || this.destroyRef.destroyed) return;
    this.busy.set(true);
    this.error.set(null);
    try { await action(); }
    catch (error) {
      if (!this.destroyRef.destroyed) {
        const code = error instanceof HttpErrorResponse && typeof error.error?.code === 'string' ? error.error.code : null;
        const messages: Record<string, string> = {
          MEDIA_TYPE_UNSUPPORTED: 'Formato no permitido. Usa PNG o JPEG.',
          MEDIA_TOO_LARGE: 'La imagen supera el máximo de 512 KB.',
          MEDIA_INVALID: 'La imagen o los datos enviados no son válidos.',
          STORE_MAPPING_MISSING: 'La tienda no está mapeada en esta conexión.',
          CAPABILITY_NOT_SUPPORTED: 'El proveedor no admite esta operación.',
          IMPORT_FILE_EMPTY: 'El archivo no tiene filas de datos.',
          IMPORT_FILE_UNREADABLE: 'No se pudo leer el archivo. Usa un .xlsx, .xls o .csv válido.',
          IMPORT_FILE_TOO_MANY_ROWS: 'El archivo supera el máximo de filas permitido. Divídelo en partes.',
          IMPORT_FILE_MISSING_CODE: 'Falta la columna de código (gtin o sku).',
          IMPORT_FILE_MISSING_TITLE: 'Falta la columna de nombre (title).',
          IMPORT_FILE_MISSING_PRICE: 'Falta la columna de precio (price).',
          IMPORT_FILE_MISSING_LABEL_CODE: 'Falta la columna de etiqueta (etiqueta o label).'
        };
        const message = code && messages[code] ? messages[code] : error instanceof HttpErrorResponse && error.status === 502
          ? 'El proveedor no pudo completar la operación.' : 'No se pudo completar la solicitud. Inténtalo de nuevo.';
        this.error.set(`${message}${code ? ` (${code})` : ''}`);
      }
    } finally { this.busy.set(false); }
  }
}
