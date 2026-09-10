import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { ArticleRecord, ArticleService } from '../core/services/article.service';
import { BarcodeScannerComponent } from '../shared/barcode-scanner.component';
import { BarcodeScannerService } from '../core/services/barcode-scanner.service';
import { AuthService } from '../core/services/auth.service';
import { BindLabelPayload, LabelRecord, LabelsService, UnbindLabelPayload } from '../core/services/labels.service';
import { LocalizationService } from '../core/services/localization.service';
import { HandheldCapture, HandheldCaptureTarget, normalizeCode } from '../core/models/handheld-capture.model';
import { FieldVisibilityService, type FieldVisibilityComponent } from '../core/services/field-visibility.service';

type HandheldState =
  | 'idle'
  | 'scanning-product'
  | 'product-captured'
  | 'scanning-label'
  | 'label-captured'
  | 'ready-to-sync';

type HandheldProvisionDiagnostics = {
  scannedProductCode: string;
  scannedLabelCode: string;
  empresaId: string | null;
  catalogProducts: number;
  catalogLabels: number;
  resolvedArticleId: string | null;
  resolvedArticleCode: string | null;
  resolvedArticleSku: string | null;
  resolvedArticleBarCode: string | null;
  resolvedLabelId: string | null;
  resolvedProductCode: string | null;
  resolvedStoreId: string | null;
  resolvedItemBarCode: string | null;
  resolvedPriceTagCode: string | null;
  resolvedApMac: string | null;
  result: 'pending' | 'success' | 'error';
  message: string;
};

