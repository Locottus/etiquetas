import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { LocalizationService } from '../core/services/localization.service';
import { EmpresaService, type Empresa } from '../core/services/empresa.service';
import { ArticleService, type ArticleRecord } from '../core/services/article.service';
import { StoreService, type StoreRecord } from '../core/services/store.service';

type ImportDraftRow = {
  productCode: string;
  productSku: string;
  itemTitle: string;
  promotionText: string;
  originalPrice: string;
  price: string;
  barCode: string;
  unitName: string;
  attrCategory: string;
  attrName: string;
  custFeature1: string;
  custFeature2: string;
  zkongStoreId: string;
  priceTagBarCode: string;
  syncStatus: string;
};

@Component({
  selector: 'app-products-page',
  standalone: true,
  imports: [FormsModule],
  template: `
    <section class="page">
      <div class="hero">
        <div>
          <h1>{{ locale.t('productsTitle') }}</h1>
          <p>{{ locale.t('productsDescription') }}</p>
        </div>
        <div class="actions">
          <button type="button" class="secondary" [disabled]="!selectedCompanyId() || filteredArticles().length === 0" (click)="exportItemsToExcel()">
            {{ locale.t('productsDownloadExcel') }}
          </button>
          <button type="button" class="secondary" [disabled]="!selectedCompanyId() || syncing()" (click)="syncFromZkong()">
            {{ syncing() ? locale.t('productsSyncingItems') : locale.t('productsSyncButton') }}
          </button>
          <button type="button" class="primary" [disabled]="!selectedCompanyId()" (click)="resetForm()">{{ locale.t('productsNewItem') }}</button>
        </div>
      </div>

      <div class="context-card">
        <div class="form-row">
          <label>
            {{ locale.t('productsCompanyRequiredLabel') }}
            <select [ngModel]="selectedCompanyId()" (ngModelChange)="onCompanyChange($event)">
              <option [ngValue]="null">{{ locale.t('selectCompanyPlaceholder') }}</option>
              @for (company of companies(); track company.id) {
                <option [ngValue]="company.id">{{ company.nombre }}</option>
              }
            </select>
          </label>

          <label>
            {{ locale.t('productsScopeStoreLabel') }}
            <select [ngModel]="selectedStoreId()" (ngModelChange)="selectedStoreId.set($event || null)">
              <option [ngValue]="null">{{ locale.t('productsAllStoresWithZkong') }}</option>
              @for (store of companyStores(); track store.id) {
                <option [ngValue]="store.id">{{ store.nombre }} ({{ store.zkongStoreId || 'sin zkongStoreId' }})</option>
              }
            </select>
          </label>
        </div>
        @if (statusMessage()) {
          <p class="status-msg">{{ statusMessage() }}</p>
        }
      </div>

      @if (!selectedCompanyId()) {
        <div class="state">{{ locale.t('productsSelectCompanyState') }}</div>
      } @else {
        <div class="form-card">
          <form (ngSubmit)="save()">
            <div class="form-row">
              <label>
                Product Code
                <input [(ngModel)]="form.productCode" name="productCode" required placeholder="816753723" />
              </label>
              <label>
                Product SKU
                <input [(ngModel)]="form.productSku" name="productSku" placeholder="SKU-816753723" />
              </label>
              <label>
                BarCode
                <input [(ngModel)]="form.barCode" name="barCode" placeholder="816753723" />
              </label>
            </div>
            <div class="form-row">
              <label>
                Item Title
                <input [(ngModel)]="form.itemTitle" name="itemTitle" placeholder="ZKONG 2.9 ESL-BWRY" />
              </label>
              <label>
                Price
                <input [(ngModel)]="form.price" name="price" placeholder="157.90" />
              </label>
              <label>
                Original Price
                <input [(ngModel)]="form.originalPrice" name="originalPrice" placeholder="157.90" />
              </label>
            </div>
            <div class="form-row">
              <label>
                Promotion Text
                <input [(ngModel)]="form.promotionText" name="promotionText" placeholder="Promocion" />
              </label>
              <label>
                Attr Category
                <input [(ngModel)]="form.attrCategory" name="attrCategory" placeholder="default" />
              </label>
              <label>
                Attr Name
                <input [(ngModel)]="form.attrName" name="attrName" placeholder="default" />
              </label>
              <label>
                PriceTag BarCode
                <input [(ngModel)]="form.priceTagBarCode" name="priceTagBarCode" placeholder="A0A3B807F374" />
              </label>
            </div>
            <div class="actions">
              <button type="submit" class="primary" [disabled]="saving()">{{ editingId() ? locale.t('productsSaveChangesButton') : locale.t('productsCreateItemButton') }}</button>
              <button type="button" class="secondary" (click)="resetForm()">{{ locale.t('formClear') }}</button>
            </div>
          </form>

          <div class="divider"></div>

          <div class="import-block">
            <div>
              <strong>{{ locale.t('labelsImportTitle') }}</strong>
              <p>{{ locale.t('productsExcelHint') }}</p>
            </div>
            <label class="file-picker" [class.dragging]="draggingFile()" (dragover)="onDragOver($event)" (dragleave)="onDragLeave($event)" (drop)="onDropFile($event)">
              <span>{{ selectedImportFileName() || locale.t('labelsDragOrSelectFile') }}</span>
              <input type="file" accept=".xlsx,.xls,.csv" (change)="onFileSelected($event)" />
            </label>
          </div>

          <div class="actions import-actions">
            <label class="checkbox-inline">
              <input type="checkbox" [ngModel]="syncToZkongOnImport()" (ngModelChange)="syncToZkongOnImport.set($event ? true : false)" name="syncToZkongOnImport" />
              {{ locale.t('productsSyncToZkongOnImport') }}
            </label>
            <button type="button" class="secondary" [disabled]="importing() || importPayloadRows().length === 0" (click)="clearImportDraft()">{{ locale.t('labelsDiscard') }}</button>
            <button type="button" class="primary" [disabled]="importing() || importPayloadRows().length === 0" (click)="confirmImport()">
              {{ importing() ? locale.t('labelsImportingButton') : locale.t('productsImportButton') }}
            </button>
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
              </div>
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
                  @for (row of importPreview(); track row.productCode + row.productSku) {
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
          }
        </div>

        <div class="table-card">
          @if (loading()) {
            <p class="state">{{ locale.t('productsLoadingItems') }}</p>
          } @else if (filteredArticles().length === 0) {
            <p class="state">{{ locale.t('productsNoItemsForCompany') }}</p>
          } @else {
            <div class="toolbar">
              <input [ngModel]="searchText()" (ngModelChange)="searchText.set($event || '')" [placeholder]="locale.t('productsSearchPlaceholder')" />
            </div>
            <table>
              <thead>
                <tr>
                  <th>Product Code</th>
                  <th>SKU</th>
                  <th>Item Title</th>
                  <th>Price</th>
                  <th>Sync</th>
                  <th>{{ locale.t('statusActive') }}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (article of filteredArticles(); track article.id) {
                  <tr>
                    <td>{{ article.productCode }}</td>
                    <td>{{ article.productSku || '-' }}</td>
                    <td>{{ article.itemTitle || '-' }}</td>
                    <td>{{ article.price || '-' }}</td>
                    <td><span class="badge" [class.ok]="article.syncStatus === 'sincronizado'">{{ article.syncStatus || 'pendiente' }}</span></td>
                    <td>{{ article.activo ? locale.t('fieldYes') : locale.t('fieldNo') }}</td>
                    <td>
                      <button type="button" class="secondary small" (click)="edit(article)">{{ locale.t('formEdit') }}</button>
                      <button type="button" class="danger small" (click)="deactivate(article)">{{ locale.t('companiesDeactivateButton') }}</button>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          }
        </div>
      }
    </section>
  `,
  styles: `.page { display: grid; gap: 1rem; }
.hero { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; }
h1 { margin: 0 0 0.25rem; }
p { margin: 0; color: #536273; }
.context-card, .form-card, .table-card { padding: 1rem; border: 1px solid #cad8e1; border-radius: 12px; background: #fff; }
.table-card { overflow-x: auto; }
.status-msg { margin-top: 0.5rem; color: #0f6fff; font-weight: 600; }
.form-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0.7rem; margin-bottom: 0.75rem; }
label { display: grid; gap: 0.35rem; font-weight: 600; color: #23313f; }
input, select, button { font: inherit; }
input, select { padding: 0.65rem 0.75rem; border: 1px solid #cad8e1; border-radius: 8px; }
.actions { display: flex; gap: 0.6rem; }
button { border: 0; border-radius: 999px; padding: 0.7rem 1rem; cursor: pointer; }
.primary { background: #0f6fff; color: #fff; }
.secondary { background: #eef3f8; color: #23313f; }
.danger { background: #fde9e9; color: #9f1d1d; }
.small { padding: 0.45rem 0.7rem; font-size: 0.9rem; }
.state { color: #536273; }
.toolbar { margin-bottom: 0.65rem; }
.badge { border-radius: 999px; padding: 0.2rem 0.6rem; background: #eef3f8; color: #23313f; font-size: 0.8rem; }
.badge.ok { background: #dcf5e9; color: #146b34; }
table { width: 100%; border-collapse: collapse; }
th, td { padding: 0.65rem 0.45rem; border-bottom: 1px solid #e8edf2; text-align: left; }
.divider { height: 1px; background: #e8edf2; margin: 1rem 0; }
.import-block { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; }
.file-picker { display: inline-flex; align-items: center; gap: 0.5rem; padding: 0.65rem 0.9rem; border: 1px dashed #7aa7ff; border-radius: 999px; color: #0f6fff; background: #f2f7ff; cursor: pointer; transition: all 160ms ease; }
.file-picker.dragging { border-color: #0f6fff; background: #e8f1ff; transform: scale(1.01); }
.file-picker input { display: none; }
.import-actions { align-items: center; justify-content: flex-end; flex-wrap: wrap; }
.checkbox-inline { display: flex; gap: 0.45rem; align-items: center; font-weight: 600; }
.checkbox-inline input { width: 16px; height: 16px; }
.import-errors { margin-top: 0.8rem; background: #fff4f4; border: 1px solid #ffd7d7; color: #9d2f2f; border-radius: 10px; padding: 0.75rem; display: grid; gap: 0.3rem; }
.preview-card { margin-top: 0.75rem; padding: 0.75rem; border: 1px solid #e8edf2; border-radius: 10px; background: #f9fbfd; }
.preview-header { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; flex-wrap: wrap; margin-bottom: 0.5rem; color: #23313f; }
.preview-header span { display: block; color: #536273; font-size: 0.92rem; }
.preview-table { width: 100%; border-collapse: collapse; }
.preview-table th, .preview-table td { padding: 0.55rem 0.4rem; border-bottom: 1px solid #e8edf2; text-align: left; }`
})
export class ProductsPageComponent implements OnInit {
  protected readonly locale = inject(LocalizationService);
  private readonly empresaService = inject(EmpresaService);
  private readonly articleService = inject(ArticleService);
  private readonly storeService = inject(StoreService);

