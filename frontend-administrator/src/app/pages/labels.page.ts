import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import * as XLSX from 'xlsx';

import { LocalizationService } from '../core/services/localization.service';
import { LabelsService, type BulkSyncStatusResult, type LabelRecord, type ZkongStoreRecord } from '../core/services/labels.service';
import { EmpresaService, type Empresa } from '../core/services/empresa.service';
import { StoreService, type StoreRecord } from '../core/services/store.service';

type ImportDraftRow = {
  codigo: string;
  codigoZkong: string;
  nombre: string;
  descripcion: string;
  precio: string;
  sku: string;
  empresa: string;
  tienda: string;
  estado: string;
  zkongStoreId: string;
  priceTagBarCode: string;
  unitName: string;
  attrCategory: string;
  attrName: string;
  custFeature1: string;
  custFeature2: string;
  itemTitle: string;
  productCode: string;
  productSku: string;
  promotionText: string;
  barCode: string;
};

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
          <button
            type="button"
            class="secondary"
            [disabled]="!selectedCompanyId() || bulkSyncRunning() || filteredLabels().length === 0"
            (click)="syncAllVisibleLabels()"
          >
            {{ bulkSyncRunning() ? 'Sincronizacion masiva en curso...' : 'Sincronizar visibles (masivo)' }}
          </button>
          <button type="button" class="primary" [disabled]="!selectedCompanyId()" (click)="startCreateLabel()">Nueva etiqueta</button>
        </div>
      </div>

      <div class="context-card">
        <label>
          Empresa obligatoria para operar
          <select [ngModel]="selectedCompanyId()" (ngModelChange)="onCompanyContextChange($event)">
            <option [ngValue]="null">Selecciona una empresa...</option>
            @for (company of companies(); track company.id) {
              <option [ngValue]="company.id">{{ company.nombre }}</option>
            }
          </select>
        </label>
        <p class="helper">La configuracion de tiendas, etiquetas e importacion se filtra por la empresa seleccionada.</p>
      </div>

      @if (!selectedCompanyId()) {
        <div class="empty-state locked">
          <strong>Selecciona una empresa para continuar</strong>
          <p>Primero elige una empresa para administrar altas, bajas, cambios e importaciones de etiquetas relacionadas.</p>
        </div>
      } @else {
        <div class="form-card">
          <div class="section-title">{{ editingLabelId() ? 'Editar etiqueta' : 'Alta de etiqueta' }}</div>
          <form (ngSubmit)="submitLabel()">
            <div class="form-row">
              <label>
                Codigo
                <input [(ngModel)]="form.codigo" name="codigo" placeholder="FP-100" required />
              </label>
              <label>
                Codigo ZKONG (productCode)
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
                Descripcion
                <input [(ngModel)]="form.descripcion" name="descripcion" placeholder="Oferta limitada" />
              </label>
              <label>
                Tienda destino
                <select [(ngModel)]="form.tiendaId" name="tiendaId" required>
                  <option [ngValue]="null">Selecciona la tienda...</option>
                  @for (store of stores(); track store.id) {
                    <option [ngValue]="store.id">{{ store.nombre }} ({{ store.codigo || 'Sin codigo' }})</option>
                  }
                </select>
              </label>
            </div>

            <details class="advanced">
              <summary>Campos avanzados de sincronizacion ZKONG</summary>
              <div class="form-row">
                <label>
                  Item Title
                  <input [(ngModel)]="form.itemTitle" name="itemTitle" placeholder="Titulo para ESL" />
                </label>
                <label>
                  Promotion Text
                  <input [(ngModel)]="form.promotionText" name="promotionText" placeholder="Promo visible en ESL" />
                </label>
              </div>

              <div class="form-row">
                <label>
                  Product Code
                  <input [(ngModel)]="form.productCode" name="productCode" placeholder="PRODUCT-CODE" />
                </label>
                <label>
                  Product SKU
                  <input [(ngModel)]="form.productSku" name="productSku" placeholder="SKU-ZKONG" />
                </label>
                <label>
                  BarCode
                  <input [(ngModel)]="form.barCode" name="barCode" placeholder="BARCODE" />
                </label>
              </div>

              <div class="form-row">
                <label>
                  Store ID ZKONG (numerico)
                  <select [(ngModel)]="form.zkongStoreId" name="zkongStoreId">
                    <option value="">Selecciona store ZKONG</option>
                    @for (store of zkongStores(); track store.storeId) {
                      <option [value]="'' + store.storeId">{{ store.storeName }} ({{ store.storeId }})</option>
                    }
                  </select>
                </label>
                <label>
                  PriceTag BarCode
                  <input [(ngModel)]="form.priceTagBarCode" name="priceTagBarCode" placeholder="100000886" />
                </label>
                <label>
                  Unit Name
                  <input [(ngModel)]="form.unitName" name="unitName" placeholder="1" />
                </label>
              </div>

              <div class="form-row">
                <label>
                  Attr Category
                  <input [(ngModel)]="form.attrCategory" name="attrCategory" placeholder="default" />
                </label>
                <label>
                  Attr Name
                  <input [(ngModel)]="form.attrName" name="attrName" placeholder="default" />
                </label>
                <label>
                  Cust Feature 1
                  <input [(ngModel)]="form.custFeature1" name="custFeature1" placeholder="Empresa" />
                </label>
              </div>

              <div class="form-row">
                <label>
                  Cust Feature 2
                  <input [(ngModel)]="form.custFeature2" name="custFeature2" placeholder="Tienda" />
                </label>
              </div>
            </details>

            <div class="actions">
              <button type="submit" class="primary" [disabled]="saving()">{{ saving() ? 'Guardando...' : (editingLabelId() ? 'Guardar cambios' : 'Crear etiqueta') }}</button>
              <button type="button" class="secondary" [disabled]="saving()" (click)="resetForm()">Limpiar</button>
            </div>
          </form>

          <div class="divider"></div>

          <div class="import-block">
            <div>
              <strong>Carga de Excel optimizada</strong>
              <p>Flujo recomendado: 1) Selecciona archivo, 2) valida vista previa, 3) confirma importacion.</p>
              <p class="helper">Encabezados recomendados: codigo, codigoZkong, nombre, descripcion, precio, itemBarcode, tienda, estado, zkongStoreId, priceTagBarCode.</p>
            </div>

            <label
              class="file-picker"
              [class.dragging]="draggingFile()"
              (dragover)="onDragOver($event)"
              (dragleave)="onDragLeave($event)"
              (drop)="onDropFile($event)"
            >
              <span>{{ selectedImportFileName() || 'Arrastra o selecciona .xlsx/.xls/.csv' }}</span>
              <input type="file" accept=".xlsx,.xls,.csv" (change)="onFileSelected($event)" />
            </label>
          </div>

          @if (importErrors().length > 0) {
            <div class="import-errors">
              @for (err of importErrors(); track err) {
                <p>{{ err }}</p>
              }
            </div>
          }

          @if (importPreview().length > 0) {
            <div class="preview-card">
              <div class="preview-header">
                <div>
                  <strong>Vista previa</strong>
                  <span>{{ importSummary() }}</span>
                </div>
                <div class="actions">
                  <button type="button" class="secondary" [disabled]="importing()" (click)="clearImportDraft()">Descartar</button>
                  <button type="button" class="primary" [disabled]="importing() || importErrors().length > 0 || importPayloadRows().length === 0" (click)="confirmImport()">
                    {{ importing() ? 'Importando...' : 'Confirmar importacion' }}
                  </button>
                </div>
              </div>

              <table class="preview-table">
                <thead>
                  <tr>
                    <th>Codigo</th>
                    <th>Tienda</th>
                    <th>Estado</th>
                    <th>SKU</th>
                  </tr>
                </thead>
                <tbody>
                  @for (row of importPreview(); track row.codigo + row.tienda + row.sku) {
                    <tr>
                      <td>{{ row.codigo }}</td>
                      <td>{{ row.tienda || 'Sin tienda' }}</td>
                      <td>{{ row.estado || 'pendiente' }}</td>
                      <td>{{ row.sku || '-' }}</td>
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
              <strong>No hay etiquetas en esta empresa</strong>
              <p>Usa alta manual o importacion para crear las primeras etiquetas relacionadas.</p>
            </div>
          } @else {
            <div class="filter-row">
              <label>
                Buscar por codigo, nombre o SKU
                <input [ngModel]="filterText()" (ngModelChange)="filterText.set($event || '')" placeholder="Ej. FP-100 o SKU-1001" />
              </label>
              <label>
                Estado
                <select [ngModel]="filterStatus()" (ngModelChange)="onFilterStatusChange($event)">
                  <option value="all">Todos</option>
                  <option value="pendiente">Pendiente</option>
                  <option value="sincronizado">Sincronizado</option>
                  <option value="error">Error</option>
                  <option value="desvinculada">Desvinculada</option>
                </select>
              </label>
              <label>
                Tienda
                <select [ngModel]="filterStoreId()" (ngModelChange)="onFilterStoreChange($event)">
                  <option [ngValue]="null">Todas</option>
                  @for (store of stores(); track store.id) {
                    <option [ngValue]="store.id">{{ store.nombre }} ({{ store.codigo || 'Sin codigo' }})</option>
                  }
                </select>
              </label>
              <label class="checkbox-inline">
                <input type="checkbox" [ngModel]="includeUnlinked()" (ngModelChange)="includeUnlinked.set($event ? true : false)" />
                Incluir desvinculadas
              </label>
              <button type="button" class="secondary small" (click)="clearFilters()">Limpiar filtros</button>
            </div>

            @if (filteredLabels().length === 0) {
              <div class="empty-state">
                <strong>Sin resultados con los filtros actuales</strong>
                <p>Ajusta los filtros o limpia la busqueda para volver a ver etiquetas.</p>
              </div>
            } @else {
            <table>
              <thead>
                <tr>
                  <th>Codigo</th>
                  <th>Tienda</th>
                  <th>Precio</th>
                  <th>Estado</th>
                  <th>SKU</th>
                  <th>Mensaje</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                @for (label of filteredLabels(); track label.id) {
                  <tr>
                    <td>{{ label.codigo }}</td>
                    <td>{{ label.tiendaNombre ?? label.storeId ?? 'Sin tienda' }}</td>
                    <td>{{ label.precio ?? '-' }}</td>
                    <td>{{ label.estado }}</td>
                    <td>{{ label.itemBarcode ?? '-' }}</td>
                    <td>
                      <span class="sync-state" [class.success]="resolveActionMessage(label) === 'sincronizado'" [class.error]="resolveActionMessage(label) === 'error'">
                        {{ resolveActionMessage(label) }}
                      </span>
                    </td>
                    <td>
                      <div class="row-actions">
                        <button type="button" class="secondary small" (click)="editLabel(label)">Editar</button>
                        <button type="button" class="secondary small" (click)="prepareStoreChange(label)">Cambiar tienda</button>
                        <button type="button" class="secondary small" (click)="syncLabel(label)">Sincronizar</button>
                        <button type="button" class="secondary small" (click)="diagnoseLabel(label)">Diagnosticar</button>
                        <button type="button" class="danger small" [disabled]="deletingId() === label.id" (click)="deleteLabel(label)">
                          {{ deletingId() === label.id ? 'Eliminando...' : 'Baja' }}
                        </button>
                      </div>
                      @if (syncDetails()[label.id]) {
                        <p class="helper row-message">{{ syncDetails()[label.id] }}</p>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
            }
          }
        </div>
      }
    </section>
  `,
  styles: `.page { display: grid; gap: 1rem; }
.hero { display: flex; justify-content: space-between; align-items: center; gap: 1rem; }
.context-card, .form-card, .table-card { padding: 1rem; border: 1px solid #cad8e1; border-radius: 12px; background: #ffffff; box-shadow: 0 1px 2px rgba(0,0,0,0.04); }
h1 { margin: 0 0 0.25rem; }
p { margin: 0; color: #536273; }
.section-title { font-weight: 700; margin-bottom: 0.75rem; color: #23313f; }
.form-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0.75rem; margin-bottom: 0.75rem; }
label { display: grid; gap: 0.35rem; font-weight: 600; color: #23313f; }
input, select, button { font: inherit; }
input, select { padding: 0.7rem 0.75rem; border: 1px solid #cad8e1; border-radius: 8px; }
.actions { display: flex; gap: 0.75rem; align-items: center; flex-wrap: wrap; }
button { border: 0; border-radius: 999px; padding: 0.7rem 1rem; cursor: pointer; }
button:disabled { opacity: 0.7; cursor: not-allowed; }
.primary { background: #0f6fff; color: white; }
.secondary { background: #eef3f8; color: #23313f; }
.danger { background: #ffecec; color: #b52e31; }
.small { padding: 0.45rem 0.7rem; font-size: 0.9rem; }
.helper { color: #536273; }
.divider { height: 1px; background: #e8edf2; margin: 1rem 0; }
.advanced { border: 1px solid #e8edf2; border-radius: 10px; padding: 0.65rem; margin-bottom: 1rem; }
.advanced summary { cursor: pointer; font-weight: 700; color: #23313f; margin-bottom: 0.65rem; }
.import-block { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; }
.file-picker { display: inline-flex; align-items: center; gap: 0.5rem; padding: 0.65rem 0.9rem; border: 1px dashed #7aa7ff; border-radius: 999px; color: #0f6fff; background: #f2f7ff; cursor: pointer; transition: all 160ms ease; }
.file-picker.dragging { border-color: #0f6fff; background: #e8f1ff; transform: scale(1.01); }
.file-picker input { display: none; }
.import-errors { margin-top: 0.8rem; background: #fff4f4; border: 1px solid #ffd7d7; color: #9d2f2f; border-radius: 10px; padding: 0.75rem; display: grid; gap: 0.3rem; }
.preview-card { margin-top: 0.75rem; padding: 0.75rem; border: 1px solid #e8edf2; border-radius: 10px; background: #f9fbfd; }
.preview-header { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; flex-wrap: wrap; margin-bottom: 0.5rem; color: #23313f; }
.preview-header span { display: block; color: #536273; font-size: 0.92rem; }
.preview-table, table { width: 100%; border-collapse: collapse; }
.preview-table th, .preview-table td, th, td { padding: 0.65rem 0.45rem; border-bottom: 1px solid #e8edf2; text-align: left; }
.filter-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 0.65rem; align-items: end; margin-bottom: 0.85rem; }
.checkbox-inline { display: flex; gap: 0.45rem; align-items: center; font-weight: 600; }
.checkbox-inline input { width: 16px; height: 16px; }
.empty-state { border: 1px dashed #cad8e1; border-radius: 10px; padding: 1rem; display: grid; gap: 0.25rem; background: #f9fbfd; }
.empty-state.locked { background: #f4f7fa; }
.row-actions { display: flex; gap: 0.45rem; flex-wrap: wrap; }
.row-message { margin-top: 0.35rem; max-width: 44ch; }
.sync-state.success { color: #0f7a38; font-weight: 700; }
.sync-state.error { color: #b52e31; font-weight: 700; }
@media (max-width: 900px) {
  .hero { flex-direction: column; align-items: flex-start; }
}`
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

  protected readonly selectedCompanyId = signal<string | null>(null);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly deletingId = signal<string | null>(null);
  protected readonly editingLabelId = signal<string | null>(null);

  protected readonly bulkSyncRunning = signal(false);
  protected readonly bulkSyncStatus = signal('');
  protected readonly syncStatuses = signal<Record<string, string>>({});
  protected readonly syncDetails = signal<Record<string, string>>({});

  protected readonly filterText = signal('');
  protected readonly filterStatus = signal<'all' | LabelRecord['estado']>('all');
  protected readonly filterStoreId = signal<string | null>(null);
  protected readonly includeUnlinked = signal(false);
  protected readonly filteredLabels = computed(() => {
    const search = this.filterText().trim().toLowerCase();
    const status = this.filterStatus();
    const storeId = this.filterStoreId();

    return this.labels().filter((label) => {
      if (!this.includeUnlinked() && label.estado === 'desvinculada') {
        return false;
      }

      if (status !== 'all' && label.estado !== status) {
        return false;
      }

      if (storeId && label.tiendaId !== storeId) {
        return false;
      }

      if (!search) {
        return true;
      }

      const searchFields = [
        label.codigo,
        label.codigoZkong,
        label.nombre,
        label.itemBarcode,
        label.tiendaNombre,
        label.storeId
      ];

      return searchFields.some((field) => (field || '').toLowerCase().includes(search));
    });
  });

  protected readonly draggingFile = signal(false);
  protected readonly importing = signal(false);
  protected readonly selectedImportFileName = signal('');
  protected readonly importPayloadRows = signal<Array<Record<string, unknown>>>([]);
  protected readonly importPreview = signal<ImportDraftRow[]>([]);
  protected readonly importErrors = signal<string[]>([]);
  protected readonly importSummary = computed(() => {
    const total = this.importPayloadRows().length;
    if (total === 0) {
      return '';
    }

    const preview = this.importPreview().length;
    return `${total} filas validas listas. Mostrando ${preview} en vista previa.`;
  });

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
    tiendaId: string | null;
  } = this.buildEmptyForm();

  async ngOnInit(): Promise<void> {
    await this.loadCompanies();
    await this.loadZkongStores();

    const firstCompany = this.companies()[0]?.id ?? null;
    if (firstCompany) {
      await this.onCompanyContextChange(firstCompany);
    }
  }

  protected async onCompanyContextChange(nextCompanyId: string | null): Promise<void> {
    const normalized = this.normalizeNullable(nextCompanyId);
    this.selectedCompanyId.set(normalized);
    this.resetForm();
    this.clearFilters();
    this.clearImportDraft();

    if (!normalized) {
      this.labels.set([]);
      this.stores.set([]);
      return;
    }

    await Promise.all([this.loadStores(normalized), this.loadLabels(normalized)]);
  }

  protected startCreateLabel(): void {
    this.editingLabelId.set(null);
    this.form = this.buildEmptyForm();
  }

  protected editLabel(label: LabelRecord): void {
    this.editingLabelId.set(label.id);

    const metadata = (label.metadata || {}) as Record<string, unknown>;

    this.form = {
      codigo: label.codigo,
      codigoZkong: label.codigoZkong ?? this.asString(metadata['productCode']),
      nombre: label.nombre ?? '',
      descripcion: label.descripcion ?? '',
      precio: label.precio ?? this.asString(metadata['precio']),
      itemBarcode: label.itemBarcode ?? this.asString(metadata['productSku']) ?? this.asString(metadata['barCode']),
      itemTitle: this.asString(metadata['itemTitle']),
      productCode: this.asString(metadata['productCode']),
      productSku: this.asString(metadata['productSku']),
      promotionText: this.asString(metadata['promotionText']),
      barCode: this.asString(metadata['barCode']),
      zkongStoreId: this.asString(metadata['zkongStoreId']),
      priceTagBarCode: this.asString(metadata['priceTagBarCode']),
      unitName: this.asString(metadata['unitName']) || '1',
      attrCategory: this.asString(metadata['attrCategory']),
      attrName: this.asString(metadata['attrName']),
      custFeature1: this.asString(metadata['custFeature1']),
      custFeature2: this.asString(metadata['custFeature2']),
      estado: label.estado,
      tiendaId: label.tiendaId ?? null
    };
  }

  protected prepareStoreChange(label: LabelRecord): void {
    this.editLabel(label);
  }

  protected resetForm(): void {
    this.editingLabelId.set(null);
    this.form = this.buildEmptyForm();
  }

  protected onFilterStatusChange(value: 'all' | LabelRecord['estado']): void {
    this.filterStatus.set(value || 'all');
  }

  protected onFilterStoreChange(value: string | null): void {
    this.filterStoreId.set(this.normalizeNullable(value));
  }

  protected clearFilters(): void {
    this.filterText.set('');
    this.filterStatus.set('all');
    this.filterStoreId.set(null);
    this.includeUnlinked.set(false);
  }

  protected async submitLabel(): Promise<void> {
    const companyId = this.selectedCompanyId();
    if (!companyId) {
      this.importErrors.set(['Debes seleccionar empresa antes de guardar.']);
      return;
    }

    const payload = this.form;
    const inferredProductCode = payload.codigoZkong.trim() || payload.productCode.trim() || payload.codigo.trim();
    const inferredItemBarcode = payload.itemBarcode.trim() || payload.barCode.trim();
    const inferredProductSku = payload.productSku.trim() || inferredItemBarcode || payload.codigo.trim();
    const inferredItemTitle = payload.itemTitle.trim() || payload.nombre.trim() || payload.codigo.trim();
    const inferredPromotionText = payload.promotionText.trim() || payload.descripcion.trim() || null;

    const store = this.stores().find((candidate) => candidate.id === payload.tiendaId) ?? null;

    const normalized = {
      codigo: payload.codigo.trim(),
      codigoZkong: inferredProductCode || null,
      nombre: payload.nombre.trim() || null,
      descripcion: payload.descripcion.trim() || null,
      precio: payload.precio.trim() || null,
      itemBarcode: inferredItemBarcode || null,
      estado: payload.estado,
      empresaId: companyId,
      tiendaId: payload.tiendaId ?? null,
      storeId: store?.nombre ?? null,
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
      this.importErrors.set(['El codigo es obligatorio para guardar una etiqueta.']);
      return;
    }

    if (!normalized.tiendaId) {
      this.importErrors.set(['Selecciona la tienda destino para relacionar la etiqueta correctamente.']);
      return;
    }

    this.saving.set(true);
    this.importErrors.set([]);

    try {
      if (this.editingLabelId()) {
        await this.labelsService.update(this.editingLabelId() as string, normalized);
      } else {
        await this.labelsService.create(normalized);
      }

      await this.loadLabels(companyId);
      this.resetForm();
    } catch (error) {
      console.error('Unable to save label', error);
      this.importErrors.set(['No se pudo guardar la etiqueta. Revisa datos y vuelve a intentar.']);
    } finally {
      this.saving.set(false);
    }
  }

  protected async deleteLabel(label: LabelRecord): Promise<void> {
    const accepted = window.confirm(`Se dara de baja la etiqueta ${label.codigo}. La etiqueta quedara como desvinculada. Deseas continuar?`);
    if (!accepted) {
      return;
    }

    this.deletingId.set(label.id);

    try {
      await this.labelsService.remove(label.id);
      if (this.editingLabelId() === label.id) {
        this.resetForm();
      }

      if (this.selectedCompanyId()) {
        await this.loadLabels(this.selectedCompanyId());
      }
    } catch (error) {
      console.error('Unable to delete label', error);
      this.importErrors.set(['No se pudo eliminar la etiqueta seleccionada.']);
    } finally {
      this.deletingId.set(null);
    }
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.draggingFile.set(true);
  }

  protected onDragLeave(event: DragEvent): void {
    event.preventDefault();
    this.draggingFile.set(false);
  }

  protected async onDropFile(event: DragEvent): Promise<void> {
    event.preventDefault();
    this.draggingFile.set(false);

    const file = event.dataTransfer?.files?.[0] ?? null;
    if (!file) {
      return;
    }

    await this.prepareImportDraft(file);
  }

  protected async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;

    if (!file) {
      return;
    }

    await this.prepareImportDraft(file);
    input.value = '';
  }

  protected clearImportDraft(): void {
    this.selectedImportFileName.set('');
    this.importPayloadRows.set([]);
    this.importPreview.set([]);
    this.importErrors.set([]);
  }

  protected async confirmImport(): Promise<void> {
    const companyId = this.selectedCompanyId();

    if (!companyId) {
      this.importErrors.set(['Selecciona una empresa antes de confirmar la importacion.']);
      return;
    }

    if (this.importPayloadRows().length === 0) {
      this.importErrors.set(['No hay filas validas para importar.']);
      return;
    }

    this.importing.set(true);

    try {
      await this.labelsService.importFromExcel(this.importPayloadRows(), this.companies(), companyId, this.stores());
      await this.loadLabels(companyId);
      this.clearImportDraft();
    } catch (error) {
      console.error('Unable to import labels', error);
      this.importErrors.set(['No se pudo completar la importacion. Verifica columnas y contenido del archivo.']);
    } finally {
      this.importing.set(false);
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
      this.syncDetails.update((current) => ({ ...current, [label.id]: 'No se pudo obtener diagnostico ZKONG.' }));
      return;
    }

    const effective = diagnostics.effective;
    const store = diagnostics.storeResolution;
    const message = `Tenant: A ${effective?.agencyId ?? '-'} / M ${effective?.merchantId ?? '-'} | Store: ${store?.storeId ?? '-'} (${store?.source ?? 'n/a'})`;
    this.syncDetails.update((current) => ({ ...current, [label.id]: message }));
  }

  protected async syncAllVisibleLabels(): Promise<void> {
    const visibleLabelIds = this.filteredLabels().map((label) => label.id).filter(Boolean);
    if (visibleLabelIds.length === 0) {
      return;
    }

    this.bulkSyncRunning.set(true);
    this.bulkSyncStatus.set(`Iniciando sincronizacion masiva de ${visibleLabelIds.length} etiquetas...`);

    try {
      const start = await this.labelsService.startBulkSync(visibleLabelIds);
      this.bulkSyncStatus.set(`Job ${start.jobId} en cola (${start.total} etiquetas)...`);

      await this.pollBulkSyncJob(start.jobId);
      if (this.selectedCompanyId()) {
        await this.loadLabels(this.selectedCompanyId());
      }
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

  private async prepareImportDraft(file: File): Promise<void> {
    this.importErrors.set([]);

    if (!this.selectedCompanyId()) {
      this.importErrors.set(['Selecciona empresa antes de cargar el archivo Excel.']);
      return;
    }

    this.selectedImportFileName.set(file.name);

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

      if (rows.length === 0) {
        this.importErrors.set(['El archivo no contiene filas para importar.']);
        this.importPayloadRows.set([]);
        this.importPreview.set([]);
        return;
      }

      const headers = Object.keys(rows[0] || {}).map((key) => key.trim().toLowerCase());
      const hasCodeHeader = headers.includes('codigo') || headers.includes('code') || headers.includes('etiqueta');

      if (!hasCodeHeader) {
        this.importErrors.set(['No se encontro columna de codigo. Usa encabezado: codigo (o code/etiqueta).']);
        this.importPayloadRows.set([]);
        this.importPreview.set([]);
        return;
      }

      const payloadRows: ImportDraftRow[] = rows.map((row) => {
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
          empresa: this.resolveSelectedCompanyName(),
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

      const validRows = payloadRows.filter((row) => row.codigo.trim().length > 0);
      const invalidCount = payloadRows.length - validRows.length;

      const payload = validRows.map((row) => ({
        codigo: row.codigo,
        codigoZkong: row.codigoZkong,
        nombre: row.nombre,
        descripcion: row.descripcion,
        precio: row.precio,
        sku: row.sku,
        empresa: row.empresa,
        tienda: row.tienda,
        estado: row.estado,
        zkongStoreId: row.zkongStoreId,
        priceTagBarCode: row.priceTagBarCode,
        unitName: row.unitName,
        attrCategory: row.attrCategory,
        attrName: row.attrName,
        custFeature1: row.custFeature1,
        custFeature2: row.custFeature2,
        itemTitle: row.itemTitle,
        productCode: row.productCode,
        productSku: row.productSku,
        promotionText: row.promotionText,
        barCode: row.barCode
      }));

      this.importPayloadRows.set(payload);
      this.importPreview.set(validRows.slice(0, 10));

      if (invalidCount > 0) {
        this.importErrors.set([`Se omitiran ${invalidCount} filas sin codigo.`]);
      }
    } catch (error) {
      console.error('Unable to parse import file', error);
      this.importErrors.set(['No se pudo leer el archivo. Usa formato Excel o CSV valido.']);
      this.importPayloadRows.set([]);
      this.importPreview.set([]);
    }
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

    this.bulkSyncStatus.set('La sincronizacion masiva sigue en proceso. Consulta de nuevo en unos segundos.');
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

  private buildEmptyForm() {
    return {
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
      estado: 'pendiente' as LabelRecord['estado'],
      tiendaId: null as string | null
    };
  }

  private resolveSelectedCompanyName(): string {
    const companyId = this.selectedCompanyId();
    if (!companyId) {
      return '';
    }

    return this.companies().find((company) => company.id === companyId)?.nombre ?? '';
  }

  private normalizeNullable(value: string | null): string | null {
    if (!value || value === 'null' || value === 'undefined') {
      return null;
    }
    return value;
  }

  private asString(value: unknown): string {
    if (value === null || value === undefined) {
      return '';
    }

    return String(value);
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

  private async loadLabels(empresaId: string | null): Promise<void> {
    if (!empresaId) {
      this.labels.set([]);
      return;
    }

    this.loading.set(true);
    try {
      this.labels.set(await this.labelsService.list(empresaId));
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

  private async loadStores(empresaId: string | null): Promise<void> {
    if (!empresaId) {
      this.stores.set([]);
      return;
    }

    try {
      this.stores.set(await this.storeService.list(empresaId));
    } catch (error) {
      console.error('Unable to load stores', error);
      this.stores.set([]);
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