@Component({
  selector: 'app-handheld-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BarcodeScannerComponent],
  template: `
    <section class="handheld">
      <header>
        <p class="eyebrow">{{ locale.t('handheldEyebrow') }}</p>
        <h1>{{ locale.t('handheldTitle') }}</h1>
        <p class="muted">{{ locale.t('handheldSubtitle') }}</p>
      </header>

      @if (!cameraSupported) {
        <p class="notice" role="status">{{ locale.t('handheldErrUnsupported') }}</p>
      }

      @if (isFieldVisible('productSection')) {
        <article class="capture" [class.done]="capture().producto !== null">
          <div class="capture-head">
            <h2>{{ locale.t('handheldProductSection') }}</h2>
            @if (capture().producto !== null) {
              <span class="ok">&#10003; {{ locale.t('handheldProductCaptured') }}</span>
            }
          </div>

          @if (isFieldVisible('productManualCode')) {
            <label class="field">
              <span>{{ locale.t('handheldManualHint') }}</span>
              <input
                type="text"
                inputmode="text"
                autocomplete="off"
                [value]="capture().producto ?? ''"
                (input)="setManual('producto', $event)"
                [attr.aria-label]="locale.t('handheldProductSection')"
              />
            </label>
          }

          @if (isFieldVisible('scanProductButton')) {
            <button type="button" class="primary" [disabled]="isScanning()" (click)="openScanner('producto')">
              <span aria-hidden="true">&#128247;</span>
              {{ capture().producto === null ? locale.t('handheldScanProduct') : locale.t('handheldRescan') }}
            </button>
          }

          @if (capture().producto !== null && !hasProductMatch()) {
            <p class="notice warn" role="status">El producto escaneado no existe en el catalogo precargado.</p>
          }
        </article>
      }

      @if (isFieldVisible('labelSection')) {
        <article class="capture" [class.done]="capture().etiqueta !== null">
          <div class="capture-head">
            <h2>{{ locale.t('handheldLabelSection') }}</h2>
            @if (capture().etiqueta !== null) {
              <span class="ok">&#10003; {{ locale.t('handheldLabelCaptured') }}</span>
            }
          </div>

          @if (isFieldVisible('labelManualCode')) {
            <label class="field">
              <span>{{ locale.t('handheldManualHint') }}</span>
              <input
                type="text"
                inputmode="text"
                autocomplete="off"
                [value]="capture().etiqueta ?? ''"
                (input)="setManual('etiqueta', $event)"
                [attr.aria-label]="locale.t('handheldLabelSection')"
              />
            </label>
          }

          @if (isFieldVisible('scanLabelButton')) {
            <button type="button" class="primary" [disabled]="isScanning()" (click)="openScanner('etiqueta')">
              <span aria-hidden="true">&#128247;</span>
              {{ capture().etiqueta === null ? locale.t('handheldScanLabel') : locale.t('handheldRescan') }}
            </button>
          }
        </article>
      }

      @if (isFieldVisible('syncButton')) {
        <button type="button" class="sync" [disabled]="!canSync() || syncing()" (click)="sync()">
          {{ syncing() ? locale.t('handheldSyncing') : locale.t('handheldSync') }}
        </button>
      }

      @if (isFieldVisible('unbindButton')) {
        <button type="button" class="danger" [disabled]="!canUnbind() || syncing()" (click)="unbindScannedLabel()">
          {{ syncing() ? 'Desvinculando...' : 'Desvincular etiqueta escaneada' }}
        </button>
      }

      @if (isFieldVisible('catalogState')) {
        <article class="catalog-state">
          <div>
            <strong>Catalogo local</strong>
            <p>{{ productsCatalog().length }} productos | {{ labelsCatalog().length }} etiquetas</p>
          </div>
          <button type="button" class="ghost" [disabled]="syncing() || loadingCatalog()" (click)="reloadCatalog()">
            {{ loadingCatalog() ? 'Cargando...' : 'Recargar catalogo' }}
          </button>
        </article>
      }

      @if (feedback(); as message) {
        <p class="notice" role="status">{{ message }}</p>
      }

      @if (isFieldVisible('diagnostics') && diagnostics(); as debug) {
        <article class="diagnostics" aria-label="Diagnostico de provisioning handheld">
          <div class="diagnostics-head">
            <h3>Diagnostico de provisioning</h3>
            <span class="badge" [class.badge-ok]="debug.result === 'success'" [class.badge-err]="debug.result === 'error'">
              {{ debug.result === 'pending' ? 'Pendiente' : (debug.result === 'success' ? 'OK' : 'Error') }}
            </span>
          </div>

          <dl>
            <div><dt>Producto escaneado</dt><dd>{{ debug.scannedProductCode }}</dd></div>
            <div><dt>Etiqueta escaneada</dt><dd>{{ debug.scannedLabelCode }}</dd></div>
            <div><dt>Empresa</dt><dd>{{ debug.empresaId || '-' }}</dd></div>
            <div><dt>Catalogo productos</dt><dd>{{ debug.catalogProducts }}</dd></div>
            <div><dt>Catalogo etiquetas</dt><dd>{{ debug.catalogLabels }}</dd></div>
            <div><dt>Articulo ID resuelto</dt><dd>{{ debug.resolvedArticleId || '-' }}</dd></div>
            <div><dt>Articulo code</dt><dd>{{ debug.resolvedArticleCode || '-' }}</dd></div>
            <div><dt>Articulo sku</dt><dd>{{ debug.resolvedArticleSku || '-' }}</dd></div>
            <div><dt>Articulo barCode</dt><dd>{{ debug.resolvedArticleBarCode || '-' }}</dd></div>
            <div><dt>Label ID resuelto</dt><dd>{{ debug.resolvedLabelId || '-' }}</dd></div>
            <div><dt>Product code resuelto</dt><dd>{{ debug.resolvedProductCode || '-' }}</dd></div>
            <div><dt>Store ID resuelto</dt><dd>{{ debug.resolvedStoreId || '-' }}</dd></div>
            <div><dt>itemBarCode enviado</dt><dd>{{ debug.resolvedItemBarCode || '-' }}</dd></div>
            <div><dt>priceTagCode enviado</dt><dd>{{ debug.resolvedPriceTagCode || '-' }}</dd></div>
            <div><dt>apMac enviado</dt><dd>{{ debug.resolvedApMac || '-' }}</dd></div>
          </dl>

          <p class="diag-message">{{ debug.message }}</p>

          <div class="diag-actions">
            <button type="button" class="ghost" (click)="clearDiagnostics()">Limpiar diagnostico</button>
            <button type="button" class="primary" [disabled]="!lastBindPayload() || syncing()" (click)="retryLastBind()">
              Reintentar ultimo bind
            </button>
          </div>
        </article>
      }
    </section>

    @if (scanTarget(); as target) {
      <app-barcode-scanner
        [title]="target === 'producto' ? locale.t('handheldScannerProductTitle') : locale.t('handheldScannerLabelTitle')"
        (detected)="onDetected($event)"
        (closed)="closeScanner()"
      />
    }
  `,
  styles: `
    .handheld { display: grid; gap: 1rem; max-width: 640px; margin: 0 auto; }
    .eyebrow { margin: 0; text-transform: uppercase; letter-spacing: 0.12em; color: #0fb3c8; font-size: 0.78rem; }
    h1 { margin: 0.25rem 0; font-size: 1.5rem; }
    .muted { color: #536273; margin: 0; }
    .capture {
      display: grid;
      gap: 0.75rem;
      padding: 1rem;
      border: 1px solid #cad8e1;
      border-left: 5px solid #cad8e1;
      border-radius: 14px;
      background: #ffffff;
    }
    .capture.done { border-left-color: #12b76a; }
    .capture-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem; }
    .capture h2 { margin: 0; font-size: 1.05rem; color: #081627; }
    .ok { color: #05603a; background: #d1fadf; border-radius: 999px; padding: 0.2rem 0.6rem; font-size: 0.82rem; }
    .field { display: grid; gap: 0.3rem; }
    .field span { color: #536273; font-size: 0.85rem; }
    input {
      min-height: 52px;
      padding: 0.6rem 0.75rem;
      border: 1px solid #cad8e1;
      border-radius: 12px;
      font: inherit;
      font-size: 1.05rem;
      letter-spacing: 0.04em;
    }
    button {
      font: inherit;
      cursor: pointer;
      border-radius: 12px;
      min-height: 56px;
    }
    button:disabled { opacity: 0.55; cursor: not-allowed; }
    .primary {
      border: 1px solid #0fb3c8;
      background: #0fb3c8;
      color: #ffffff;
      font-size: 1.05rem;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
    }
    .sync {
      border: none;
      background: #081627;
      color: #ffffff;
      font-size: 1.1rem;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      min-height: 60px;
    }
    .sync:disabled { background: #7d8b99; }
    .danger {
      border: 1px solid #d92d20;
      background: #fef3f2;
      color: #b42318;
      font-size: 1rem;
      min-height: 52px;
    }
    .catalog-state {
      border: 1px solid #d8e4ee;
      background: #ffffff;
      border-radius: 12px;
      padding: 0.65rem 0.8rem;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.6rem;
      flex-wrap: wrap;
    }
    .catalog-state strong { color: #0f2238; font-size: 0.88rem; }
    .catalog-state p { margin: 0.12rem 0 0; color: #536273; font-size: 0.8rem; }
    .notice { margin: 0; padding: 0.7rem 0.9rem; border-radius: 12px; background: #eef4f8; color: #334155; font-size: 0.9rem; }
    .notice.warn { background: #fff4e5; color: #9a6700; border: 1px solid #ffe2b2; }
    .diagnostics {
      display: grid;
      gap: 0.6rem;
      border: 1px dashed #adc5d6;
      border-radius: 12px;
      background: #f8fbfd;
      padding: 0.8rem;
    }
    .diagnostics-head { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
    .diagnostics h3 { margin: 0; font-size: 0.95rem; color: #0f2238; }
    .badge { border-radius: 999px; padding: 0.15rem 0.55rem; font-size: 0.76rem; background: #e2e8f0; color: #334155; }
    .badge-ok { background: #d1fadf; color: #05603a; }
    .badge-err { background: #fee4e2; color: #b42318; }
    .diagnostics dl { margin: 0; display: grid; gap: 0.35rem; }
    .diagnostics dl div { display: grid; grid-template-columns: minmax(140px, 45%) 1fr; gap: 0.45rem; }
    .diagnostics dt { color: #536273; font-size: 0.8rem; }
    .diagnostics dd { margin: 0; color: #0f2238; font-size: 0.83rem; word-break: break-word; }
    .diag-message { margin: 0; color: #334155; font-size: 0.84rem; }
    .diag-actions { display: flex; gap: 0.55rem; flex-wrap: wrap; }
    .ghost {
      border: 1px solid #cad8e1;
      background: #ffffff;
      color: #0f2238;
      min-height: 44px;
      padding: 0.45rem 0.8rem;
      font-size: 0.9rem;
    }
    @media (max-width: 480px) {
      h1 { font-size: 1.3rem; }
      .capture { padding: 0.85rem; }
      .diagnostics dl div { grid-template-columns: 1fr; }
      .diag-actions button { width: 100%; }
    }
  `
})
export class HandheldPageComponent {
  protected readonly locale = inject(LocalizationService);
  private readonly scanner = inject(BarcodeScannerService);
  private readonly articleService = inject(ArticleService);
  private readonly auth = inject(AuthService);
  private readonly labels = inject(LabelsService);
  private readonly fieldVisibilityService = inject(FieldVisibilityService);