  protected readonly companies = signal<Empresa[]>([]);
  protected readonly selectedCompanyId = signal<string | null>(null);
  protected readonly selectedStoreId = signal<string | null>(null);
  protected readonly stores = signal<StoreRecord[]>([]);
  protected readonly articles = signal<ArticleRecord[]>([]);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly syncing = signal(false);
  protected readonly importing = signal(false);
  protected readonly draggingFile = signal(false);
  protected readonly statusMessage = signal('');
  protected readonly searchText = signal('');
  protected readonly editingId = signal<string | null>(null);
  protected readonly selectedImportFileName = signal('');
  protected readonly importPayloadRows = signal<Array<Record<string, unknown>>>([]);
  protected readonly importPreview = signal<ImportDraftRow[]>([]);
  protected readonly importErrors = signal<string[]>([]);
  protected readonly syncToZkongOnImport = signal(true);
  protected readonly companyStores = computed(() => {
    const companyId = this.selectedCompanyId();
    if (!companyId) {
      return [];
    }

    return this.stores().filter((store) => store.empresaId === companyId && store.activo);
  });

  protected readonly filteredArticles = computed(() => {
    const q = this.searchText().trim().toLowerCase();
    if (!q) {
      return this.articles();
    }

    return this.articles().filter((article) =>
      article.productCode.toLowerCase().includes(q) ||
      (article.productSku || '').toLowerCase().includes(q) ||
      (article.itemTitle || '').toLowerCase().includes(q)
    );
  });

