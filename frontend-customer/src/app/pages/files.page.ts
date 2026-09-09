import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';

import { AuthService } from '../core/services/auth.service';
import { LocalizationService } from '../core/services/localization.service';
import { FieldVisibilityService, type FieldVisibilityComponent } from '../core/services/field-visibility.service';
import { ZkongMediaMode, ZkongMediaResponse, ZkongMediaService } from '../core/services/zkong-media.service';

@Component({
  selector: 'app-files-page',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <section class="page">
      <div class="hero">
        <div>
          <h1>{{ locale.t('filesTitle') }}</h1>
          <p>{{ locale.t('filesMessage') }}</p>
          @if (currentCompanyName()) {
            <p class="subtle">Company: {{ currentCompanyName() }}</p>
          }
        </div>
        <div class="mode-pill">{{ locale.t('filesModePill') }}</div>
      </div>

      <div class="card">
        <div class="field-grid">
          <label>
            {{ locale.t('filesModeLabel') }}
            <select [ngModel]="mode()" (ngModelChange)="onModeChange($event)">
              <option value="product-image">{{ locale.t('filesModeProductImage') }}</option>
              <option value="picture-product">{{ locale.t('filesModePictureProduct') }}</option>
              <option value="delete-product-images">{{ locale.t('filesModeDeleteProductImages') }}</option>
              <option value="merchant-asset">{{ locale.t('filesModeMerchantAsset') }}</option>
              <option value="merchant-video">{{ locale.t('filesModeMerchantVideo') }}</option>
            </select>
          </label>
        </div>

        @if (mode() === 'picture-product') {
          <div class="field-grid">
            @if (isFieldVisible('pictureBarCode')) {
              <label>
                {{ locale.t('filesBarCodeLabel') }}
                <input [(ngModel)]="form.barCode" name="pictureBarCode" placeholder="816753723" />
              </label>
            }
            @if (isFieldVisible('modelColor')) {
              <label>
                {{ locale.t('filesModelColorLabel') }}
                <input [(ngModel)]="form.modelColor" name="modelColor" placeholder="black" />
              </label>
            }
            @if (isFieldVisible('modelSize')) {
              <label>
                {{ locale.t('filesModelSizeLabel') }}
                <input [(ngModel)]="form.modelSize" name="modelSize" placeholder="M" />
              </label>
            }
            @if (isFieldVisible('picSize')) {
              <label>
                {{ locale.t('filesPicSizeLabel') }}
                <input [(ngModel)]="form.picSize" name="picSize" placeholder="600" />
              </label>
            }
            @if (isFieldVisible('itemTitle')) {
              <label>
                {{ locale.t('filesItemTitleLabel') }}
                <input [(ngModel)]="form.itemTitle" name="itemTitle" placeholder="Retail item" />
              </label>
            }
            @if (isFieldVisible('parseAlgorithm')) {
              <label>
                {{ locale.t('filesParseAlgorithmLabel') }}
                <input [(ngModel)]="form.parseAlgorithm" name="parseAlgorithm" placeholder="default" />
              </label>
            }
          </div>
        }

        @if (mode() === 'product-image') {
          <div class="field-grid">
            @if (isFieldVisible('productBarcode')) {
              <label>
                {{ locale.t('filesBarcodeLabel') }}
                <input [(ngModel)]="form.barcode" name="productBarcode" placeholder="816753723" />
              </label>
            }
            @if (isFieldVisible('picNum')) {
              <label>
                {{ locale.t('filesPicNumLabel') }}
                <input [(ngModel)]="form.picNum" name="picNum" placeholder="1" />
              </label>
            }
          </div>
        }

        @if (mode() === 'delete-product-images') {
          <div class="field-grid">
            @if (isFieldVisible('deleteBarcode')) {
              <label>
                {{ locale.t('filesBarcodeLabel') }}
                <input [(ngModel)]="form.barcode" name="deleteBarcode" placeholder="816753723" />
              </label>
            }
            @if (isFieldVisible('picIndexes')) {
              <label>
                {{ locale.t('filesPicIndexesLabel') }}
                <input [(ngModel)]="form.picIndexes" name="picIndexes" placeholder="1,2,3" />
              </label>
            }
          </div>
        }

        <label class="file-picker" [class.disabled]="mode() === 'delete-product-images'">
          <span>{{ selectedFileName() || locale.t('filesSelectFile') }}</span>
          <input type="file" [accept]="accept()" [disabled]="busy() || mode() === 'delete-product-images'" (change)="onFileSelected($event)" />
        </label>

        <div class="actions">
          <button type="button" class="primary" [disabled]="busy()" (click)="submit()">
            {{ busy() ? locale.t('filesUploading') : (mode() === 'delete-product-images' ? locale.t('filesDeleteImages') : locale.t('filesUploadMedia')) }}
          </button>
          <button type="button" class="secondary" [disabled]="busy()" (click)="reset()">{{ locale.t('filesClear') }}</button>
          <button type="button" class="secondary" [disabled]="!result()?.mediaPath" (click)="copyResultPath()">{{ locale.t('filesCopyPath') }}</button>
        </div>

        @if (errorMessage()) {
          <div class="alert error">{{ errorMessage() }}</div>
        }

        @if (statusMessage()) {
          <div class="alert success">{{ statusMessage() }}</div>
        }

        @if (result(); as mediaResult) {
          <div class="result-card">
            <div><strong>{{ locale.t('filesEndpointLabel') }}</strong> {{ mediaResult.endpointUsed }}</div>
            <div><strong>{{ locale.t('filesProviderCodeLabel') }}</strong> {{ mediaResult.providerCode ?? '-' }}</div>
            <div><strong>{{ locale.t('filesProviderMessageLabel') }}</strong> {{ mediaResult.providerMessage || '-' }}</div>
            <div><strong>{{ locale.t('filesMediaPathLabel') }}</strong> {{ mediaResult.mediaPath || '-' }}</div>
            <pre>{{ mediaResult.requestSummary | json }}</pre>
          </div>
        }
      </div>
    </section>
  `,
  styles: `
    .page { display: grid; gap: 1rem; }
    .hero { display: flex; justify-content: space-between; gap: 1rem; align-items: flex-start; flex-wrap: wrap; }
    h1 { margin: 0 0 0.35rem; }
    p { margin: 0; color: #536273; }
    .subtle { margin-top: 0.35rem; color: #0f6fff; font-weight: 600; }
    .mode-pill { padding: 0.55rem 0.9rem; border-radius: 999px; background: #e8f1ff; color: #0f6fff; font-weight: 700; }
    .card { display: grid; gap: 0.9rem; padding: 1rem; border: 1px solid #d9e3ea; border-radius: 16px; background: linear-gradient(180deg, #ffffff 0%, #f8fbff 100%); box-shadow: 0 10px 30px rgba(15, 111, 255, 0.05); }
    .field-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 0.8rem; }
    label { display: grid; gap: 0.35rem; font-weight: 600; color: #23313f; }
    input, select { padding: 0.65rem 0.75rem; border: 1px solid #cad8e1; border-radius: 10px; font: inherit; }
    .file-picker { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; padding: 0.8rem 1rem; border: 1px dashed #7aa7ff; border-radius: 14px; background: #f2f7ff; color: #0f6fff; cursor: pointer; }
    .file-picker.disabled { opacity: 0.55; cursor: not-allowed; }
    .file-picker input { display: none; }
    .actions { display: flex; flex-wrap: wrap; gap: 0.65rem; }
    button { border: 0; border-radius: 999px; padding: 0.7rem 1rem; cursor: pointer; }
    .primary { background: #0f6fff; color: #fff; }
    .secondary { background: #eef3f8; color: #23313f; }
    .alert { border-radius: 12px; padding: 0.8rem 1rem; }
    .alert.error { background: #fff2f2; color: #b42318; border: 1px solid #ffd3d3; }
    .alert.success { background: #ecfdf3; color: #146b34; border: 1px solid #c7ebd4; }
    .result-card { display: grid; gap: 0.35rem; padding: 0.9rem 1rem; background: #ffffff; border: 1px solid #d9e3ea; border-radius: 12px; }
    pre { margin: 0; overflow: auto; font-size: 0.82rem; background: #f8fbff; padding: 0.75rem; border-radius: 10px; }
  `
})
export class FilesPageComponent implements OnInit {
  protected readonly locale = inject(LocalizationService);
  private readonly auth = inject(AuthService);
  private readonly media = inject(ZkongMediaService);
  private readonly fieldVisibilityService = inject(FieldVisibilityService);

  protected readonly currentCompanyName = computed(() => this.auth.currentEmpresa()?.nombre ?? null);
  protected readonly mode = signal<ZkongMediaMode>('product-image');
  protected readonly busy = signal(false);
  protected readonly selectedFileName = signal('');
  protected readonly statusMessage = signal('');
  protected readonly errorMessage = signal('');
  protected readonly result = signal<ZkongMediaResponse | null>(null);
  protected readonly hiddenFields = signal<Record<string, boolean>>({});

  protected form = {
    barcode: '',
    barCode: '',
    picNum: '1',
    picIndexes: '1',
    modelColor: '',
    modelSize: '',
    picSize: '',
    itemTitle: '',
    parseAlgorithm: ''
  };

  async ngOnInit(): Promise<void> {
    const empresaId = this.auth.currentEmpresa()?.id ?? null;
    if (empresaId) {
      await this.loadFieldVisibility(empresaId);
    }

    await this.locale.loadOverridesForScope(
      empresaId,
      'customer',
      'files',
      this.locale.currentLanguage()
    );
  }

  protected isFieldVisible(field: string): boolean {
    return this.hiddenFields()[field] !== false;
  }

  private async loadFieldVisibility(empresaId: string): Promise<void> {
    const config = await this.fieldVisibilityService.list(empresaId, 'files' as FieldVisibilityComponent);
    this.hiddenFields.set(config);
  }

  protected accept(): string {
    return this.mode() === 'merchant-video'
      ? '.mp4,.avi,.rmvb,.flv,.3gp'
      : this.mode() === 'merchant-asset'
        ? '.jpg,.jpeg,.png,.gif,.bmp,.webp,.mp3,.wav,.wma'
        : '.jpg,.jpeg,.png,.gif,.bmp,.webp';
  }

  protected onModeChange(mode: string): void {
    this.mode.set(mode as ZkongMediaMode);
    this.errorMessage.set('');
    this.statusMessage.set('');
    this.result.set(null);
    this.selectedFileName.set('');
  }

  protected onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;

    if (!file) {
      return;
    }

    const validationMessage = this.validateFile(file);
    if (validationMessage) {
      this.errorMessage.set(validationMessage);
      input.value = '';
      return;
    }

    this.errorMessage.set('');
    this.selectedFileName.set(file.name);
    this.currentFile = file;
  }

  protected async submit(): Promise<void> {
    this.errorMessage.set('');
    this.statusMessage.set('');
    this.result.set(null);

    try {
      const mode = this.mode();

      if (mode === 'delete-product-images') {
        const picIndex = this.form.picIndexes.split(',').map((entry) => entry.trim()).filter(Boolean);
        this.busy.set(true);
        const response = await this.media.deleteProductImages({
          ...this.tenantParams(),
          barcode: this.form.barcode || this.form.barCode,
          picIndex
        });
        this.result.set(response);
        this.statusMessage.set(this.locale.t('filesDeleteRequestSent'));
        return;
      }

      const file = this.currentFile;
      if (!file) {
        this.errorMessage.set(this.locale.t('filesSelectFileBeforeUpload'));
        return;
      }

      this.busy.set(true);
      const response = mode === 'picture-product'
        ? await this.media.uploadPictureProduct(file, this.buildCommonParams())
        : mode === 'merchant-asset'
          ? await this.media.uploadMerchantAsset(file, this.buildCommonParams())
          : mode === 'merchant-video'
            ? await this.media.uploadMerchantVideo(file, this.buildCommonParams())
            : await this.media.uploadProductImage(file, this.buildCommonParams());

      this.result.set(response);
      this.statusMessage.set(this.locale.t('filesUploadCompleted'));
    } catch (error) {
      this.errorMessage.set(this.describeError(error));
    } finally {
      this.busy.set(false);
    }
  }

  protected async copyResultPath(): Promise<void> {
    const path = this.result()?.mediaPath;
    if (!path) {
      return;
    }

    await navigator.clipboard.writeText(path);
    this.statusMessage.set(this.locale.t('filesMediaPathCopied'));
  }

  protected reset(): void {
    this.selectedFileName.set('');
    this.statusMessage.set('');
    this.errorMessage.set('');
    this.result.set(null);
    this.currentFile = null;
    this.form = {
      barcode: '',
      barCode: '',
      picNum: '1',
      picIndexes: '1',
      modelColor: '',
      modelSize: '',
      picSize: '',
      itemTitle: '',
      parseAlgorithm: ''
    };
  }

  private currentFile: File | null = null;

  private buildCommonParams(): Record<string, string> {
    const params = this.tenantParams();

    if (this.mode() === 'picture-product') {
      params['barCode'] = this.form.barCode.trim();
      params['modelColor'] = this.form.modelColor.trim();
      params['modelSize'] = this.form.modelSize.trim();
      params['picSize'] = this.form.picSize.trim();
      params['itemTitle'] = this.form.itemTitle.trim();
      params['parseAlgorithm'] = this.form.parseAlgorithm.trim();
    } else if (this.mode() === 'product-image') {
      params['barcode'] = this.form.barcode.trim();
      params['picNum'] = this.form.picNum.trim();
    }

    return params;
  }

  private tenantParams(): Record<string, string> {
    const empresa = this.auth.currentEmpresa();
    const params: Record<string, string> = {};

    if (empresa?.merchantId) {
      params['merchantId'] = empresa.merchantId;
    }

    if (empresa?.zkongStoreId) {
      params['storeId'] = empresa.zkongStoreId;
    }

    return params;
  }

  private validateFile(file: File): string | null {
    if (this.mode() === 'delete-product-images') {
      return null;
    }

    const allowedExtensions = this.accept().split(',').map((value) => value.trim().toLowerCase());
    const extension = `.${(file.name.split('.').pop() || '').toLowerCase()}`;
    if (!allowedExtensions.includes(extension)) {
      return this.locale.t('filesInvalidType');
    }

    const limits: Record<ZkongMediaMode, number> = {
      'product-image': 600 * 1024,
      'picture-product': 600 * 1024,
      'merchant-asset': 10 * 1024 * 1024,
      'merchant-video': 100 * 1024 * 1024,
      'delete-product-images': 0
    };

    const limit = limits[this.mode()];
    if (limit > 0 && file.size > limit) {
      return this.locale.t('filesTooLarge').replace('{limit}', String(Math.round(limit / 1024)));
    }

    return null;
  }

  private describeError(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      return error.error?.error?.message || error.error?.message || this.locale.t('filesUploadFailed');
    }

    if (error && typeof error === 'object' && 'message' in error) {
      return String((error as { message?: string }).message || this.locale.t('filesUploadFailed'));
    }

    return this.locale.t('filesUploadFailed');
  }
}