  protected readonly capture = signal<HandheldCapture>({ producto: null, etiqueta: null });
  protected readonly scanTarget = signal<HandheldCaptureTarget | null>(null);
  protected readonly syncing = signal(false);
  protected readonly feedback = signal<string | null>(null);
  protected readonly diagnostics = signal<HandheldProvisionDiagnostics | null>(null);
  protected readonly loadingCatalog = signal(false);
  protected readonly productsCatalog = signal<ArticleRecord[]>([]);
  protected readonly labelsCatalog = signal<LabelRecord[]>([]);
  protected readonly lastBindPayload = signal<BindLabelPayload | null>(null);
  protected readonly hiddenFields = signal<Record<string, boolean>>({});

  protected readonly cameraSupported = this.scanner.isSupported();
  protected readonly isScanning = computed(() => this.scanTarget() !== null);
  protected readonly hasProductMatch = computed(() => {
    const scannedProduct = this.capture().producto;
    if (!scannedProduct) {
      return false;
    }

    const products = this.productsCatalog();
    return this.findArticleByScan(products, scannedProduct) !== null;
  });
  protected readonly canSync = computed(() => {
    const current = this.capture();
    return current.producto !== null && current.etiqueta !== null && this.hasProductMatch();
  });
  protected readonly canUnbind = computed(() => this.capture().etiqueta !== null);

