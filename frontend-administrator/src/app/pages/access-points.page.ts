import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { EmpresaService, type Empresa } from '../core/services/empresa.service';
import { StoreService, type StoreRecord } from '../core/services/store.service';
import { AccessPointService, type AccessPointRecord } from '../core/services/access-point.service';
import { LabelsService, type LabelRecord } from '../core/services/labels.service';
import { LocalizationService } from '../core/services/localization.service';

@Component({
  selector: 'app-access-points-page',
  standalone: true,
  imports: [FormsModule],
  template: `
    <section class="page">
      <div class="hero">
        <div>
          <h1>{{ locale.t('navAccessPoints') }}</h1>
          <p>{{ locale.t('accessPointsMessage') }}</p>
        </div>
      </div>

      <div class="card filters">
        <div class="form-row">
          <label>
            {{ locale.t('formCompany') }}
            <select [ngModel]="selectedEmpresaId()" (ngModelChange)="onEmpresaChange($event)" [disabled]="loadingAps()">
              <option [ngValue]="null">{{ locale.t('selectCompanyPlaceholder') }}</option>
              @for (company of companies(); track company.id) {
                <option [ngValue]="company.id">{{ company.nombre }}</option>
              }
            </select>
          </label>

          <label>
            {{ locale.t('fieldStore') }}
            <select [ngModel]="selectedTiendaId()" (ngModelChange)="onTiendaChange($event)" [disabled]="!selectedEmpresaId() || loadingAps()">
              <option [ngValue]="null">{{ locale.t('selectStorePlaceholder') }}</option>
              @for (store of stores(); track store.id) {
                <option [ngValue]="store.id">{{ store.nombre }} ({{ store.codigo || locale.t('fieldNo') }})</option>
              }
            </select>
          </label>
        </div>

        <div class="actions">
          <button type="button" class="secondary" [disabled]="!selectedEmpresaId() || !selectedTiendaId() || syncing()" (click)="syncAccessPoints()">
            {{ syncing() ? locale.t('accessPointsSyncing') : locale.t('accessPointsSyncButton') }}
          </button>
        </div>

        @if (message()) {
          <p class="helper">{{ message() }}</p>
        }
      </div>

      <div class="grid">
        <div class="card">
          <h2>{{ locale.t('navAccessPoints') }}</h2>
          @if (!selectedTiendaId()) {
            <p class="helper">{{ locale.t('accessPointsSelectHint') }}</p>
          } @else if (loadingAps()) {
            <p class="helper">{{ locale.t('accessPointsLoadingAps') }}</p>
          } @else if (accessPoints().length === 0) {
            <p class="helper">{{ locale.t('accessPointsEmpty') }}</p>
          } @else {
            <table>
              <thead>
                <tr>
                  <th>{{ locale.t('accessPointsColAp') }}</th>
                  <th>{{ locale.t('accessPointsColMac') }}</th>
                  <th>{{ locale.t('accessPointsColOnline') }}</th>
                  <th>{{ locale.t('accessPointsColModel') }}</th>
                  <th>{{ locale.t('navLabels') }}</th>
                </tr>
              </thead>
              <tbody>
                @for (ap of accessPoints(); track ap.id) {
                  <tr [class.selected]="selectedAccessPointId() === ap.id" (click)="selectAccessPoint(ap.id)">
                    <td>{{ ap.apName || locale.t('accessPointsNoName') }}</td>
                    <td>{{ ap.apMac }}</td>
                    <td>{{ ap.online === 1 ? locale.t('fieldYes') : locale.t('fieldNo') }}</td>
                    <td>{{ ap.model || '—' }}</td>
                    <td>{{ labelsByAccessPoint()[ap.id] || 0 }}</td>
                  </tr>
                }
              </tbody>
            </table>
          }
        </div>

        <div class="card">
          <h2>{{ locale.t('accessPointsAssignTitle') }}</h2>
          @if (!selectedAccessPointId()) {
            <p class="helper">{{ locale.t('accessPointsSelectApHint') }}</p>
          } @else {
            <div class="form-row">
              <label>
                {{ locale.t('accessPointsFilterLabel') }}
                <input [ngModel]="labelSearch()" (ngModelChange)="labelSearch.set($event || '')" placeholder="Product Code, SKU, Item Title..." />
              </label>
            </div>
            <label class="checkbox-inline">
              <input type="checkbox" [ngModel]="syncToZkong()" (ngModelChange)="syncToZkong.set($event ? true : false)" />
              {{ locale.t('accessPointsSyncImmediate') }}
            </label>

            <div class="actions">
              <button type="button" class="secondary small" [disabled]="filteredLabels().length === 0" (click)="toggleSelectAllVisible()">
                {{ allVisibleSelected() ? locale.t('accessPointsUnselectVisible') : locale.t('accessPointsSelectVisible') }}
              </button>
              <button
                type="button"
                class="primary small"
                [disabled]="selectedLabelIds().length === 0 || assigningBulk()"
                (click)="assignSelectedLabels()"
              >
                {{ assigningBulk() ? locale.t('accessPointsAssigningBulk') : locale.t('accessPointsAssignSelected', { count: selectedLabelIds().length }) }}
              </button>
            </div>

            @if (filteredLabels().length === 0) {
              <p class="helper">{{ locale.t('accessPointsNoLabelsFilter') }}</p>
            } @else {
              <table>
                <thead>
                  <tr>
                    <th></th>
                    <th>Product Code</th>
                    <th>Item</th>
                    <th>{{ locale.t('accessPointsColCurrentAp') }}</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  @for (label of filteredLabels(); track label.id) {
                    <tr>
                      <td>
                        <input
                          type="checkbox"
                          [ngModel]="isLabelSelected(label.id)"
                          (ngModelChange)="toggleLabelSelection(label.id, $event ? true : false)"
                        />
                      </td>
                      <td>{{ label.productCode }}</td>
                      <td>{{ label.itemTitle || '-' }}</td>
                      <td>{{ label.accessPointName || label.accessPointMac || locale.t('accessPointsNoAp') }}</td>
                      <td>
                        <button type="button" class="primary small" [disabled]="assigningId() === label.id" (click)="assignLabel(label)">
                          {{ assigningId() === label.id ? locale.t('accessPointsAssigningRow') : locale.t('accessPointsAssignToSelectedAp') }}
                        </button>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            }
          }
        </div>
      </div>
    </section>
  `,
  styles: `.page { display: grid; gap: 1rem; }
.hero h1 { margin: 0 0 0.25rem; }
.hero p { margin: 0; color: #536273; }
.card { padding: 1rem; border: 1px solid #cad8e1; border-radius: 12px; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,0.04); }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 1rem; }
.card { overflow-x: auto; }
.form-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0.75rem; margin-bottom: 0.75rem; }
label { display: grid; gap: 0.35rem; font-weight: 600; color: #23313f; }
input, select, button { font: inherit; }
input, select { padding: 0.7rem 0.75rem; border: 1px solid #cad8e1; border-radius: 8px; }
.actions { display: flex; gap: 0.75rem; margin-top: 0.35rem; }
button { border: 0; border-radius: 999px; padding: 0.7rem 1rem; cursor: pointer; }
.primary { background: #0f6fff; color: white; }
.secondary { background: #eef3f8; color: #23313f; }
.small { padding: 0.45rem 0.7rem; font-size: 0.9rem; }
.checkbox-inline { display: flex; gap: 0.45rem; align-items: center; font-weight: 600; margin-bottom: 0.75rem; }
.checkbox-inline input { width: 16px; height: 16px; }
.helper { color: #536273; margin: 0.5rem 0 0; }
table { width: 100%; border-collapse: collapse; }
th, td { padding: 0.6rem 0.45rem; border-bottom: 1px solid #e8edf2; text-align: left; }
tr.selected { background: #f1f7ff; }
tr.selected td { font-weight: 600; }
@media (max-width: 900px) { .grid { grid-template-columns: 1fr; } }`
})
export class AccessPointsPageComponent implements OnInit {
  protected readonly locale = inject(LocalizationService);
  private readonly empresaService = inject(EmpresaService);
  private readonly storeService = inject(StoreService);
  private readonly accessPointService = inject(AccessPointService);
  private readonly labelsService = inject(LabelsService);

