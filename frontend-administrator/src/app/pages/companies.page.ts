import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { SlicePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';

import { LocalizationService } from '../core/services/localization.service';
import {
  ZkongStore,
  ZkongStoreAdminService,
  ZkongStoreCreatePayload,
  ZkongStoreUpdatePayload
} from '../core/services/zkong-store-admin.service';
import { EmpresaService, Empresa } from '../core/services/empresa.service';
import { DrawerComponent } from '../shared/drawer.component';

@Component({
  selector: 'app-companies-page',
  standalone: true,
  imports: [ReactiveFormsModule, DrawerComponent, SlicePipe],
  template: `
    <section class="page">
      <header class="page-header">
        <div>
          <p class="eyebrow">{{ locale.t('companiesEyebrowRegistry') }}</p>
          <h1>{{ locale.t('companiesStoresTitle') }}</h1>
        </div>
        <div class="header-actions">
          <button class="btn-ghost" [disabled]="syncingCompanies()" (click)="syncCompaniesFromZkong()">
            {{ syncingCompanies() ? locale.t('companiesSyncingLocal') : locale.t('companiesSyncLocalButton') }}
          </button>
          <button class="btn-primary" (click)="openCreate()">+ {{ locale.t('companiesNewStore') }}</button>
        </div>
      </header>

      <div class="kpis">
        <article>
          <span>{{ locale.t('companiesStatTotal') }}</span>
          <strong>{{ stores().length }}</strong>
        </article>
        <article>
          <span>{{ locale.t('statusActive') }}</span>
          <strong>{{ activeStoresCount() }}</strong>
        </article>
        <article>
          <span>{{ locale.t('statusInactive') }}</span>
          <strong>{{ inactiveStoresCount() }}</strong>
        </article>
      </div>

      <div class="toolbar">
        <input class="search" type="search" [placeholder]="locale.t('companiesSearchPlaceholder')"
               (input)="searchQuery.set(getInputValue($event))" />
        <span class="count-info">{{ filteredStores().length }} {{ locale.t('companiesCountSuffix') }}</span>
      </div>

      @if (loading()) {
        <div class="state-msg">{{ locale.t('loading') }}</div>
      } @else if (error()) {
        <div class="state-msg error">{{ error() }}</div>
      } @else if (filteredStores().length === 0) {
        <div class="state-msg">{{ locale.t('companiesNotFound') }}</div>
      } @else {
        <div class="grid">
          @for (store of filteredStores(); track store.id) {
            <article class="card" [class.card--inactive]="!isStoreActive(store)">
              <div class="card-head">
                <div class="avatar">{{ (store.storeName || '?')[0].toUpperCase() }}</div>
                <div>
                  <strong class="card-name">{{ store.storeName }}</strong>
                  <span class="card-url">storeId: {{ store.storeId }}</span>
                </div>
                <span class="badge" [class.badge--active]="isStoreActive(store)" [class.badge--inactive]="!isStoreActive(store)">
                  {{ isStoreActive(store) ? locale.t('statusActive') : locale.t('statusInactive') }}
                </span>
              </div>

              <dl class="card-meta">
                <div><dt>{{ locale.t('fieldExternalStoreId') }}</dt><dd>{{ store.externalStoreId || '—' }}</dd></div>
                <div><dt>{{ locale.t('fieldContact') }}</dt><dd>{{ store.contacts || '—' }}</dd></div>
                <div><dt>{{ locale.t('fieldPhone') }}</dt><dd>{{ store.phone || '—' }}</dd></div>
                <div><dt>{{ locale.t('formEmail') }}</dt><dd>{{ store.mailbox || '—' }}</dd></div>
                <div><dt>{{ locale.t('fieldAddress') }}</dt><dd>{{ store.address || '—' }}</dd></div>
                <div><dt>{{ locale.t('fieldMerchant') }}</dt><dd>{{ store.merchantName || (store.merchantId ? 'ID ' + store.merchantId : '—') }}</dd></div>
                <div><dt>{{ locale.t('fieldCreated') }}</dt><dd>{{ store.createdTime ? (store.createdTime | slice:0:10) : '—' }}</dd></div>
                <div><dt>{{ locale.t('fieldLicenseActive') }}</dt><dd>{{ getLicenseEnabledText(store) }}</dd></div>
                <div><dt>{{ locale.t('fieldLicenseExpiration') }}</dt><dd>{{ getLicenseEndText(store) }}</dd></div>
                <div><dt>{{ locale.t('fieldComment') }}</dt><dd>{{ store.comment || '—' }}</dd></div>
              </dl>

              <div class="card-actions">
                <button class="btn-ghost" (click)="openEdit(store)">&#9998; {{ locale.t('formEdit') }}</button>
                <button class="btn-ghost" [disabled]="!hasLocalCompany(store)" (click)="openLicense(store)">{{ locale.t('companiesLicensesButton') }}</button>
                <button class="btn-ghost btn-danger" [disabled]="!isStoreActive(store)" (click)="deactivateStore(store)">
                  {{ locale.t('companiesDeactivateButton') }}
                </button>
              </div>
            </article>
          }
        </div>
      }
    </section>

    <app-drawer [open]="drawerOpen()" [title]="drawerTitle()" eyebrow="Store" (closed)="closeDrawer()">
      <form [formGroup]="form" (ngSubmit)="save()" class="form">
        <label class="field">
          <span>{{ locale.t('fieldStoreName') }}</span>
          <input formControlName="storeName" type="text" placeholder="Fast Price Centro" />
        </label>
        @if (drawerMode() === 'create') {
          <label class="field">
            <span>{{ locale.t('fieldDataCombination') }}</span>
            <select formControlName="dataCombination">
              <option [ngValue]="0">{{ locale.t('dataCombinationOption0') }}</option>
              <option [ngValue]="1">{{ locale.t('dataCombinationOption1') }}</option>
            </select>
          </label>
        }
        <label class="field">
          <span>{{ locale.t('fieldExternalStoreId') }}</span>
          <input formControlName="externalStoreId" type="text" placeholder="EXT-1001" />
        </label>
        <label class="field">
          <span>{{ locale.t('fieldContact') }}</span>
          <input formControlName="contacts" type="text" placeholder="Nombre responsable" />
        </label>
        <label class="field">
          <span>{{ locale.t('fieldPhone') }}</span>
          <input formControlName="phone" type="text" placeholder="+57 3000000000" />
        </label>
        <label class="field">
          <span>{{ locale.t('formEmail') }}</span>
          <input formControlName="mailbox" type="email" placeholder="store@dominio.com" />
        </label>
        <label class="field">
          <span>{{ locale.t('fieldAddress') }}</span>
          <input formControlName="address" type="text" placeholder="Direccion fisica" />
        </label>
        <label class="field">
          <span>{{ locale.t('fieldComment') }}</span>
          <textarea formControlName="comment" rows="3" placeholder="Notas internas"></textarea>
        </label>

        @if (formError()) { <p class="form-error">{{ formError() }}</p> }

        <div class="form-actions">
          <button type="button" class="btn-ghost" (click)="closeDrawer()">{{ locale.t('formCancel') }}</button>
          <button type="submit" class="btn-primary" [disabled]="form.invalid || saving()">
            {{ saving() ? locale.t('saving') : (drawerMode() === 'create' ? locale.t('formCreate') : locale.t('formSave')) }}
          </button>
        </div>
      </form>
    </app-drawer>

    <app-drawer [open]="licenseDrawerOpen()" [title]="locale.t('companiesLicensesTitle')" [eyebrow]="locale.t('companiesLicensesEyebrow')" (closed)="closeLicenseDrawer()">
      <form [formGroup]="licenseForm" (ngSubmit)="saveLicense()" class="form">
        <label class="field checkbox-field">
          <span>{{ locale.t('statusActive') }}</span>
          <input formControlName="activo" type="checkbox" />
        </label>
        <label class="field">
          <span>{{ locale.t('companyStartDate') }}</span>
          <input formControlName="fechaInicio" type="datetime-local" />
        </label>
        <label class="field">
          <span>{{ locale.t('companyEndDate') }}</span>
          <input formControlName="fechaExpiracion" type="datetime-local" />
        </label>

        @if (licenseDateRangeInvalid()) {
          <p class="form-error">{{ locale.t('licenseDateRangeError') }}</p>
        }

        @if (licenseFormError()) { <p class="form-error">{{ licenseFormError() }}</p> }

        <div class="form-actions">
          <button type="button" class="btn-ghost" (click)="closeLicenseDrawer()">{{ locale.t('formCancel') }}</button>
          <button type="submit" class="btn-primary" [disabled]="licenseSaving() || licenseDateRangeInvalid()">
            {{ licenseSaving() ? locale.t('saving') : locale.t('formSave') }}
          </button>
        </div>
      </form>
    </app-drawer>
  `,
  styles: `
    .page { display: grid; gap: 1rem; }
    .eyebrow { margin: 0; text-transform: uppercase; letter-spacing: 0.12em; color: #0fb3c8; font-size: 0.78rem; }
    h1 { margin: 0.2rem 0 0; }
    .page-header { display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 0.75rem; }
    .header-actions { display: flex; gap: 0.6rem; flex-wrap: wrap; justify-content: flex-end; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 0.65rem; }
    .kpis article { border: 1px solid #cad8e1; border-radius: 12px; padding: 0.65rem 0.85rem; background: linear-gradient(120deg, #f4fbff, #ffffff); }
    .kpis span { display: block; font-size: 0.74rem; text-transform: uppercase; letter-spacing: 0.08em; color: #526476; }
    .kpis strong { color: #0f2238; font-size: 1.35rem; }
    .toolbar { display: flex; align-items: center; gap: 0.75rem; }
    .search { flex: 1; max-width: 380px; border: 1px solid #cad8e1; border-radius: 10px; padding: 0.55rem 0.9rem; font: inherit; }
    .count-info { color: #536273; font-size: 0.85rem; }
    .state-msg { color: #536273; padding: 2rem; text-align: center; }
    .state-msg.error { color: #c53030; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(310px, 1fr)); gap: 1rem; }
    .card { border: 1px solid #cad8e1; border-radius: 14px; padding: 1.1rem; background: #f8fbfd; display: flex; flex-direction: column; gap: 0.85rem; transition: box-shadow 160ms; }
    .card:hover { box-shadow: 0 4px 16px rgba(8,22,39,0.08); }
    .card--inactive { opacity: 0.72; border-style: dashed; }
    .card-head { display: flex; align-items: flex-start; gap: 0.75rem; }
    .avatar { width: 40px; height: 40px; min-width: 40px; border-radius: 10px; background: linear-gradient(140deg, #0f2238, #0fb3c8); color: white; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 1.1rem; }
    .card-name { display: block; font-size: 1rem; color: #0f2238; }
    .card-url { display: block; font-size: 0.78rem; color: #0fb3c8; }
    .badge { margin-left: auto; border-radius: 20px; padding: 0.2rem 0.7rem; font-size: 0.72rem; font-weight: 700; }
    .badge--active { background: #dcf5e9; color: #1a6b3a; }
    .badge--inactive { background: #fde9e9; color: #a01919; }
    .card-meta { display: grid; grid-template-columns: 1fr 1fr; gap: 0.4rem 0.5rem; margin: 0; font-size: 0.83rem; }
    .card-meta > div { display: flex; flex-direction: column; }
    dt { color: #536273; font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.06em; }
    dd { margin: 0; color: #0f2238; font-weight: 600; }
    .card-actions { display: flex; gap: 0.5rem; margin-top: auto; }
    .btn-primary { border: 0; border-radius: 10px; padding: 0.7rem 1.2rem; background: linear-gradient(120deg, #0f2238, #0fb3c8); color: white; font: inherit; font-weight: 700; cursor: pointer; }
    .btn-primary:disabled { opacity: 0.55; cursor: not-allowed; }
    .btn-ghost { border: 1px solid #cad8e1; border-radius: 10px; padding: 0.55rem 0.9rem; background: white; font: inherit; cursor: pointer; color: #0f2238; }
    .btn-ghost:hover { background: #f0f6fa; }
    .btn-danger { border-color: #f0c0c0; color: #a01919; }
    .btn-danger:hover { background: #fde9e9; }
    .btn-danger:disabled { opacity: 0.45; cursor: not-allowed; }
    .form { display: flex; flex-direction: column; gap: 1rem; }
    .field { display: flex; flex-direction: column; gap: 0.35rem; font-weight: 600; color: #0f2238; font-size: 0.9rem; }
    .field input, .field select, .field textarea { border: 1px solid #cad8e1; border-radius: 10px; padding: 0.7rem 0.9rem; font: inherit; }
    .field textarea { resize: vertical; min-height: 80px; }
    .checkbox-field { display: flex; flex-direction: row; align-items: center; justify-content: space-between; }
    .checkbox-field input { width: 18px; height: 18px; }
    .form-error { color: #c53030; font-size: 0.85rem; margin: 0; }
    .form-actions { display: flex; justify-content: flex-end; gap: 0.75rem; margin-top: 0.5rem; }
  `
})
export class CompaniesPageComponent implements OnInit {
  protected readonly locale = inject(LocalizationService);
  private readonly zkongStoreService = inject(ZkongStoreAdminService);
  private readonly empresaService = inject(EmpresaService);
  private readonly fb = inject(FormBuilder);

  protected readonly stores = signal<ZkongStore[]>([]);
  protected readonly companies = signal<Empresa[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly searchQuery = signal('');
  protected readonly drawerOpen = signal(false);
  protected readonly drawerMode = signal<'create' | 'edit'>('create');
  protected readonly editingId = signal<number | null>(null);
  protected readonly saving = signal(false);
  protected readonly syncingCompanies = signal(false);
  protected readonly formError = signal('');
  protected readonly licenseDrawerOpen = signal(false);
  protected readonly licenseSaving = signal(false);
  protected readonly licenseFormError = signal('');
  protected readonly editingLicenseCompanyId = signal<string | null>(null);

  private readonly companyByStoreId = computed(() => {
    const map = new Map<string, Empresa>();
    for (const company of this.companies()) {
      const key = company.zkongStoreId !== null && company.zkongStoreId !== undefined ? String(company.zkongStoreId) : null;
      if (!key) {
        continue;
      }

      map.set(key, company);
    }

    return map;
  });

  protected readonly filteredStores = computed(() => {
    const q = this.searchQuery().toLowerCase();
    if (!q) {
      return this.stores();
    }

    return this.stores().filter((store) => {
      const storeIdText = String(store.storeId || '').toLowerCase();
      return (
        store.storeName.toLowerCase().includes(q) ||
        (store.externalStoreId || '').toLowerCase().includes(q) ||
        storeIdText.includes(q)
      );
    });
  });

  protected readonly activeStoresCount = computed(() => this.stores().filter((store) => this.isStoreActive(store)).length);
  protected readonly inactiveStoresCount = computed(() => this.stores().filter((store) => !this.isStoreActive(store)).length);

  protected readonly drawerTitle = computed(() =>
    this.drawerMode() === 'create' ? this.locale.t('companiesDrawerTitleCreate') : this.locale.t('companiesDrawerTitleEdit')
  );

  protected readonly form = this.fb.group({
    storeName: ['', [Validators.required, Validators.minLength(2)]],
    dataCombination: [0 as 0 | 1],
    externalStoreId: [''],
    contacts: [''],
    phone: [''],
    mailbox: [''],
    address: [''],
    comment: ['']
  });

  protected readonly licenseForm = this.fb.group({
    activo: [true],
    fechaInicio: [''],
    fechaExpiracion: ['']
  });

  protected readonly licenseDateRangeInvalid = computed(() => {
    const raw = this.licenseForm.getRawValue();
    const startIso = this.toIsoOrNull(raw.fechaInicio || null);
    const endIso = this.toIsoOrNull(raw.fechaExpiracion || null);

    if (!startIso || !endIso) {
      return false;
    }

    return new Date(endIso).getTime() < new Date(startIso).getTime();
  });

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      const [stores, companies] = await Promise.all([
        this.zkongStoreService.list(),
        this.empresaService.list()
      ]);
      this.stores.set(stores.sort((a, b) => a.storeName.localeCompare(b.storeName)));
      this.companies.set(companies);
    } catch {
      this.error.set(this.locale.t('companiesLoadStoresError'));
    } finally {
      this.loading.set(false);
    }
  }

  protected hasLocalCompany(store: ZkongStore): boolean {
    return this.companyByStoreId().has(String(store.storeId));
  }

  protected getLicenseEnabledText(store: ZkongStore): string {
    const company = this.companyByStoreId().get(String(store.storeId));
    if (!company) {
      return this.locale.t('companiesNotSyncedLocally');
    }

    return company.activo ? this.locale.t('fieldYes') : this.locale.t('fieldNo');
  }

  protected getLicenseEndText(store: ZkongStore): string {
    const company = this.companyByStoreId().get(String(store.storeId));
    if (!company) {
      return '—';
    }

    return company.fechaExpiracion ? company.fechaExpiracion.slice(0, 10) : '—';
  }

  protected isStoreActive(store: ZkongStore): boolean {
    return Number(store.status) === 1;
  }

  protected getInputValue(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected openCreate(): void {
    this.drawerMode.set('create');
    this.editingId.set(null);
    this.form.reset({
      storeName: '',
      dataCombination: 0,
      externalStoreId: '',
      contacts: '',
      phone: '',
      mailbox: '',
      address: '',
      comment: ''
    });
    this.formError.set('');
    this.drawerOpen.set(true);
  }

  protected openEdit(store: ZkongStore): void {
    this.drawerMode.set('edit');
    this.editingId.set(store.id);
    this.form.reset({
      storeName: store.storeName,
      dataCombination: 0,
      externalStoreId: store.externalStoreId || '',
      contacts: store.contacts || '',
      phone: store.phone || '',
      mailbox: store.mailbox || '',
      address: store.address || '',
      comment: store.comment || ''
    });
    this.formError.set('');
    this.drawerOpen.set(true);
  }

  protected closeDrawer(): void {
    this.drawerOpen.set(false);
  }

  protected openLicense(store: ZkongStore): void {
    const company = this.companyByStoreId().get(String(store.storeId));
    if (!company) {
      this.error.set(this.locale.t('companiesLicenseNotSynced'));
      return;
    }

    this.editingLicenseCompanyId.set(company.id);
    this.licenseForm.reset({
      activo: company.activo,
      fechaInicio: this.toDateTimeLocal(company.fechaInicio),
      fechaExpiracion: this.toDateTimeLocal(company.fechaExpiracion)
    });
    this.licenseFormError.set('');
    this.licenseDrawerOpen.set(true);
  }

  protected closeLicenseDrawer(): void {
    this.licenseDrawerOpen.set(false);
    this.editingLicenseCompanyId.set(null);
  }

  protected async deactivateStore(store: ZkongStore): Promise<void> {
    if (!this.isStoreActive(store)) {
      return;
    }

    const confirmed = typeof window !== 'undefined'
      ? window.confirm(this.locale.t('companiesDeactivateConfirm', { name: store.storeName }))
      : true;

    if (!confirmed) {
      return;
    }

    try {
      const updated = await this.zkongStoreService.deactivate(store.id);
      this.stores.update((list) => list.map((item) => (item.id === updated.id ? updated : item)));
    } catch {
      this.error.set(this.locale.t('companiesDeactivateError'));
    }
  }

  protected async syncCompaniesFromZkong(): Promise<void> {
    this.syncingCompanies.set(true);
    this.error.set('');

    try {
      const result = await this.zkongStoreService.syncLocalCompaniesFromZkong();
      this.stores.set(result.stores.sort((a, b) => a.storeName.localeCompare(b.storeName)));
      this.companies.set(await this.empresaService.list());
    } catch {
      this.error.set(this.locale.t('companiesSyncCompaniesError'));
    } finally {
      this.syncingCompanies.set(false);
    }
  }

  private toNullableString(value: string | null | undefined): string | null {
    if (value === null || value === undefined) {
      return null;
    }

    const trimmed = String(value).trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  private toDateTimeLocal(value: string | null | undefined): string {
    if (!value) {
      return '';
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return '';
    }

    const pad = (n: number) => String(n).padStart(2, '0');
    const yyyy = date.getFullYear();
    const mm = pad(date.getMonth() + 1);
    const dd = pad(date.getDate());
    const hh = pad(date.getHours());
    const mi = pad(date.getMinutes());
    return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
  }

  private toIsoOrNull(value: string | null | undefined): string | null {
    if (!value) {
      return null;
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return null;
    }

    return date.toISOString();
  }

  private extractErrorMessage(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse && err.status === 0) {
      return 'No fue posible conectar con el servidor. Revisa tu red e intenta nuevamente.';
    }

    const payload = this.extractPayload(err);
    const message = this.pickMessage(payload) ?? this.pickMessage(err);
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

  protected async save(): Promise<void> {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.saving.set(true);
    this.formError.set('');

    const raw = this.form.getRawValue();

    try {
      if (this.drawerMode() === 'create') {
        const payload: ZkongStoreCreatePayload = {
          storeName: String(raw.storeName || '').trim(),
          dataCombination: raw.dataCombination === 1 ? 1 : 0,
          externalStoreId: this.toNullableString(raw.externalStoreId),
          contacts: this.toNullableString(raw.contacts),
          phone: this.toNullableString(raw.phone),
          mailbox: this.toNullableString(raw.mailbox),
          address: this.toNullableString(raw.address),
          comment: this.toNullableString(raw.comment)
        };

        const created = await this.zkongStoreService.create(payload);
        this.stores.update((list) => [...list, created].sort((a, b) => a.storeName.localeCompare(b.storeName)));
      } else {
        const editingId = this.editingId();
        if (editingId === null) {
          this.formError.set('No se encontró la store a editar.');
          return;
        }

        const payload: ZkongStoreUpdatePayload = {
          storeName: String(raw.storeName || '').trim(),
          externalStoreId: this.toNullableString(raw.externalStoreId),
          contacts: this.toNullableString(raw.contacts),
          phone: this.toNullableString(raw.phone),
          mailbox: this.toNullableString(raw.mailbox),
          address: this.toNullableString(raw.address),
          comment: this.toNullableString(raw.comment)
        };

        const updated = await this.zkongStoreService.update(editingId, payload);
        this.stores.update((list) => list.map((item) => (item.id === updated.id ? updated : item)));
      }
      this.closeDrawer();
      await this.load();
    } catch (err: unknown) {
      this.formError.set(this.extractErrorMessage(err, 'No fue posible guardar la store.'));
    } finally {
      this.saving.set(false);
    }
  }

  protected async saveLicense(): Promise<void> {
    const companyId = this.editingLicenseCompanyId();
    if (!companyId) {
      this.licenseFormError.set('No se encontro la empresa local a editar.');
      return;
    }

    const raw = this.licenseForm.getRawValue();
    const fechaInicio = this.toIsoOrNull(raw.fechaInicio || null);
    const fechaExpiracion = this.toIsoOrNull(raw.fechaExpiracion || null);

    if (raw.fechaInicio && !fechaInicio) {
      this.licenseFormError.set('Fecha inicio invalida.');
      return;
    }

    if (raw.fechaExpiracion && !fechaExpiracion) {
      this.licenseFormError.set('Fecha expiracion invalida.');
      return;
    }

    if (fechaInicio && fechaExpiracion && new Date(fechaExpiracion).getTime() < new Date(fechaInicio).getTime()) {
      this.licenseFormError.set('La fecha de expiracion no puede ser menor que la fecha de inicio.');
      return;
    }

    this.licenseSaving.set(true);
    this.licenseFormError.set('');

    try {
      const updated = await this.empresaService.update(companyId, {
        activo: raw.activo ? true : false,
        fechaInicio,
        fechaExpiracion
      });

      this.companies.update((list) => list.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)));
      this.closeLicenseDrawer();
    } catch (err: unknown) {
      this.licenseFormError.set(this.extractErrorMessage(err, 'No fue posible guardar licencias.'));
    } finally {
      this.licenseSaving.set(false);
    }
  }
}