  protected isFieldVisible(field: string): boolean {
    return this.hiddenFields()[field] !== false;
  }

  protected readonly state = computed<HandheldState>(() => {
    const target = this.scanTarget();
    if (target === 'producto') return 'scanning-product';
    if (target === 'etiqueta') return 'scanning-label';

    const current = this.capture();
    if (current.producto !== null && current.etiqueta !== null) return 'ready-to-sync';
    if (current.etiqueta !== null) return 'label-captured';
    if (current.producto !== null) return 'product-captured';
    return 'idle';
  });

  constructor() {
    void this.loadFieldVisibility();
    void this.reloadCatalog();
  }

  private async loadFieldVisibility(): Promise<void> {
    const empresaId = this.auth.currentEmpresa()?.id ?? null;
    if (!empresaId) {
      return;
    }

    try {
      const config = await this.fieldVisibilityService.list(empresaId, 'handheld' as FieldVisibilityComponent);
      this.hiddenFields.set(config);
    } catch {
      this.hiddenFields.set({});
    }
  }

  protected openScanner(target: HandheldCaptureTarget): void {
    if (this.isScanning()) {
      return;
    }

    this.feedback.set(null);
    this.scanTarget.set(target);
  }

  protected closeScanner(): void {
    this.scanTarget.set(null);
  }

  protected onDetected(value: string): void {
    const target = this.scanTarget();
    const code = normalizeCode(value);

    if (!target || !code) {
      return;
    }

    this.capture.update((current) => ({ ...current, [target]: code }));
    this.scanTarget.set(null);
    this.feedback.set(
      target === 'producto' ? this.locale.t('handheldProductCaptured') : this.locale.t('handheldLabelCaptured')
    );
  }

