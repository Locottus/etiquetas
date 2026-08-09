import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { SlicePipe } from '@angular/common';

import { LocalizationService } from '../core/services/localization.service';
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
          <p class="eyebrow">{{ locale.t('companiesEyebrow') }}</p>
          <h1>{{ locale.t('companiesTitle') }}</h1>
        </div>
        <button class="btn-primary" (click)="openCreate()">+ {{ locale.t('companiesNew') }}</button>
      </header>

      <div class="toolbar">
        <input class="search" type="search" [placeholder]="locale.t('companiesSearch')"
               (input)="searchQuery.set(getInputValue($event))" />
        <span class="count-info">{{ filteredCompanies().length }} {{ locale.t('companiesTitle') }}</span>
      </div>

      @if (loading()) {
        <div class="state-msg">{{ locale.t('loading') }}</div>
      } @else if (error()) {
        <div class="state-msg error">{{ error() }}</div>
      } @else if (filteredCompanies().length === 0) {
        <div class="state-msg">{{ locale.t('companiesEmpty') }}</div>
      } @else {
        <div class="grid">
          @for (c of filteredCompanies(); track c.id) {
            <article class="card" [class.card--inactive]="!c.activo">
              <div class="card-head">
                <div class="avatar">{{ c.nombre[0].toUpperCase() }}</div>
                <div>
                  <strong class="card-name">{{ c.nombre }}</strong>
                  @if (c.paginaWeb) { <a class="card-url" [href]="'https://' + c.paginaWeb" target="_blank" rel="noopener">{{ c.paginaWeb }}</a> }
                </div>
                <span class="badge" [class.badge--active]="c.activo" [class.badge--inactive]="!c.activo">
                  {{ c.activo ? locale.t('statusActive') : locale.t('statusInactive') }}
                </span>
              </div>

              <dl class="card-meta">
                <div><dt>{{ locale.t('companyAddress') }}</dt><dd>{{ c.direccion }}</dd></div>
                <div><dt>{{ locale.t('companyPhone') }}</dt><dd>{{ c.telefono }}</dd></div>
                <div><dt>{{ locale.t('companyUsers') }}</dt><dd><strong>{{ c.totalUsuarios ?? 0 }}</strong></dd></div>
                @if (c.fechaInicio) { <div><dt>{{ locale.t('companyStartDate') }}</dt><dd>{{ c.fechaInicio | slice:0:10 }}</dd></div> }
                @if (c.fechaExpiracion) { <div><dt>{{ locale.t('companyEndDate') }}</dt><dd>{{ c.fechaExpiracion | slice:0:10 }}</dd></div> }
              </dl>

              <div class="card-actions">
                <button class="btn-ghost" (click)="openEdit(c)">&#9998; {{ locale.t('formEdit') }}</button>
                <button class="btn-ghost" [class.btn-danger]="c.activo" (click)="toggleActive(c)">
                  {{ c.activo ? locale.t('companyDeactivate') : locale.t('companyActivate') }}
                </button>
              </div>
            </article>
          }
        </div>
      }
    </section>

    <app-drawer [open]="drawerOpen()" [title]="drawerTitle()" [eyebrow]="locale.t('companiesEyebrow')" (closed)="closeDrawer()">
      <form [formGroup]="form" (ngSubmit)="save()" class="form">
        <label class="field">
          <span>{{ locale.t('companyName') }} *</span>
          <input formControlName="nombre" type="text" [placeholder]="locale.t('companyName')" />
        </label>
        <label class="field">
          <span>{{ locale.t('companyAddress') }} *</span>
          <input formControlName="direccion" type="text" [placeholder]="locale.t('companyAddress')" />
        </label>
        <label class="field">
          <span>{{ locale.t('companyPhone') }} *</span>
          <input formControlName="telefono" type="text" [placeholder]="locale.t('companyPhone')" />
        </label>
        <label class="field">
          <span>{{ locale.t('companyWebsite') }}</span>
          <input formControlName="paginaWeb" type="text" placeholder="ejemplo.com" />
        </label>
        <div class="field-row">
          <label class="field">
            <span>{{ locale.t('companyStartDate') }}</span>
            <input formControlName="fechaInicio" type="date" />
          </label>
          <label class="field">
            <span>{{ locale.t('companyEndDate') }}</span>
            <input formControlName="fechaExpiracion" type="date" />
          </label>
        </div>
        <label class="toggle-field">
          <input formControlName="activo" type="checkbox" />
          <span>{{ locale.t('statusActive') }}</span>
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
  `,
  styles: `
    .page { display: grid; gap: 1rem; }
    .eyebrow { margin: 0; text-transform: uppercase; letter-spacing: 0.12em; color: #0fb3c8; font-size: 0.78rem; }
    h1 { margin: 0.2rem 0 0; }
    .page-header { display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 0.75rem; }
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
    .card-url { display: block; font-size: 0.78rem; color: #0fb3c8; text-decoration: none; }
    .card-url:hover { text-decoration: underline; }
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
    .form { display: flex; flex-direction: column; gap: 1rem; }
    .field { display: flex; flex-direction: column; gap: 0.35rem; font-weight: 600; color: #0f2238; font-size: 0.9rem; }
    .field input, .field select { border: 1px solid #cad8e1; border-radius: 10px; padding: 0.7rem 0.9rem; font: inherit; }
    .field-row { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }
    .toggle-field { display: flex; align-items: center; gap: 0.6rem; font-weight: 600; color: #0f2238; cursor: pointer; }
    .toggle-field input { width: 1.1rem; height: 1.1rem; cursor: pointer; accent-color: #0fb3c8; }
    .form-error { color: #c53030; font-size: 0.85rem; margin: 0; }
    .form-actions { display: flex; justify-content: flex-end; gap: 0.75rem; margin-top: 0.5rem; }
  `
})
export class CompaniesPageComponent implements OnInit {
  protected readonly locale = inject(LocalizationService);
  private readonly empresaService = inject(EmpresaService);
  private readonly fb = inject(FormBuilder);

  protected readonly companies = signal<Empresa[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly searchQuery = signal('');
  protected readonly drawerOpen = signal(false);
  protected readonly drawerMode = signal<'create' | 'edit'>('create');
  protected readonly editingId = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly formError = signal('');

  protected readonly filteredCompanies = computed(() => {
    const q = this.searchQuery().toLowerCase();
    return q
      ? this.companies().filter((c) => c.nombre.toLowerCase().includes(q) || c.direccion.toLowerCase().includes(q))
      : this.companies();
  });

  protected readonly drawerTitle = computed(() =>
    this.drawerMode() === 'create' ? this.locale.t('companiesNew') : this.locale.t('companiesEdit')
  );

  protected readonly form = this.fb.group({
    nombre: ['', [Validators.required, Validators.minLength(2)]],
    direccion: ['', [Validators.required, Validators.minLength(2)]],
    telefono: ['', [Validators.required, Validators.minLength(5)]],
    paginaWeb: [''],
    activo: [true],
    fechaInicio: [''],
    fechaExpiracion: ['']
  });

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      this.companies.set(await this.empresaService.list());
    } catch {
      this.error.set('Error loading companies');
    } finally {
      this.loading.set(false);
    }
  }

  protected getInputValue(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected openCreate(): void {
    this.drawerMode.set('create');
    this.editingId.set(null);
    this.form.reset({ activo: true });
    this.formError.set('');
    this.drawerOpen.set(true);
  }

  protected openEdit(company: Empresa): void {
    this.drawerMode.set('edit');
    this.editingId.set(company.id);
    this.form.reset({
      nombre: company.nombre,
      direccion: company.direccion,
      telefono: company.telefono,
      paginaWeb: company.paginaWeb ?? '',
      activo: company.activo,
      fechaInicio: company.fechaInicio ? company.fechaInicio.slice(0, 10) : '',
      fechaExpiracion: company.fechaExpiracion ? company.fechaExpiracion.slice(0, 10) : ''
    });
    this.formError.set('');
    this.drawerOpen.set(true);
  }

  protected closeDrawer(): void {
    this.drawerOpen.set(false);
  }

  protected async toggleActive(company: Empresa): Promise<void> {
    try {
      const updated = await this.empresaService.update(company.id, { activo: !company.activo });
      this.companies.update((list) => list.map((c) => (c.id === updated.id ? { ...c, activo: updated.activo } : c)));
    } catch {
      this.error.set('Error updating company');
    }
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.saving.set(true);
    this.formError.set('');

    const raw = this.form.getRawValue();
    const payload = {
      nombre: raw.nombre!,
      direccion: raw.direccion!,
      telefono: raw.telefono!,
      paginaWeb: raw.paginaWeb || null,
      activo: raw.activo ?? true,
      fechaInicio: raw.fechaInicio ? new Date(raw.fechaInicio).toISOString() : null,
      fechaExpiracion: raw.fechaExpiracion ? new Date(raw.fechaExpiracion).toISOString() : null
    };

    try {
      if (this.drawerMode() === 'create') {
        const created = await this.empresaService.create(payload);
        this.companies.update((list) => [...list, { ...created, totalUsuarios: 0 }].sort((a, b) => a.nombre.localeCompare(b.nombre)));
      } else {
        const updated = await this.empresaService.update(this.editingId()!, payload);
        this.companies.update((list) => list.map((c) => (c.id === updated.id ? { ...updated, totalUsuarios: c.totalUsuarios } : c)));
      }
      this.closeDrawer();
    } catch (err: unknown) {
      const msg = err && typeof err === 'object' && 'error' in err && (err as { error?: { message?: string } }).error?.message;
      this.formError.set(typeof msg === 'string' ? msg : 'Error saving company');
    } finally {
      this.saving.set(false);
    }
  }
}