  protected readonly importSummary = computed(() => {
    const total = this.importPayloadRows().length;
    if (total === 0) {
      return '';
    }

    const preview = this.importPreview().length;
    return `${total} filas validas listas. Mostrando ${preview} en vista previa.`;
  });

  protected form: {
    productCode: string;
    productSku: string;
    itemTitle: string;
    promotionText: string;
    barCode: string;
    originalPrice: string;
    price: string;
    attrCategory: string;
    attrName: string;
    priceTagBarCode: string;
  } = {
    productCode: '',
    productSku: '',
    itemTitle: '',
    promotionText: '',
    barCode: '',
    originalPrice: '',
    price: '',
    attrCategory: '',
    attrName: '',
    priceTagBarCode: ''
  };

  async ngOnInit(): Promise<void> {
    const [companies, stores] = await Promise.all([
      this.empresaService.list(),
      this.storeService.list()
    ]);
    this.companies.set(companies);
    this.stores.set(stores);
  }

  protected async onCompanyChange(empresaId: string | null): Promise<void> {
    this.selectedCompanyId.set(empresaId);
    this.selectedStoreId.set(null);
    this.statusMessage.set('');
    this.clearImportDraft();
    this.resetForm();
    if (!empresaId) {
      this.articles.set([]);
      return;
    }

    await this.loadArticles(empresaId);
  }

