import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';

import { LocalizationService } from '../core/services/localization.service';
import { AuthService } from '../core/services/auth.service';
import { LabelsService, type ImportJob, type ImportPreviewRow, type LabelRecord, type LocalSyncFromZkongResult } from '../core/services/labels.service';
import { StoreService, type StoreRecord } from '../core/services/store.service';
import { FieldVisibilityService, type FieldVisibilityComponent } from '../core/services/field-visibility.service';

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
          @if (currentEmpresaName()) {
            <p class="empresa-badge">Company: {{ currentEmpresaName() }}</p>
          }
          @if (statusMessage()) {
            <p class="helper">{{ statusMessage() }}</p>
          }
        </div>
        <div class="actions">
          <button type="button" class="secondary" [disabled]="!empresaId() || filteredLabels().length === 0" (click)="exportLabelsToExcel()">
            {{ locale.t('labelsDownloadExcel') }}
          </button>
          <button type="button" class="secondary" [disabled]="!empresaId() || syncingLocalFromZkong()" (click)="syncLocalLabelsFromZkong()">
            {{ syncingLocalFromZkong() ? locale.t('labelsSyncingLocal') : locale.t('labelsSyncLocalButton') }}
          </button>
          <button type="button" class="primary" [disabled]="!empresaId()" (click)="resetForm()">{{ locale.t('labelsNewButton') }}</button>
        </div>
      </div>

      @if (!empresaId()) {
        <div class="empty-state locked">
          <strong>{{ locale.t('labelsNoCompanyTitle') }}</strong>
          <p>{{ locale.t('labelsNoCompanyMessage') }}</p>
        </div>
      } @else {
        <div class="form-card">
          <form (ngSubmit)="submitLabel()">
            <div class="form-row">
              @if (isFieldVisible('productCode')) {
                <label>
                  Product Code
                  <input [(ngModel)]="form.productCode" name="productCode" placeholder="816753723" required />
                </label>
              }
              @if (isFieldVisible('productSku')) {
                <label>
                  Product SKU
                  <input [(ngModel)]="form.productSku" name="productSku" placeholder="816753723" />
                </label>
              }
              @if (isFieldVisible('barCode')) {
                <label>
                  BarCode
                  <input [(ngModel)]="form.barCode" name="barCode" placeholder="816753723" />
                </label>
              }
            </div>

            <div class="form-row">
              @if (isFieldVisible('itemTitle')) {
                <label>
                  Item Title
                  <input [(ngModel)]="form.itemTitle" name="itemTitle" placeholder="ESL 2.9 BWRY" />
                </label>
              }
              @if (isFieldVisible('promotionText')) {
                <label>
                  Promotion Text
                  <input [(ngModel)]="form.promotionText" name="promotionText" placeholder="Texto promocional" />
                </label>
              }
            </div>

            <div class="form-row">
              @if (isFieldVisible('originalPrice')) {
                <label>
                  Original Price
                  <input [(ngModel)]="form.originalPrice" name="originalPrice" placeholder="157.90" />
                </label>
              }
              @if (isFieldVisible('price')) {
                <label>
                  Price
                  <input [(ngModel)]="form.price" name="price" placeholder="157.90" />
                </label>
              }
              @if (isFieldVisible('syncStatus')) {
                <label>
                  Sync Status
                  <select [(ngModel)]="form.syncStatus" name="syncStatus">
                    <option value="pendiente">Pendiente</option>
                    <option value="sincronizado">Sincronizado</option>
                    <option value="error">Error</option>
                    <option value="desvinculada">Desvinculada</option>
                  </select>
                </label>
              }
            </div>

            <div class="form-row">
              @if (isFieldVisible('tiendaId')) {
                <label>
                  {{ locale.t('storesScopeLabel') }}
                  <select [ngModel]="form.tiendaId" (ngModelChange)="onDestinationStoreChange($event)" name="tiendaId" required>
                    <option [ngValue]="null">{{ locale.t('selectStorePlaceholder') }}</option>
                    @for (store of destinationStores(); track store.id) {
                      <option [ngValue]="store.id">{{ store.nombre }} ({{ store.codigo || locale.t('fieldNo') }})</option>
                    }
                  </select>
                </label>
              }
              @if (isFieldVisible('zkongStoreId')) {
                <label>
                  Store ID
                  <input [(ngModel)]="form.zkongStoreId" name="zkongStoreId" placeholder="1588041156676" />
                </label>
              }
              @if (isFieldVisible('priceTagBarCode')) {
                <label>
                  PriceTag BarCode
                  <input [(ngModel)]="form.priceTagBarCode" name="priceTagBarCode" placeholder="837407A05" />
                </label>
              }
            </div>

            <div class="actions">
              <button type="submit" class="primary" [disabled]="saving()">{{ saving() ? locale.t('saving') : (editingLabelId() ? locale.t('labelsSaveChangesButton') : locale.t('labelsCreateButton')) }}</button>
              <button type="button" class="secondary" [disabled]="saving()" (click)="resetForm()">{{ locale.t('formClear') }}</button>
            </div>
          </form>

          <div class="divider"></div>

          <div class="import-block">
            <div>
              <strong>{{ locale.t('labelsImportTitle') }}</strong>
              <p>{{ locale.t('labelsRecommendedHeadersShort') }}</p>
            </div>
            <label class="file-picker" [class.dragging]="draggingFile()" (dragover)="onDragOver($event)" (dragleave)="onDragLeave($event)" (drop)="onDropFile($event)">
              <span>{{ analyzingFile() ? locale.t('labelsAnalyzingFile') : (selectedImportFileName() || locale.t('labelsDragOrSelectFile')) }}</span>
              <input type="file" accept=".xlsx,.xls,.csv" [disabled]="analyzingFile() || importing()" (change)="onFileSelected($event)" />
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
                  <strong>{{ locale.t('labelsPreviewTitle') }}</strong>
                  <span>{{ importSummary() }}</span>
                </div>
                <div class="actions">
                  <button type="button" class="secondary" [disabled]="importing()" (click)="clearImportDraft()">{{ locale.t('labelsDiscard') }}</button>
                  <button type="button" class="primary" [disabled]="importing() || analyzingFile() || importValidRows() === 0" (click)="confirmImport()">
                    {{ importing() ? locale.t('labelsImportingButton') : locale.t('labelsConfirmImportButton') }}
                  </button>
                </div>
              </div>

              @if (importProgress(); as job) {
                <p class="helper">{{ locale.t('labelsImportProgress', { processed: job.processed, total: job.totalRows, failed: job.failed }) }}</p>
              }
              @if (importDetails().length > 0) {
                <div class="table-scroll import-details">
                  <table class="preview-table">
                    <thead><tr><th>Product Code</th><th>Operation</th><th>Status</th><th>Code</th><th>Message</th></tr></thead>
                    <tbody>
                      @for (detail of importDetails(); track $index) {
                        <tr><td>{{ detail.productCode || '-' }}</td><td>{{ detail.operation }}</td><td>{{ detail.status }}</td><td>{{ detail.code || '-' }}</td><td>{{ detail.message }}</td></tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
              <div class="table-scroll">
                <table class="preview-table">
                  <thead>
                    <tr>
                      <th>Product Code</th>
                      <th>Item Title</th>
                      <th>Price</th>
                      <th>Sync Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (row of importPreview(); track $index) {
                      <tr>
                        <td>{{ row.productCode }}</td>
                        <td>{{ row.itemTitle || '-' }}</td>
                        <td>{{ row.price || '-' }}</td>
                        <td>{{ row.syncStatus || 'pendiente' }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </div>
          }
        </div>

        <div class="table-card">
          <div class="binding-card">
            <div class="section-header compact">
              <div>
                <strong>{{ locale.t('labelsBindingSectionTitle') }}</strong>
                <p class="helper">{{ locale.t('labelsBindingHelperPre') }}</p>
              </div>
            </div>

            <div class="form-row">
              <label>
                {{ locale.t('labelsLocalLabelOptionalField') }}
                <select [ngModel]="bindingLabelId()" (ngModelChange)="onBindingLabelChange($event)">
                  <option [ngValue]="null">{{ locale.t('labelsSelectLabelPlaceholder') }}</option>
                  @for (label of labels(); track label.id) {
                    <option [ngValue]="label.id">{{ label.productCode }} | {{ label.itemTitle || '-' }} | {{ label.priceTagBarCode || locale.t('labelsNoPriceTag') }}</option>
                  }
                </select>
              </label>
              <label>
                {{ locale.t('labelsStoreIdField') }}
                <input [ngModel]="bindingDraft.storeId" (ngModelChange)="bindingDraft.storeId = $event || ''" placeholder="1588041156676" />
              </label>
              <label>
                {{ locale.t('labelsProductIdField') }}
                <input [ngModel]="bindingDraft.itemBarCode" (ngModelChange)="bindingDraft.itemBarCode = $event || ''" placeholder="10001013" />
              </label>
              <label>
                {{ locale.t('labelsEslBarcodeField') }}
                <input [ngModel]="bindingDraft.priceTagCode" (ngModelChange)="bindingDraft.priceTagCode = $event || ''" placeholder="837407A05" />
              </label>
            </div>

            <div class="form-row">
              <label>
                {{ locale.t('labelsFieldShelfNum') }}
                <input [ngModel]="bindingDraft.shelfNum" (ngModelChange)="bindingDraft.shelfNum = $event || ''" placeholder="A-01" />
              </label>
              <label>
                {{ locale.t('labelsFieldApMac') }}
                <input [ngModel]="bindingDraft.apMac" (ngModelChange)="bindingDraft.apMac = $event || ''" placeholder="A0A3B962E350" />
              </label>
            </div>

            <div class="actions">
              <button type="button" class="primary" [disabled]="bindingRunning() || !canRunBind()" (click)="runBindForSelectedLabel()">
                {{ bindingRunning() ? locale.t('labelsBindingRunning') : locale.t('labelsBindButton') }}
              </button>
              <button type="button" class="danger" [disabled]="bindingRunning() || !canRunUnbind()" (click)="runUnbindForSelectedLabel()">
                {{ bindingRunning() ? locale.t('labelsUnbindingRunning') : locale.t('labelsUnbindButton') }}
              </button>
            </div>

            @if (bindingStatus()) {
              <p class="helper row-message">{{ bindingStatus() }}</p>
            }
          </div>

          <div class="divider"></div>

          @if (loading()) {
            <p class="helper">{{ locale.t('labelsLoadingLabels') }}</p>
          } @else if (filteredLabels().length === 0) {
            <div class="empty-state">
              <strong>{{ locale.t('labelsNoLabelsTitle') }}</strong>
              <p>{{ locale.t('labelsUseManualOrImport') }}</p>
            </div>
          } @else {
            <div class="filter-row">
              <label>
                {{ locale.t('labelsSearchByFieldsLabel') }}
                <input [ngModel]="filterText()" (ngModelChange)="filterText.set($event || '')" placeholder="Ej. 816753723" />
              </label>
              <label>
                Sync Status
                <select [ngModel]="filterStatus()" (ngModelChange)="onFilterStatusChange($event)">
                  <option value="all">{{ locale.t('filterAll') }}</option>
                  <option value="pendiente">Pendiente</option>
                  <option value="sincronizado">Sincronizado</option>
                  <option value="error">Error</option>
                  <option value="desvinculada">Desvinculada</option>
                </select>
              </label>
            </div>

            <div class="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Product Code</th>
                    <th>Item Title</th>
                    <th>Price</th>
                    <th>Sync Status</th>
                    <th>{{ locale.t('fieldStore') }}</th>
                    <th>{{ locale.t('fieldActions') }}</th>
                  </tr>
                </thead>
                <tbody>
                  @for (label of filteredLabels(); track label.id) {
                    <tr>
                      <td>{{ label.productCode }}</td>
                      <td>{{ label.itemTitle || '-' }}</td>
                      <td>{{ label.price || '-' }}</td>
                      <td>{{ label.syncStatus || 'pendiente' }}</td>
                      <td>{{ label.tiendaNombre || locale.t('labelsNoStoreAssigned') }}</td>
                      <td>
                        <div class="row-actions">
                          <button type="button" class="secondary small" (click)="editLabel(label)">{{ locale.t('formEdit') }}</button>
                          <button type="button" class="secondary small" [disabled]="syncingLabelId() === label.id" (click)="syncLabel(label)">
                            {{ syncingLabelId() === label.id ? locale.t('labelsSyncingLocal') : locale.t('labelsSyncRowButton') }}
                          </button>
                          <button type="button" class="secondary small" (click)="prepareBindingFromRow(label)">{{ locale.t('labelsPrepareBind') }}</button>
                          <button type="button" class="danger small" [disabled]="deletingId() === label.id" (click)="deleteLabel(label)">
                            {{ deletingId() === label.id ? locale.t('labelsDeletingButton') : locale.t('actionDelete') }}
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
            </div>
          }
        </div>
      }
    </section>
  `,
  styles: `.page { display: grid; gap: 1rem; }
.hero { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; }
.context-card, .form-card, .table-card { padding: 1rem; border: 1px solid #cad8e1; border-radius: 12px; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,0.04); }
h1 { margin: 0 0 0.25rem; }
p { margin: 0; color: #536273; }
.empresa-badge { margin-top: 0.45rem; color: #0f6fff; font-weight: 700; }
.section-header { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; margin-bottom: 0.75rem; flex-wrap: wrap; }
.form-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: 0.75rem; margin-bottom: 0.75rem; }
.form-row > *, .filter-row > *, label { min-width: 0; }
label { display: grid; gap: 0.35rem; font-weight: 600; color: #23313f; min-width: 0; }
input, select, button { font: inherit; }
input, select { width: 100%; max-width: 100%; min-width: 0; padding: 0.7rem 0.75rem; border: 1px solid #cad8e1; border-radius: 8px; }
.actions { display: flex; gap: 0.75rem; align-items: center; flex-wrap: wrap; }
button { border: 0; border-radius: 999px; padding: 0.7rem 1rem; cursor: pointer; }
button:disabled { opacity: 0.7; cursor: not-allowed; }
.primary { background: #0f6fff; color: #fff; }
.secondary { background: #eef3f8; color: #23313f; }
.danger { background: #ffecec; color: #b52e31; }
.small { padding: 0.45rem 0.7rem; font-size: 0.9rem; }
.helper { color: #536273; }
.divider { height: 1px; background: #e8edf2; margin: 1rem 0; }
.import-block { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; }
.file-picker { display: inline-flex; align-items: center; gap: 0.5rem; padding: 0.65rem 0.9rem; border: 1px dashed #7aa7ff; border-radius: 999px; color: #0f6fff; background: #f2f7ff; cursor: pointer; transition: all 160ms ease; }
.file-picker.dragging { border-color: #0f6fff; background: #e8f1ff; transform: scale(1.01); }
.file-picker input { display: none; }
.import-errors { margin-top: 0.8rem; background: #fff4f4; border: 1px solid #ffd7d7; color: #9d2f2f; border-radius: 10px; padding: 0.75rem; display: grid; gap: 0.3rem; }
.preview-card { margin-top: 0.75rem; padding: 0.75rem; border: 1px solid #e8edf2; border-radius: 10px; background: #f9fbfd; }
.preview-header { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; flex-wrap: wrap; margin-bottom: 0.5rem; color: #23313f; }
.preview-header span { display: block; color: #536273; font-size: 0.92rem; }
.table-scroll { width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; }
.preview-table, table { width: 100%; min-width: 620px; border-collapse: collapse; }
.preview-table th, .preview-table td, th, td { padding: 0.65rem 0.45rem; border-bottom: 1px solid #e8edf2; text-align: left; }
.filter-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr)); gap: 0.65rem; align-items: end; margin-bottom: 0.85rem; }
.binding-card { margin-bottom: 1rem; padding: 0.85rem; border: 1px solid #dce7f1; border-radius: 10px; background: linear-gradient(180deg, #f8fbff, #ffffff); }
.section-header.compact { margin-bottom: 0.4rem; }
.empty-state { border: 1px dashed #cad8e1; border-radius: 10px; padding: 1rem; display: grid; gap: 0.25rem; background: #f9fbfd; }
.empty-state.locked { background: #f4f7fa; }
.row-actions { display: flex; gap: 0.45rem; flex-wrap: wrap; }
.row-message { margin-top: 0.35rem; max-width: 44ch; }
@media (max-width: 900px) {
  .hero { flex-direction: column; align-items: flex-start; }
  .actions { width: 100%; }
  .actions > * { flex: 1 1 100%; }
}
@media (max-width: 640px) {
  .page { gap: 0.75rem; }
  .form-row, .filter-row { grid-template-columns: 1fr; }
  .section-header, .preview-header, .import-block, .row-actions { flex-direction: column; align-items: stretch; }
  .actions { width: 100%; }
  .actions > * { width: 100%; }
  .file-picker { width: 100%; justify-content: center; }
  .checkbox-inline { width: 100%; justify-content: flex-start; }
  .preview-table, table { min-width: 0; }
}`
})
export class LabelsPageComponent implements OnInit {
  protected readonly locale = inject(LocalizationService);
  private readonly auth = inject(AuthService);
  private readonly labelsService = inject(LabelsService);
  private readonly storeService = inject(StoreService);
  private readonly fieldVisibilityService = inject(FieldVisibilityService);

  protected readonly empresaId = computed(() => this.auth.currentEmpresa()?.id ?? null);
  protected readonly currentEmpresaName = computed(() => this.auth.currentEmpresa()?.nombre ?? null);
  protected readonly stores = signal<StoreRecord[]>([]);
  protected readonly labels = signal<LabelRecord[]>([]);
  protected readonly selectedStoreId = signal<string | null>(null);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly deletingId = signal<string | null>(null);
  protected readonly syncingLocalFromZkong = signal(false);
  protected readonly syncingLabelId = signal<string | null>(null);
  protected readonly statusMessage = signal('');
  protected readonly syncDetails = signal<Record<string, string>>({});
  protected readonly filterText = signal('');
  protected readonly filterStatus = signal<'all' | LabelRecord['syncStatus']>('all');

  protected readonly draggingFile = signal(false);
  protected readonly importing = signal(false);
  protected readonly analyzingFile = signal(false);
  protected readonly selectedImportFileName = signal('');
  protected readonly pendingImportFile = signal<File | null>(null);
  protected readonly importValidRows = signal(0);
  protected readonly hiddenFields = signal<Record<string, boolean>>({});
  protected readonly importTotalRows = signal(0);
  protected readonly importPreview = signal<ImportPreviewRow[]>([]);
  protected readonly importErrors = signal<string[]>([]);
  protected readonly importProgress = signal<ImportJob | null>(null);
  protected readonly importDetails = signal<ImportJob['details']>([]);

  protected readonly editingLabelId = signal<string | null>(null);
  protected readonly bindingLabelId = signal<string | null>(null);
  protected readonly bindingRunning = signal(false);
  protected readonly bindingStatus = signal('');

  protected readonly destinationStores = computed(() => {
    const companyId = this.empresaId();
    if (!companyId) {
      return [];
    }

    return this.stores().filter((store) => store.empresaId === companyId && store.activo);
  });

  protected readonly filteredLabels = computed(() => {
    const q = this.filterText().trim().toLowerCase();
    const status = this.filterStatus();

    return this.labels().filter((label) => {
      if (status !== 'all' && label.syncStatus !== status) {
        return false;
      }

      if (!q) {
        return true;
      }

      return [label.productCode, label.productSku, label.itemTitle, label.barCode]
        .some((field) => (field || '').toLowerCase().includes(q));
    });
  });

  protected readonly importSummary = computed(() => {
    const valid = this.importValidRows();
    if (valid === 0) {
      return '';
    }

    const total = this.importTotalRows();
    const preview = this.importPreview().length;
    return `${valid} de ${total} filas validas. Mostrando ${preview} en vista previa.`;
  });

  protected bindingDraft: {
    storeId: string;
    itemBarCode: string;
    priceTagCode: string;
    shelfNum: string;
    apMac: string;
  } = {
    storeId: '',
    itemBarCode: '',
    priceTagCode: '',
    shelfNum: '',
    apMac: ''
  };

  protected form: {
    productCode: string;
    productSku: string;
    itemTitle: string;
    promotionText: string;
    originalPrice: string;
    price: string;
    barCode: string;
    zkongStoreId: string;
    priceTagBarCode: string;
    syncStatus: LabelRecord['syncStatus'];
    tiendaId: string | null;
  } = {
    productCode: '',
    productSku: '',
    itemTitle: '',
    promotionText: '',
    originalPrice: '',
    price: '',
    barCode: '',
    zkongStoreId: '',
    priceTagBarCode: '',
    syncStatus: 'pendiente',
    tiendaId: null
  };

  async ngOnInit(): Promise<void> {
    const empresaId = this.empresaId();
    if (!empresaId) {
      return;
    }

    await Promise.all([
      this.loadStores(empresaId),
      this.loadLabels(empresaId),
      this.loadFieldVisibility(empresaId),
      this.locale.loadOverridesForScope(empresaId, 'customer', 'labels', this.locale.currentLanguage())
    ]);
  }

  protected isFieldVisible(field: string): boolean {
    return this.hiddenFields()[field] !== false;
  }

  private async loadFieldVisibility(empresaId: string): Promise<void> {
    const config = await this.fieldVisibilityService.list(empresaId, 'labels' as FieldVisibilityComponent);
    this.hiddenFields.set(config);
  }

  protected onDestinationStoreChange(value: string | null): void {
    const tiendaId = this.normalizeNullable(value);
    this.form.tiendaId = tiendaId;

    if (!tiendaId) {
      this.form.zkongStoreId = '';
      return;
    }

    const selectedStore = this.destinationStores().find((store) => store.id === tiendaId);
    this.form.zkongStoreId = selectedStore?.zkongStoreId ? String(selectedStore.zkongStoreId) : '';
  }

  protected resetForm(): void {
    this.editingLabelId.set(null);
    this.form = {
      productCode: '',
      productSku: '',
      itemTitle: '',
      promotionText: '',
      originalPrice: '',
      price: '',
      barCode: '',
      zkongStoreId: '',
      priceTagBarCode: '',
      syncStatus: 'pendiente',
      tiendaId: null
    };
  }

  protected editLabel(label: LabelRecord): void {
    this.editingLabelId.set(label.id);
    this.form = {
      productCode: label.productCode || '',
      productSku: label.productSku || '',
      itemTitle: label.itemTitle || '',
      promotionText: label.promotionText || '',
      originalPrice: label.originalPrice || '',
      price: label.price || '',
      barCode: label.barCode || '',
      zkongStoreId: label.zkongStoreId || '',
      priceTagBarCode: label.priceTagBarCode || '',
      syncStatus: label.syncStatus || 'pendiente',
      tiendaId: label.tiendaId ?? null
    };
  }

  protected async submitLabel(): Promise<void> {
    const empresaId = this.empresaId();
    if (!empresaId) {
      this.statusMessage.set(this.locale.t('labelsNoCompanyAssignedMsg'));
      return;
    }

    if (!this.form.tiendaId) {
      this.statusMessage.set(this.locale.t('labelsSelectStoreToContinue'));
      return;
    }

    if (!this.form.productCode.trim()) {
      this.statusMessage.set(this.locale.t('labelsProductCodeRequired'));
      return;
    }

    this.saving.set(true);
    try {
      const productCode = this.form.productCode.trim();
      const productSku = this.toNullable(this.form.productSku) || this.toNullable(this.form.barCode) || productCode;
      const barCode = this.toNullable(this.form.barCode) || productSku || productCode;

      const payload: Partial<LabelRecord> = {
        empresaId,
        tiendaId: this.form.tiendaId,
        syncStatus: this.form.syncStatus,
        productCode,
        productSku,
        itemTitle: this.toNullable(this.form.itemTitle),
        promotionText: this.toNullable(this.form.promotionText),
        barCode,
        originalPrice: this.toNullable(this.form.originalPrice),
        price: this.toNullable(this.form.price),
        zkongStoreId: this.toNullable(this.form.zkongStoreId),
        priceTagBarCode: this.toNullable(this.form.priceTagBarCode)
      };

      const result = this.editingLabelId()
        ? await this.labelsService.update(this.editingLabelId() as string, payload)
        : await this.labelsService.create(payload);

      await this.loadLabels(empresaId);
      this.resetForm();
      this.statusMessage.set(
        result.sync?.success === false
          ? `Etiqueta guardada localmente. Plataforma: ${result.sync.message || 'Sincronizacion pendiente.'}`
          : this.locale.t('labelsSavedOk')
      );
    } catch (error) {
      this.statusMessage.set(this.describeImportError(error, this.locale.t('labelsSaveFailed')));
    } finally {
      this.saving.set(false);
    }
  }

  protected async deleteLabel(label: LabelRecord): Promise<void> {
    const empresaId = this.empresaId();
    if (!empresaId) {
      return;
    }

    const accepted = window.confirm(`Se dara de baja la etiqueta ${label.productCode}. Deseas continuar?`);
    if (!accepted) {
      return;
    }

    this.deletingId.set(label.id);
    try {
      await this.labelsService.remove(label.id);
      await this.loadLabels(empresaId);
      if (this.editingLabelId() === label.id) {
        this.resetForm();
      }
      this.statusMessage.set(`Etiqueta ${label.productCode} dada de baja correctamente.`);
    } catch (error) {
      this.statusMessage.set(this.describeImportError(error, 'No se pudo dar de baja la etiqueta seleccionada.'));
    } finally {
      this.deletingId.set(null);
    }
  }

  protected async syncLabel(label: LabelRecord): Promise<void> {
    this.syncingLabelId.set(label.id);
    this.syncDetails.update((current) => ({ ...current, [label.id]: this.locale.t('labelsSyncingLocal') }));
    try {
      const result = await this.labelsService.syncToZkong(label);
      this.syncDetails.update((current) => ({ ...current, [label.id]: result.message || (result.success ? this.locale.t('labelsStatusSynced') : this.locale.t('labelsStatusError')) }));
    } catch (error) {
      this.syncDetails.update((current) => ({ ...current, [label.id]: this.describeImportError(error, this.locale.t('labelsLocalSyncFailed')) }));
    } finally {
      this.syncingLabelId.set(null);
    }
  }

  protected prepareBindingFromRow(label: LabelRecord): void {
    this.bindingLabelId.set(label.id);
    this.prefillBindingDraft();
    this.bindingStatus.set(this.locale.t('labelsLabelPreparedForBind', { code: label.productCode }));
  }

  protected onBindingLabelChange(labelId: string | null): void {
    this.bindingLabelId.set(this.normalizeNullable(labelId));
    this.prefillBindingDraft();
  }

  protected prefillBindingDraft(): void {
    const selected = this.getSelectedBindingLabel();
    if (!selected) {
      return;
    }

    this.bindingDraft = {
      storeId: selected.zkongStoreId || '',
      itemBarCode: selected.barCode || selected.productSku || selected.productCode || '',
      priceTagCode: selected.priceTagBarCode || '',
      shelfNum: '',
      apMac: selected.accessPointMac || ''
    };
  }

  protected canRunBind(): boolean {
    const selected = this.getSelectedBindingLabel();
    const storeId = this.bindingDraft.storeId.trim() || (selected?.zkongStoreId || '').trim();
    const itemBarCode = this.bindingDraft.itemBarCode.trim() || (selected?.barCode || selected?.productSku || selected?.productCode || '').trim();
    const priceTagCode = this.bindingDraft.priceTagCode.trim() || (selected?.priceTagBarCode || '').trim();
    return Boolean(storeId && itemBarCode && priceTagCode);
  }

  protected canRunUnbind(): boolean {
    const selected = this.getSelectedBindingLabel();
    const storeId = this.bindingDraft.storeId.trim() || (selected?.zkongStoreId || '').trim();
    const priceTagCode = this.bindingDraft.priceTagCode.trim() || (selected?.priceTagBarCode || '').trim();
    return Boolean(storeId && priceTagCode);
  }

  protected async runBindForSelectedLabel(): Promise<void> {
    const selected = this.getSelectedBindingLabel();
    const resolvedStoreId = this.bindingDraft.storeId.trim() || (selected?.zkongStoreId || '').trim();
    const resolvedProductId = this.bindingDraft.itemBarCode.trim() || (selected?.barCode || selected?.productSku || selected?.productCode || '').trim();
    const resolvedPriceTagCode = this.bindingDraft.priceTagCode.trim() || (selected?.priceTagBarCode || '').trim();

    if (!resolvedStoreId || !resolvedProductId || !resolvedPriceTagCode) {
      this.bindingStatus.set(this.locale.t('labelsFillBindFields'));
      return;
    }

    this.bindingRunning.set(true);
    this.bindingStatus.set(this.locale.t('labelsSendingBind'));

    const result = await this.labelsService.bindLabel({
      labelId: selected?.id || null,
      storeId: resolvedStoreId,
      productCode: resolvedProductId,
      itemBarCode: resolvedProductId,
      priceTagCode: resolvedPriceTagCode,
      shelfNum: this.bindingDraft.shelfNum.trim() || null,
      apMac: this.bindingDraft.apMac.trim() || null
    });

    const statusTarget = selected?.productCode || resolvedProductId;
    this.bindingStatus.set(result.success
      ? this.locale.t('labelsBindOkFor', { code: statusTarget, message: result.message || '' }).trim()
      : this.locale.t('labelsBindErrorFor', { code: statusTarget, message: result.message || '' }).trim());

    this.bindingRunning.set(false);
  }

  protected async runUnbindForSelectedLabel(): Promise<void> {
    const selected = this.getSelectedBindingLabel();
    const resolvedStoreId = this.bindingDraft.storeId.trim() || (selected?.zkongStoreId || '').trim();
    const resolvedPriceTagCode = this.bindingDraft.priceTagCode.trim() || (selected?.priceTagBarCode || '').trim();

    if (!resolvedStoreId || !resolvedPriceTagCode) {
      this.bindingStatus.set(this.locale.t('labelsFillUnbindFields'));
      return;
    }

    const accepted = window.confirm(this.locale.t('labelsUnbindConfirmGeneric'));
    if (!accepted) {
      return;
    }

    this.bindingRunning.set(true);
    this.bindingStatus.set(this.locale.t('labelsSendingUnbind'));

    const result = await this.labelsService.unbindLabel({
      labelId: selected?.id || null,
      storeId: resolvedStoreId,
      priceTagCodes: [resolvedPriceTagCode]
    });

    const statusTarget = selected?.productCode || resolvedPriceTagCode;
    this.bindingStatus.set(result.success
      ? this.locale.t('labelsUnbindOkFor', { code: statusTarget, message: result.message || '' }).trim()
      : this.locale.t('labelsUnbindErrorFor', { code: statusTarget, message: result.message || '' }).trim());

    this.bindingRunning.set(false);
  }

  protected onFilterStatusChange(value: 'all' | LabelRecord['syncStatus']): void {
    this.filterStatus.set(value || 'all');
  }

  protected async syncLocalLabelsFromZkong(): Promise<void> {
    const empresaId = this.empresaId();
    if (!empresaId) {
      this.statusMessage.set(this.locale.t('labelsNoCompanyAssignedMsg'));
      return;
    }

    this.syncingLocalFromZkong.set(true);
    this.statusMessage.set(this.locale.t('labelsSyncingFromZkongToLocal'));
    let syncSummaryMessage = '';
    try {
      const result = await this.labelsService.syncLocalFromZkong(empresaId, this.selectedStoreId() || null);
      syncSummaryMessage = this.buildLocalSyncSummaryMessage(result);
      this.statusMessage.set(syncSummaryMessage);
    } catch (error) {
      this.statusMessage.set(this.describeImportError(error) || this.locale.t('labelsLocalSyncFailed'));
      return;
    } finally {
      this.syncingLocalFromZkong.set(false);
    }

    try {
      await this.loadLabels(empresaId);
    } catch (error) {
      const refreshError = this.describeImportError(error, 'No se pudo recargar la lista local despues de sincronizar.');
      this.statusMessage.set(syncSummaryMessage ? `${syncSummaryMessage} ${refreshError}` : refreshError);
    }
  }

  protected async exportLabelsToExcel(): Promise<void> {
    const rows = this.filteredLabels().map((label) => ({
      productCode: label.productCode || '',
      productSku: label.productSku || '',
      itemTitle: label.itemTitle || '',
      promotionText: label.promotionText || '',
      originalPrice: label.originalPrice || '',
      price: label.price || '',
      barCode: label.barCode || '',
      syncStatus: label.syncStatus || 'pendiente',
      tienda: label.tiendaNombre || '',
      zkongStoreId: label.zkongStoreId || '',
      priceTagBarCode: label.priceTagBarCode || ''
    }));

    if (rows.length === 0) {
      this.importErrors.set(['No hay etiquetas para exportar con los filtros actuales.']);
      return;
    }

    const XLSX = await import('xlsx');
    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Etiquetas');

    const companyName = this.currentEmpresaName() || 'empresa';
    const safeCompany = companyName.replace(/[^a-zA-Z0-9_-]+/g, '_');
    const stamp = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(workbook, `etiquetas_${safeCompany}_${stamp}.xlsx`);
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
    this.pendingImportFile.set(null);
    this.importValidRows.set(0);
    this.importTotalRows.set(0);
    this.importPreview.set([]);
    this.importErrors.set([]);
    this.importProgress.set(null);
  }

  protected async confirmImport(): Promise<void> {
    const empresaId = this.empresaId();
    if (!empresaId) {
      this.importErrors.set(['Tu usuario no tiene empresa asignada para importar.']);
      return;
    }

    const file = this.pendingImportFile();
    if (!file || this.importValidRows() === 0) {
      this.importErrors.set(['No hay filas validas para importar.']);
      return;
    }

    this.importing.set(true);
    try {
      const job = await this.labelsService.startImportFileJob(file, empresaId);
      const finished = await this.pollImportJob(job);

      if (finished.status === 'failed') {
        this.importDetails.set(finished.details || []);
        this.importErrors.set([this.describeImportError(finished.error, 'La importacion fallo.')]);
        return;
      }

      this.importDetails.set(finished.details || []);

      this.statusMessage.set(
        this.locale.t('labelsImportSummaryResult', {
          processed: finished.processed,
          created: finished.created,
          updated: finished.updated,
          synced: finished.synced,
          failed: finished.failed,
          skipped: finished.skipped
        })
      );

      await this.loadLabels(empresaId);
      this.clearImportDraft();
    } catch (error) {
      this.importErrors.set([this.describeImportError(error)]);
    } finally {
      this.importing.set(false);
      this.importProgress.set(null);
    }
  }

  private async pollImportJob(job: ImportJob): Promise<ImportJob> {
    let current = job;
    this.importProgress.set(current);

    while (current.status === 'queued' || current.status === 'running') {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      current = await this.labelsService.getImportJob(job.id);
      this.importProgress.set(current);
    }

    return current;
  }

  private describeImportError(error: unknown, fallback?: string): string {
    if (error instanceof HttpErrorResponse && error.status === 0) {
      return 'No fue posible conectar con el servidor. Revisa tu red e intenta nuevamente.';
    }

    const payload = this.extractPayload(error);
    const message = this.pickMessage(payload) ?? this.pickMessage(error);
    const details = this.extractDetails(payload);

    if (message && details) {
      return `${message} Detalle: ${details}`;
    }

    return message || fallback || 'No se pudo completar la importacion. Verifica columnas y contenido del archivo.';
  }

  private extractPayload(errorLike: unknown): unknown {
    if (errorLike instanceof HttpErrorResponse) {
      return errorLike.error;
    }
    if (!this.isRecord(errorLike)) {
      return null;
    }
    const nestedError = errorLike['error'];
    return this.isRecord(nestedError) ? nestedError : errorLike;
  }

  private pickMessage(source: unknown): string | undefined {
    if (!this.isRecord(source)) {
      return undefined;
    }
    const direct = source['message'];
    if (typeof direct === 'string' && direct.trim()) {
      return direct.trim();
    }
    const nestedError = source['error'];
    if (!this.isRecord(nestedError)) {
      return undefined;
    }
    const nestedMessage = nestedError['message'];
    return typeof nestedMessage === 'string' && nestedMessage.trim() ? nestedMessage.trim() : undefined;
  }

  private extractDetails(source: unknown): string | null {
    if (!this.isRecord(source)) {
      return null;
    }
    const nestedError = source['error'];
    const rawDetails = this.isRecord(nestedError) ? nestedError['details'] : source['details'];
    if (!Array.isArray(rawDetails) || rawDetails.length === 0) {
      return null;
    }

    const details = rawDetails
      .slice(0, 3)
      .map((detail) => {
        if (!this.isRecord(detail)) {
          return null;
        }
        const field = typeof detail['field'] === 'string' ? detail['field'] : '';
        const message = typeof detail['message'] === 'string' ? detail['message'] : '';
        if (!message) {
          return null;
        }
        return field ? `${field}: ${message}` : message;
      })
      .filter((detail): detail is string => Boolean(detail));

    return details.length ? details.join(' | ') : null;
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
  }

  private async prepareImportDraft(file: File): Promise<void> {
    this.importErrors.set([]);
    this.importDetails.set([]);
    const empresaId = this.empresaId();

    if (!empresaId) {
      this.importErrors.set(['Tu usuario no tiene empresa asignada para importar.']);
      return;
    }

    this.selectedImportFileName.set(file.name);
    this.analyzingFile.set(true);

    try {
      const preview = await this.labelsService.previewImportFile(file, empresaId);

      this.pendingImportFile.set(file);
      this.importPreview.set(preview.preview);
      this.importValidRows.set(preview.validRows);
      this.importTotalRows.set(preview.totalRows);

      if (preview.invalidRows > 0) {
        this.importErrors.set([`Se omitiran ${preview.invalidRows} filas sin Product Code.`]);
      }
    } catch (error) {
      this.importErrors.set([this.describeImportError(error)]);
      this.pendingImportFile.set(null);
      this.importPreview.set([]);
      this.importValidRows.set(0);
      this.importTotalRows.set(0);
    } finally {
      this.analyzingFile.set(false);
    }
  }

  private async loadLabels(empresaId: string): Promise<void> {
    this.loading.set(true);
    try {
      this.labels.set(await this.labelsService.list(empresaId));
    } finally {
      this.loading.set(false);
    }
  }

  private async loadStores(empresaId: string): Promise<void> {
    try {
      this.stores.set(await this.storeService.list(empresaId));
    } catch {
      this.stores.set([]);
    }

    this.applyDefaultStoreFromLogin();
  }

  private applyDefaultStoreFromLogin(): void {
    const loginZkongStoreId = this.auth.currentEmpresa()?.zkongStoreId;
    if (!loginZkongStoreId) {
      return;
    }

    const defaultStore = this.destinationStores().find(
      (store) => String(store.zkongStoreId ?? '') === String(loginZkongStoreId)
    );

    if (defaultStore) {
      this.selectedStoreId.set(defaultStore.id);
    }
  }

  private toNullable(value: string): string | null {
    const normalized = value.trim();
    return normalized.length > 0 ? normalized : null;
  }

  private normalizeNullable(value: string | null): string | null {
    if (!value || value === 'null' || value === 'undefined') {
      return null;
    }
    return value;
  }

  private buildLocalSyncSummaryMessage(result: LocalSyncFromZkongResult): string {
    const created = Number(result.created || 0);
    const updated = Number(result.updated || 0);
    const unchanged = Number(result.unchanged || 0);
    const skipped = Number(result.skipped || 0);
    const deactivated = Number(result.deactivated || 0);
    const remoteProcessed = Number(result.remoteProcessed || (created + updated + unchanged + skipped));

    return this.locale.t('labelsLocalSyncSummary', {
      remoteProcessed,
      created,
      updated,
      unchanged,
      deactivated,
      skipped
    });
  }

  private getSelectedBindingLabel(): LabelRecord | null {
    const selectedId = this.bindingLabelId();
    if (!selectedId) {
      return null;
    }

    return this.labels().find((label) => label.id === selectedId) || null;
  }
}