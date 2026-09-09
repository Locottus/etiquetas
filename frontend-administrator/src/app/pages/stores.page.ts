import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { StoreService, type StoreRecord } from '../core/services/store.service';
import { EmpresaService, type Empresa } from '../core/services/empresa.service';
import { LocalizationService } from '../core/services/localization.service';

@Component({
  selector: 'app-stores-page',
  standalone: true,
  imports: [FormsModule],
  template: `
    <section class="page">
      <div class="hero">
        <div>
          <h1>{{ locale.t('localStoresTitle') }}</h1>
          <p>{{ locale.t('localStoresMessage') }}</p>
        </div>
        <button type="button" class="primary" (click)="resetForm()">{{ locale.t('localStoresNew') }}</button>
      </div>

      @if (apiMessage()) {
        <p class="helper" [class.helper--success]="apiMessage()!.type === 'success'" [class.helper--error]="apiMessage()!.type === 'error'">
          {{ apiMessage()!.text }}
        </p>
      }

      <div class="form-card">
        <div class="form-row">
          <label>
            {{ locale.t('storesFilterByCompanyLabel') }}
            <select [ngModel]="selectedCompanyFilter()" (ngModelChange)="onFilterCompanyChange($event)">
              <option [ngValue]="null">{{ locale.t('filterAll') }}</option>
              @for (company of companies(); track company.id) {
                <option [ngValue]="company.id">{{ company.nombre }}</option>
              }
            </select>
          </label>
        </div>
      </div>

      <div class="kpi-grid">
        <article class="kpi">
          <span>{{ locale.t('companiesStatTotal') }}</span>
          <strong>{{ stores().length }}</strong>
        </article>
        <article class="kpi">
          <span>{{ locale.t('statusActive') }}</span>
          <strong>{{ activeStoresCount() }}</strong>
        </article>
        <article class="kpi">
          <span>{{ locale.t('statusInactive') }}</span>
          <strong>{{ inactiveStoresCount() }}</strong>
        </article>
      </div>

      <div class="form-card">
        <form (ngSubmit)="submitStore()">
          <div class="form-row">
            <label>
              {{ locale.t('storesCompanyRequired') }}
              <select [(ngModel)]="form.empresaId" name="empresaId" required>
                <option [ngValue]="null">{{ locale.t('selectCompanyPlaceholder') }}</option>
                @for (company of companies(); track company.id) {
                  <option [ngValue]="company.id">{{ company.nombre }}</option>
                }
              </select>
            </label>
            <label>
              {{ locale.t('storesNameRequired') }}
              <input [(ngModel)]="form.nombre" name="nombre" placeholder="Tienda Norte" required />
            </label>
          </div>
          <div class="form-row">
            <label>
              {{ locale.t('fieldCode') }}
              <input [(ngModel)]="form.codigo" name="codigo" placeholder="TN-01" />
            </label>
            <label>
              {{ locale.t('fieldAddress') }}
              <input [(ngModel)]="form.direccion" name="direccion" placeholder="Calle principal" />
            </label>
          </div>
          <div class="actions">
            <button type="submit" class="primary">{{ locale.t('formSave') }}</button>
            <button type="button" class="secondary" (click)="resetForm()">{{ locale.t('formClear') }}</button>
          </div>
        </form>
      </div>

      <div class="table-card">
        @if (loading()) {
          <p class="helper">{{ locale.t('storesLoadingList') }}</p>
        } @else {
          <table>
            <thead>
              <tr>
                <th>{{ locale.t('formCompany') }}</th>
                <th>{{ locale.t('fieldStore') }}</th>
                <th>{{ locale.t('fieldCode') }}</th>
                <th>{{ locale.t('fieldAddress') }}</th>
                <th>{{ locale.t('statusActive') }}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (store of stores(); track store.id) {
                <tr>
                  <td>{{ store.empresaNombre || '—' }}</td>
                  <td>{{ store.nombre }}</td>
                  <td>{{ store.codigo || '—' }}</td>
                  <td>{{ store.direccion || '—' }}</td>
                  <td>{{ store.activo ? locale.t('fieldYes') : locale.t('fieldNo') }}</td>
                  <td>
                    <button type="button" class="secondary" (click)="editStore(store)">{{ locale.t('formEdit') }}</button>
                    <button type="button" class="danger" [disabled]="!store.activo" (click)="deactivateStore(store)">{{ locale.t('companiesDeactivateButton') }}</button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        }
      </div>
    </section>
  `,
  styles: `.page { display: grid; gap: 1rem; } .hero { display: flex; justify-content: space-between; align-items: center; gap: 1rem; } h1 { margin: 0 0 0.25rem; } p { margin: 0; color: #536273; } .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 0.6rem; } .kpi { border: 1px solid #cad8e1; border-radius: 10px; padding: 0.65rem 0.8rem; background: linear-gradient(120deg, #f4fbff, #ffffff); } .kpi span { display: block; color: #536273; text-transform: uppercase; letter-spacing: 0.08em; font-size: 0.72rem; } .kpi strong { color: #0f2238; font-size: 1.25rem; } .form-card, .table-card { padding: 1rem; border: 1px solid #cad8e1; border-radius: 12px; background: white; box-shadow: 0 1px 2px rgba(0,0,0,0.04); } .table-card { overflow-x: auto; } .form-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0.75rem; margin-bottom: 0.75rem; } label { display: grid; gap: 0.35rem; font-weight: 600; color: #23313f; } input, select, button { font: inherit; } input, select { padding: 0.7rem 0.75rem; border: 1px solid #cad8e1; border-radius: 8px; } .actions { display: flex; gap: 0.75rem; } button { border: 0; border-radius: 999px; padding: 0.7rem 1rem; cursor: pointer; } .primary { background: #0f6fff; color: white; } .secondary { background: #eef3f8; color: #23313f; } .danger { background: #fde9e9; color: #9f1d1d; } .danger:disabled { opacity: 0.45; cursor: not-allowed; } table { width: 100%; border-collapse: collapse; } th, td { padding: 0.7rem 0.5rem; border-bottom: 1px solid #e8edf2; text-align: left; } .helper { color: #536273; } .helper--success { color: #1b6f44; } .helper--error { color: #9d2020; }`
})
export class StoresPageComponent implements OnInit {
  protected readonly locale = inject(LocalizationService);
  private readonly storeService = inject(StoreService);
  private readonly empresaService = inject(EmpresaService);

