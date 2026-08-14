import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import * as XLSX from 'xlsx';

import { LocalizationService } from '../core/services/localization.service';
import { LabelsService, type BulkSyncStatusResult, type LabelRecord, type ZkongStoreRecord } from '../core/services/labels.service';
import { EmpresaService, type Empresa } from '../core/services/empresa.service';
import { StoreService, type StoreRecord } from '../core/services/store.service';

@Component({
  selector: 'app-labels-page',
  standalone: true,
  imports: [FormsModule],
  template: `
    <section class="page">
      <div class="hero">
        <div>
          <h1>{{ locale.t('labelsTitle') }}</h1>
          <p>{{ locale.t('labelsMessage') }}</p>
          @if (bulkSyncStatus()) {
            <p class="helper">{{ bulkSyncStatus() }}</p>
          }
        </div>
        <div class="actions">
          <button type="button" class="secondary" [disabled]="bulkSyncRunning() || labels().length === 0" (click)="syncAllVisibleLabels()">
            {{ bulkSyncRunning() ? 'Sincronizacion masiva en curso...' : 'Sincronizar visibles (masivo)' }}
          </button>
          <button type="button" class="primary" (click)="createLabel()">Crear etiqueta</button>
        </div>
      </div>

      <div class="form-card">
        <div class="section-title">Crear o cargar etiquetas</div>
        <form (ngSubmit)="submitLabel()">
          <div class="form-row">
            <label>
              Código
              <input [(ngModel)]="form.codigo" name="codigo" placeholder="FP-100" required />
            </label>
            <label>
              Código ZKONG (productCode)
              <input [(ngModel)]="form.codigoZkong" name="codigoZkong" placeholder="ZK-100" />
            </label>
            <label>
              SKU
              <input [(ngModel)]="form.itemBarcode" name="itemBarcode" placeholder="SKU-1001" />
            </label>
          </div>
          <div class="form-row">
            <label>
              Nombre
              <input [(ngModel)]="form.nombre" name="nombre" placeholder="Etiqueta de prueba" />
            </label>
            <label>
              Precio
              <input [(ngModel)]="form.precio" name="precio" placeholder="19.99" />
            </label>
          </div>
          <div class="form-row">
            <label>
              Descripción
              <input [(ngModel)]="form.descripcion" name="descripcion" placeholder="Oferta limitada" />
            </label>
            <label>
              Estado
              <select [(ngModel)]="form.estado" name="estado">
                <option value="pendiente">Pendiente</option>
                <option value="sincronizado">Sincronizado</option>
                <option value="error">Error</option>
                <option value="desvinculada">Desvinculada</option>
              </select>
            </label>
          </div>
          <div class="form-row">
            <label>
              Item Title (ZKONG)
              <input [(ngModel)]="form.itemTitle" name="itemTitle" placeholder="Título para ESL" />
            </label>
            <label>
              Promotion Text (ZKONG)
              <input [(ngModel)]="form.promotionText" name="promotionText" placeholder="Promo visible en ESL" />
            </label>
          </div>
          <div class="form-row">
            <label>
              Product Code (ZKONG)
              <input [(ngModel)]="form.productCode" name="productCode" placeholder="PRODUCT-CODE" />
            </label>
            <label>
              Product SKU (ZKONG)
              <input [(ngModel)]="form.productSku" name="productSku" placeholder="SKU-ZKONG" />
            </label>
            <label>
              BarCode (ZKONG)
              <input [(ngModel)]="form.barCode" name="barCode" placeholder="BARCODE" />
            </label>
          </div>
          <div class="form-row">
            <label>
              Unit Name (numérico)
              <input [(ngModel)]="form.unitName" name="unitName" placeholder="1" />
            </label>
            <label>
              Attr Category
              <input [(ngModel)]="form.attrCategory" name="attrCategory" placeholder="default" />
            </label>
            <label>
              Attr Name
              <input [(ngModel)]="form.attrName" name="attrName" placeholder="default" />
            </label>
          </div>
          <div class="form-row">
            <label>
              Cust Feature 1
              <input [(ngModel)]="form.custFeature1" name="custFeature1" placeholder="Empresa" />
            </label>
            <label>
              Cust Feature 2
              <input [(ngModel)]="form.custFeature2" name="custFeature2" placeholder="Tienda" />
            </label>
          </div>
          <div class="form-row">
            <label>
              Empresa
              <select [(ngModel)]="form.empresaId" name="empresaId" (ngModelChange)="onCompanyChange($event)">
                <option [value]="null">— Sin empresa —</option>
                @for (company of companies(); track company.id) {
                  <option [value]="company.id">{{ company.nombre }}</option>
                }
              </select>
            </label>
            <label>
              Tienda
              <select [(ngModel)]="form.tiendaId" name="tiendaId">
                <option [value]="null">— Selecciona la tienda —</option>
                @for (store of filteredStores(); track store.id) {
                  <option [value]="store.id">{{ store.nombre }} ({{ store.codigo || 'Sin código' }})</option>
                }
              </select>
            </label>
          </div>
          <div class="form-row">
            <label>
              Store ID ZKONG (numerico)
              <select [(ngModel)]="form.zkongStoreId" name="zkongStoreId">
                <option value="">-- Selecciona store ZKONG --</option>
                @for (store of zkongStores(); track store.storeId) {
                  <option [value]="'' + store.storeId">{{ store.storeName }} ({{ store.storeId }})</option>
                }
              </select>
            </label>
            <label>
              PriceTag BarCode (opcional)
              <input [(ngModel)]="form.priceTagBarCode" name="priceTagBarCode" placeholder="100000886" />
            </label>
          </div>
          <div class="actions">
            <button type="submit" class="primary">Guardar</button>
            <button type="button" class="secondary" (click)="resetForm()">Limpiar</button>
          </div>
        </form>

        <div class="divider"></div>
        <div class="import-block">
          <div>
            <strong>Cargar desde Excel</strong>
            <p>Sube una tabla con encabezados canónicos para actualizar etiquetas y payload de ZKONG.</p>
            <p class="helper">Encabezados recomendados: codigo, codigoZkong, nombre, descripcion, precio, itemBarcode, empresa, tienda, estado, zkongStoreId, priceTagBarCode, unitName, attrCategory, attrName, custFeature1, custFeature2, itemTitle, productCode, productSku, promotionText, barCode.</p>
            <p class="helper">Compatibilidad legacy activa: code, etiqueta, zkongCode, sku, barcode, storeIdZkong, eslBarcode, unit.</p>
          </div>
          <label class="file-picker">
            <span>Seleccionar archivo .xlsx</span>
            <input type="file" accept=".xlsx,.xls,.csv" (change)="onFileSelected($event)" />
          </label>
        </div>

        @if (importPreview().length > 0) {
          <div class="preview-card">
            <div class="preview-header">
              <strong>Vista previa</strong>
              <span>{{ importPreview().length }} filas listas para importar</span>
            </div>
            <table class="preview-table">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Empresa</th>
                  <th>Tienda</th>
                  <th>Estado</th>
                  <th>SKU</th>
                </tr>
              </thead>
              <tbody>
                @for (row of importPreview(); track row.codigo + row.empresa + row.tienda) {
                  <tr>
                    <td>{{ row.codigo }}</td>
                    <td>{{ row.empresa || 'Sin empresa' }}</td>
                    <td>{{ row.tienda || '—' }}</td>
                    <td>{{ row.estado }}</td>
                    <td>{{ row.sku || '—' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>

      <div class="table-card">
        @if (loading()) {
          <p class="helper">Cargando etiquetas...</p>
        } @else if (labels().length === 0) {
          <div class="empty-state">
            <strong>No hay etiquetas todavía</strong>
            <p>Completa el formulario y guarda la primera etiqueta para empezar.</p>
          </div>
        } @else {
          <table>
            <thead>
              <tr>
                <th>Código</th>
                <th>Empresa</th>
                <th>Tienda</th>
                <th>Precio</th>
                <th>Descripción</th>
                <th>Estado</th>
                <th>SKU</th>
                <th>Mensaje</th>
              </tr>
            </thead>
            <tbody>
              @for (label of labels(); track label.id) {
                <tr>
                  <td>{{ label.codigo }}</td>
                  <td>{{ label.empresaNombre ?? 'Sin empresa' }}</td>
                  <td>{{ label.tiendaNombre ?? label.storeId ?? '—' }}</td>
                  <td>{{ label.precio ?? '—' }}</td>
                  <td>{{ label.descripcion ?? '—' }}</td>
                  <td>{{ label.estado }}</td>
                  <td>{{ label.itemBarcode ?? '-' }}</td>
                  <td>
                    <span class="sync-state" [class.success]="resolveActionMessage(label) === 'sincronizado'" [class.error]="resolveActionMessage(label) === 'error'">
                      {{ resolveActionMessage(label) }}
                    </span>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        }
      </div>
    </section>
  `,
  styles: `.page { display: grid; gap: 1rem; } .hero { display: flex; justify-content: space-between; align-items: center; gap: 1rem; } h1 { margin: 0 0 0.25rem; } p { margin: 0; color: #536273; } .form-card, .table-card { padding: 1rem; border: 1px solid #cad8e1; border-radius: 12px; background: white; box-shadow: 0 1px 2px rgba(0,0,0,0.04); } .section-title { font-weight: 700; margin-bottom: 0.75rem; color: #23313f; } .form-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0.75rem; margin-bottom: 0.75rem; } label { display: grid; gap: 0.35rem; font-weight: 600; color: #23313f; } input, select, button { font: inherit; } input, select { padding: 0.7rem 0.75rem; border: 1px solid #cad8e1; border-radius: 8px; } .actions { display: flex; gap: 0.75rem; } button { border: 0; border-radius: 999px; padding: 0.7rem 1rem; cursor: pointer; } button[disabled] { opacity: 0.7; cursor: wait; } .primary { background: #0f6fff; color: white; } .secondary { background: #eef3f8; color: #23313f; } .small { padding: 0.45rem 0.7rem; font-size: 0.9rem; } .divider { height: 1px; background: #e8edf2; margin: 1rem 0; } .import-block { display: flex; justify-content: space-between; gap: 1rem; align-items: center; flex-wrap: wrap; } .file-picker { display: inline-flex; align-items: center; gap: 0.5rem; padding: 0.65rem 0.9rem; border: 1px dashed #7aa7ff; border-radius: 999px; color: #0f6fff; background: #f2f7ff; cursor: pointer; } .file-picker input { display: none; } .preview-card { margin-top: 0.75rem; padding: 0.75rem; border: 1px solid #e8edf2; border-radius: 10px; background: #f9fbfd; } .preview-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem; color: #23313f; } .preview-table { width: 100%; border-collapse: collapse; font-size: 0.95rem; } .preview-table th, .preview-table td { padding: 0.55rem 0.45rem; border-bottom: 1px solid #e8edf2; text-align: left; } table { width: 100%; border-collapse: collapse; } th, td { padding: 0.7rem 0.5rem; border-bottom: 1px solid #e8edf2; text-align: left; } .helper, .empty-state { color: #536273; padding: 0.5rem 0; text-align: center; } .action-stack { display: flex; flex-direction: column; align-items: flex-start; gap: 0.35rem; } .sync-state { font-size: 0.8rem; color: #536273; } .sync-state.success { color: #147d3b; } .sync-state.error { color: #b42318; }` 
})
export class LabelsPageComponent implements OnInit {
  protected readonly locale = inject(LocalizationService);
  private readonly labelsService = inject(LabelsService);
  private readonly empresaService = inject(EmpresaService);
  private readonly storeService = inject(StoreService);

