import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { EmpresaService, type Empresa } from '../core/services/empresa.service';
import { StoreService, type StoreRecord } from '../core/services/store.service';
import { LabelsService, type LabelRecord } from '../core/services/labels.service';
import { TemplateService, type TemplateRecord } from '../core/services/template.service';
import { LocalizationService } from '../core/services/localization.service';

@Component({
  selector: 'app-templates-page',
  standalone: true,
  imports: [FormsModule],
  template: `
    <section class="page">
      <div class="hero">
        <div>
          <h1>{{ locale.t('templatesTitle') }}</h1>
          <p>{{ locale.t('templatesMessage') }}</p>
        </div>
      </div>

      <div class="panel">
        <div class="step">{{ locale.t('templatesStep1') }}</div>
        <div class="row">
          <label>
            {{ locale.t('formCompany') }}
            <select [ngModel]="selectedCompanyId()" (ngModelChange)="onCompanyChange($event)" [disabled]="loading()">
              <option [ngValue]="null">{{ locale.t('selectCompanyPlaceholder') }}</option>
              @for (company of companies(); track company.id) {
                <option [ngValue]="company.id">{{ company.nombre }}</option>
              }
            </select>
          </label>

          <label>
            {{ locale.t('templatesStoreRequiredHint') }}
            <select [ngModel]="selectedStoreId()" (ngModelChange)="onStoreChange($event)" [disabled]="loading()">
              <option [ngValue]="null">{{ locale.t('selectStorePlaceholder') }}</option>
              @for (store of companyStores(); track store.id) {
                <option [ngValue]="store.id">{{ store.nombre }} ({{ store.zkongStoreId || 'sin zkongStoreId' }})</option>
              }
            </select>
          </label>

          <label>
            Tipo template
            <select [ngModel]="sceneNumber()" (ngModelChange)="sceneNumber.set($event)">
              <option [ngValue]="null">{{ locale.t('templatesSceneAll') }}</option>
              <option [ngValue]="1">Single product</option>
              <option [ngValue]="4">Multi-product</option>
              <option [ngValue]="2">Unbinding</option>
              <option [ngValue]="3">Broken screen</option>
            </select>
          </label>
        </div>

        <div class="actions in-panel">
          <button type="button" class="secondary" [disabled]="!canRunSync() || syncing()" (click)="syncFromZkong()">
            {{ syncing() ? locale.t('templatesSyncingLabel') : locale.t('templatesStep2Sync') }}
          </button>
          <button type="button" class="secondary" [disabled]="!canRunSync() || loadingRemote()" (click)="loadLiveFromZkong()">
            {{ loadingRemote() ? locale.t('templatesCheckingLive') : locale.t('templatesValidateLive') }}
          </button>
        </div>

        @if (statusMessage()) {
          <p class="status">{{ statusMessage() }}</p>
        }
      </div>

      @if (!selectedCompanyId()) {
        <div class="state">{{ locale.t('templatesSelectCompanyState') }}</div>
      } @else {
        <div class="grid">
          <div class="panel">
            <h2>{{ locale.t('templatesStep3') }}</h2>
            @if (loading()) {
              <p class="state">{{ locale.t('templatesLoadingLocal') }}</p>
            } @else if (templates().length === 0) {
              <p class="state">{{ locale.t('templatesEmptyLocal') }}</p>
            } @else {
              <table>
                <thead>
                  <tr>
                    <th>Template ID</th>
                    <th>Nombre</th>
                    <th>Tipo</th>
                    <th>Tamano</th>
                    <th>Categoria</th>
                    <th>Atributo</th>
                    <th>Bind</th>
                  </tr>
                </thead>
                <tbody>
                  @for (template of templates(); track template.id) {
                    <tr [class.selected]="selectedTemplateId() === template.templateId" (click)="selectTemplate(template)">
                      <td>{{ template.templateId }}</td>
                      <td>{{ template.templateName || '-' }}</td>
                      <td>{{ template.sceneNumber || '-' }}</td>
                      <td>{{ template.templateSize || '-' }}</td>
                      <td>{{ template.attrCategory || '-' }}</td>
                      <td>{{ template.attrName || '-' }}</td>
                      <td>
                        <span class="badge" [class.ok]="template.sceneNumber === 4 || template.sceneNumber === 1">{{ template.sceneNumber === 4 ? 'Multi OK' : (template.sceneNumber === 1 ? 'Single OK' : 'No bind') }}</span>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            }
          </div>

          <div class="panel">
            <h2>{{ locale.t('templatesStep4') }}</h2>
            <form (ngSubmit)="bindTemplate()">
              <label>
                {{ locale.t('templatesLabelField') }}
                <select [ngModel]="selectedLabelId()" (ngModelChange)="onLabelChange($event)" name="selectedLabelId" required>
                  <option [ngValue]="null">{{ locale.t('templatesSelectLabelPlaceholder') }}</option>
                  @for (label of scopedLabels(); track label.id) {
                    <option [ngValue]="label.id">{{ label.productCode }} | {{ label.priceTagBarCode || 'sin priceTag' }}</option>
                  }
                </select>
              </label>

              <label>
                {{ locale.t('templatesTemplateIdField') }}
                <input [ngModel]="selectedTemplateId()" (ngModelChange)="selectedTemplateId.set(normalizeTemplateId($event))" name="templateId" placeholder="1523" required />
              </label>

              <label>
                {{ locale.t('templatesProductCodesField') }}
                <input [ngModel]="productCodesRaw()" (ngModelChange)="productCodesRaw.set($event || '')" name="productCodesRaw" placeholder="12001445,12001446" required />
              </label>

              <div class="actions in-panel">
                <button type="button" class="secondary small" [disabled]="!selectedLabelId()" (click)="useLabelProductCode()">{{ locale.t('templatesUseLabelProductCode') }}</button>
              </div>

              <label>
                {{ locale.t('templatesPriceTagField') }}
                <input [ngModel]="priceTagCode()" (ngModelChange)="priceTagCode.set($event || '')" name="priceTagCode" placeholder="100005939" />
              </label>

              <div class="rules">{{ bindingRulesMessage() }}</div>

              <button type="submit" class="primary" [disabled]="binding() || !canSubmitBind()">{{ binding() ? locale.t('templatesSubmitting') : locale.t('templatesSubmitBind') }}</button>
            </form>
          </div>
        </div>
      }
    </section>
  `,
  styles: `.page { display: grid; gap: 1rem; }
.hero { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; }
h1 { margin: 0 0 0.25rem; }
p { margin: 0; color: #536273; }
.panel { padding: 1rem; border: 1px solid #cad8e1; border-radius: 12px; background: #fff; }
.panel { overflow-x: auto; }
.step { font-size: 0.9rem; font-weight: 700; color: #0f6fff; margin-bottom: 0.65rem; }
.row { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0.7rem; }
label { display: grid; gap: 0.35rem; color: #23313f; font-weight: 600; }
input, select, button { font: inherit; }
input, select { padding: 0.65rem 0.75rem; border: 1px solid #cad8e1; border-radius: 8px; }
.actions { display: flex; gap: 0.6rem; flex-wrap: wrap; }
.in-panel { margin-top: 0.7rem; }
button { border: 0; border-radius: 999px; padding: 0.65rem 1rem; cursor: pointer; }
.primary { background: #0f6fff; color: #fff; }
.secondary { background: #eef3f8; color: #23313f; }
.status { margin-top: 0.8rem; color: #0f6fff; font-weight: 600; }
.state { color: #536273; }
.grid { display: grid; grid-template-columns: 1.35fr 1fr; gap: 1rem; }
@media (max-width: 980px) { .grid { grid-template-columns: 1fr; } }
table { width: 100%; border-collapse: collapse; margin-top: 0.75rem; }
th, td { padding: 0.6rem 0.45rem; border-bottom: 1px solid #e8edf2; text-align: left; }
tr.selected { background: #f2f7ff; }
form { display: grid; gap: 0.75rem; }
.badge { border-radius: 999px; padding: 0.2rem 0.6rem; background: #f5e7e7; color: #9b2121; font-size: 0.8rem; }
.badge.ok { background: #dcf5e9; color: #146b34; }
.rules { font-size: 0.9rem; color: #536273; }
.small { padding: 0.45rem 0.8rem; }
`
})
export class TemplatesPageComponent implements OnInit {
  protected readonly locale = inject(LocalizationService);
  private readonly empresaService = inject(EmpresaService);
  private readonly storeService = inject(StoreService);
  private readonly labelsService = inject(LabelsService);
  private readonly templateService = inject(TemplateService);