  protected readonly stores = signal<StoreRecord[]>([]);
  protected readonly companies = signal<Empresa[]>([]);
  protected readonly selectedCompanyFilter = signal<string | null>(null);
  protected readonly loading = signal(true);
  protected readonly activeStoresCount = signal(0);
  protected readonly inactiveStoresCount = signal(0);
  protected readonly apiMessage = signal<{ type: 'success' | 'error'; text: string } | null>(null);
  protected editingId: string | null = null;
  protected form: {
    empresaId: string | null;
    nombre: string;
    codigo: string;
    direccion: string;
    activo: boolean;
  } = {
    empresaId: null,
    nombre: '',
    codigo: '',
    direccion: '',
    activo: true
  };

  async ngOnInit(): Promise<void> {
    await this.loadCompanies();
    await this.loadStores();
  }

  protected onFilterCompanyChange(value: string | null): void {
    this.selectedCompanyFilter.set(value || null);
    void this.loadStores();
  }

  private toNullable(value: string): string | null {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  private refreshCounters(stores: StoreRecord[]): void {
    const active = stores.filter((store) => store.activo).length;
    this.activeStoresCount.set(active);
    this.inactiveStoresCount.set(stores.length - active);
  }

  protected async submitStore(): Promise<void> {
    const empresaId = this.form.empresaId;
    const nombre = this.form.nombre.trim();

    if (!empresaId || !nombre) {
      return;
    }

    try {
      const isEdit = Boolean(this.editingId);
      if (this.editingId) {
        await this.storeService.update(this.editingId, {
          empresaId,
          nombre,
          codigo: this.toNullable(this.form.codigo),
          direccion: this.toNullable(this.form.direccion),
          activo: this.form.activo
        });
      } else {
        await this.storeService.create({
          empresaId,
          nombre,
          codigo: this.toNullable(this.form.codigo),
          direccion: this.toNullable(this.form.direccion),
          activo: this.form.activo
        });
      }

      await this.loadStores();
      this.resetForm();
      this.apiMessage.set({ type: 'success', text: isEdit ? 'Store actualizada correctamente.' : 'Store creada correctamente.' });
    } catch (error) {
      console.error('Unable to save store', error);
      this.apiMessage.set({ type: 'error', text: this.extractApiMessage(error, 'No fue posible guardar la store.') });
    }
  }

  protected editStore(store: StoreRecord): void {
    this.editingId = store.id;
    this.form = {
      empresaId: store.empresaId,
      nombre: store.nombre,
      codigo: store.codigo || '',
      direccion: store.direccion || '',
      activo: store.activo
    };
  }

  protected async deactivateStore(store: StoreRecord): Promise<void> {
    try {
      await this.storeService.update(store.id, { activo: false });
      await this.loadStores();
      this.apiMessage.set({ type: 'success', text: `Store ${store.nombre} desactivada correctamente.` });
    } catch (error) {
      console.error('Unable to deactivate store', error);
      this.apiMessage.set({ type: 'error', text: this.extractApiMessage(error, 'No fue posible desactivar la store.') });
    }
  }

  protected resetForm(): void {
    this.editingId = null;
    this.form = {
      empresaId: this.selectedCompanyFilter() || null,
      nombre: '',
      codigo: '',
      direccion: '',
      activo: true
    };
  }

  private async loadCompanies(): Promise<void> {
    try {
      const companies = await this.empresaService.list();
      this.companies.set(companies);

      if (!this.selectedCompanyFilter() && companies.length > 0) {
        this.selectedCompanyFilter.set(companies[0].id);
        this.form.empresaId = companies[0].id;
      }
    } catch (error) {
      console.error('Unable to load companies', error);
      this.apiMessage.set({ type: 'error', text: this.extractApiMessage(error, 'No fue posible cargar empresas para el formulario de stores.') });
      this.companies.set([]);
    }
  }

  private async loadStores(): Promise<void> {
    this.loading.set(true);
    try {
      const stores = await this.storeService.list(this.selectedCompanyFilter());
      const sorted = stores.sort((a, b) => a.nombre.localeCompare(b.nombre));
      this.stores.set(sorted);
      this.refreshCounters(sorted);
    } catch (error) {
      this.apiMessage.set({ type: 'error', text: this.extractApiMessage(error, 'No fue posible cargar stores.') });
      this.stores.set([]);
      this.refreshCounters([]);
    } finally {
      this.loading.set(false);
    }
  }

  private extractApiMessage(errorLike: unknown, fallback: string): string {
    if (errorLike instanceof HttpErrorResponse && errorLike.status === 0) {
      return 'No fue posible conectar con el servidor. Revisa tu red e intenta nuevamente.';
    }

    const payload = this.extractPayload(errorLike);
    const message = this.pickMessage(payload) ?? this.pickMessage(errorLike);
    const details = this.extractDetails(payload);

    if (message && details) {
      return `${message} Detalle: ${details}`;
    }
    return message ?? fallback;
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
}