  protected readonly labels = signal<LabelRecord[]>([]);
  protected readonly companies = signal<Empresa[]>([]);
  protected readonly stores = signal<StoreRecord[]>([]);
  protected readonly zkongStores = signal<ZkongStoreRecord[]>([]);
  protected readonly loading = signal(true);
  protected readonly bulkSyncRunning = signal(false);
  protected readonly bulkSyncStatus = signal('');
  protected readonly importPreview = signal<Array<{ codigo: string; empresa: string; tienda: string; estado: string; sku: string }>>([]);
  protected readonly syncStatuses = signal<Record<string, string>>({});
  protected readonly syncDetails = signal<Record<string, string>>({});
  protected form: {
    codigo: string;
    codigoZkong: string;
    nombre: string;
    descripcion: string;
    precio: string;
    itemBarcode: string;
    itemTitle: string;
    productCode: string;
    productSku: string;
    promotionText: string;
    barCode: string;
    zkongStoreId: string;
    priceTagBarCode: string;
    unitName: string;
    attrCategory: string;
    attrName: string;
    custFeature1: string;
    custFeature2: string;
    estado: LabelRecord['estado'];
    empresaId: string | null;
    tiendaId: string | null;
  } = {
    codigo: '',
    codigoZkong: '',
    nombre: '',
    descripcion: '',
    precio: '',
    itemBarcode: '',
    itemTitle: '',
    productCode: '',
    productSku: '',
    promotionText: '',
    barCode: '',
    zkongStoreId: '',
    priceTagBarCode: '',
    unitName: '1',
    attrCategory: '',
    attrName: '',
    custFeature1: '',
    custFeature2: '',
    estado: 'pendiente',
    empresaId: null,
    tiendaId: null
  };