  protected readonly companies = signal<Empresa[]>([]);
  protected readonly stores = signal<StoreRecord[]>([]);
  protected readonly labels = signal<LabelRecord[]>([]);
  protected readonly templates = signal<TemplateRecord[]>([]);
  protected readonly selectedCompanyId = signal<string | null>(null);
  protected readonly selectedStoreId = signal<string | null>(null);
  protected readonly selectedLabelId = signal<string | null>(null);
  protected readonly selectedTemplateId = signal<number | null>(null);
  protected readonly sceneNumber = signal<number | null>(4);
  protected readonly loading = signal(false);
  protected readonly syncing = signal(false);
  protected readonly loadingRemote = signal(false);
  protected readonly binding = signal(false);
  protected readonly statusMessage = signal('');
  protected readonly selectedTemplate = computed(() => {
    const templateId = this.selectedTemplateId();
    if (!templateId) {
      return null;
    }

    return this.templates().find((item) => Number(item.templateId) === Number(templateId)) || null;
  });
  protected readonly normalizedProductCodes = computed(() => {
    const unique = new Set(
      this.productCodesRaw()
        .split(',')
        .map((value) => value.trim())
        .filter((value) => value.length > 0)
    );

    return Array.from(unique);
  });
  protected readonly bindingRulesMessage = computed(() => {
    const storeSelected = Boolean(this.selectedStoreId());
    const template = this.selectedTemplate();
    const labelSelected = Boolean(this.selectedLabelId());
    const codes = this.normalizedProductCodes();

    if (!storeSelected) {
      return this.locale.t('templatesRuleSelectStore');
    }

    if (!template) {
      return this.locale.t('templatesRuleSelectTemplate');
    }

    if (template.sceneNumber !== 4 && template.sceneNumber !== 1) {
      return this.locale.t('templatesRuleUnsupportedScene');
    }

    if (!labelSelected) {
      return this.locale.t('templatesRuleSelectLabel');
    }

    if (codes.length === 0) {
      return this.locale.t('templatesRuleNoCodes');
    }

    if (template.sceneNumber === 4 && codes.length > 10) {
      return this.locale.t('templatesRuleMaxCodes');
    }

    if (template.sceneNumber === 1 && codes.length !== 1) {
      return this.locale.t('templatesRuleSingleCode');
    }

    return this.locale.t('templatesRuleReady', {
      templateId: template.templateId,
      sceneNumber: template.sceneNumber ?? '',
      count: codes.length
    });
  });