  protected setManual(target: HandheldCaptureTarget, event: Event): void {
    const value = normalizeCode((event.target as HTMLInputElement).value);
    this.capture.update((current) => ({ ...current, [target]: value }));
  }

  protected clearDiagnostics(): void {
    this.diagnostics.set(null);
    this.feedback.set(null);
  }

  protected async retryLastBind(): Promise<void> {
    const payload = this.lastBindPayload();
    if (!payload || this.syncing()) {
      return;
    }

    this.syncing.set(true);
    this.feedback.set('Reintentando bind con ultimo payload...');

    try {
      const bindResult = await this.labels.bindLabel(payload);
      this.feedback.set(
        bindResult.success
          ? `Provision OK (reintento). ${bindResult.message || ''}`.trim()
          : `Provision con error (reintento): ${bindResult.message || 'No se pudo completar el bind.'}`
      );

      this.diagnostics.update((current) =>
        current
          ? {
            ...current,
            result: bindResult.success ? 'success' : 'error',
            message: bindResult.message || (bindResult.success ? 'Bind completado en reintento.' : 'Bind fallido en reintento.')
          }
          : current
      );
    } finally {
      this.syncing.set(false);
    }
  }

  protected async reloadCatalog(): Promise<void> {
    const empresaId = this.auth.currentEmpresa()?.id ?? null;
    if (!empresaId) {
      return;
    }

    this.loadingCatalog.set(true);

    try {
      const [products, labels] = await Promise.all([
        this.articleService.list(empresaId),
        this.labels.list(empresaId)
      ]);

      this.productsCatalog.set(products.filter((product) => product.activo !== false));
      this.labelsCatalog.set(labels);
    } catch {
      this.feedback.set('No se pudo precargar el catalogo local de productos y etiquetas.');
    } finally {
      this.loadingCatalog.set(false);
    }
  }

