import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';

import { LocalizationService } from '../core/services/localization.service';
import { AuthService } from '../core/services/auth.service';
import { ArticleService, type ArticleImportJob, type ArticleImportPreviewRow, type ArticleRecord } from '../core/services/article.service';
import { LabelsService, type LabelRecord } from '../core/services/labels.service';
import { StoreService, type StoreRecord } from '../core/services/store.service';
import { FieldVisibilityService, type FieldVisibilityComponent } from '../core/services/field-visibility.service';
import { TemplateService, type TemplateRecord } from '../core/services/template.service';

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
          @if (currentEmpresaName()) {
            <p class="empresa-badge">Empresa: {{ currentEmpresaName() }}</p>
          }
        </div>
        <div class="actions">
          <button type="button" class="secondary" [disabled]="!empresaId() || filteredArticles().length === 0" (click)="exportItemsToExcel()">
            {{ locale.t('productsDownloadExcel') }}
          </button>
          <button type="button" class="secondary" [disabled]="!empresaId() || syncing()" (click)="syncFromZkong()">
            {{ syncing() ? locale.t('productsSyncingItems') : locale.t('productsSyncButton') }}
          </button>
          <button type="button" class="primary" [disabled]="!empresaId()" (click)="resetForm()">{{ locale.t('productsNewItem') }}</button>
        </div>
      </div>

      @if (!empresaId()) {
        <div class="state">{{ locale.t('productsNoCompanyMessage') }}</div>
      } @else {
        @if (statusMessage()) {
          <p class="status-msg">{{ statusMessage() }}</p>
        }

        @if (isFieldVisible('multiProductCombo')) {
          <section class="combo-panel">
            <div class="combo-heading">
              <div>
                <h2>{{ locale.t('productsComboTitle') }}</h2>
                <p>{{ locale.t('productsComboDescription') }}</p>
              </div>
              <div class="actions">
                <button type="button" class="secondary" [disabled]="comboLoading() || companyStores().length === 0" (click)="prepareComboExample()">
                  {{ locale.t('productsComboUseExample') }}
                </button>
                <button type="button" class="secondary" [disabled]="!selectedStoreId() || syncingComboTemplates()" (click)="syncComboTemplates()">
                  {{ syncingComboTemplates() ? locale.t('productsComboSyncingTemplates') : locale.t('productsComboSyncTemplates') }}
                </button>
              </div>
            </div>

            <div class="combo-fields">
              <label>
                {{ locale.t('productsComboStore') }}
                <select [ngModel]="selectedStoreId()" (ngModelChange)="onComboStoreChange($event)">
                  <option [ngValue]="null">{{ locale.t('selectStorePlaceholder') }}</option>
                  @for (store of companyStores(); track store.id) {
                    <option [ngValue]="store.id">{{ store.nombre }}</option>
                  }
                </select>
              </label>
              <label>
                {{ locale.t('productsComboTemplate') }}
                <select [ngModel]="selectedComboTemplateId()" (ngModelChange)="onComboTemplateChange($event)" [disabled]="!selectedStoreId() || comboLoading()">
                  <option [ngValue]="null">{{ locale.t('productsComboSelectTemplate') }}</option>
                  @for (template of multiProductTemplates(); track template.id) {
                    <option [ngValue]="template.templateId">
                      {{ template.templateName || template.templateId }} ({{ template.templateSize || '-' }}, {{ template.itemNum || 10 }} max)
                    </option>
                  }
                </select>
              </label>
              <label>
                {{ locale.t('productsComboTargetLabel') }}
                <select [ngModel]="selectedComboLabelId()" (ngModelChange)="selectedComboLabelId.set($event)" [disabled]="!selectedStoreId() || comboLoading()">
                  <option [ngValue]="null">{{ locale.t('productsComboSelectLabel') }}</option>
                  @for (label of comboLabels(); track label.id) {
                    <option [ngValue]="label.id">{{ label.priceTagBarCode }} - {{ label.productCode }}</option>
                  }
                </select>
              </label>
              <label>
                {{ locale.t('productsComboShelfNumber') }}
                <input [ngModel]="comboShelfNumber()" (ngModelChange)="comboShelfNumber.set($event || '')" [placeholder]="locale.t('productsComboShelfPlaceholder')" />
              </label>
            </div>

            @if (selectedComboTemplate(); as template) {
              <p class="combo-limit">
                {{ locale.t('productsComboLimit', { count: comboProductLimit(), template: template.templateName || template.templateId }) }}
              </p>
            }

            <div class="combo-workspace">
              <div class="combo-products">
                <h3>{{ locale.t('productsComboAvailableProducts') }}</h3>
                <div class="combo-product-list">
                  @for (article of articles(); track article.id) {
                    <label class="combo-product-option" [class.selected]="isComboProductSelected(article.productCode)">
                      <input
                        type="checkbox"
                        [checked]="isComboProductSelected(article.productCode)"
                        [disabled]="!isComboProductSelected(article.productCode) && comboProductCodes().length >= comboProductLimit()"
                        (change)="onComboProductToggle(article.productCode, $event)"
                      />
                      <span><strong>{{ article.productCode }}</strong>{{ article.itemTitle ? ' - ' + article.itemTitle : '' }}</span>
                    </label>
                  }
                </div>
              </div>

              <div class="combo-order">
                <h3>{{ locale.t('productsComboDisplayOrder') }}</h3>
                @if (comboProductCodes().length === 0) {
                  <p class="state">{{ locale.t('productsComboNoProducts') }}</p>
                } @else {
                  <ol>
                    @for (code of comboProductCodes(); track code; let index = $index) {
                      <li>
                        <span><strong>{{ index + 1 }}.</strong> {{ comboProductName(code) }}</span>
                        <div class="order-actions">
                          <button type="button" class="icon-control" [disabled]="index === 0" (click)="moveComboProduct(index, -1)" [title]="locale.t('productsComboMoveUp')">↑</button>
                          <button type="button" class="icon-control" [disabled]="index === comboProductCodes().length - 1" (click)="moveComboProduct(index, 1)" [title]="locale.t('productsComboMoveDown')">↓</button>
                          <button type="button" class="icon-control danger-text" (click)="removeComboProduct(code)" [title]="locale.t('productsComboRemove')">×</button>
                        </div>
                      </li>
                    }
                  </ol>
                }
              </div>
            </div>

            @if (comboMessage()) {
              <p class="combo-message" [class.error]="comboError()">{{ comboMessage() }}</p>
            }

            <div class="actions combo-submit">
              <button type="button" class="primary" [disabled]="!canBindCombo() || bindingCombo()" (click)="bindCombo()">
                {{ bindingCombo() ? locale.t('productsComboBinding') : locale.t('productsComboBind') }}
              </button>
              <button type="button" class="secondary" [disabled]="bindingCombo()" (click)="resetCombo()">{{ locale.t('productsComboClear') }}</button>
            </div>
          </section>
        }

        <div class="form-card">
          <form (ngSubmit)="save()">
            <div class="form-row">
              @if (isFieldVisible('productCode')) {
                <label>
                  Product Code
                  <input [(ngModel)]="form.productCode" name="productCode" required placeholder="816753723" />
                </label>
              }
              @if (isFieldVisible('productSku')) {
                <label>
                  {{ locale.t('productsSapCode') }}
                  <input [(ngModel)]="form.productSku" name="productSku" placeholder="SAP-816753723" />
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
              @if (isFieldVisible('price')) {
                <label>
                  Price
                  <input [(ngModel)]="form.price" name="price" placeholder="157.90" />
                </label>
              }
              @if (isFieldVisible('originalPrice')) {
                <label>
                  Original Price
                  <input [(ngModel)]="form.originalPrice" name="originalPrice" placeholder="157.90" />
                </label>
              }
            </div>
            <div class="form-row">
              @if (isFieldVisible('promotionText')) {
                <label>
                  Promotion Text
                  <input [(ngModel)]="form.promotionText" name="promotionText" placeholder="Promocion" />
                </label>
              }
              @if (isFieldVisible('attrCategory')) {
                <label>
                  Attr Category
                  <input [(ngModel)]="form.attrCategory" name="attrCategory" placeholder="default" />
                </label>
              }
              @if (isFieldVisible('attrName')) {
                <label>
                  Attr Name
                  <input [(ngModel)]="form.attrName" name="attrName" placeholder="default" />
                </label>
              }
              @if (isFieldVisible('priceTagBarCode')) {
                <label>
                  PriceTag BarCode
                  <input [(ngModel)]="form.priceTagBarCode" name="priceTagBarCode" placeholder="A0A3B807F374" />
                </label>
              }
            </div>
            <div class="extended-fields">
              <p>{{ locale.t('productsExtendedFieldsTitle') }}</p>
              <div class="extended-grid">
                @if (isFieldVisible('custFeature3')) {
                  <label>
                    {{ locale.t('productsExtendedFieldLabel3') }}
                    <input type="text" maxlength="255" [(ngModel)]="form.custFeature3" name="custFeature3" [placeholder]="locale.t('productsExtendedFieldPlaceholder', { number: 3 })" />
                  </label>
                }
                @if (isFieldVisible('custFeature4')) {
                  <label>
                    {{ locale.t('productsExtendedFieldLabel4') }}
                    <input type="text" maxlength="255" [(ngModel)]="form.custFeature4" name="custFeature4" [placeholder]="locale.t('productsExtendedFieldPlaceholder', { number: 4 })" />
                  </label>
                }
                @if (isFieldVisible('custFeature5')) {
                  <label>
                    {{ locale.t('productsExtendedFieldLabel5') }}
                    <input type="text" maxlength="255" [(ngModel)]="form.custFeature5" name="custFeature5" [placeholder]="locale.t('productsExtendedFieldPlaceholder', { number: 5 })" />
                  </label>
                }
                @if (isFieldVisible('custFeature6')) {
                  <label>
                    {{ locale.t('productsExtendedFieldLabel6') }}
                    <input type="text" maxlength="255" [(ngModel)]="form.custFeature6" name="custFeature6" [placeholder]="locale.t('productsExtendedFieldPlaceholder', { number: 6 })" />
                  </label>
                }
                @if (isFieldVisible('custFeature7')) {
                  <label>
                    {{ locale.t('productsExtendedFieldLabel7') }}
                    <input type="text" maxlength="255" [(ngModel)]="form.custFeature7" name="custFeature7" [placeholder]="locale.t('productsExtendedFieldPlaceholder', { number: 7 })" />
                  </label>
                }
                @if (isFieldVisible('custFeature8')) {
                  <label>
                    {{ locale.t('productsExtendedFieldLabel8') }}
                    <input type="text" maxlength="255" [(ngModel)]="form.custFeature8" name="custFeature8" [placeholder]="locale.t('productsExtendedFieldPlaceholder', { number: 8 })" />
                  </label>
                }
                @if (isFieldVisible('custFeature9')) {
                  <label>
                    {{ locale.t('productsExtendedFieldLabel9') }}
                    <input type="text" maxlength="255" [(ngModel)]="form.custFeature9" name="custFeature9" [placeholder]="locale.t('productsExtendedFieldPlaceholder', { number: 9 })" />
                  </label>
                }
                @if (isFieldVisible('custFeature10')) {
                  <label>
                    {{ locale.t('productsExtendedFieldLabel10') }}
                    <input type="text" maxlength="255" [(ngModel)]="form.custFeature10" name="custFeature10" [placeholder]="locale.t('productsExtendedFieldPlaceholder', { number: 10 })" />
                  </label>
                }
                @if (isFieldVisible('custFeature11')) {
                  <label>
                    {{ locale.t('productsExtendedFieldLabel11') }}
                    <input type="text" maxlength="255" [(ngModel)]="form.custFeature11" name="custFeature11" [placeholder]="locale.t('productsExtendedFieldPlaceholder', { number: 11 })" />
                  </label>
                }
                @if (isFieldVisible('custFeature12')) {
                  <label>
                    {{ locale.t('productsExtendedFieldLabel12') }}
                    <input type="text" maxlength="255" [(ngModel)]="form.custFeature12" name="custFeature12" [placeholder]="locale.t('productsExtendedFieldPlaceholder', { number: 12 })" />
                  </label>
                }
              </div>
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
              <span>{{ analyzingFile() ? locale.t('labelsAnalyzingFile') : (selectedImportFileName() || locale.t('labelsDragOrSelectFile')) }}</span>
              <input type="file" accept=".xlsx,.xls,.csv" [disabled]="analyzingFile() || importing()" (change)="onFileSelected($event)" />
            </label>
          </div>

          <div class="actions import-actions">
            <label class="checkbox-inline">
              <input type="checkbox" [ngModel]="syncToZkongOnImport()" (ngModelChange)="syncToZkongOnImport.set($event ? true : false)" name="syncToZkongOnImport" />
              {{ locale.t('productsSyncToZkongOnImport') }}
            </label>
            <button type="button" class="secondary" [disabled]="importing() || importValidRows() === 0" (click)="clearImportDraft()">{{ locale.t('labelsDiscard') }}</button>
            <button type="button" class="primary" [disabled]="importing() || analyzingFile() || importValidRows() === 0" (click)="confirmImport()">
              {{ importing() ? locale.t('labelsImportingButton') : locale.t('productsImportButton') }}
            </button>
          </div>

          @if (importProgress(); as job) {
            <p class="status-msg">{{ locale.t('labelsImportProgress', { processed: job.processed, total: job.totalRows, failed: job.failed }) }}</p>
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
          @if (loading()) {
            <div class="loading-container">
              <div class="table-loading-bar"></div>
              <div class="loading-state">
                <div class="spinner-ring"></div>
                <p class="loading-text">{{ locale.t('productsLoadingItems') }}</p>
              </div>
              <div class="skeleton-table">
                <div class="skeleton-header"></div>
                <div class="skeleton-row shimmer" style="--delay: 0.05s"></div>
                <div class="skeleton-row shimmer" style="--delay: 0.1s"></div>
                <div class="skeleton-row shimmer" style="--delay: 0.15s"></div>
                <div class="skeleton-row shimmer" style="--delay: 0.2s"></div>
                <div class="skeleton-row shimmer" style="--delay: 0.25s"></div>
              </div>
            </div>
          } @else if (filteredArticles().length === 0) {
            <div class="empty-state-card loaded-fade-in">
              <div class="empty-icon">📦</div>
              <p class="state">{{ locale.t('productsNoItemsForCompany') }}</p>
              @if (searchText()) {
                <button type="button" class="secondary small" (click)="searchText.set('')">{{ locale.t('formClear') }}</button>
              }
            </div>
          } @else {
            <div class="loaded-content">
              <div class="toolbar">
                <div class="search-box">
                  <input [ngModel]="searchText()" (ngModelChange)="searchText.set($event || '')" [placeholder]="locale.t('productsSearchPlaceholder')" />
                  @if (searchText()) {
                    <button type="button" class="clear-btn" (click)="searchText.set('')" title="Limpiar">&times;</button>
                  }
                </div>
                <div class="toolbar-stats">
                  <span class="count-badge loaded-pop">
                    <span class="dot"></span>
                    {{ filteredArticles().length }} {{ filteredArticles().length === 1 ? 'item' : 'items' }}
                  </span>
                  <button type="button" class="icon-btn" (click)="refresh()" title="Recargar">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.3"/>
                    </svg>
                  </button>
                </div>
              </div>
              <div class="table-scroll">
                <table class="products-table">
                  <thead>
                    <tr>
                      @if (isFieldVisible('productCode')) { <th>Product Code</th> }
                      @if (isFieldVisible('productSku')) { <th>{{ locale.t('productsSapCode') }}</th> }
                      @if (isFieldVisible('barCode')) { <th>BarCode</th> }
                      @if (isFieldVisible('itemTitle')) { <th>Item Title</th> }
                      @if (isFieldVisible('price')) { <th>Price</th> }
                      @if (isFieldVisible('originalPrice')) { <th>Original Price</th> }
                      @if (isFieldVisible('promotionText')) { <th>Promotion Text</th> }
                      @if (isFieldVisible('attrCategory')) { <th>Category</th> }
                      @if (isFieldVisible('attrName')) { <th>Attribute</th> }
                      @if (isFieldVisible('priceTagBarCode')) { <th>PriceTag BarCode</th> }
                      <th>{{ locale.t('fieldStore') }}</th>
                      @if (isFieldVisible('custFeature3')) { <th>{{ locale.t('productsExtendedFieldLabel3') }}</th> }
                      @if (isFieldVisible('custFeature4')) { <th>{{ locale.t('productsExtendedFieldLabel4') }}</th> }
                      @if (isFieldVisible('custFeature5')) { <th>{{ locale.t('productsExtendedFieldLabel5') }}</th> }
                      @if (isFieldVisible('custFeature6')) { <th>{{ locale.t('productsExtendedFieldLabel6') }}</th> }
                      @if (isFieldVisible('custFeature7')) { <th>{{ locale.t('productsExtendedFieldLabel7') }}</th> }
                      @if (isFieldVisible('custFeature8')) { <th>{{ locale.t('productsExtendedFieldLabel8') }}</th> }
                      @if (isFieldVisible('custFeature9')) { <th>{{ locale.t('productsExtendedFieldLabel9') }}</th> }
                      @if (isFieldVisible('custFeature10')) { <th>{{ locale.t('productsExtendedFieldLabel10') }}</th> }
                      @if (isFieldVisible('custFeature11')) { <th>{{ locale.t('productsExtendedFieldLabel11') }}</th> }
                      @if (isFieldVisible('custFeature12')) { <th>{{ locale.t('productsExtendedFieldLabel12') }}</th> }
                      <th>Sync</th>
                      <th>{{ locale.t('fieldLastSync') }}</th>
                      <th>{{ locale.t('statusActive') }}</th>
                      <th class="actions-header">{{ locale.t('fieldActions') }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (article of filteredArticles(); track article.id) {
                      <tr class="product-row">
                        @if (isFieldVisible('productCode')) {
                          <td class="code-cell font-mono"><strong>{{ article.productCode }}</strong></td>
                        }
                        @if (isFieldVisible('productSku')) {
                          <td class="font-mono">{{ article.productSku || '-' }}</td>
                        }
                        @if (isFieldVisible('barCode')) {
                          <td class="font-mono">{{ article.barCode || '-' }}</td>
                        }
                        @if (isFieldVisible('itemTitle')) {
                          <td class="title-cell" [title]="article.itemTitle || ''">{{ article.itemTitle || '-' }}</td>
                        }
                        @if (isFieldVisible('price')) {
                          <td class="price-cell"><strong>{{ article.price || '-' }}</strong></td>
                        }
                        @if (isFieldVisible('originalPrice')) {
                          <td class="original-price-cell">{{ article.originalPrice || '-' }}</td>
                        }
                        @if (isFieldVisible('promotionText')) {
                          <td>
                            @if (article.promotionText) {
                              <span class="promo-badge">{{ article.promotionText }}</span>
                            } @else {
                              <span class="muted-dash">-</span>
                            }
                          </td>
                        }
                        @if (isFieldVisible('attrCategory')) {
                          <td>{{ article.attrCategory || '-' }}</td>
                        }
                        @if (isFieldVisible('attrName')) {
                          <td>{{ article.attrName || '-' }}</td>
                        }
                        @if (isFieldVisible('priceTagBarCode')) {
                          <td>
                            @if (article.priceTagBarCode) {
                              <span class="tag-badge font-mono">{{ article.priceTagBarCode }}</span>
                            } @else {
                              <span class="muted-dash">-</span>
                            }
                          </td>
                        }
                        <td class="store-cell">{{ getStoreName(article.zkongStoreId) }}</td>
                        @if (isFieldVisible('custFeature3')) { <td>{{ article.custFeature3 || '-' }}</td> }
                        @if (isFieldVisible('custFeature4')) { <td>{{ article.custFeature4 || '-' }}</td> }
                        @if (isFieldVisible('custFeature5')) { <td>{{ article.custFeature5 || '-' }}</td> }
                        @if (isFieldVisible('custFeature6')) { <td>{{ article.custFeature6 || '-' }}</td> }
                        @if (isFieldVisible('custFeature7')) { <td>{{ article.custFeature7 || '-' }}</td> }
                        @if (isFieldVisible('custFeature8')) { <td>{{ article.custFeature8 || '-' }}</td> }
                        @if (isFieldVisible('custFeature9')) { <td>{{ article.custFeature9 || '-' }}</td> }
                        @if (isFieldVisible('custFeature10')) { <td>{{ article.custFeature10 || '-' }}</td> }
                        @if (isFieldVisible('custFeature11')) { <td>{{ article.custFeature11 || '-' }}</td> }
                        @if (isFieldVisible('custFeature12')) { <td>{{ article.custFeature12 || '-' }}</td> }
                        <td>
                          <span class="badge" [class.ok]="article.syncStatus === 'sincronizado'" [class.error]="article.syncStatus === 'error'" [class.pending]="article.syncStatus === 'pendiente' || !article.syncStatus">
                            {{ article.syncStatus || 'pendiente' }}
                          </span>
                        </td>
                        <td class="date-cell">{{ formatDate(article.fechaSincronizacion) }}</td>
                        <td>
                          <span class="status-indicator" [class.active]="article.activo">
                            {{ article.activo ? locale.t('fieldYes') : locale.t('fieldNo') }}
                          </span>
                        </td>
                        <td class="actions-cell">
                          <div class="row-actions">
                            <button type="button" class="secondary small" (click)="edit(article)" [title]="locale.t('formEdit')">{{ locale.t('formEdit') }}</button>
                            <button type="button" class="danger small" (click)="deactivate(article)" [title]="locale.t('actionDelete')">{{ locale.t('actionDelete') }}</button>
                          </div>
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </div>
          }
        </div>
      }
    </section>
  `,
  styles: `.page { display: grid; gap: 1rem; }
.hero { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; }
h1 { margin: 0 0 0.25rem; }
p { margin: 0; color: #536273; }
.empresa-badge { margin-top: 0.45rem; color: #0f6fff; font-weight: 700; }
.context-card, .form-card, .table-card { padding: 1rem; border: 1px solid #cad8e1; border-radius: 12px; background: #fff; }
.table-card { position: relative; overflow: hidden; }
.status-msg { margin-top: 0.5rem; color: #0f6fff; font-weight: 600; }
.form-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: 0.7rem; margin-bottom: 0.75rem; }
.form-row > *, .extended-grid > *, label { min-width: 0; }
.extended-fields { border: 1px solid #e8edf2; border-radius: 10px; padding: 0.75rem; margin-bottom: 0.75rem; background: #f9fbfd; }
.extended-fields p { margin: 0 0 0.6rem; color: #23313f; font-weight: 700; }
.extended-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr)); gap: 0.7rem; }
label { display: grid; gap: 0.35rem; font-weight: 600; color: #23313f; min-width: 0; }
input, select, button { font: inherit; }
input, select { width: 100%; max-width: 100%; min-width: 0; padding: 0.65rem 0.75rem; border: 1px solid #cad8e1; border-radius: 8px; }
.actions { display: flex; gap: 0.6rem; flex-wrap: wrap; }
button { border: 0; border-radius: 999px; padding: 0.7rem 1rem; cursor: pointer; }
.primary { background: #0f6fff; color: #fff; }
.secondary { background: #eef3f8; color: #23313f; }
.danger { background: #fde9e9; color: #9f1d1d; }
.small { padding: 0.45rem 0.7rem; font-size: 0.9rem; }
.state { color: #536273; }
.toolbar { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; margin-bottom: 0.85rem; flex-wrap: wrap; }
.search-box { position: relative; flex: 1; min-width: 220px; }
.search-box input { width: 100%; padding-right: 2rem; }
.clear-btn { position: absolute; right: 0.5rem; top: 50%; transform: translateY(-50%); background: transparent; border: none; color: #8a9ba8; font-size: 1.25rem; padding: 0 0.4rem; cursor: pointer; line-height: 1; }
.clear-btn:hover { color: #23313f; }
.toolbar-stats { display: flex; align-items: center; gap: 0.6rem; }
.count-badge { display: inline-flex; align-items: center; gap: 0.45rem; background: #f0f5fa; border: 1px solid #d5e2ec; color: #2c3e50; padding: 0.4rem 0.8rem; border-radius: 999px; font-size: 0.85rem; font-weight: 600; }
.count-badge .dot { width: 7px; height: 7px; border-radius: 50%; background: #10b981; box-shadow: 0 0 6px #10b981; }
.icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; padding: 0; border-radius: 8px; background: #eef3f8; color: #23313f; cursor: pointer; border: none; transition: background 0.15s ease, transform 0.15s ease; }
.icon-btn:hover { background: #dce7f2; transform: scale(1.05); }
.badge { border-radius: 999px; padding: 0.22rem 0.6rem; background: #eef3f8; color: #23313f; font-size: 0.8rem; font-weight: 600; display: inline-block; white-space: nowrap; }
.badge.ok { background: #dcf5e9; color: #146b34; }
.badge.error { background: #fde9e9; color: #9f1d1d; }
.badge.pending { background: #fff6e5; color: #9a6300; }
.promo-badge { display: inline-block; padding: 0.2rem 0.5rem; background: #eef2ff; color: #4338ca; border-radius: 6px; font-size: 0.8rem; font-weight: 600; white-space: nowrap; }
.tag-badge { display: inline-block; padding: 0.2rem 0.5rem; background: #f0f7ff; border: 1px solid #c9e0ff; color: #0f6fff; border-radius: 6px; font-size: 0.82rem; white-space: nowrap; }
.font-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 0.88rem; }
.muted-dash { color: #9aa8b6; }
.status-indicator { display: inline-flex; align-items: center; gap: 0.35rem; font-size: 0.85rem; color: #64748b; font-weight: 600; }
.status-indicator.active { color: #166534; }
.row-actions { display: flex; gap: 0.4rem; justify-content: flex-end; }
.empty-state-card { text-align: center; padding: 2.5rem 1rem; display: grid; gap: 0.5rem; justify-items: center; }
.empty-icon { font-size: 2.5rem; }
table { width: 100%; min-width: 640px; border-collapse: collapse; }
.products-table { width: 100%; min-width: 900px; border-collapse: collapse; }
th, td { padding: 0.65rem 0.55rem; border-bottom: 1px solid #e8edf2; text-align: left; vertical-align: middle; }
th { color: #485c70; font-size: 0.85rem; font-weight: 700; white-space: nowrap; background: #f8fafc; }
.product-row { transition: background-color 0.18s ease; }
.product-row:hover { background-color: #f6f9fc; }
.code-cell { color: #0f6fff; }
.title-cell { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.price-cell { color: #111827; font-size: 0.95rem; }
.original-price-cell { color: #788898; text-decoration: line-through; }
.store-cell { color: #475569; font-size: 0.88rem; white-space: nowrap; }
.date-cell { color: #64748b; font-size: 0.82rem; white-space: nowrap; }
.actions-header, .actions-cell { text-align: right; }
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
.table-scroll { width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; }
.preview-table { width: 100%; min-width: 520px; border-collapse: collapse; }
.preview-table th, .preview-table td { padding: 0.55rem 0.4rem; border-bottom: 1px solid #e8edf2; text-align: left; }

/* Efectos de carga y transición */
.loading-container { display: flex; flex-direction: column; gap: 0.85rem; padding: 0.5rem 0; }
.table-loading-bar { position: relative; height: 4px; width: 100%; background: #eef3f8; overflow: hidden; border-radius: 4px; }
.table-loading-bar::after { content: ''; position: absolute; top: 0; left: 0; bottom: 0; width: 40%; background: linear-gradient(90deg, #0f6fff, #60a5fa); border-radius: 4px; animation: indeterminateProgress 1.4s infinite ease-in-out; }
.loading-state { display: flex; align-items: center; justify-content: center; gap: 0.75rem; padding: 1.25rem 0; }
.spinner-ring { width: 24px; height: 24px; border: 3px solid #dbeafe; border-top-color: #0f6fff; border-radius: 50%; animation: spin 0.8s linear infinite; }
.loading-text { color: #0f6fff; font-weight: 600; font-size: 0.95rem; margin: 0; }
.skeleton-table { display: grid; gap: 0.55rem; width: 100%; }
.skeleton-header { height: 38px; background: #eef3f8; border-radius: 8px; width: 100%; }
.skeleton-row { height: 40px; background: #f6f9fc; border-radius: 8px; width: 100%; position: relative; overflow: hidden; }
.skeleton-row.shimmer::after { content: ''; position: absolute; inset: 0; background: linear-gradient(90deg, transparent, rgba(255,255,255,0.7), transparent); transform: translateX(-100%); animation: shimmerWave 1.6s infinite ease-in-out; animation-delay: var(--delay, 0s); }
.loaded-content { animation: fadeInUp 0.38s cubic-bezier(0.16, 1, 0.3, 1) both; }
.loaded-pop { animation: popIn 0.35s cubic-bezier(0.34, 1.56, 0.64, 1) both; }

@media (max-width: 900px) {
  .hero { flex-direction: column; align-items: flex-start; }
  .actions { width: 100%; }
  .actions > * { flex: 1 1 100%; }
}
@media (max-width: 640px) {
  .page { gap: 0.75rem; }
  .hero { flex-direction: column; align-items: stretch; }
  .actions { width: 100%; }
  .actions > * { flex: 1 1 100%; }
  .form-row { grid-template-columns: 1fr; }
  .extended-grid { grid-template-columns: 1fr; }
  .import-block, .preview-header { flex-direction: column; align-items: stretch; }
  .file-picker { width: 100%; justify-content: center; }
  .import-actions { justify-content: stretch; }
  .import-actions > *, .checkbox-inline { width: 100%; }
  .checkbox-inline { justify-content: flex-start; }
  .toolbar input { width: 100%; }
  table, .preview-table { min-width: 0; }
}`
})
export class ProductsPageComponent implements OnInit {
  protected readonly locale = inject(LocalizationService);
  private readonly auth = inject(AuthService);
  private readonly articleService = inject(ArticleService);
  private readonly labelsService = inject(LabelsService);
  private readonly storeService = inject(StoreService);
  private readonly fieldVisibilityService = inject(FieldVisibilityService);
  private readonly templateService = inject(TemplateService);

  protected readonly empresaId = computed(() => this.auth.currentEmpresa()?.id ?? null);
  protected readonly currentEmpresaName = computed(() => this.auth.currentEmpresa()?.nombre ?? null);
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
  protected readonly analyzingFile = signal(false);
  protected readonly pendingImportFile = signal<File | null>(null);
  protected readonly importValidRows = signal(0);
  protected readonly importPreview = signal<ArticleImportPreviewRow[]>([]);
  protected readonly importErrors = signal<string[]>([]);
  protected readonly importProgress = signal<ArticleImportJob | null>(null);
  protected readonly importDetails = signal<ArticleImportJob['details']>([]);
  protected readonly syncToZkongOnImport = signal(true);
  protected readonly hiddenFields = signal<Record<string, boolean>>({});
  protected readonly templates = signal<TemplateRecord[]>([]);
  protected readonly labels = signal<LabelRecord[]>([]);
  protected readonly comboLoading = signal(false);
  protected readonly syncingComboTemplates = signal(false);
  protected readonly bindingCombo = signal(false);
  protected readonly selectedComboTemplateId = signal<number | null>(null);
  protected readonly selectedComboLabelId = signal<string | null>(null);
  protected readonly comboProductCodes = signal<string[]>([]);
  protected readonly comboShelfNumber = signal('');
  protected readonly comboMessage = signal('');
  protected readonly comboError = signal(false);
  protected readonly companyStores = computed(() => {
    const companyId = this.empresaId();
    if (!companyId) {
      return [];
    }

    return this.stores().filter((store) => store.empresaId === companyId && store.activo);
  });
  protected readonly multiProductTemplates = computed(() => {
    const storeId = this.selectedStoreId();
    return this.templates().filter((template) =>
      template.tiendaId === storeId
      && template.sceneNumber === 4
      && template.activo
      && template.isEnable !== 0
    );
  });
  protected readonly selectedComboTemplate = computed(() => {
    const templateId = this.selectedComboTemplateId();
    return this.multiProductTemplates().find((template) => template.templateId === templateId) ?? null;
  });
  protected readonly comboProductLimit = computed(() => {
    const itemNum = this.selectedComboTemplate()?.itemNum;
    return itemNum && itemNum > 0 ? Math.min(itemNum, 10) : 10;
  });
  protected readonly comboLabels = computed(() => {
    const storeId = this.selectedStoreId();
    return this.labels().filter((label) =>
      label.tiendaId === storeId
      && label.syncStatus !== 'desvinculada'
      && Boolean(label.priceTagBarCode)
    );
  });
  protected readonly canBindCombo = computed(() => {
    const count = this.comboProductCodes().length;
    return Boolean(
      this.selectedStoreId()
      && this.selectedComboTemplate()
      && this.selectedComboLabelId()
      && count > 0
      && count <= this.comboProductLimit()
    );
  });

  protected readonly filteredArticles = computed(() => {
    const q = this.searchText().trim().toLowerCase();
    if (!q) {
      return this.articles();
    }

    return this.articles().filter((article) =>
      article.productCode.toLowerCase().includes(q)
      || (article.productSku || '').toLowerCase().includes(q)
      || (article.itemTitle || '').toLowerCase().includes(q)
      || (article.barCode || '').toLowerCase().includes(q)
      || (article.priceTagBarCode || '').toLowerCase().includes(q)
      || (article.promotionText || '').toLowerCase().includes(q)
      || (article.attrCategory || '').toLowerCase().includes(q)
      || (article.attrName || '').toLowerCase().includes(q)
      || (article.custFeature3 || '').toLowerCase().includes(q)
      || (article.custFeature4 || '').toLowerCase().includes(q)
      || (article.custFeature5 || '').toLowerCase().includes(q)
      || (article.custFeature6 || '').toLowerCase().includes(q)
      || (article.custFeature7 || '').toLowerCase().includes(q)
      || (article.custFeature8 || '').toLowerCase().includes(q)
      || (article.custFeature9 || '').toLowerCase().includes(q)
      || (article.custFeature10 || '').toLowerCase().includes(q)
      || (article.custFeature11 || '').toLowerCase().includes(q)
      || (article.custFeature12 || '').toLowerCase().includes(q)
    );
  });

  protected readonly importSummary = computed(() => {
    const total = this.importValidRows();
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
    custFeature3: string;
    custFeature4: string;
    custFeature5: string;
    custFeature6: string;
    custFeature7: string;
    custFeature8: string;
    custFeature9: string;
    custFeature10: string;
    custFeature11: string;
    custFeature12: string;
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
    priceTagBarCode: '',
    custFeature3: '',
    custFeature4: '',
    custFeature5: '',
    custFeature6: '',
    custFeature7: '',
    custFeature8: '',
    custFeature9: '',
    custFeature10: '',
    custFeature11: '',
    custFeature12: ''
  };

  async ngOnInit(): Promise<void> {
    const companyId = this.empresaId();
    if (!companyId) {
      return;
    }

    await Promise.all([
      this.loadStores(companyId),
      this.loadArticles(companyId),
      this.loadFieldVisibility(companyId),
      this.locale.loadOverridesForScope(companyId, 'customer', 'products', this.locale.currentLanguage())
    ]);

    if (this.isFieldVisible('multiProductCombo') && this.selectedStoreId()) {
      await this.loadComboResources();
    }
  }

  protected isFieldVisible(field: string): boolean {
    return this.hiddenFields()[field] !== false;
  }

  private async loadFieldVisibility(empresaId: string): Promise<void> {
    const config = await this.fieldVisibilityService.list(empresaId, 'products' as FieldVisibilityComponent);
    this.hiddenFields.set(config);
  }

  private toNullable(value: string): string | null {
    const normalized = value.trim();
    return normalized.length > 0 ? normalized : null;
  }

  private resolveSelectedZkongStoreId(): string | null {
    const selectedStoreId = this.selectedStoreId();
    if (selectedStoreId) {
      const selectedStore = this.companyStores().find((store) => store.id === selectedStoreId);
      if (selectedStore && selectedStore.zkongStoreId !== null && selectedStore.zkongStoreId !== undefined) {
        const selectedValue = String(selectedStore.zkongStoreId).trim();
        if (selectedValue) {
          return selectedValue;
        }
      }
    }

    const loginStoreId = this.auth.currentEmpresa()?.zkongStoreId;
    if (loginStoreId === null || loginStoreId === undefined) {
      return null;
    }

    const normalized = String(loginStoreId).trim();
    return normalized.length > 0 ? normalized : null;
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

    const defaultStore = this.companyStores().find(
      (store) => String(store.zkongStoreId ?? '') === String(loginZkongStoreId)
    );

    if (defaultStore) {
      this.selectedStoreId.set(defaultStore.id);
    }
  }

  protected async onComboStoreChange(storeId: string | null): Promise<void> {
    this.selectedStoreId.set(storeId || null);
    this.resetCombo(false);
    await this.loadComboResources();
  }

  protected onComboTemplateChange(templateId: number | null): void {
    this.selectedComboTemplateId.set(templateId);
    const limit = this.comboProductLimit();
    if (this.comboProductCodes().length > limit) {
      this.comboProductCodes.set(this.comboProductCodes().slice(0, limit));
      this.comboError.set(true);
      this.comboMessage.set(this.locale.t('productsComboSelectionTrimmed', { count: limit }));
    }
  }

  protected isComboProductSelected(productCode: string): boolean {
    return this.comboProductCodes().includes(productCode);
  }

  protected onComboProductToggle(productCode: string, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    if (!checked) {
      this.removeComboProduct(productCode);
      return;
    }

    if (this.isComboProductSelected(productCode)) {
      return;
    }

    if (this.comboProductCodes().length >= this.comboProductLimit()) {
      this.comboError.set(true);
      this.comboMessage.set(this.locale.t('productsComboLimitReached', { count: this.comboProductLimit() }));
      return;
    }

    this.comboProductCodes.update((codes) => [...codes, productCode]);
    this.comboMessage.set('');
    this.comboError.set(false);
  }

  protected removeComboProduct(productCode: string): void {
    this.comboProductCodes.update((codes) => codes.filter((code) => code !== productCode));
  }

  protected moveComboProduct(index: number, direction: -1 | 1): void {
    const target = index + direction;
    const codes = [...this.comboProductCodes()];
    if (target < 0 || target >= codes.length) {
      return;
    }

    [codes[index], codes[target]] = [codes[target], codes[index]];
    this.comboProductCodes.set(codes);
  }

  protected comboProductName(productCode: string): string {
    const article = this.articles().find((item) => item.productCode === productCode);
    return article?.itemTitle ? `${productCode} - ${article.itemTitle}` : productCode;
  }

  protected async syncComboTemplates(): Promise<void> {
    const empresaId = this.empresaId();
    const storeId = this.selectedStoreId();
    if (!empresaId || !storeId) {
      return;
    }

    this.syncingComboTemplates.set(true);
    this.comboMessage.set('');
    this.comboError.set(false);
    try {
      const result = await this.templateService.syncMultiProductTemplates(empresaId, storeId);
      await this.loadComboResources();
      this.comboMessage.set(this.locale.t('productsComboTemplatesSynced', {
        processed: result.processed,
        created: result.created,
        updated: result.updated
      }));
    } catch (error) {
      this.comboError.set(true);
      this.comboMessage.set(this.describeImportError(error, this.locale.t('productsComboTemplatesFailed')));
    } finally {
      this.syncingComboTemplates.set(false);
    }
  }

  protected async prepareComboExample(): Promise<void> {
    if (!this.selectedStoreId()) {
      this.selectedStoreId.set(this.companyStores()[0]?.id ?? null);
    }
    await this.loadComboResources();

    const template = this.multiProductTemplates()[0] ?? null;
    const label = this.comboLabels()[0] ?? null;
    if (!template || !label || this.articles().length === 0) {
      this.comboError.set(true);
      this.comboMessage.set(this.locale.t('productsComboExampleUnavailable'));
      return;
    }

    this.selectedComboTemplateId.set(template.templateId);
    this.selectedComboLabelId.set(label.id);
    const exampleCount = Math.min(2, this.comboProductLimit(), this.articles().length);
    this.comboProductCodes.set(this.articles().slice(0, exampleCount).map((article) => article.productCode));
    this.comboError.set(false);
    this.comboMessage.set(this.locale.t('productsComboExampleReady', { count: exampleCount }));
  }

  protected async bindCombo(): Promise<void> {
    const template = this.selectedComboTemplate();
    const label = this.comboLabels().find((item) => item.id === this.selectedComboLabelId()) ?? null;
    if (!template || !label?.priceTagBarCode || !this.canBindCombo()) {
      return;
    }

    this.bindingCombo.set(true);
    this.comboMessage.set('');
    this.comboError.set(false);
    try {
      const result = await this.templateService.bindMultiProductTemplate({
        labelId: label.id,
        templateId: template.templateId,
        templateName: template.templateName,
        priceTagCode: label.priceTagBarCode,
        shelfNum: this.toNullable(this.comboShelfNumber()),
        productCodes: this.comboProductCodes()
      });
      this.comboMessage.set(this.locale.t('productsComboBindSuccess', {
        count: result.productCodes.length,
        label: label.priceTagBarCode
      }));
    } catch (error) {
      this.comboError.set(true);
      this.comboMessage.set(this.describeImportError(error, this.locale.t('productsComboBindFailed')));
    } finally {
      this.bindingCombo.set(false);
    }
  }

  protected resetCombo(clearStore = false): void {
    if (clearStore) {
      this.selectedStoreId.set(null);
    }
    this.selectedComboTemplateId.set(null);
    this.selectedComboLabelId.set(null);
    this.comboProductCodes.set([]);
    this.comboShelfNumber.set('');
    this.comboMessage.set('');
    this.comboError.set(false);
  }

  private async loadComboResources(): Promise<void> {
    const empresaId = this.empresaId();
    const storeId = this.selectedStoreId();
    if (!empresaId || !storeId) {
      this.templates.set([]);
      this.labels.set([]);
      return;
    }

    this.comboLoading.set(true);
    try {
      const [templates, labels] = await Promise.all([
        this.templateService.list(empresaId, storeId),
        this.labelsService.list(empresaId)
      ]);
      this.templates.set(templates);
      this.labels.set(labels);
    } catch (error) {
      this.templates.set([]);
      this.labels.set([]);
      this.comboError.set(true);
      this.comboMessage.set(this.describeImportError(error, this.locale.t('productsComboLoadFailed')));
    } finally {
      this.comboLoading.set(false);
    }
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

  protected async refresh(): Promise<void> {
    const companyId = this.empresaId();
    if (!companyId) {
      return;
    }
    await this.loadArticles(companyId);
  }

  protected getStoreName(zkongStoreId: string | null | undefined): string {
    if (!zkongStoreId) {
      return '-';
    }
    const match = this.companyStores().find((store) => String(store.zkongStoreId ?? '') === String(zkongStoreId))
      || this.stores().find((store) => String(store.zkongStoreId ?? '') === String(zkongStoreId));
    return match ? `${match.nombre} (${zkongStoreId})` : zkongStoreId;
  }

  protected formatDate(dateStr?: string | null): string {
    if (!dateStr) {
      return '-';
    }
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) {
        return dateStr;
      }
      return d.toLocaleDateString(undefined, {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return dateStr;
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
      priceTagBarCode: article.priceTagBarCode || '',
      custFeature3: article.custFeature3 || '',
      custFeature4: article.custFeature4 || '',
      custFeature5: article.custFeature5 || '',
      custFeature6: article.custFeature6 || '',
      custFeature7: article.custFeature7 || '',
      custFeature8: article.custFeature8 || '',
      custFeature9: article.custFeature9 || '',
      custFeature10: article.custFeature10 || '',
      custFeature11: article.custFeature11 || '',
      custFeature12: article.custFeature12 || ''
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
      priceTagBarCode: '',
      custFeature3: '',
      custFeature4: '',
      custFeature5: '',
      custFeature6: '',
      custFeature7: '',
      custFeature8: '',
      custFeature9: '',
      custFeature10: '',
      custFeature11: '',
      custFeature12: ''
    };
  }

  protected async save(): Promise<void> {
    const empresaId = this.empresaId();
    if (!empresaId) {
      return;
    }

    if (!this.form.productCode.trim()) {
      return;
    }

    this.saving.set(true);
    try {
      const productCode = this.form.productCode.trim();
      const productSku = this.toNullable(this.form.productSku);
      const barCode = this.toNullable(this.form.barCode) || productSku || productCode;
      const zkongStoreId = this.resolveSelectedZkongStoreId();

      const payload = {
        empresaId,
        productCode,
        productSku,
        itemTitle: this.toNullable(this.form.itemTitle),
        promotionText: this.toNullable(this.form.promotionText),
        barCode,
        originalPrice: this.toNullable(this.form.originalPrice),
        price: this.toNullable(this.form.price),
        attrCategory: this.toNullable(this.form.attrCategory),
        attrName: this.toNullable(this.form.attrName),
        zkongStoreId,
        priceTagBarCode: this.toNullable(this.form.priceTagBarCode),
        custFeature3: this.toNullable(this.form.custFeature3),
        custFeature4: this.toNullable(this.form.custFeature4),
        custFeature5: this.toNullable(this.form.custFeature5),
        custFeature6: this.toNullable(this.form.custFeature6),
        custFeature7: this.toNullable(this.form.custFeature7),
        custFeature8: this.toNullable(this.form.custFeature8),
        custFeature9: this.toNullable(this.form.custFeature9),
        custFeature10: this.toNullable(this.form.custFeature10),
        custFeature11: this.toNullable(this.form.custFeature11),
        custFeature12: this.toNullable(this.form.custFeature12),
        syncStatus: 'pendiente' as const,
        source: 'local' as const,
        activo: true
      };

      const editingId = this.editingId();
      const result = editingId
        ? await this.articleService.update(editingId, payload)
        : await this.articleService.create(payload);

      await this.loadArticles(empresaId);
      this.resetForm();
      this.statusMessage.set(
        result.sync?.success === false
          ? `Item guardado localmente. Plataforma: ${result.sync.message || 'Sincronizacion pendiente.'}`
          : result.sync?.message || 'Item guardado y sincronizado.'
      );
    } catch (error) {
      this.statusMessage.set(this.describeImportError(error, 'No se pudo guardar el item. Revisa los datos e intenta nuevamente.'));
    } finally {
      this.saving.set(false);
    }
  }

  protected async deactivate(article: ArticleRecord): Promise<void> {
    const empresaId = this.empresaId();
    if (!empresaId) {
      return;
    }

    const accepted = window.confirm(`Se dara de baja el item ${article.productCode}. Deseas continuar?`);
    if (!accepted) {
      return;
    }

    try {
      await this.articleService.deactivate(article.id);
      await this.loadArticles(empresaId);
      this.statusMessage.set(`Item ${article.productCode} desactivado correctamente.`);
    } catch (error) {
      this.statusMessage.set(this.describeImportError(error, 'No se pudo desactivar el item seleccionado.'));
    }
  }

  protected async syncFromZkong(): Promise<void> {
    const empresaId = this.empresaId();
    if (!empresaId) {
      return;
    }

    this.syncing.set(true);
    this.statusMessage.set(this.locale.t('productsSyncingItems'));
    try {
      const result = await this.articleService.syncLocalFromZkong(empresaId, this.selectedStoreId());
      const totalProcessed = result.remoteProcessed ?? (result.created + result.updated + (result.unchanged ?? 0) + result.skipped);
      this.statusMessage.set(
        this.locale.t('productsSyncSummaryResult', {
          processed: totalProcessed,
          created: result.created,
          updated: result.updated,
          unchanged: result.unchanged ?? 0,
          deactivated: result.deactivated ?? 0,
          skipped: result.skipped
        })
      );
      await this.loadArticles(empresaId);
    } catch (error) {
      this.statusMessage.set(this.describeImportError(error, this.locale.t('productsSyncFromZkongFailed')));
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
      custFeature3: item.custFeature3 || '',
      custFeature4: item.custFeature4 || '',
      custFeature5: item.custFeature5 || '',
      custFeature6: item.custFeature6 || '',
      custFeature7: item.custFeature7 || '',
      custFeature8: item.custFeature8 || '',
      custFeature9: item.custFeature9 || '',
      custFeature10: item.custFeature10 || '',
      custFeature11: item.custFeature11 || '',
      custFeature12: item.custFeature12 || '',
      extendedField1: item.custFeature3 || '',
      extendedField2: item.custFeature4 || '',
      extendedField3: item.custFeature5 || '',
      extendedField4: item.custFeature6 || '',
      extendedField5: item.custFeature7 || '',
      extendedField6: item.custFeature8 || '',
      extendedField7: item.custFeature9 || '',
      extendedField8: item.custFeature10 || '',
      extendedField9: item.custFeature11 || '',
      extendedField10: item.custFeature12 || '',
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

    const companyName = this.currentEmpresaName() || 'empresa';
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
    this.pendingImportFile.set(null);
    this.importValidRows.set(0);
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
      const job = await this.articleService.startImportFileJob(file, empresaId, this.syncToZkongOnImport());
      const finished = await this.pollImportJob(job);

      if (finished.status === 'failed') {
        this.importDetails.set(finished.details || []);
        this.importErrors.set([this.describeImportError(finished.error, 'La importacion fallo.')]);
        return;
      }

      this.importDetails.set(finished.details || []);

      this.statusMessage.set(this.locale.t('productsImportSummaryResult', {
        processed: finished.processed,
        imported: finished.imported,
        synced: finished.synced,
        failed: finished.failed,
        skipped: finished.skipped
      }));
      await this.loadArticles(empresaId);
      this.clearImportDraft();
    } catch (error) {
      this.importErrors.set([this.describeImportError(error)]);
    } finally {
      this.importing.set(false);
      this.importProgress.set(null);
    }
  }

  private async pollImportJob(job: ArticleImportJob): Promise<ArticleImportJob> {
    let current = job;
    this.importProgress.set(current);

    while (current.status === 'queued' || current.status === 'running') {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      current = await this.articleService.getImportJob(job.id);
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

    return message || fallback || 'No se pudo importar el archivo. Revisa contenido y credenciales.';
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
      const preview = await this.articleService.previewImportFile(file, empresaId);

      this.pendingImportFile.set(file);
      this.importPreview.set(preview.preview);
      this.importValidRows.set(preview.validRows);

      if (preview.invalidRows > 0) {
        this.importErrors.set([`Se omitiran ${preview.invalidRows} filas sin Product Code.`]);
      }
    } catch (error) {
      this.importErrors.set([this.describeImportError(error)]);
      this.pendingImportFile.set(null);
      this.importPreview.set([]);
      this.importValidRows.set(0);
    } finally {
      this.analyzingFile.set(false);
    }
  }
}