  protected readonly productCodesRaw = signal('');
  protected readonly priceTagCode = signal('');

  protected readonly companyStores = computed(() => {
    const companyId = this.selectedCompanyId();
    if (!companyId) {
      return [];
    }

    return this.stores().filter((store) => store.empresaId === companyId && store.activo);
  });

  protected readonly scopedLabels = computed(() => {
    const storeId = this.selectedStoreId();
    if (!storeId) {
      return this.labels();
    }

    return this.labels().filter((label) => label.tiendaId === storeId);
  });

  async ngOnInit(): Promise<void> {
    const [companies, stores] = await Promise.all([this.empresaService.list(), this.storeService.list()]);
    this.companies.set(companies);
    this.stores.set(stores);
  }

  protected async onCompanyChange(companyId: string | null): Promise<void> {
    this.selectedCompanyId.set(companyId);
    this.selectedStoreId.set(null);
    this.selectedLabelId.set(null);
    this.selectedTemplateId.set(null);
    this.statusMessage.set('');
    this.templates.set([]);
    this.labels.set([]);

    if (!companyId) {
      return;
    }

    await Promise.all([this.loadLocalTemplates(), this.loadLabels()]);
  }

  protected async onStoreChange(storeId: string | null): Promise<void> {
    this.selectedStoreId.set(storeId);
    this.selectedLabelId.set(null);
    this.selectedTemplateId.set(null);
    this.productCodesRaw.set('');
    this.priceTagCode.set('');

    if (this.selectedCompanyId()) {
      await Promise.all([this.loadLocalTemplates(), this.loadLabels()]);
    }
  }

  private async loadLocalTemplates(): Promise<void> {
    const empresaId = this.selectedCompanyId();
    if (!empresaId) {
      return;
    }

    this.loading.set(true);
    try {
      const data = await this.templateService.list(empresaId, this.selectedStoreId());
      this.templates.set(data);
    } finally {
      this.loading.set(false);
    }
  }

  private async loadLabels(): Promise<void> {
    const empresaId = this.selectedCompanyId();
    if (!empresaId) {
      return;
    }

    const all = await this.labelsService.list(empresaId);
    const storeId = this.selectedStoreId();
    const scoped = storeId ? all.filter((label) => label.tiendaId === storeId) : all;
    this.labels.set(scoped.filter((label) => label.syncStatus !== 'desvinculada'));
  }

  protected async syncFromZkong(): Promise<void> {
    const empresaId = this.selectedCompanyId();
    const tiendaId = this.selectedStoreId();
    if (!empresaId || !tiendaId) {
      this.statusMessage.set(this.locale.t('templatesFillCompanyStoreSync'));
      return;
    }

    this.syncing.set(true);
    this.statusMessage.set('');

    try {
      const result = await this.templateService.syncLocalFromZkong(empresaId, tiendaId, {
        sceneNumber: this.sceneNumber()
      });

      await this.loadLocalTemplates();
      this.statusMessage.set(this.locale.t('templatesSyncSummary', { created: result.created, updated: result.updated, skipped: result.skipped }));
    } catch (error) {
      this.statusMessage.set(this.locale.t('templatesSyncError', { error: this.resolveError(error) }));
    } finally {
      this.syncing.set(false);
    }
  }