  protected async sync(): Promise<void> {
    if (!this.canSync()) {
      return;
    }

    const currentCapture = this.capture();
    const scannedProductCode = currentCapture.producto;
    const scannedLabelCode = currentCapture.etiqueta;

    if (!scannedProductCode || !scannedLabelCode) {
      return;
    }

    const empresaId = this.auth.currentEmpresa()?.id ?? null;
    const cachedProducts = this.productsCatalog();
    const cachedLabels = this.labelsCatalog();
    this.diagnostics.set({
      scannedProductCode,
      scannedLabelCode,
      empresaId,
      catalogProducts: cachedProducts.length,
      catalogLabels: cachedLabels.length,
      resolvedArticleId: null,
      resolvedArticleCode: null,
      resolvedArticleSku: null,
      resolvedArticleBarCode: null,
      resolvedLabelId: null,
      resolvedProductCode: null,
      resolvedStoreId: null,
      resolvedItemBarCode: scannedProductCode,
      resolvedPriceTagCode: scannedLabelCode,
      resolvedApMac: null,
      result: 'pending',
      message: 'Pendiente de resolver etiqueta local para el producto escaneado.'
    });

    if (!empresaId) {
      this.feedback.set(this.locale.t('noCompany'));
      this.diagnostics.update((current) =>
        current
          ? { ...current, result: 'error', message: this.locale.t('noCompany') }
          : current
      );
      return;
    }

    this.syncing.set(true);
    this.feedback.set('Buscando producto para provisionar...');

    try {
      if (cachedProducts.length === 0 || cachedLabels.length === 0) {
        await this.reloadCatalog();
      }

      const products = this.productsCatalog();
      const labels = this.labelsCatalog();
      const selectedArticle = this.findArticleByScan(products, scannedProductCode);

      if (!selectedArticle) {
        this.feedback.set(`No encontramos producto local para el codigo escaneado: ${scannedProductCode}.`);
        this.diagnostics.update((current) =>
          current
            ? { ...current, result: 'error', message: `No se encontro producto local para ${scannedProductCode}.` }
            : current
        );
        return;
      }

      const selectedLabel = this.findLabelForArticle(labels, selectedArticle, scannedProductCode);

      const itemBarCode = selectedArticle.productCode || selectedArticle.productSku || selectedArticle.barCode || scannedProductCode;
      const storeId = selectedLabel?.zkongStoreId || selectedArticle.zkongStoreId || this.auth.currentEmpresa()?.zkongStoreId || null;
      this.diagnostics.update((current) =>
        current
          ? {
            ...current,
            catalogProducts: products.length,
            catalogLabels: labels.length,
            resolvedArticleId: selectedArticle.id,
            resolvedArticleCode: selectedArticle.productCode,
            resolvedArticleSku: selectedArticle.productSku,
            resolvedArticleBarCode: selectedArticle.barCode,
            resolvedLabelId: selectedLabel?.id ?? null,
            resolvedProductCode: selectedLabel?.productCode ?? selectedArticle.productCode,
            resolvedStoreId: storeId,
            resolvedItemBarCode: itemBarCode,
            resolvedPriceTagCode: scannedLabelCode,
            resolvedApMac: selectedLabel?.accessPointMac ?? null,
            message: selectedLabel
              ? 'Producto y etiqueta locales encontrados. Preparando payload de bind.'
              : 'Producto local encontrado. Se usara bind directo con ESL escaneado.'
          }
          : current
      );

      if (!storeId) {
        this.feedback.set('Falta Store ID para ejecutar el provisioning. Configura el Store ID en la empresa o en Configuracion.');
        this.diagnostics.update((current) =>
          current
            ? {
              ...current,
              result: 'error',
              message: 'No se pudo resolver Store ID para bind.'
            }
            : current
        );
        return;
      }

      const targetProductCode = selectedLabel?.productCode || selectedArticle.productCode || itemBarCode;
      this.feedback.set(`Provisionando producto ${targetProductCode} en etiqueta ${scannedLabelCode}...`);

      const bindPayload: BindLabelPayload = {
        labelId: selectedLabel?.id || null,
        storeId,
        productCode: selectedArticle.productCode || itemBarCode,
        itemBarCode,
        priceTagCode: scannedLabelCode,
        shelfNum: null,
        apMac: selectedLabel?.accessPointMac ?? null
      };

      this.lastBindPayload.set(bindPayload);

      const bindResult = await this.labels.bindLabel(bindPayload);

      this.feedback.set(
        bindResult.success
          ? `Provision OK: producto ${targetProductCode} vinculado a etiqueta ${scannedLabelCode}. ${bindResult.message || ''}`.trim()
          : `Provision con error: ${bindResult.message || 'No se pudo completar el bind.'}`
      );
      this.diagnostics.update((current) =>
        current
          ? {
            ...current,
            result: bindResult.success ? 'success' : 'error',
            message: bindResult.message || (bindResult.success ? 'Bind completado.' : 'Bind fallido.')
          }
          : current
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo completar la provision handheld.';
      this.feedback.set(message);
      this.diagnostics.update((current) =>
        current
          ? { ...current, result: 'error', message }
          : current
      );
    } finally {
      this.syncing.set(false);
    }
  }

  protected async unbindScannedLabel(): Promise<void> {
    const scannedLabelCode = this.capture().etiqueta;
    if (!scannedLabelCode || this.syncing()) {
      return;
    }

    const empresaId = this.auth.currentEmpresa()?.id ?? null;
    const scannedProductCode = this.capture().producto ?? '-';
    this.diagnostics.set({
      scannedProductCode,
      scannedLabelCode,
      empresaId,
      catalogProducts: this.productsCatalog().length,
      catalogLabels: this.labelsCatalog().length,
      resolvedArticleId: null,
      resolvedArticleCode: null,
      resolvedArticleSku: null,
      resolvedArticleBarCode: null,
      resolvedLabelId: null,
      resolvedProductCode: null,
      resolvedStoreId: null,
      resolvedItemBarCode: null,
      resolvedPriceTagCode: scannedLabelCode,
      resolvedApMac: null,
      result: 'pending',
      message: 'Pendiente de resolver etiqueta local para desvinculacion.'
    });

    this.syncing.set(true);
    this.feedback.set(`Buscando etiqueta ${scannedLabelCode} para desvincular...`);

    try {
      if (this.labelsCatalog().length === 0) {
        await this.reloadCatalog();
      }

      const labels = this.labelsCatalog();
      let selectedLabel = this.findLabelByScannedTag(labels, scannedLabelCode);

      if (!selectedLabel) {
        const scannedProductCode = this.capture().producto;
        if (scannedProductCode) {
          const article = this.findArticleByScan(this.productsCatalog(), scannedProductCode);
          if (article) {
            selectedLabel = this.findLabelForArticle(labels, article, scannedProductCode);
          }
        }
      }

      const storeId = selectedLabel?.zkongStoreId || this.auth.currentEmpresa()?.zkongStoreId || null;
      this.diagnostics.update((current) =>
        current
          ? {
            ...current,
            catalogProducts: this.productsCatalog().length,
            catalogLabels: labels.length,
            resolvedLabelId: selectedLabel?.id ?? null,
            resolvedProductCode: selectedLabel?.productCode ?? null,
            resolvedStoreId: storeId,
            resolvedPriceTagCode: scannedLabelCode,
            resolvedApMac: selectedLabel?.accessPointMac ?? null,
            message: selectedLabel
              ? 'Etiqueta local encontrada. Preparando payload de unbind.'
              : 'No se encontro etiqueta local; se usara unbind directo por ESL barcode.'
          }
          : current
      );

      if (!storeId) {
        this.feedback.set('Falta Store ID para ejecutar la desvinculacion. Configura el store id externo en la empresa o en Settings.');
        this.diagnostics.update((current) =>
          current
            ? {
              ...current,
              result: 'error',
              message: 'No se pudo resolver Store ID para unbind.'
            }
            : current
        );
        return;
      }

      const payload: UnbindLabelPayload = {
        labelId: selectedLabel?.id || null,
        storeId,
        priceTagCodes: [scannedLabelCode]
      };

      const unbindResult = await this.labels.unbindLabel(payload);
      this.feedback.set(
        unbindResult.success
          ? `Desvinculacion OK: etiqueta ${scannedLabelCode}. ${unbindResult.message || ''}`.trim()
          : `Desvinculacion con error: ${unbindResult.message || 'No se pudo completar el unbind.'}`
      );

      this.diagnostics.update((current) =>
        current
          ? {
            ...current,
            result: unbindResult.success ? 'success' : 'error',
            message: unbindResult.message || (unbindResult.success ? 'Unbind completado.' : 'Unbind fallido.')
          }
          : current
      );

      if (unbindResult.success) {
        this.capture.update((current) => ({ ...current, etiqueta: null }));
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo completar la desvinculacion handheld.';
      this.feedback.set(message);
      this.diagnostics.update((current) =>
        current
          ? { ...current, result: 'error', message }
          : current
      );
    } finally {
      this.syncing.set(false);
    }
  }

  private findArticleByScan(products: ArticleRecord[], scannedCode: string): ArticleRecord | null {
    const target = normalizeSearch(scannedCode);
    if (!target) {
      return null;
    }

    return products.find((product) => {
      const candidates = [product.productCode, product.productSku, product.barCode];
      return candidates.some((candidate) => normalizeSearch(candidate) === target);
    }) ?? null;
  }

  private findLabelForArticle(labels: LabelRecord[], article: ArticleRecord, scannedCode: string): LabelRecord | null {
    const byProductCode = labels.find((label) => normalizeSearch(label.productCode) === normalizeSearch(article.productCode));
    if (byProductCode) {
      return byProductCode;
    }

    const bySku = article.productSku
      ? labels.find((label) => normalizeSearch(label.productSku) === normalizeSearch(article.productSku))
      : null;

    if (bySku) {
      return bySku;
    }

    return this.labels.findByScannedProduct(labels, scannedCode);
  }

  private findLabelByScannedTag(labels: LabelRecord[], scannedLabelCode: string): LabelRecord | null {
    const target = normalizeSearch(scannedLabelCode);
    if (!target) {
      return null;
    }

    return labels.find((label) => normalizeSearch(label.priceTagBarCode) === target) ?? null;
  }
}

function normalizeSearch(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}