  protected readonly filteredStores = computed(() => {
    const empresaId = this.form.empresaId;
    if (!empresaId) {
      return [];
    }
    return this.stores().filter((store) => store.empresaId === empresaId);
  });

  async ngOnInit(): Promise<void> {
    await Promise.all([this.loadLabels(), this.loadCompanies(), this.loadStores(), this.loadZkongStores()]);
  }

  protected createLabel(): void {
    this.form = {
      codigo: '',
      codigoZkong: '',
      nombre: '',
      descripcion: '',
      precio: '',
      itemBarcode: '',
      itemTitle: '',
      productCode: '',
      productSku: '',
      promotionText: '',
      barCode: '',
      zkongStoreId: '',
      priceTagBarCode: '',
      unitName: '1',
      attrCategory: '',
      attrName: '',
      custFeature1: '',
      custFeature2: '',
      estado: 'pendiente',
      empresaId: null,
      tiendaId: null
    };
  }

  protected resetForm(): void {
    this.form = {
      codigo: '',
      codigoZkong: '',
      nombre: '',
      descripcion: '',
      precio: '',
      itemBarcode: '',
      itemTitle: '',
      productCode: '',
      productSku: '',
      promotionText: '',
      barCode: '',
      zkongStoreId: '',
      priceTagBarCode: '',
      unitName: '1',
      attrCategory: '',
      attrName: '',
      custFeature1: '',
      custFeature2: '',
      estado: 'pendiente',
      empresaId: null,
      tiendaId: null
    };
  }