  protected readonly companies = signal<Empresa[]>([]);
  protected readonly stores = signal<StoreRecord[]>([]);
  protected readonly labels = signal<LabelRecord[]>([]);
  protected readonly accessPoints = signal<AccessPointRecord[]>([]);

  protected readonly selectedEmpresaId = signal<string | null>(null);
  protected readonly selectedTiendaId = signal<string | null>(null);
  protected readonly selectedAccessPointId = signal<string | null>(null);

  protected readonly loadingAps = signal(false);
  protected readonly syncing = signal(false);
  protected readonly assigningId = signal<string | null>(null);
  protected readonly assigningBulk = signal(false);
  protected readonly message = signal('');
  protected readonly labelSearch = signal('');
  protected readonly syncToZkong = signal(true);
  protected readonly selectedLabelIds = signal<string[]>([]);

  protected readonly labelsByAccessPoint = computed<Record<string, number>>(() => {
    const result: Record<string, number> = {};
    for (const label of this.labels()) {
      if (!label.accessPointId) {
        continue;
      }
      result[label.accessPointId] = (result[label.accessPointId] || 0) + 1;
    }
    return result;
  });

  protected readonly filteredLabels = computed(() => {
    const tiendaId = this.selectedTiendaId();
    const search = this.labelSearch().trim().toLowerCase();
    const base = this.labels().filter((label) => label.tiendaId === tiendaId);
    if (!search) {
      return base;
    }

    return base.filter((label) => {
      const fields = [label.productCode, label.productSku, label.itemTitle, label.barCode];
      return fields.some((value) => (value || '').toLowerCase().includes(search));
    });
  });

