import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';

import { LocalizationService } from '../core/services/localization.service';
import { LabelsService, type BulkSyncStatusResult, type ImportJob, type ImportPreviewRow, type LabelRecord, type ZkongStoreRecord } from '../core/services/labels.service';
import { EmpresaService, type Empresa } from '../core/services/empresa.service';
import { StoreService, type StoreRecord } from '../core/services/store.service';
import { AccessPointService, type AccessPointRecord } from '../core/services/access-point.service';
import { ArticleService, type ArticleRecord } from '../core/services/article.service';
import { TemplateService, type TemplateBindingRecord } from '../core/services/template.service';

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
            [disabled]="!selectedCompanyId() || filteredLabels().length === 0"
            (click)="exportLabelsToExcel()"
          >
            {{ locale.t('labelsDownloadExcel') }}
          </button>
          <button
            type="button"
            class="secondary"
            [disabled]="!selectedCompanyId() || syncingLocalFromZkong()"
            (click)="syncLocalLabelsFromZkong()"
          >
            {{ syncingLocalFromZkong() ? locale.t('labelsSyncingLocal') : locale.t('labelsSyncLocalButton') }}
          </button>
          <button
            type="button"
            class="secondary"
            [disabled]="!selectedCompanyId() || bulkSyncRunning() || filteredLabels().length === 0"
            (click)="syncAllVisibleLabels()"
          >
            {{ bulkSyncRunning() ? locale.t('labelsBulkSyncing') : locale.t('labelsBulkSyncButton') }}
          </button>
          <button type="button" class="primary" [disabled]="!selectedCompanyId()" (click)="startCreateLabel()">{{ locale.t('labelsNewButton') }}</button>
        </div>
      </div>

      <div class="context-card">
        <label>
          {{ locale.t('labelsCompanyRequiredLabel') }}
          <select [ngModel]="selectedCompanyId()" (ngModelChange)="onCompanyContextChange($event)" [disabled]="loading()">
            <option [ngValue]="null">{{ locale.t('selectCompanyPlaceholder') }}</option>
            @for (company of companies(); track company.id) {
              <option [ngValue]="company.id">{{ company.nombre }}</option>
            }
          </select>
        </label>
        <p class="helper">{{ loading() ? locale.t('loading') : locale.t('labelsContextHelper') }}</p>
      </div>

      @if (!selectedCompanyId()) {
        <div class="empty-state locked">
          <strong>{{ locale.t('labelsSelectCompanyTitle') }}</strong>
          <p>{{ locale.t('labelsSelectCompanyMessage') }}</p>
        </div>
      } @else {
        <div class="form-card">
          <div class="section-header">
            <div class="section-title">{{ editingLabelId() ? locale.t('labelsEditTitle') : locale.t('labelsCreateTitle') }}</div>
            <button type="button" class="secondary small" (click)="toggleEditorCollapsed()">
              {{ editorCollapsed() ? locale.t('labelsExpandAll') : locale.t('labelsCollapseAll') }}
            </button>
          </div>

          @if (!editorCollapsed()) {
          <form (ngSubmit)="submitLabel()">
            <div class="form-row">
              <label>
                Product Code
                <input [(ngModel)]="form.productCode" name="productCode" placeholder="816753723" required />
              </label>
              <label>
                Product SKU
                <input [(ngModel)]="form.productSku" name="productSku" placeholder="816753723" />
              </label>
              <label>
                BarCode
                <input [(ngModel)]="form.barCode" name="barCode" placeholder="816753723" />
              </label>
            </div>

            <div class="form-row">
              <label>
                Item Title
                <input [(ngModel)]="form.itemTitle" name="itemTitle" placeholder="ESL 2.9 BWRY" />
              </label>
              <label>
                Promotion Text
                <input [(ngModel)]="form.promotionText" name="promotionText" placeholder="Texto promocional" />
              </label>
            </div>

            <div class="form-row">
              <label>
                Original Price
                <input [(ngModel)]="form.originalPrice" name="originalPrice" placeholder="157.90" />
              </label>
              <label>
                Price
                <input [(ngModel)]="form.price" name="price" placeholder="157.90" />
              </label>
              <label>
                Sync Status
                <select [(ngModel)]="form.syncStatus" name="syncStatus">
                  <option value="pendiente">Pendiente</option>
                  <option value="sincronizado">Sincronizado</option>
                  <option value="error">Error</option>
                  <option value="desvinculada">Desvinculada</option>
                </select>
              </label>
            </div>

            <div class="form-row">
              <label>
                {{ locale.t('labelsDestinationStoreLabel') }}
                <select
                  [ngModel]="form.tiendaId"
                  (ngModelChange)="onDestinationStoreChange($event)"
                  name="tiendaId"
                  required
                >
                  <option [ngValue]="null">{{ locale.t('selectStorePlaceholder') }}</option>
                  @for (store of destinationStores(); track store.id) {
                    <option [ngValue]="store.id">{{ store.nombre }} ({{ store.codigo || locale.t('fieldNo') }})</option>
                  }
                </select>
                @if (destinationStores().length === 0) {
                  <small class="helper">{{ locale.t('labelsNoActiveStoresHelper') }}</small>
                }
              </label>
              <label>
                {{ locale.t('labelsZkongStoreIdLabel') }}
                <select [(ngModel)]="form.zkongStoreId" name="zkongStoreId">
                  <option value="">{{ locale.t('labelsAutoFromLocalStore') }}</option>
                  @for (store of zkongStores(); track store.storeId) {
                    <option [value]="'' + store.storeId">{{ store.storeName }} ({{ store.storeId }})</option>
                  }
                </select>
                <small class="helper">{{ locale.t('labelsZkongStoreIdHint') }}</small>
              </label>
              <label>
                {{ locale.t('labelsAccessPointDestinationLabel') }}
                <select [(ngModel)]="form.accessPointId" name="accessPointId">
                  <option [ngValue]="null">{{ locale.t('accessPointsNoAp') }}</option>
                  @for (ap of accessPoints(); track ap.id) {
                    <option [ngValue]="ap.id">{{ ap.apName || ap.apMac }} ({{ ap.apMac }})</option>
                  }
                </select>
                @if (form.tiendaId && accessPoints().length === 0) {
                  <small class="helper">{{ locale.t('labelsNoAccessPointsHelper') }}</small>
                }
              </label>
              <label>
                {{ locale.t('labelsPriceTagBarCodeLabel') }}
                <input [(ngModel)]="form.priceTagBarCode" name="priceTagBarCode" placeholder="816753723" />
              </label>
            </div>

            <div class="actions">
              <button type="button" class="secondary" [disabled]="!form.tiendaId || syncingAccessPoints()" (click)="syncAccessPointsFromZkong()">
                {{ syncingAccessPoints() ? locale.t('labelsSyncingAps') : locale.t('labelsSyncApsButton') }}
              </button>
            </div>

            <details class="advanced">
              <summary>{{ locale.t('labelsOptionalAttrsSummary') }}</summary>
              <div class="form-row">
                <label>
                  Unit Name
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
                  <input [(ngModel)]="form.custFeature1" name="custFeature1" placeholder="Fast-Price.com" />
                </label>
                <label>
                  Cust Feature 2
                  <input [(ngModel)]="form.custFeature2" name="custFeature2" placeholder="Aldana" />
                </label>
              </div>
            </details>

            <div class="actions">
              <button type="submit" class="primary" [disabled]="saving()">{{ saving() ? locale.t('saving') : (editingLabelId() ? locale.t('labelsSaveChangesButton') : locale.t('labelsCreateButton')) }}</button>
              <button type="button" class="secondary" [disabled]="saving()" (click)="resetForm()">{{ locale.t('formClear') }}</button>
            </div>
          </form>

          <div class="divider"></div>

          <div class="import-block">
            <div>
              <strong>{{ locale.t('labelsImportTitle') }}</strong>
              <p>{{ locale.t('labelsRecommendedHeaders') }}</p>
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
          }
          }
        </div>

        <div class="table-card">
          <div class="binding-card">
            <div class="section-header compact">
              <div>
                <strong>{{ locale.t('labelsBindingSectionTitle') }}</strong>
                <p class="helper">{{ locale.t('labelsBindingHelperPre') }} <code>/zk/bind/bindItemPriceTag/1</code> {{ locale.t('labelsBindingHelperMid') }} <code>/zk/bind/batchUnbind</code>.</p>
              </div>
              <button type="button" class="secondary small" [disabled]="!bindingLabelId()" (click)="prefillBindingDraft()">{{ locale.t('labelsAutofillFromLabel') }}</button>
            </div>

            <div class="form-row">
              <label>
                {{ locale.t('labelsFieldLocalLabel') }}
                <select [ngModel]="bindingLabelId()" (ngModelChange)="onBindingLabelChange($event)">
                  <option [ngValue]="null">{{ locale.t('labelsSelectLabelPlaceholder') }}</option>
                  @for (label of localLabels(); track label.id) {
                    <option [ngValue]="label.id">{{ label.productCode }} | {{ label.itemTitle || '-' }} | {{ label.priceTagBarCode || locale.t('labelsNoPriceTag') }}</option>
                  }
                </select>
              </label>
              <label>
                {{ locale.t('labelsFieldStoreId') }}
                <select [ngModel]="bindingDraft.storeId" (ngModelChange)="bindingDraft.storeId = $event || ''">
                  <option value="">{{ locale.t('labelsSelectStoreGeneric') }}</option>
                  @for (store of bindingStoreOptions(); track store.storeId) {
                    <option [value]="store.storeId">{{ store.label }}</option>
                  }
                </select>
              </label>
              <label>
                {{ locale.t('labelsFieldProductId') }}
                <input [ngModel]="bindingDraft.itemBarCode" (ngModelChange)="bindingDraft.itemBarCode = $event || ''" placeholder="10001013" list="binding-product-id-options" />
              </label>
              <label>
                {{ locale.t('labelsFieldEslBarcode') }}
                <input [ngModel]="bindingDraft.priceTagCode" (ngModelChange)="onBindingPriceTagCodeChange($event)" placeholder="837407A05" list="binding-price-tag-options" />
              </label>
            </div>

            <datalist id="binding-product-id-options">
              @for (productId of bindingProductOptions(); track productId) {
                <option [value]="productId"></option>
              }
            </datalist>

            <datalist id="binding-price-tag-options">
              @for (priceTag of bindingPriceTagOptions(); track priceTag) {
                <option [value]="priceTag"></option>
              }
            </datalist>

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

            <div class="binding-history">
              <div class="section-header compact">
                <strong>{{ locale.t('labelsBindingHistoryTitle') }}</strong>
                @if (loadingBindingHistory()) {
                  <span class="helper">{{ locale.t('loading') }}</span>
                }
              </div>

              @if (bindingHistory().length === 0) {
                <p class="helper">{{ locale.t('labelsNoBindingEvents') }}</p>
              } @else {
                <table class="binding-history-table">
                  <thead>
                    <tr>
                      <th>{{ locale.t('labelsHistoryColDate') }}</th>
                      <th>{{ locale.t('labelsHistoryColOperation') }}</th>
                      <th>Template</th>
                      <th>PriceTag</th>
                      <th>{{ locale.t('fieldStatus') }}</th>
                      <th>{{ locale.t('labelsHistoryColMessage') }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (evt of bindingHistory(); track evt.id) {
                      <tr>
                        <td>{{ evt.createdAt }}</td>
                        <td>{{ evt.operation }}</td>
                        <td>{{ evt.templateId || '-' }} {{ evt.templateName ? ('- ' + evt.templateName) : '' }}</td>
                        <td>{{ evt.priceTagCode || '-' }}</td>
                        <td>{{ evt.status }}</td>
                        <td>{{ evt.providerMessage || evt.errorMessage || '-' }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              }
            </div>
          </div>

          <div class="divider"></div>

          <div class="batch-binding-card">
            <div class="section-header">
              <div class="section-title">{{ locale.t('labelsBatchBindingTitle') }}</div>
              <button type="button" class="secondary small" (click)="toggleBatchBindingPanel()">
                {{ batchBindingActive() ? locale.t('labelsCollapseButton') : locale.t('labelsExpandButton') }}
              </button>
            </div>

            @if (batchBindingActive()) {
              <p class="helper">{{ locale.t('labelsBatchBindingHelper') }}</p>

              <div class="form-row">
                <label>
                  {{ locale.t('labelsDefaultStoreIdField') }}
                  <input [ngModel]="batchBindingDefaultStoreId()" (ngModelChange)="batchBindingDefaultStoreId.set($event || '')" placeholder="1588041156676" />
                </label>
                <small class="helper">{{ locale.t('labelsDefaultStoreIdHelper') }}</small>
              </div>

              <div class="form-row">
                <label class="file-picker" [class.dragging]="draggingFile()" (dragover)="onBatchBindingDropFile($event)" (drop)="onBatchBindingDropFile($event)">
                  <span>{{ batchBindingFileName() || locale.t('labelsDragBatchFile') }}</span>
                  <input type="file" accept=".xlsx,.xls,.csv" (change)="onBatchBindingFileSelected($event)" />
                </label>
              </div>

              @if (batchBindingErrors().length > 0) {
                <div class="import-errors">
                  @for (err of batchBindingErrors(); track err) {
                    <p>{{ err }}</p>
                  }
                </div>
              }

              @if (batchBindingPreview().length > 0) {
                <div class="preview-card">
                  <div class="preview-header">
                    <div>
                      <strong>{{ locale.t('labelsPreviewTitle') }}</strong>
                      <span>{{ locale.t('labelsRowsToBind', { count: batchBindingPreview().length }) }}</span>
                    </div>
                    <div class="actions">
                      <button type="button" class="secondary" [disabled]="batchBindingRunning()" (click)="clearBatchBindingDraft()">{{ locale.t('labelsDiscard') }}</button>
                      <button type="button" class="primary" [disabled]="batchBindingRunning() || batchBindingErrors().length > 0" (click)="confirmBatchBinding()">
                        {{ batchBindingRunning() ? locale.t('labelsProcessingButton') : locale.t('labelsConfirmBatchBinding') }}
                      </button>
                    </div>
                  </div>

                  <table class="preview-table">
                    <thead>
                      <tr>
                        <th>Product Code</th>
                        <th>Price Tag Code</th>
                        <th>Store ID</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (row of batchBindingPreview(); track row.productCode + row.priceTagCode) {
                        <tr>
                          <td>{{ row.productCode }}</td>
                          <td>{{ row.priceTagCode }}</td>
                          <td>{{ row.storeId }}</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }

              @if (batchBindingResults().length > 0) {
                <div class="preview-card">
                  <div class="preview-header">
                    <strong>{{ locale.t('labelsBatchResultsTitle') }}</strong>
                    <span>{{ batchBindingSummary() }}</span>
                  </div>

                  <table class="preview-table">
                    <thead>
                      <tr>
                        <th>Product Code</th>
                        <th>Price Tag Code</th>
                        <th>{{ locale.t('fieldStatus') }}</th>
                        <th>{{ locale.t('labelsHistoryColMessage') }}</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (result of batchBindingResults(); track result.productCode + result.priceTagCode) {
                        <tr [class.success]="result.status === 'success'" [class.error]="result.status === 'error'">
                          <td>{{ result.productCode }}</td>
                          <td>{{ result.priceTagCode }}</td>
                          <td><strong>{{ result.status === 'success' ? ('✓ ' + locale.t('labelsResultSuccess')) : ('✗ ' + locale.t('labelsResultError')) }}</strong></td>
                          <td>{{ result.message }}</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            }
          </div>

          <div class="divider"></div>

          <div class="import-block">
            <div>
              <strong>{{ locale.t('labelsImportTitle') }}</strong>
              <p>{{ locale.t('labelsRecommendedHeaders') }}</p>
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

          @if (loading()) {
            <p class="helper">{{ locale.t('labelsLoadingLabels') }}</p>
          } @else if (labels().length === 0) {
            <div class="empty-state">
              <strong>{{ locale.t('labelsNoLabelsInCompany') }}</strong>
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
              <label>
                {{ locale.t('fieldStore') }}
                <select [ngModel]="filterStoreId()" (ngModelChange)="onFilterStoreChange($event)">
                  <option [ngValue]="null">{{ locale.t('filterAll') }}</option>
                  @for (store of destinationStores(); track store.id) {
                    <option [ngValue]="store.id">{{ store.nombre }} ({{ store.codigo || locale.t('fieldNo') }})</option>
                  }
                </select>
              </label>
              <label class="checkbox-inline">
                <input type="checkbox" [ngModel]="includeUnlinked()" (ngModelChange)="includeUnlinked.set($event ? true : false)" />
                {{ locale.t('labelsIncludeUnlinked') }}
              </label>
              <button type="button" class="secondary small" (click)="clearFilters()">{{ locale.t('labelsClearFiltersButton') }}</button>
            </div>

            @if (filteredLabels().length === 0) {
              <div class="empty-state">
                <strong>{{ locale.t('labelsNoResultsTitle') }}</strong>
                <p>{{ locale.t('labelsAdjustFilters') }}</p>
              </div>
            } @else {
              <table>
                <thead>
                  <tr>
                    <th>Product Code</th>
                    <th>Item Title</th>
                    <th>Price</th>
                    <th>Sync Status</th>
                    <th>{{ locale.t('fieldStore') }}</th>
                    <th>Access Point</th>
                    <th>{{ locale.t('labelsHistoryColMessage') }}</th>
                    <th>{{ locale.t('fieldActions') }}</th>
                  </tr>
                </thead>
                <tbody>
                  @for (label of filteredLabels(); track label.id) {
                    <tr>
                      <td>{{ label.productCode }}</td>
                      <td>{{ label.itemTitle || '-' }}</td>
                      <td>{{ label.price || '-' }}</td>
                      <td>{{ resolveStatus(label) }}</td>
                      <td>{{ label.tiendaNombre ?? locale.t('labelsNoStoreAssigned') }}</td>
                      <td>{{ label.accessPointName || label.accessPointMac || locale.t('accessPointsNoAp') }}</td>
                      <td>
                        <span class="sync-state" [class.success]="resolveActionMessage(label) === 'sincronizado'" [class.error]="resolveActionMessage(label) === 'error'" [class.unlinked]="resolveActionMessage(label) === 'desvinculada'">
                          {{ actionMessageLabel(resolveActionMessage(label)) }}
                        </span>
                      </td>
                      <td>
                        <div class="row-actions">
                          <button type="button" class="secondary small" [disabled]="!isLocalLabel(label)" (click)="editLabel(label)">{{ locale.t('formEdit') }}</button>
                          <button type="button" class="secondary small" [disabled]="!isLocalLabel(label)" (click)="prepareBindingFromRow(label)">{{ locale.t('labelsPrepareBind') }}</button>
                          <button type="button" class="secondary small" [disabled]="syncStatuses()[label.id] === locale.t('labelsSyncingRow')" (click)="syncLabel(label)">{{ syncStatuses()[label.id] === locale.t('labelsSyncingRow') ? locale.t('labelsSyncingRow') : locale.t('labelsSyncRowButton') }}</button>
                          <button type="button" class="secondary small" (click)="diagnoseLabel(label)">{{ locale.t('labelsDiagnoseButton') }}</button>
                          <button type="button" class="danger small" [disabled]="!isLocalLabel(label) || deletingId() === label.id" (click)="deleteLabel(label)">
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
            }
          }
        </div>
      }
    </section>
  `,
  styles: `.page { display: grid; gap: 1rem; }
.hero { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; }
.context-card, .form-card, .table-card { padding: 1rem; border: 1px solid #cad8e1; border-radius: 12px; background: #ffffff; box-shadow: 0 1px 2px rgba(0,0,0,0.04); }
.table-card { overflow-x: auto; }
h1 { margin: 0 0 0.25rem; }
p { margin: 0; color: #536273; }
.section-header { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; margin-bottom: 0.75rem; flex-wrap: wrap; }
.section-title { font-weight: 700; margin-bottom: 0.75rem; color: #23313f; }
.form-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: 0.75rem; margin-bottom: 0.75rem; }
.form-row > *, .filter-row > *, label { min-width: 0; }
label { display: grid; gap: 0.35rem; font-weight: 600; color: #23313f; min-width: 0; }
input, select, button { font: inherit; }
input, select { width: 100%; max-width: 100%; min-width: 0; padding: 0.7rem 0.75rem; border: 1px solid #cad8e1; border-radius: 8px; }
.actions { display: flex; gap: 0.75rem; align-items: center; flex-wrap: wrap; }
button { border: 0; border-radius: 999px; padding: 0.7rem 1rem; cursor: pointer; }
button:disabled { opacity: 0.7; cursor: not-allowed; }
button {
  transition: transform 120ms ease, box-shadow 160ms ease, filter 160ms ease, background-color 160ms ease;
}
button:not(:disabled):hover {
  transform: translateY(-1px);
  filter: brightness(1.02);
  box-shadow: 0 6px 14px rgba(15, 34, 56, 0.14);
}
button:not(:disabled):active {
  transform: translateY(1px) scale(0.985);
  filter: brightness(0.98);
  box-shadow: 0 2px 6px rgba(15, 34, 56, 0.16);
}
button:focus-visible {
  outline: 3px solid rgba(15, 111, 255, 0.35);
  outline-offset: 2px;
}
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
.preview-table, table { width: 100%; min-width: 620px; border-collapse: collapse; }
.preview-table th, .preview-table td, th, td { padding: 0.65rem 0.45rem; border-bottom: 1px solid #e8edf2; text-align: left; }
.filter-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr)); gap: 0.65rem; align-items: end; margin-bottom: 0.85rem; }
.binding-card { margin-bottom: 1rem; padding: 0.85rem; border: 1px solid #dce7f1; border-radius: 10px; background: linear-gradient(180deg, #f8fbff, #ffffff); }
.batch-binding-card { margin-bottom: 1rem; padding: 0.85rem; border: 2px solid #7aa7ff; border-radius: 10px; background: linear-gradient(180deg, #f2f7ff, #ffffff); }
.batch-binding-card .section-header { margin-bottom: 0.65rem; }
.section-header.compact { margin-bottom: 0.4rem; }
.binding-history { margin-top: 0.85rem; border-top: 1px solid #e5edf5; padding-top: 0.75rem; }
.binding-history-table { width: 100%; border-collapse: collapse; }
.binding-history-table th, .binding-history-table td { padding: 0.45rem 0.4rem; border-bottom: 1px solid #edf2f8; text-align: left; font-size: 0.9rem; }
.checkbox-inline { display: flex; gap: 0.45rem; align-items: center; font-weight: 600; }
.checkbox-inline input { width: 16px; height: 16px; }
.empty-state { border: 1px dashed #cad8e1; border-radius: 10px; padding: 1rem; display: grid; gap: 0.25rem; background: #f9fbfd; }
.empty-state.locked { background: #f4f7fa; }
.row-actions { display: flex; gap: 0.45rem; flex-wrap: wrap; }
.row-message { margin-top: 0.35rem; max-width: 44ch; }
.sync-state.success { color: #0f7a38; font-weight: 700; }
.sync-state.error { color: #b52e31; font-weight: 700; }
.sync-state.unlinked { color: #785b00; font-weight: 700; }
.preview-table tr.success { background-color: #f1fdf4; }
.preview-table tr.error { background-color: #fff4f4; }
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
  .binding-history-table { min-width: 0; }
}`
})
export class LabelsPageComponent implements OnInit {
  protected readonly locale = inject(LocalizationService);
  private readonly labelsService = inject(LabelsService);
  private readonly empresaService = inject(EmpresaService);
  private readonly storeService = inject(StoreService);
  private readonly accessPointService = inject(AccessPointService);
  private readonly articleService = inject(ArticleService);
  private readonly templateService = inject(TemplateService);

  protected readonly labels = signal<LabelRecord[]>([]);
  protected readonly articles = signal<ArticleRecord[]>([]);
  protected readonly companies = signal<Empresa[]>([]);
  protected readonly stores = signal<StoreRecord[]>([]);
  protected readonly zkongStores = signal<ZkongStoreRecord[]>([]);
  protected readonly accessPoints = signal<AccessPointRecord[]>([]);
  protected readonly destinationStores = computed(() => {
    const companyId = this.selectedCompanyId();
    if (!companyId) {
      return [];
    }

    return this.stores().filter((store) => store.empresaId === companyId && store.activo);
  });

  protected readonly selectedCompanyId = signal<string | null>(null);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly syncingAccessPoints = signal(false);
  protected readonly deletingId = signal<string | null>(null);
  protected readonly editingLabelId = signal<string | null>(null);
  protected readonly editorCollapsed = signal(true);

  protected readonly bulkSyncRunning = signal(false);
  protected readonly bulkSyncStatus = signal('');
  protected readonly syncingLocalFromZkong = signal(false);
  protected readonly syncStatuses = signal<Record<string, string>>({});
  protected readonly syncDetails = signal<Record<string, string>>({});
  protected readonly bindingLabelId = signal<string | null>(null);
  protected readonly bindingRunning = signal(false);
  protected readonly bindingStatus = signal('');
  protected readonly loadingBindingHistory = signal(false);
  protected readonly bindingHistory = signal<TemplateBindingRecord[]>([]);

  protected readonly filterText = signal('');
  protected readonly filterStatus = signal<'all' | LabelRecord['syncStatus']>('all');
  protected readonly filterStoreId = signal<string | null>(null);
  protected readonly includeUnlinked = signal(false);
  protected readonly filteredLabels = computed(() => {
    const search = this.filterText().trim().toLowerCase();
    const status = this.filterStatus();
    const storeId = this.filterStoreId();

    return this.labels().filter((label) => {
      const syncStatus = this.resolveStatus(label);

      if (!this.includeUnlinked() && syncStatus === 'desvinculada') {
        return false;
      }

      if (status !== 'all' && syncStatus !== status) {
        return false;
      }

      if (storeId && label.tiendaId !== storeId) {
        return false;
      }

      if (!search) {
        return true;
      }

      const searchFields = [
        label.productCode,
        label.productSku,
        label.itemTitle,
        label.barCode,
        label.tiendaNombre
      ];

      return searchFields.some((field) => (field || '').toLowerCase().includes(search));
    });
  });
  protected readonly localLabels = computed(() => this.labels().filter((label) => this.isLocalLabel(label)));
  protected readonly bindingStoreOptions = computed(() => {
    const options = new Map<string, string>();

    for (const store of this.destinationStores()) {
      const zkongStoreId = store.zkongStoreId !== null && store.zkongStoreId !== undefined
        ? String(store.zkongStoreId).trim()
        : '';
      if (!zkongStoreId) {
        continue;
      }

      options.set(zkongStoreId, `${store.nombre} (${zkongStoreId})`);
    }

    for (const store of this.zkongStores()) {
      const storeId = String(store.storeId || '').trim();
      if (!storeId || options.has(storeId)) {
        continue;
      }

      options.set(storeId, `${store.storeName} (${storeId})`);
    }

    return Array.from(options.entries())
      .map(([storeId, label]) => ({ storeId, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  });
  protected readonly bindingProductOptions = computed(() => {
    const values = new Set<string>();

    for (const article of this.articles()) {
      const code = (article.productCode || '').trim();
      if (code) {
        values.add(code);
      }
    }

    for (const label of this.localLabels()) {
      const code = (label.productCode || '').trim();
      if (code) {
        values.add(code);
      }
    }

    return Array.from(values).sort((a, b) => a.localeCompare(b));
  });
  protected readonly bindingPriceTagOptions = computed(() => {
    const values = new Set<string>();

    for (const label of this.localLabels()) {
      const code = (label.priceTagBarCode || '').trim();
      if (code) {
        values.add(code);
      }
    }

    return Array.from(values).sort((a, b) => a.localeCompare(b));
  });

  protected readonly draggingFile = signal(false);
  protected readonly importing = signal(false);
  protected readonly analyzingFile = signal(false);
  protected readonly selectedImportFileName = signal('');
  protected readonly pendingImportFile = signal<File | null>(null);
  protected readonly importValidRows = signal(0);
  protected readonly importPreview = signal<ImportPreviewRow[]>([]);
  protected readonly importErrors = signal<string[]>([]);
  protected readonly importProgress = signal<ImportJob | null>(null);
  protected readonly importSummary = computed(() => {
    const total = this.importValidRows();
    if (total === 0) {
      return '';
    }

    const preview = this.importPreview().length;
    return this.locale.t('labelsImportSummary', { total, preview });
  });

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
    unitName: string;
    attrCategory: string;
    attrName: string;
    custFeature1: string;
    custFeature2: string;
    syncStatus: LabelRecord['syncStatus'];
    tiendaId: string | null;
    accessPointId: string | null;
  } = this.buildEmptyForm();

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

  // Batch Binding signals
  protected readonly batchBindingActive = signal(false);
  protected readonly batchBindingFile = signal<File | null>(null);
  protected readonly batchBindingFileName = signal('');
  protected readonly batchBindingRows = signal<Array<Record<string, unknown>>>([]);
  protected readonly batchBindingPreview = signal<Array<{ productCode: string; priceTagCode: string; storeId: string; status?: string }>>([]);
  protected readonly batchBindingDefaultStoreId = signal('');
  protected readonly batchBindingRunning = signal(false);
  protected readonly batchBindingErrors = signal<string[]>([]);
  protected readonly batchBindingResults = signal<Array<{ productCode: string; priceTagCode: string; status: string; message: string }>>([]);
  protected readonly batchBindingSummary = computed(() => {
    const results = this.batchBindingResults();
    if (results.length === 0) {
      return '';
    }

    const successes = results.filter((r) => r.status === 'success').length;
    const failures = results.filter((r) => r.status === 'error').length;
    return `${successes} exitosos, ${failures} con error`;
  });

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
      this.accessPoints.set([]);
      return;
    }

    this.loading.set(true);
    try {
      await Promise.all([this.loadStores(normalized), this.loadLabels(normalized), this.loadArticles(normalized)]);
    } finally {
      this.loading.set(false);
    }

    if (!this.form.tiendaId && this.destinationStores().length === 1) {
      this.onDestinationStoreChange(this.destinationStores()[0].id);
    }
  }

  protected onDestinationStoreChange(value: string | null): void {
    const tiendaId = this.normalizeNullable(value);
    this.form.tiendaId = tiendaId;
    this.form.accessPointId = null;

    if (!tiendaId) {
      this.form.zkongStoreId = '';
      this.accessPoints.set([]);
      return;
    }

    const selectedStore = this.destinationStores().find((store) => store.id === tiendaId);
    this.form.zkongStoreId = selectedStore?.zkongStoreId ? String(selectedStore.zkongStoreId) : '';

    const companyId = this.selectedCompanyId();
    if (companyId) {
      void this.loadAccessPoints(companyId, tiendaId);
    }
  }

  protected startCreateLabel(): void {
    this.editorCollapsed.set(false);
    this.editingLabelId.set(null);
    this.form = this.buildEmptyForm();
  }

  protected editLabel(label: LabelRecord): void {
    if (!this.isLocalLabel(label)) {
      this.importErrors.set([this.locale.t('labelsErrNotInLocalDb')]);
      return;
    }

    this.editorCollapsed.set(false);
    this.editingLabelId.set(label.id);

    this.form = {
      productCode: label.productCode || '',
      productSku: label.productSku || '',
      itemTitle: label.itemTitle || '',
      promotionText: label.promotionText || '',
      originalPrice: label.originalPrice || label.price || '',
      price: label.price || label.originalPrice || '',
      barCode: label.barCode || '',
      zkongStoreId: label.zkongStoreId || '',
      priceTagBarCode: label.priceTagBarCode || '',
      unitName: label.unitName !== null && label.unitName !== undefined ? String(label.unitName) : '1',
      attrCategory: label.attrCategory || '',
      attrName: label.attrName || '',
      custFeature1: label.custFeature1 || '',
      custFeature2: label.custFeature2 || '',
      syncStatus: this.resolveStatus(label),
      tiendaId: label.tiendaId ?? null,
      accessPointId: label.accessPointId ?? null
    };

    if (label.empresaId && label.tiendaId) {
      void this.loadAccessPoints(label.empresaId, label.tiendaId);
    }
  }

  protected resetForm(): void {
    this.editingLabelId.set(null);
    this.form = this.buildEmptyForm();
  }

  protected toggleEditorCollapsed(): void {
    this.editorCollapsed.update((current) => !current);
  }

  protected onFilterStatusChange(value: 'all' | LabelRecord['syncStatus']): void {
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
      this.importErrors.set([this.locale.t('labelsErrSelectCompanyBeforeSave')]);
      return;
    }

    const payload = this.form;
    const productCode = payload.productCode.trim();
    const productSku = payload.productSku.trim() || payload.barCode.trim() || productCode;
    const barCode = payload.barCode.trim() || productSku;
    const itemTitle = payload.itemTitle.trim() || productCode;
    const promotionText = payload.promotionText.trim() || null;
    const originalPrice = payload.originalPrice.trim() || payload.price.trim() || null;
    const price = payload.price.trim() || payload.originalPrice.trim() || null;
    const unitNameRaw = payload.unitName.trim();
    const unitName = unitNameRaw && /^\d+$/.test(unitNameRaw) ? Number(unitNameRaw) : null;

    const normalized = {
      empresaId: companyId,
      tiendaId: payload.tiendaId ?? null,
      syncStatus: payload.syncStatus,
      productCode,
      productSku: productSku || null,
      itemTitle: itemTitle || null,
      promotionText,
      barCode: barCode || null,
      originalPrice,
      price,
      unitName,
      attrCategory: payload.attrCategory.trim() || null,
      attrName: payload.attrName.trim() || null,
      custFeature1: payload.custFeature1.trim() || null,
      custFeature2: payload.custFeature2.trim() || null,
      zkongStoreId: payload.zkongStoreId.trim() || null,
      priceTagBarCode: payload.priceTagBarCode.trim() || null
    };

    if (!normalized.productCode) {
      this.importErrors.set(['El Product Code es obligatorio.']);
      return;
    }

    if (!normalized.tiendaId) {
      this.importErrors.set([this.locale.t('labelsErrSelectDestinationStore')]);
      return;
    }

    this.saving.set(true);
    this.importErrors.set([]);

    try {
      let savedLabel: LabelRecord;
      if (this.editingLabelId()) {
        savedLabel = await this.labelsService.update(this.editingLabelId() as string, normalized);
      } else {
        savedLabel = await this.labelsService.create(normalized);
      }

      if (savedLabel?.id && this.form.accessPointId) {
        await this.accessPointService.assignLabel(savedLabel.id, this.form.accessPointId, true);
      }

      await this.loadLabels(companyId);
      this.resetForm();
    } catch (error) {
      console.error('Unable to save label', error);
      this.importErrors.set([this.describeImportError(error, 'No se pudo guardar la etiqueta. Revisa datos y vuelve a intentar.')]);
    } finally {
      this.saving.set(false);
    }
  }

  protected async deleteLabel(label: LabelRecord): Promise<void> {
    if (!this.isLocalLabel(label)) {
      this.importErrors.set([this.locale.t('labelsErrOnlySyncedCanDeactivate')]);
      return;
    }

    const accepted = window.confirm(this.locale.t('labelsDeactivateConfirm', { code: label.productCode }));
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
      this.importErrors.set([this.describeImportError(error, this.locale.t('labelsErrDeactivateFailed'))]);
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
    this.pendingImportFile.set(null);
    this.importValidRows.set(0);
    this.importPreview.set([]);
    this.importErrors.set([]);
    this.importProgress.set(null);
  }

  protected async confirmImport(): Promise<void> {
    const companyId = this.selectedCompanyId();

    if (!companyId) {
      this.importErrors.set([this.locale.t('labelsErrSelectCompanyBeforeImport')]);
      return;
    }

    const file = this.pendingImportFile();
    if (!file || this.importValidRows() === 0) {
      this.importErrors.set(['No hay filas validas para importar.']);
      return;
    }

    this.importing.set(true);

    try {
      const job = await this.labelsService.startImportFileJob(file, companyId);
      const finished = await this.pollImportJob(job);

      if (finished.status === 'failed') {
        this.importErrors.set([this.describeImportError(finished.error, 'La importacion fallo.')]);
        return;
      }

      await this.loadLabels(companyId);
      this.clearImportDraft();
    } catch (error) {
      console.error('Unable to import labels', error);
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

  protected async syncLabel(label: LabelRecord): Promise<void> {
    this.syncStatuses.update((current) => ({ ...current, [label.id]: this.locale.t('labelsSyncingRow') }));
    this.syncDetails.update((current) => ({ ...current, [label.id]: '' }));

    const result = await this.labelsService.syncToZkong(label);
    this.syncStatuses.update((current) => ({ ...current, [label.id]: result.success ? 'Sincronizado' : 'Error' }));

    if (result.message) {
      this.syncDetails.update((current) => ({ ...current, [label.id]: result.message || '' }));
      console[result.success ? 'info' : 'error'](result.message);
    }
  }

  protected prepareBindingFromRow(label: LabelRecord): void {
    if (!this.isLocalLabel(label)) {
      this.bindingStatus.set(this.locale.t('labelsSelectLocalLabelHint'));
      return;
    }

    this.bindingLabelId.set(label.id);
    this.prefillBindingDraft();
    void this.loadBindingHistoryForSelectedLabel();
    this.bindingStatus.set(this.locale.t('labelsLabelPreparedForBind', { code: label.productCode }));
  }

  protected onBindingLabelChange(labelId: string | null): void {
    this.bindingLabelId.set(this.normalizeNullable(labelId));
    this.prefillBindingDraft();
    void this.loadBindingHistoryForSelectedLabel();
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

    if (selected) {
      this.syncStatuses.update((current) => ({ ...current, [selected.id]: result.success ? 'Sincronizado' : 'Error' }));
      this.syncDetails.update((current) => ({ ...current, [selected.id]: result.message || '' }));
    }

    const statusTarget = selected?.productCode || resolvedProductId;
    this.bindingStatus.set(result.success
      ? this.locale.t('labelsBindOkFor', { code: statusTarget, message: result.message || '' }).trim()
      : this.locale.t('labelsBindErrorFor', { code: statusTarget, message: result.message || '' }).trim());

    if (result.success && this.selectedCompanyId()) {
      await this.loadLabels(this.selectedCompanyId());
    }

    if (selected) {
      await this.loadBindingHistoryForSelectedLabel();
    }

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

    const confirmTarget = selected?.productCode || resolvedPriceTagCode;
    const accepted = window.confirm(this.locale.t('labelsUnbindConfirm', { code: confirmTarget }));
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

    if (selected) {
      this.syncStatuses.update((current) => ({ ...current, [selected.id]: result.success ? 'Desvinculada' : 'Error' }));
      this.syncDetails.update((current) => ({ ...current, [selected.id]: result.message || '' }));
    }

    const statusTarget = selected?.productCode || resolvedPriceTagCode;
    this.bindingStatus.set(result.success
      ? this.locale.t('labelsUnbindOkFor', { code: statusTarget, message: result.message || '' }).trim()
      : this.locale.t('labelsUnbindErrorFor', { code: statusTarget, message: result.message || '' }).trim());

    if (result.success && this.selectedCompanyId()) {
      await this.loadLabels(this.selectedCompanyId());
    }

    if (selected) {
      await this.loadBindingHistoryForSelectedLabel();
    }

    this.bindingRunning.set(false);
  }

  protected onBindingPriceTagCodeChange(value: string | null): void {
    this.bindingDraft.priceTagCode = value || '';
    const normalized = this.bindingDraft.priceTagCode.trim().toLowerCase();

    if (!normalized) {
      return;
    }

    const matched = this.localLabels().find((label) => (label.priceTagBarCode || '').trim().toLowerCase() === normalized);
    if (!matched || matched.id === this.bindingLabelId()) {
      return;
    }

    this.bindingLabelId.set(matched.id);
    this.prefillBindingDraft();
    void this.loadBindingHistoryForSelectedLabel();
  }

  protected async diagnoseLabel(label: LabelRecord): Promise<void> {
    const diagnostics = await this.labelsService.runZkongDiagnostics(label);
    if (!diagnostics) {
      this.syncDetails.update((current) => ({ ...current, [label.id]: 'No se pudo obtener diagnostico de la plataforma.' }));
      return;
    }

    const effective = diagnostics.effective;
    const store = diagnostics.storeResolution;
    const message = `Tenant: A ${effective?.agencyId ?? '-'} / M ${effective?.merchantId ?? '-'} | Store: ${store?.storeId ?? '-'} (${store?.source ?? 'n/a'})`;
    this.syncDetails.update((current) => ({ ...current, [label.id]: message }));
  }

  protected async syncAllVisibleLabels(): Promise<void> {
    const visibleLabelIds = this.filteredLabels()
      .filter((label) => this.isLocalLabel(label) && this.isUuid(label.id))
      .map((label) => label.id);

    if (visibleLabelIds.length === 0) {
      this.bulkSyncStatus.set(this.locale.t('labelsNoVisibleLabelsForBulkSync'));
      return;
    }

    this.bulkSyncRunning.set(true);
    this.bulkSyncStatus.set(this.locale.t('labelsStartingBulkSync', { count: visibleLabelIds.length }));

    try {
      const start = await this.labelsService.startBulkSync(visibleLabelIds);
      this.bulkSyncStatus.set(this.locale.t('labelsJobQueued', { jobId: start.jobId, total: start.total }));

      await this.pollBulkSyncJob(start.jobId);
      if (this.selectedCompanyId()) {
        await this.loadLabels(this.selectedCompanyId());
      }
    } catch (error) {
      console.error('Unable to start bulk sync', error);
      this.bulkSyncStatus.set(this.locale.t('labelsBulkSyncStartFailed'));
    } finally {
      this.bulkSyncRunning.set(false);
    }
  }

  protected resolveStatus(label: LabelRecord): LabelRecord['syncStatus'] {
    return (label.syncStatus || 'pendiente') as LabelRecord['syncStatus'];
  }

  protected isLocalLabel(label: LabelRecord): boolean {
    if (label.isLocal === false) {
      return false;
    }

    return !String(label.id || '').startsWith('zkong:');
  }

  protected resolveActionMessage(label: LabelRecord): 'pendiente de sincronizar' | 'sincronizado' | 'error' | 'desvinculada' {
    const syncStatus = this.syncStatuses()[label.id];
    const currentStatus = this.resolveStatus(label);

    if (syncStatus === 'Desvinculada' || currentStatus === 'desvinculada') {
      return 'desvinculada';
    }

    if (syncStatus === 'Sincronizado' || currentStatus === 'sincronizado') {
      return 'sincronizado';
    }

    if (syncStatus === 'Error' || currentStatus === 'error') {
      return 'error';
    }

    return 'pendiente de sincronizar';
  }

  protected actionMessageLabel(status: 'pendiente de sincronizar' | 'sincronizado' | 'error' | 'desvinculada'): string {
    switch (status) {
      case 'sincronizado':
        return this.locale.t('labelsStatusSynced');
      case 'error':
        return this.locale.t('labelsStatusError');
      case 'desvinculada':
        return this.locale.t('labelsStatusUnlinked');
      default:
        return this.locale.t('labelsStatusPending');
    }
  }

  private async prepareImportDraft(file: File): Promise<void> {
    this.importErrors.set([]);
    const companyId = this.selectedCompanyId();

    if (!companyId) {
      this.importErrors.set([this.locale.t('labelsErrSelectCompanyBeforeUpload')]);
      return;
    }

    this.selectedImportFileName.set(file.name);
    this.analyzingFile.set(true);

    try {
      const preview = await this.labelsService.previewImportFile(file, companyId);

      this.pendingImportFile.set(file);
      this.importPreview.set(preview.preview);
      this.importValidRows.set(preview.validRows);

      if (preview.invalidRows > 0) {
        this.importErrors.set([`Se omitiran ${preview.invalidRows} filas sin Product Code.`]);
      }
    } catch (error) {
      console.error('Unable to parse import file', error);
      this.importErrors.set([this.describeImportError(error)]);
      this.pendingImportFile.set(null);
      this.importPreview.set([]);
      this.importValidRows.set(0);
    } finally {
      this.analyzingFile.set(false);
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

    this.bulkSyncStatus.set(this.locale.t('labelsBulkSyncStillRunning'));
  }

  private buildBulkSyncMessage(status: BulkSyncStatusResult): string {
    return this.locale.t('labelsBulkSyncSummary', {
      status: status.status,
      processed: status.processed,
      total: status.total,
      success: status.successCount,
      fail: status.failCount
    });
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
          next[result.labelId] = result.message || result.errorCode || this.locale.t('labelsSyncErrorGeneric');
        }
      }

      return next;
    });
  }

  private buildEmptyForm() {
    return {
      productCode: '',
      productSku: '',
      itemTitle: '',
      promotionText: '',
      originalPrice: '',
      price: '',
      barCode: '',
      zkongStoreId: '',
      priceTagBarCode: '',
      unitName: '1',
      attrCategory: '',
      attrName: '',
      custFeature1: '',
      custFeature2: '',
      syncStatus: 'pendiente' as LabelRecord['syncStatus'],
      tiendaId: null as string | null,
      accessPointId: null as string | null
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
      this.importErrors.set([]);
    } catch (error) {
      console.error('Unable to load labels', error);
      this.importErrors.set([this.describeImportError(error, this.locale.t('labelsErrLoadLabelsFailed'))]);
      this.labels.set([]);
    } finally {
      this.loading.set(false);
    }
  }

  private async loadArticles(empresaId: string | null): Promise<void> {
    if (!empresaId) {
      this.articles.set([]);
      return;
    }

    try {
      this.articles.set(await this.articleService.list(empresaId));
    } catch (error) {
      console.error('Unable to load articles', error);
      this.articles.set([]);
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
      const stores = await this.storeService.list(empresaId);
      const destination = stores.filter((store) => store.empresaId === empresaId && store.activo);
      this.stores.set(destination);

      if (!this.form.tiendaId) {
        return;
      }

      const stillAvailable = destination.some((store) => store.id === this.form.tiendaId);
      if (!stillAvailable) {
        this.onDestinationStoreChange(null);
      }

      if (this.form.tiendaId) {
        await this.loadAccessPoints(empresaId, this.form.tiendaId);
      } else {
        this.accessPoints.set([]);
      }
    } catch (error) {
      console.error('Unable to load stores', error);
      this.stores.set([]);
      this.accessPoints.set([]);
    }
  }

  protected async syncAccessPointsFromZkong(): Promise<void> {
    const empresaId = this.selectedCompanyId();
    const tiendaId = this.form.tiendaId;

    if (!empresaId || !tiendaId) {
      this.importErrors.set([this.locale.t('labelsErrSelectCompanyStoreAps')]);
      return;
    }

    this.syncingAccessPoints.set(true);
    try {
      const synced = await this.accessPointService.sync(empresaId, tiendaId);
      this.accessPoints.set(synced);
    } catch (error) {
      console.error('Unable to sync access points', error);
      this.importErrors.set([this.describeImportError(error, this.locale.t('labelsErrSyncApsFailed'))]);
    } finally {
      this.syncingAccessPoints.set(false);
    }
  }

  protected async syncLocalLabelsFromZkong(): Promise<void> {
    const empresaId = this.selectedCompanyId();
    if (!empresaId) {
      this.importErrors.set([this.locale.t('labelsSelectCompanySyncHint')]);
      return;
    }

    this.syncingLocalFromZkong.set(true);
    this.bulkSyncStatus.set(this.locale.t('labelsSyncingFromZkongToLocal'));

    try {
      const tiendaId = this.form.tiendaId || null;
      const result = await this.labelsService.syncLocalFromZkong(empresaId, tiendaId);
      this.bulkSyncStatus.set(
        this.locale.t('labelsLocalSyncSummary', {
          remoteProcessed: result.remoteProcessed ?? (result.created + result.updated + (result.unchanged ?? 0) + result.skipped),
          created: result.created,
          updated: result.updated,
          unchanged: result.unchanged ?? 0,
          deactivated: result.deactivated ?? 0,
          skipped: result.skipped
        })
      );
      await this.loadLabels(empresaId);
    } catch (error) {
      console.error('Unable to sync local labels from ZKONG', error);
      this.bulkSyncStatus.set(this.locale.t('labelsLocalSyncFailed'));
      this.importErrors.set([this.describeImportError(error, this.locale.t('labelsLocalSyncFailedDetail'))]);
    } finally {
      this.syncingLocalFromZkong.set(false);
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
      empresa: label.empresaNombre || this.resolveSelectedCompanyName(),
      tienda: label.tiendaNombre || '',
      zkongStoreId: label.zkongStoreId || '',
      priceTagBarCode: label.priceTagBarCode || '',
      unitName: label.unitName !== null && label.unitName !== undefined ? String(label.unitName) : '',
      attrCategory: label.attrCategory || '',
      attrName: label.attrName || '',
      custFeature1: label.custFeature1 || '',
      custFeature2: label.custFeature2 || ''
    }));

    if (rows.length === 0) {
      this.importErrors.set(['No hay etiquetas para exportar con los filtros actuales.']);
      return;
    }

    const XLSX = await import('xlsx');

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Etiquetas');

    const companyName = (this.resolveSelectedCompanyName() || 'empresa').replace(/[^a-zA-Z0-9_-]+/g, '_');
    const stamp = new Date().toISOString().slice(0, 10);
    const fileName = `etiquetas_${companyName}_${stamp}.xlsx`;

    XLSX.writeFile(workbook, fileName);
  }

  private isUuid(value: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
  }

  private getSelectedBindingLabel(): LabelRecord | null {
    const selectedId = this.bindingLabelId();
    if (!selectedId) {
      return null;
    }

    return this.localLabels().find((label) => label.id === selectedId) || null;
  }

  private async loadBindingHistoryForSelectedLabel(): Promise<void> {
    const selectedId = this.bindingLabelId();
    if (!selectedId) {
      this.bindingHistory.set([]);
      return;
    }

    this.loadingBindingHistory.set(true);
    try {
      this.bindingHistory.set(await this.templateService.listBindingsByLabel(selectedId, 20));
    } catch (error) {
      console.error('Unable to load template binding history', error);
      this.bindingHistory.set([]);
    } finally {
      this.loadingBindingHistory.set(false);
    }
  }

  private async loadAccessPoints(empresaId: string, tiendaId: string): Promise<void> {
    try {
      this.accessPoints.set(await this.accessPointService.list(empresaId, tiendaId));
    } catch (error) {
      console.error('Unable to load access points', error);
      this.accessPoints.set([]);
    }
  }

  private async loadZkongStores(): Promise<void> {
    try {
      this.zkongStores.set(await this.labelsService.listZkongStores());
    } catch (error) {
      console.error('Unable to load ZKONG stores', error);
    }
  }

  // Batch Binding Methods
  protected toggleBatchBindingPanel(): void {
    this.batchBindingActive.update((current) => !current);
    if (!this.batchBindingActive()) {
      this.clearBatchBindingDraft();
    }
  }

  protected async onBatchBindingFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    if (!file) {
      return;
    }

    await this.prepareBatchBindingDraft(file);
    input.value = '';
  }

  protected async onBatchBindingDropFile(event: DragEvent): Promise<void> {
    event.preventDefault();
    const file = event.dataTransfer?.files?.[0] ?? null;
    if (!file) {
      return;
    }

    await this.prepareBatchBindingDraft(file);
  }

  protected clearBatchBindingDraft(): void {
    this.batchBindingFile.set(null);
    this.batchBindingFileName.set('');
    this.batchBindingRows.set([]);
    this.batchBindingPreview.set([]);
    this.batchBindingErrors.set([]);
    this.batchBindingResults.set([]);
    this.batchBindingDefaultStoreId.set('');
  }

  protected async prepareBatchBindingDraft(file: File): Promise<void> {
    this.batchBindingErrors.set([]);

    try {
      const XLSX = await import('xlsx');
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

      if (rows.length === 0) {
        this.batchBindingErrors.set(['El archivo no contiene filas para procesar.']);
        return;
      }

      const headers = Object.keys(rows[0] || {}).map((key) => key.trim().toLowerCase());
      const hasPriceTagCode = headers.some((h) =>
        h === 'pricetagcode' || h === 'eslbarcode' || h === 'pricetagbarcode' || h === 'etiqueta'
      );
      const hasProductCode = headers.some((h) =>
        h === 'productcode' || h === 'code' || h === 'itembarcode' || h === 'barcode'
      );

      if (!hasPriceTagCode || !hasProductCode) {
        this.batchBindingErrors.set([
          'Faltan columnas requeridas. Necesitas: productCode (o code/itemBarcode) y priceTagCode (o eslBarcode).'
        ]);
        return;
      }

      this.batchBindingFile.set(file);
      this.batchBindingFileName.set(file.name);
      this.batchBindingRows.set(rows);

      const preview = rows.slice(0, 10).map((row) => ({
        productCode: this.readExcelValue(row, ['productCode', 'code', 'itemBarcode', 'barcode']) || '?',
        priceTagCode: this.readExcelValue(row, ['priceTagCode', 'eslBarcode', 'priceTagBarCode', 'etiqueta']) || '?',
        storeId: this.readExcelValue(row, ['storeId', 'zkongStoreId', 'store_id']) || this.batchBindingDefaultStoreId() || '?'
      }));

      this.batchBindingPreview.set(preview);
    } catch (error) {
      console.error('Unable to parse batch binding file', error);
      this.batchBindingErrors.set([this.describeImportError(error, 'No se pudo leer el archivo. Usa formato Excel o CSV valido.')]);
      this.batchBindingFile.set(null);
      this.batchBindingFileName.set('');
      this.batchBindingRows.set([]);
      this.batchBindingPreview.set([]);
    }
  }

  protected async confirmBatchBinding(): Promise<void> {
    if (this.batchBindingRows().length === 0) {
      this.batchBindingErrors.set(['No hay filas para procesar.']);
      return;
    }

    const defaultStoreId = this.batchBindingDefaultStoreId().trim() || null;

    this.batchBindingRunning.set(true);
    this.batchBindingErrors.set([]);
    this.batchBindingResults.set([]);

    try {
      const response = await this.labelsService.batchBind(
        this.batchBindingRows() as any[],
        defaultStoreId
      );

      // Extract and display validation errors
      if (response.validations?.errors && response.validations.errors.length > 0) {
        const validationErrors = response.validations.errors.map((err) =>
          `Fila ${err.rowIndex}: ${err.messages.join(', ')}`
        );
        this.batchBindingErrors.set(validationErrors);
      }

      // Display binding results
      if (response.results && response.results.length > 0) {
        this.batchBindingResults.set(
          response.results.map((r) => ({
            productCode: r.productCode,
            priceTagCode: r.priceTagCode,
            status: r.status,
            message: r.message
          }))
        );
      }
    } catch (error) {
      console.error('Unable to process batch binding', error);
      this.batchBindingErrors.set([this.describeImportError(error, 'No se pudo procesar el batch binding. Verifica credenciales ZKONG y datos.')]);
    } finally {
      this.batchBindingRunning.set(false);
    }
  }
}