  protected onCompanyChange(empresaId: string | null): void {
    this.form.empresaId = empresaId;
    this.form.tiendaId = null;
  }

  protected async submitLabel(): Promise<void> {
    const payload = this.form;
    const inferredProductCode = payload.codigoZkong.trim() || payload.productCode.trim() || payload.codigo.trim();
    const inferredItemBarcode = payload.itemBarcode.trim() || payload.barCode.trim();
    const inferredProductSku = payload.productSku.trim() || inferredItemBarcode || payload.codigo.trim();
    const inferredItemTitle = payload.itemTitle.trim() || payload.nombre.trim() || payload.codigo.trim();
    const inferredPromotionText = payload.promotionText.trim() || payload.descripcion.trim() || null;

    const normalized = {
      codigo: payload.codigo.trim(),
      codigoZkong: inferredProductCode || null,
      nombre: payload.nombre.trim() || null,
      descripcion: payload.descripcion.trim() || null,
      precio: payload.precio.trim() || null,
      itemBarcode: inferredItemBarcode || null,
      estado: payload.estado,
      empresaId: payload.empresaId ?? null,
      tiendaId: payload.tiendaId ?? null,
      storeId: this.stores().find((store) => store.id === payload.tiendaId)?.nombre ?? null,
      metadata: {
        zkongStoreId: payload.zkongStoreId.trim() || null,
        priceTagBarCode: payload.priceTagBarCode.trim() || null,
        unitName: payload.unitName.trim() || null,
        attrCategory: payload.attrCategory.trim() || null,
        attrName: payload.attrName.trim() || null,
        custFeature1: payload.custFeature1.trim() || null,
        custFeature2: payload.custFeature2.trim() || null,
        itemTitle: inferredItemTitle || null,
        productCode: inferredProductCode || null,
        productSku: inferredProductSku || null,
        promotionText: inferredPromotionText,
        barCode: payload.barCode.trim() || inferredItemBarcode || null
      }
    };

    if (!normalized.codigo) {
      return;
    }

    try {
      await this.labelsService.create(normalized);
      await this.loadLabels();
      this.resetForm();
    } catch (error) {
      console.error('Unable to create label', error);
    }
  }