  protected readonly allVisibleSelected = computed(() => {
    const visibleIds = this.filteredLabels().map((label) => label.id);
    if (visibleIds.length === 0) {
      return false;
    }

    const selected = new Set(this.selectedLabelIds());
    return visibleIds.every((id) => selected.has(id));
  });

  async ngOnInit(): Promise<void> {
    await this.loadCompanies();
    const firstCompany = this.companies()[0]?.id ?? null;
    if (firstCompany) {
      await this.onEmpresaChange(firstCompany);
    }
  }

  protected async onEmpresaChange(empresaId: string | null): Promise<void> {
    this.selectedEmpresaId.set(empresaId || null);
    this.selectedTiendaId.set(null);
    this.selectedAccessPointId.set(null);
    this.accessPoints.set([]);
    this.labels.set([]);
    this.selectedLabelIds.set([]);
    this.message.set('');

    if (!empresaId) {
      this.stores.set([]);
      return;
    }

    const [stores, labels] = await Promise.all([
      this.storeService.list(empresaId),
      this.labelsService.list(empresaId)
    ]);

    const activeStores = stores.filter((store) => store.empresaId === empresaId && store.activo);
    this.stores.set(activeStores);
    this.labels.set(labels);

    const firstStore = activeStores[0]?.id ?? null;
    if (firstStore) {
      await this.onTiendaChange(firstStore);
    }
  }

  protected async onTiendaChange(tiendaId: string | null): Promise<void> {
    this.selectedTiendaId.set(tiendaId || null);
    this.selectedAccessPointId.set(null);
    this.selectedLabelIds.set([]);
    this.message.set('');

    if (!tiendaId || !this.selectedEmpresaId()) {
      this.accessPoints.set([]);
      return;
    }

    await this.loadAccessPoints();
  }

  protected selectAccessPoint(accessPointId: string): void {
    this.selectedAccessPointId.set(accessPointId);
  }

  protected isLabelSelected(labelId: string): boolean {
    return this.selectedLabelIds().includes(labelId);
  }

  protected toggleLabelSelection(labelId: string, selected: boolean): void {
    const current = new Set(this.selectedLabelIds());
    if (selected) {
      current.add(labelId);
    } else {
      current.delete(labelId);
    }

    this.selectedLabelIds.set([...current]);
  }