  private toNullable(value: string): string | null {
    const normalized = value.trim();
    return normalized.length > 0 ? normalized : null;
  }

  private async loadArticles(empresaId: string): Promise<void> {
    this.loading.set(true);
    try {
      const records = await this.articleService.list(empresaId);
      this.articles.set(records.filter((item) => item.activo));
    } finally {
      this.loading.set(false);
    }
  }

  protected edit(article: ArticleRecord): void {
    this.editingId.set(article.id);
    this.form = {
      productCode: article.productCode,
      productSku: article.productSku || '',
      itemTitle: article.itemTitle || '',
      promotionText: article.promotionText || '',
      barCode: article.barCode || '',
      originalPrice: article.originalPrice || '',
      price: article.price || '',
      attrCategory: article.attrCategory || '',
      attrName: article.attrName || '',
      priceTagBarCode: article.priceTagBarCode || ''
    };
  }

  protected resetForm(): void {
    this.editingId.set(null);
    this.form = {
      productCode: '',
      productSku: '',
      itemTitle: '',
      promotionText: '',
      barCode: '',
      originalPrice: '',
      price: '',
      attrCategory: '',
      attrName: '',
      priceTagBarCode: ''
    };
  }

  protected async save(): Promise<void> {
    const empresaId = this.selectedCompanyId();
    if (!empresaId) {
      return;
    }

    if (!this.form.productCode.trim()) {
      return;
    }

    this.saving.set(true);
    try {
      const payload = {
        empresaId,
        productCode: this.form.productCode.trim(),
        productSku: this.toNullable(this.form.productSku),
        itemTitle: this.toNullable(this.form.itemTitle),
        promotionText: this.toNullable(this.form.promotionText),
        barCode: this.toNullable(this.form.barCode),
        originalPrice: this.toNullable(this.form.originalPrice),
        price: this.toNullable(this.form.price),
        attrCategory: this.toNullable(this.form.attrCategory),
        attrName: this.toNullable(this.form.attrName),
        priceTagBarCode: this.toNullable(this.form.priceTagBarCode),
        syncStatus: 'pendiente' as const,
        source: 'local' as const,
        activo: true
      };

      const editingId = this.editingId();
      if (editingId) {
        await this.articleService.update(editingId, payload);
      } else {
        await this.articleService.create(payload);
      }

      await this.loadArticles(empresaId);
      this.resetForm();
    } finally {
      this.saving.set(false);
    }
  }

  protected async deactivate(article: ArticleRecord): Promise<void> {
    const empresaId = this.selectedCompanyId();
    if (!empresaId) {
      return;
    }

    const accepted = window.confirm(`Se dara de baja el item ${article.productCode}. Deseas continuar?`);
    if (!accepted) {
      return;
    }

    await this.articleService.deactivate(article.id);
    await this.loadArticles(empresaId);
  }

  protected async syncFromZkong(): Promise<void> {
    const empresaId = this.selectedCompanyId();
    if (!empresaId) {
      return;
    }

    this.syncing.set(true);
    this.statusMessage.set(this.locale.t('productsSyncingFromZkong'));
    try {
      const result = await this.articleService.syncLocalFromZkong(empresaId, this.selectedStoreId());
      this.statusMessage.set(
        `Sync OK: remotos procesados ${result.remoteProcessed ?? (result.created + result.updated + (result.unchanged ?? 0) + result.skipped)}, creados ${result.created}, actualizados ${result.updated}, sin cambios ${result.unchanged ?? 0}, desactivados localmente ${result.deactivated ?? 0}, omitidos ${result.skipped}.`
      );
      await this.loadArticles(empresaId);
    } catch {
      this.statusMessage.set(this.locale.t('productsSyncFromZkongFailed'));
    } finally {
      this.syncing.set(false);
    }
  }