  protected async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];

    if (!file) {
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

      const payloadRows = rows.map((row) => {
        const codigo = this.readExcelValue(row, ['codigo', 'code', 'etiqueta']);
        const productCode = this.readExcelValue(row, ['productCode']);
        const codigoZkong = this.readExcelValue(row, ['codigoZkong', 'zkongCode']) || productCode;
        const itemTitle = this.readExcelValue(row, ['itemTitle']);
        const promotionText = this.readExcelValue(row, ['promotionText']);
        const nombre = this.readExcelValue(row, ['nombre', 'name']) || itemTitle;
        const descripcion = this.readExcelValue(row, ['descripcion', 'description']) || promotionText;
        const barCode = this.readExcelValue(row, ['barCode']);
        const itemBarcode = this.readExcelValue(row, ['itemBarcode', 'sku', 'barcode', 'item_barcode']) || barCode;
        const productSku = this.readExcelValue(row, ['productSku']) || itemBarcode || codigo;

        return {
          codigo,
          codigoZkong,
          nombre,
          descripcion,
          precio: this.readExcelValue(row, ['precio', 'price', 'originalPrice']),
          sku: itemBarcode,
          empresa: this.readExcelValue(row, ['empresa', 'company', 'empresanombre']),
          tienda: this.readExcelValue(row, ['tienda', 'store', 'tiendaNombre', 'storeName']),
          estado: this.readExcelValue(row, ['estado', 'status']) || 'pendiente',
          zkongStoreId: this.readExcelValue(row, ['zkongStoreId', 'storeIdZkong', 'storeId']),
          priceTagBarCode: this.readExcelValue(row, ['priceTagBarCode', 'eslBarcode', 'priceTagCode']),
          unitName: this.readExcelValue(row, ['unitName', 'unit']),
          attrCategory: this.readExcelValue(row, ['attrCategory']),
          attrName: this.readExcelValue(row, ['attrName']),
          custFeature1: this.readExcelValue(row, ['custFeature1']),
          custFeature2: this.readExcelValue(row, ['custFeature2']),
          itemTitle,
          productCode: productCode || codigoZkong || codigo,
          productSku,
          promotionText,
          barCode: barCode || itemBarcode
        };
      });

      this.importPreview.set(payloadRows.slice(0, 8));
      await this.labelsService.importFromExcel(payloadRows, this.companies());
      await this.loadLabels();
      input.value = '';
    } catch (error) {
      console.error('Unable to import labels', error);
    }
  }

  protected async syncLabel(label: LabelRecord): Promise<void> {
    this.syncStatuses.update((current) => ({ ...current, [label.id]: 'Sincronizando...' }));
    this.syncDetails.update((current) => ({ ...current, [label.id]: '' }));

    const result = await this.labelsService.syncToZkong(label);
    this.syncStatuses.update((current) => ({ ...current, [label.id]: result.success ? 'Sincronizado' : 'Error' }));

    if (result.message) {
      this.syncDetails.update((current) => ({ ...current, [label.id]: result.message || '' }));
      console[result.success ? 'info' : 'error'](result.message);
    }
  }

  protected async diagnoseLabel(label: LabelRecord): Promise<void> {
    const diagnostics = await this.labelsService.runZkongDiagnostics(label);
    if (!diagnostics) {
      this.syncDetails.update((current) => ({ ...current, [label.id]: 'No se pudo obtener diagnóstico ZKONG.' }));
      return;
    }

    const effective = diagnostics.effective;
    const store = diagnostics.storeResolution;
    const message = `Tenant: A ${effective?.agencyId ?? '-'} / M ${effective?.merchantId ?? '-'} | Store: ${store?.storeId ?? '-'} (${store?.source ?? 'n/a'})`;
    this.syncDetails.update((current) => ({ ...current, [label.id]: message }));
  }

  protected async syncAllVisibleLabels(): Promise<void> {
    const visibleLabelIds = this.labels().map((label) => label.id).filter(Boolean);
    if (visibleLabelIds.length === 0) {
      return;
    }

    this.bulkSyncRunning.set(true);
    this.bulkSyncStatus.set(`Iniciando sincronizacion masiva de ${visibleLabelIds.length} etiquetas...`);

    try {
      const start = await this.labelsService.startBulkSync(visibleLabelIds);
      this.bulkSyncStatus.set(`Job ${start.jobId} en cola (${start.total} etiquetas)...`);

      await this.pollBulkSyncJob(start.jobId);
      await this.loadLabels();
    } catch (error) {
      console.error('Unable to start bulk sync', error);
      this.bulkSyncStatus.set('No se pudo iniciar la sincronizacion masiva.');
    } finally {
      this.bulkSyncRunning.set(false);
    }
  }

  protected resolveActionMessage(label: LabelRecord): 'pendiente de sincronizar' | 'sincronizado' | 'error' {
    const syncStatus = this.syncStatuses()[label.id];

    if (syncStatus === 'Sincronizado' || label.estado === 'sincronizado') {
      return 'sincronizado';
    }

    if (syncStatus === 'Error' || label.estado === 'error') {
      return 'error';
    }

    return 'pendiente de sincronizar';
  }

  private async pollBulkSyncJob(jobId: string): Promise<void> {
    const maxAttempts = 180;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const status = await this.labelsService.getBulkSyncStatus(jobId);
      this.bulkSyncStatus.set(this.buildBulkSyncMessage(status));

      if (status.status === 'completed' || status.status === 'completed_with_errors' || status.status === 'failed') {
        this.applyBulkResults(status);
        return;
      }

      await new Promise((resolve) => setTimeout(resolve, 1000));
    }

    this.bulkSyncStatus.set('La sincronizacion masiva sigue en proceso. Puedes consultar nuevamente en unos segundos.');
  }

  private buildBulkSyncMessage(status: BulkSyncStatusResult): string {
    return `Masivo ${status.status}: ${status.processed}/${status.total} | OK: ${status.successCount} | Error: ${status.failCount}`;
  }

  private applyBulkResults(status: BulkSyncStatusResult): void {
    this.syncStatuses.update((current) => {
      const next = { ...current };
      for (const result of status.results) {
        if (!result.labelId) {
          continue;
        }

        next[result.labelId] = result.success ? 'Sincronizado' : 'Error';
      }

      return next;
    });

    this.syncDetails.update((current) => {
      const next = { ...current };

      for (const result of status.results) {
        if (!result.labelId) {
          continue;
        }

        if (result.success) {
          const warningMessage = result.warnings && result.warnings.length > 0 ? ` | ${result.warnings.join(' | ')}` : '';
          next[result.labelId] = `Masivo OK${warningMessage}`;
        } else {
          next[result.labelId] = result.message || result.errorCode || 'Error de sincronizacion';
        }
      }

      return next;
    });
  }

  private readExcelValue(row: Record<string, unknown>, keys: string[]): string {
    for (const key of keys) {
      const value = row[key];
      if (value === null || value === undefined) {
        continue;
      }

      const text = String(value).trim();
      if (text.length > 0) {
        return text;
      }
    }

    return '';
  }

  private async loadLabels(): Promise<void> {
    this.loading.set(true);
    try {
      this.labels.set(await this.labelsService.list());
    } finally {
      this.loading.set(false);
    }
  }

  private async loadCompanies(): Promise<void> {
    try {
      this.companies.set(await this.empresaService.list());
    } catch (error) {
      console.error('Unable to load companies', error);
    }
  }

  private async loadStores(): Promise<void> {
    try {
      this.stores.set(await this.storeService.list());
    } catch (error) {
      console.error('Unable to load stores', error);
    }
  }

  private async loadZkongStores(): Promise<void> {
    try {
      this.zkongStores.set(await this.labelsService.listZkongStores());
    } catch (error) {
      console.error('Unable to load ZKONG stores', error);
    }
  }
}