  protected toggleSelectAllVisible(): void {
    const visibleIds = this.filteredLabels().map((label) => label.id);
    const current = new Set(this.selectedLabelIds());

    if (this.allVisibleSelected()) {
      for (const id of visibleIds) {
        current.delete(id);
      }
    } else {
      for (const id of visibleIds) {
        current.add(id);
      }
    }

    this.selectedLabelIds.set([...current]);
  }

  protected async syncAccessPoints(): Promise<void> {
    const empresaId = this.selectedEmpresaId();
    const tiendaId = this.selectedTiendaId();
    if (!empresaId || !tiendaId) {
      return;
    }

    this.syncing.set(true);
    this.message.set('');
    try {
      const synced = await this.accessPointService.sync(empresaId, tiendaId);
      this.accessPoints.set(synced);
      this.message.set(this.locale.t('accessPointsSyncCompleted', { count: synced.length }));
    } catch (error) {
      console.error('Unable to sync access points', error);
      this.message.set(this.locale.t('accessPointsSyncFailed'));
    } finally {
      this.syncing.set(false);
    }
  }

  protected async assignLabel(label: LabelRecord): Promise<void> {
    const accessPointId = this.selectedAccessPointId();
    if (!accessPointId) {
      this.message.set(this.locale.t('accessPointsSelectApFirst'));
      return;
    }

    this.assigningId.set(label.id);
    this.message.set('');
    try {
      await this.accessPointService.assignLabel(label.id, accessPointId, this.syncToZkong());

      const empresaId = this.selectedEmpresaId();
      if (empresaId) {
        this.labels.set(await this.labelsService.list(empresaId));
      }

      this.message.set(this.locale.t('accessPointsLabelAssigned', { code: label.productCode }));
    } catch (error) {
      console.error('Unable to assign label to access point', error);
      this.message.set(this.locale.t('accessPointsLabelAssignFailed', { code: label.productCode }));
    } finally {
      this.assigningId.set(null);
    }
  }

  protected async assignSelectedLabels(): Promise<void> {
    const accessPointId = this.selectedAccessPointId();
    if (!accessPointId) {
      this.message.set(this.locale.t('accessPointsSelectApFirst'));
      return;
    }

    const targets = this.filteredLabels().filter((label) => this.selectedLabelIds().includes(label.id));
    if (targets.length === 0) {
      this.message.set(this.locale.t('accessPointsNoLabelsSelected'));
      return;
    }

    this.assigningBulk.set(true);
    this.message.set('');
    try {
      const result = await this.accessPointService.assignLabelsBulk(
        targets.map((label) => label.id),
        accessPointId,
        this.syncToZkong()
      );

      const empresaId = this.selectedEmpresaId();
      if (empresaId) {
        this.labels.set(await this.labelsService.list(empresaId));
      }

      this.selectedLabelIds.set([]);
      this.message.set(this.locale.t('accessPointsBulkAssignCompleted', { success: result.successCount, fail: result.failCount }));
    } catch (error) {
      console.error('Unable to assign labels in bulk', error);
      this.message.set(this.locale.t('accessPointsBulkAssignFailed'));
    } finally {
      this.assigningBulk.set(false);
    }
  }

  private async loadCompanies(): Promise<void> {
    try {
      this.companies.set(await this.empresaService.list());
    } catch (error) {
      console.error('Unable to load companies', error);
      this.companies.set([]);
    }
  }

  private async loadAccessPoints(): Promise<void> {
    const empresaId = this.selectedEmpresaId();
    const tiendaId = this.selectedTiendaId();
    if (!empresaId || !tiendaId) {
      this.accessPoints.set([]);
      return;
    }

    this.loadingAps.set(true);
    try {
      this.accessPoints.set(await this.accessPointService.list(empresaId, tiendaId));
    } catch (error) {
      console.error('Unable to load access points', error);
      this.accessPoints.set([]);
    } finally {
      this.loadingAps.set(false);
    }
  }
}