  protected async loadLiveFromZkong(): Promise<void> {
    const empresaId = this.selectedCompanyId();
    const tiendaId = this.selectedStoreId();
    if (!empresaId || !tiendaId) {
      this.statusMessage.set(this.locale.t('templatesFillCompanyStoreLive'));
      return;
    }

    this.loadingRemote.set(true);
    this.statusMessage.set('');

    try {
      const live = await this.templateService.listLiveFromZkong(empresaId, tiendaId, {
        sceneNumber: this.sceneNumber()
      });

      this.statusMessage.set(this.locale.t('templatesLiveResultCount', { count: live.length }));
    } catch (error) {
      this.statusMessage.set(this.locale.t('templatesLiveError', { error: this.resolveError(error) }));
    } finally {
      this.loadingRemote.set(false);
    }
  }

  protected selectTemplate(template: TemplateRecord): void {
    this.selectedTemplateId.set(template.templateId);

    if (template.sceneNumber !== null && template.sceneNumber !== undefined) {
      this.sceneNumber.set(template.sceneNumber);
    }
  }

  protected normalizeTemplateId(value: unknown): number | null {
    const numeric = Number(value);
    return Number.isFinite(numeric) && numeric > 0 ? Math.trunc(numeric) : null;
  }

  protected onLabelChange(labelId: string | null): void {
    this.selectedLabelId.set(labelId);
    if (!labelId) {
      return;
    }

    const label = this.labels().find((item) => item.id === labelId);
    if (!label) {
      return;
    }

    this.productCodesRaw.set(label.productCode || '');
    this.priceTagCode.set(label.priceTagBarCode || '');
  }

  protected useLabelProductCode(): void {
    const labelId = this.selectedLabelId();
    if (!labelId) {
      return;
    }

    const label = this.labels().find((item) => item.id === labelId);
    if (!label?.productCode) {
      return;
    }

    this.productCodesRaw.set(label.productCode);
  }

  protected canRunSync(): boolean {
    return Boolean(this.selectedCompanyId() && this.selectedStoreId());
  }

  protected canSubmitBind(): boolean {
    const template = this.selectedTemplate();
    if (!template || (template.sceneNumber !== 4 && template.sceneNumber !== 1)) {
      return false;
    }

    if (!this.selectedStoreId() || !this.selectedLabelId()) {
      return false;
    }

    const codes = this.normalizedProductCodes();
    if (template.sceneNumber === 4) {
      return codes.length > 0 && codes.length <= 10;
    }

    return codes.length === 1;
  }

  protected async bindTemplate(): Promise<void> {
    const labelId = this.selectedLabelId();
    const templateId = this.selectedTemplateId();
    const selectedTemplate = this.selectedTemplate();

    if (!labelId || !templateId || !selectedTemplate) {
      this.statusMessage.set(this.locale.t('templatesSelectLabelAndTemplate'));
      return;
    }

    if (!this.selectedStoreId()) {
      this.statusMessage.set(this.locale.t('templatesSelectStoreBeforeBind'));
      return;
    }

    if (selectedTemplate.sceneNumber !== 4 && selectedTemplate.sceneNumber !== 1) {
      this.statusMessage.set(this.locale.t('templatesUnsupportedSceneBind'));
      return;
    }

    const productCodes = this.normalizedProductCodes();

    if (productCodes.length === 0) {
      this.statusMessage.set(this.locale.t('templatesNeedOneCode'));
      return;
    }

    if (selectedTemplate.sceneNumber === 4 && productCodes.length > 10) {
      this.statusMessage.set(this.locale.t('templatesMaxCodesBindMulti'));
      return;
    }

    if (selectedTemplate.sceneNumber === 1 && productCodes.length !== 1) {
      this.statusMessage.set(this.locale.t('templatesSceneOneNeedsOneCode'));
      return;
    }

    this.binding.set(true);
    this.statusMessage.set('');

    try {
      await this.templateService.bindMultiTemplate({
        labelId,
        templateId,
        productCodes,
        priceTagCode: this.priceTagCode().trim() || null,
        storeId: null,
        shelfNum: null,
        templateName: selectedTemplate.templateName || null
      });

      this.statusMessage.set(this.locale.t('templatesBindSuccess'));
      await this.loadLabels();
    } catch (error) {
      this.statusMessage.set(this.locale.t('templatesBindError', { error: this.resolveError(error) }));
    } finally {
      this.binding.set(false);
    }
  }

  private resolveError(error: unknown): string {
    if (!error) {
      return this.locale.t('unknownError');
    }

    if (typeof error === 'string') {
      return error;
    }

    if (typeof error === 'object') {
      const candidate = error as {
        message?: string;
        error?: { message?: string };
      };

      if (candidate.error?.message) {
        return candidate.error.message;
      }

      if (candidate.message) {
        return candidate.message;
      }
    }

    return this.locale.t('unknownError');
  }
}