  protected async exportItemsToExcel(): Promise<void> {
    const rows = this.filteredArticles().map((item) => ({
      productCode: item.productCode || '',
      productSku: item.productSku || '',
      itemTitle: item.itemTitle || '',
      promotionText: item.promotionText || '',
      originalPrice: item.originalPrice || '',
      price: item.price || '',
      barCode: item.barCode || '',
      unitName: item.unitName !== null && item.unitName !== undefined ? String(item.unitName) : '',
      attrCategory: item.attrCategory || '',
      attrName: item.attrName || '',
      custFeature1: item.custFeature1 || '',
      custFeature2: item.custFeature2 || '',
      zkongStoreId: item.zkongStoreId || '',
      priceTagBarCode: item.priceTagBarCode || '',
      syncStatus: item.syncStatus || 'pendiente'
    }));

    if (rows.length === 0) {
      this.importErrors.set(['No hay items para exportar con los filtros actuales.']);
      return;
    }

    const XLSX = await import('xlsx');
    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Items');

    const selectedCompanyId = this.selectedCompanyId();
    const companyName = selectedCompanyId
      ? this.companies().find((company) => company.id === selectedCompanyId)?.nombre || 'empresa'
      : 'empresa';
    const safeCompany = companyName.replace(/[^a-zA-Z0-9_-]+/g, '_');
    const stamp = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(workbook, `items_${safeCompany}_${stamp}.xlsx`);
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
    const empresaId = this.selectedCompanyId();
    if (!empresaId) {
      this.importErrors.set(['Selecciona una empresa antes de importar.']);
      return;
    }

    if (this.importPayloadRows().length === 0) {
      this.importErrors.set(['No hay filas validas para importar.']);
      return;
    }

    this.importing.set(true);
    try {
      const result = await this.articleService.importFromExcel(empresaId, this.importPayloadRows(), this.syncToZkongOnImport());
      this.statusMessage.set(this.locale.t('productsImportSummaryResult', {
        processed: result.processed,
        imported: result.imported,
        synced: result.synced,
        failed: result.failed,
        skipped: result.skipped
      }));
      await this.loadArticles(empresaId);
      this.clearImportDraft();
    } catch {
      this.importErrors.set(['No se pudo importar el archivo. Revisa contenido y credenciales ZKONG si activaste sincronizacion.']);
    } finally {
      this.importing.set(false);
    }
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

  private async prepareImportDraft(file: File): Promise<void> {
    this.importErrors.set([]);

    if (!this.selectedCompanyId()) {
      this.importErrors.set(['Selecciona empresa antes de cargar el archivo Excel.']);
      return;
    }

    this.selectedImportFileName.set(file.name);

    try {
      const XLSX = await import('xlsx');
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

      const payloadRows: ImportDraftRow[] = rows.map((row) => {
        const productCode = this.readExcelValue(row, ['productCode', 'code', 'product_code']);
        const productSku = this.readExcelValue(row, ['productSku', 'sku', 'product_sku']);
        const itemTitle = this.readExcelValue(row, ['itemTitle', 'name', 'item_title']);
        const promotionText = this.readExcelValue(row, ['promotionText', 'description', 'promotion_text']);
        const originalPrice = this.readExcelValue(row, ['originalPrice', 'original_price']);
        const price = this.readExcelValue(row, ['price']) || originalPrice;
        const barCode = this.readExcelValue(row, ['barCode', 'barcode', 'bar_code']) || productSku;
        const unitName = this.readExcelValue(row, ['unitName', 'unit', 'unit_name']);
        const attrCategory = this.readExcelValue(row, ['attrCategory', 'attr_category']);
        const attrName = this.readExcelValue(row, ['attrName', 'attr_name']);
        const custFeature1 = this.readExcelValue(row, ['custFeature1', 'cust_feature1']);
        const custFeature2 = this.readExcelValue(row, ['custFeature2', 'cust_feature2']);
        const zkongStoreId = this.readExcelValue(row, ['zkongStoreId', 'storeIdZkong', 'storeId', 'zkong_store_id']);
        const priceTagBarCode = this.readExcelValue(row, ['priceTagBarCode', 'eslBarcode', 'priceTagCode', 'price_tag_bar_code']);
        const syncStatus = this.readExcelValue(row, ['syncStatus', 'sync_status']) || 'pendiente';

        return {
          productCode,
          productSku: productSku || barCode || productCode,
          itemTitle: itemTitle || productCode,
          promotionText,
          originalPrice,
          price,
          barCode,
          unitName,
          attrCategory,
          attrName,
          custFeature1,
          custFeature2,
          zkongStoreId,
          priceTagBarCode,
          syncStatus
        };
      });

      const validRows = payloadRows.filter((row) => row.productCode.trim().length > 0);
      const invalidCount = payloadRows.length - validRows.length;

      this.importPayloadRows.set(validRows.map((row) => ({ ...row })));
      this.importPreview.set(validRows.slice(0, 10));

      if (invalidCount > 0) {
        this.importErrors.set([`Se omitiran ${invalidCount} filas sin Product Code.`]);
      }
    } catch {
      this.importErrors.set(['No se pudo leer el archivo. Usa formato Excel o CSV valido.']);
      this.importPayloadRows.set([]);
      this.importPreview.set([]);
    }
  }
}
