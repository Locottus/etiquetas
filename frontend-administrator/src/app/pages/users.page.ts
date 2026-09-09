import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';

import { LocalizationService } from '../core/services/localization.service';
import { EmpresaService, Empresa } from '../core/services/empresa.service';
import { UsersAdminService, AdminUser, TipoUsuario } from '../core/services/users-admin.service';
import { DrawerComponent } from '../shared/drawer.component';

@Component({
  selector: 'app-users-page',
  standalone: true,
  imports: [ReactiveFormsModule, DrawerComponent],
  template: `
    <section class="page">
      <header class="page-header">
        <div>
          <p class="eyebrow">{{ locale.t('usersEyebrow') }}</p>
          <h1>{{ locale.t('usersTitle') }}</h1>
        </div>
        <button class="btn-primary" (click)="openCreate()">+ {{ locale.t('usersNew') }}</button>
      </header>

      <div class="workspace">
        <!-- Company filter panel -->
        <aside class="company-panel">
          <div class="panel-title">{{ locale.t('companyName') }}</div>
          <ul class="company-list" role="listbox" [attr.aria-label]="locale.t('companyName')">
            <li class="company-item" [class.company-item--active]="selectedCompanyId() === null"
                (click)="selectCompany(null)" role="option">
              <span>{{ locale.t('usersAllCompanies') }}</span>
              <span class="count-badge">{{ totalUsers() }}</span>
            </li>
            @for (c of companies(); track c.id) {
              <li class="company-item" [class.company-item--active]="selectedCompanyId() === c.id"
                  (click)="selectCompany(c.id)" role="option">
                <div class="company-item-info">
                  <span class="company-dot" [class.company-dot--inactive]="!c.activo"></span>
                  <span>{{ c.nombre }}</span>
                </div>
                <span class="count-badge">{{ c.totalUsuarios ?? 0 }}</span>
              </li>
            }
          </ul>
        </aside>

        <!-- User list panel -->
        <div class="user-panel">
          <div class="panel-toolbar">
            <input class="search" type="search" [placeholder]="locale.t('usersSearch')"
                   (input)="searchQuery.set(getInputValue($event))" />
            @if (selectedCompanyId()) {
              <span class="filter-tag">
                {{ selectedCompanyName() }}
                <button class="filter-clear" (click)="selectCompany(null)" aria-label="Clear filter">✕</button>
              </span>
            }
          </div>

          @if (pageMessage()) {
            <div class="api-feedback" [class.api-feedback--success]="pageMessage()!.type === 'success'" [class.api-feedback--error]="pageMessage()!.type === 'error'">
              {{ pageMessage()!.text }}
            </div>
          }

          @if (loading()) {
            <div class="table-state">{{ locale.t('loading') }}</div>
          } @else if (error()) {
            <div class="table-state error">{{ error() }}</div>
          } @else if (filteredUsers().length === 0) {
            <div class="table-state">{{ locale.t('usersEmpty') }}</div>
          } @else {
            <div class="table-wrap">
              <table class="user-table" aria-label="Users">
                <thead>
                  <tr>
                    <th>{{ locale.t('formEmail') }}</th>
                    <th>{{ locale.t('formRole') }}</th>
                    <th>{{ locale.t('formCompany') }}</th>
                    <th>{{ locale.t('formAdmin') }}</th>
                    <th>{{ locale.t('statusActive') }}</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  @for (u of filteredUsers(); track u.id) {
                    <tr>
                      <td class="user-cell">
                        <div class="avatar">{{ u.usuario[0].toUpperCase() }}</div>
                        <span>{{ u.usuario }}</span>
                      </td>
                      <td>{{ u.tipoUsuarioDescripcion }}</td>
                      <td>{{ u.empresaNombre ?? '—' }}</td>
                      <td>
                        @if (u.esAdministrador) {
                          <span class="badge badge--admin">Admin</span>
                        }
                      </td>
                      <td>
                        <span class="badge" [class.badge--active]="u.activo" [class.badge--inactive]="!u.activo">
                          {{ u.activo ? locale.t('statusActive') : locale.t('statusInactive') }}
                        </span>
                      </td>
                      <td class="action-cell">
                        <button class="action-btn" (click)="openEdit(u)" [title]="locale.t('formEdit')">&#9998;</button>
                        <button class="action-btn" (click)="openPasswordReset(u)" [title]="locale.t('formResetPassword')">&#128273;</button>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </div>
      </div>
    </section>

    <!-- User create/edit drawer -->
    <app-drawer [open]="drawerOpen()" [title]="drawerTitle()" [eyebrow]="locale.t('usersEyebrow')" (closed)="closeDrawer()">
      <form [formGroup]="userForm" (ngSubmit)="saveUser()" class="form">
        <label class="field">
          <span>{{ locale.t('formEmail') }} *</span>
          <input formControlName="usuario" type="email" placeholder="usuario@empresa.com" [attr.readonly]="drawerMode() === 'edit' || null" />
        </label>
        @if (drawerMode() === 'create') {
          <label class="field">
            <span>{{ locale.t('formPassword') }} *</span>
            <input formControlName="password" type="password" placeholder="Min. 8 caracteres" />
          </label>
        }
        <label class="field">
          <span>{{ locale.t('formRole') }} *</span>
          <select formControlName="tipoUsuarioDescripcion">
            <option value="">— {{ locale.t('formRole') }} —</option>
            @for (t of tipoUsuarios(); track t.id) {
              <option [value]="t.descripcion">{{ t.descripcion }}</option>
            }
          </select>
        </label>
        <label class="field">
          <span>{{ locale.t('formCompany') }}</span>
          <select formControlName="empresaId">
            <option [value]="null">— Sin empresa —</option>
            @for (c of companies(); track c.id) {
              <option [value]="c.id">{{ c.nombre }}</option>
            }
          </select>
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
        <div class="toggles">
          <label class="toggle-field">
            <input formControlName="activo" type="checkbox" />
            <span>{{ locale.t('statusActive') }}</span>
          </label>
          <label class="toggle-field">
            <input formControlName="esAdministrador" type="checkbox" />
            <span>{{ locale.t('formAdmin') }}</span>
          </label>
        </div>
        @if (formError()) { <p class="form-error">{{ formError() }}</p> }
        <div class="form-actions">
          <button type="button" class="btn-ghost" (click)="closeDrawer()">{{ locale.t('formCancel') }}</button>
          <button type="submit" class="btn-primary" [disabled]="userForm.invalid || saving()">
            {{ saving() ? locale.t('saving') : (drawerMode() === 'create' ? locale.t('formCreate') : locale.t('formSave')) }}
          </button>
        </div>
      </form>
    </app-drawer>

    <!-- Password reset drawer -->
    <app-drawer [open]="pwDrawerOpen()" [title]="locale.t('formResetPassword')" [eyebrow]="locale.t('usersEyebrow')" (closed)="closePwDrawer()">
      <p class="pw-target">{{ locale.t('formEmail') }}: <strong>{{ pwTargetUser()?.usuario }}</strong></p>
      <form [formGroup]="pwForm" (ngSubmit)="savePassword()" class="form">
        <label class="field">
          <span>{{ locale.t('formNewPassword') }} *</span>
          <input formControlName="newPassword" type="password" placeholder="Min. 8 caracteres" />
        </label>
        @if (pwError()) { <p class="form-error">{{ pwError() }}</p> }
        <div class="form-actions">
          <button type="button" class="btn-ghost" (click)="closePwDrawer()">{{ locale.t('formCancel') }}</button>
          <button type="submit" class="btn-primary" [disabled]="pwForm.invalid || saving()">
            {{ saving() ? locale.t('saving') : locale.t('formSavePassword') }}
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
    .workspace { display: grid; grid-template-columns: 240px 1fr; gap: 1rem; min-height: 420px; }
    .company-panel { border: 1px solid #cad8e1; border-radius: 14px; background: white; overflow: hidden; display: flex; flex-direction: column; }
    .panel-title { padding: 0.75rem 1rem; font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.1em; color: #536273; font-weight: 700; border-bottom: 1px solid #edf3f7; background: #f8fbfd; }
    .company-list { list-style: none; margin: 0; padding: 0; overflow-y: auto; flex: 1; }
    .company-item { display: flex; justify-content: space-between; align-items: center; padding: 0.7rem 1rem; cursor: pointer; border-bottom: 1px solid #f0f6fa; gap: 0.5rem; font-size: 0.88rem; }
    .company-item:hover { background: rgba(15,179,200,0.06); }
    .company-item--active { background: rgba(15,179,200,0.12); border-right: 3px solid #0fb3c8; font-weight: 600; color: #0f2238; }
    .company-item-info { display: flex; align-items: center; gap: 0.5rem; min-width: 0; }
    .company-item-info span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .company-dot { width: 8px; height: 8px; min-width: 8px; border-radius: 50%; background: #2b9f5a; }
    .company-dot--inactive { background: #cad8e1; }
    .count-badge { background: #e2eff6; border-radius: 20px; padding: 0.15rem 0.55rem; font-size: 0.72rem; font-weight: 700; color: #0f2238; min-width: 24px; text-align: center; flex-shrink: 0; }
    .user-panel { border: 1px solid #cad8e1; border-radius: 14px; overflow: hidden; display: flex; flex-direction: column; background: white; }
    .panel-toolbar { display: flex; gap: 0.75rem; align-items: center; padding: 0.85rem 1rem; border-bottom: 1px solid #cad8e1; background: #f8fbfd; flex-wrap: wrap; }
    .api-feedback { margin: 0.85rem 1rem 0; padding: 0.6rem 0.8rem; border-radius: 10px; font-size: 0.84rem; font-weight: 600; }
    .api-feedback--success { background: #e8f8ee; border: 1px solid #bfe8cf; color: #1b6f44; }
    .api-feedback--error { background: #fde9e9; border: 1px solid #f5c2c2; color: #9d2020; }
    .search { flex: 1; min-width: 160px; border: 1px solid #cad8e1; border-radius: 8px; padding: 0.5rem 0.75rem; font: inherit; font-size: 0.88rem; }
    .filter-tag { display: flex; align-items: center; gap: 0.4rem; background: rgba(15,179,200,0.12); border: 1px solid rgba(15,179,200,0.4); border-radius: 20px; padding: 0.25rem 0.6rem; font-size: 0.8rem; color: #0f2238; font-weight: 600; }
    .filter-clear { border: 0; background: none; cursor: pointer; color: #536273; padding: 0; line-height: 1; font-size: 0.75rem; }
    .table-state { color: #536273; padding: 2.5rem; text-align: center; }
    .table-state.error { color: #c53030; }
    .table-wrap { overflow-x: auto; flex: 1; }
    .user-table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
    .user-table thead { background: #f0f6fa; }
    .user-table th { text-align: left; padding: 0.65rem 1rem; font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em; color: #536273; font-weight: 700; white-space: nowrap; }
    .user-table td { padding: 0.7rem 1rem; border-top: 1px solid #f0f6fa; vertical-align: middle; }
    .user-table tbody tr:hover { background: #f8fbfd; }
    .user-cell { display: flex; align-items: center; gap: 0.6rem; }
    .avatar { width: 32px; height: 32px; min-width: 32px; border-radius: 50%; background: linear-gradient(140deg, #0f2238, #0fb3c8); color: white; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 0.8rem; }
    .badge { border-radius: 20px; padding: 0.2rem 0.65rem; font-size: 0.72rem; font-weight: 700; }
    .badge--active { background: #dcf5e9; color: #1a6b3a; }
    .badge--inactive { background: #fde9e9; color: #a01919; }
    .badge--admin { background: #e8e3fb; color: #4a2f9e; }
    .action-cell { display: flex; gap: 0.4rem; }
    .action-btn { border: 1px solid #cad8e1; border-radius: 8px; padding: 0.35rem 0.55rem; cursor: pointer; background: white; color: #536273; font-size: 0.9rem; line-height: 1; }
    .action-btn:hover { background: #f0f6fa; color: #0f2238; border-color: #0fb3c8; }
    .btn-primary { border: 0; border-radius: 10px; padding: 0.7rem 1.2rem; background: linear-gradient(120deg, #0f2238, #0fb3c8); color: white; font: inherit; font-weight: 700; cursor: pointer; }
    .btn-primary:disabled { opacity: 0.55; cursor: not-allowed; }
    .btn-ghost { border: 1px solid #cad8e1; border-radius: 10px; padding: 0.55rem 0.9rem; background: white; font: inherit; cursor: pointer; color: #0f2238; }
    .btn-ghost:hover { background: #f0f6fa; }
    .form { display: flex; flex-direction: column; gap: 1rem; }
    .field { display: flex; flex-direction: column; gap: 0.35rem; font-weight: 600; color: #0f2238; font-size: 0.9rem; }
    .field input, .field select { border: 1px solid #cad8e1; border-radius: 10px; padding: 0.7rem 0.9rem; font: inherit; }
    .field input[readonly] { background: #f8fbfd; color: #536273; cursor: not-allowed; }
    .field-row { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }
    .toggles { display: flex; gap: 1.5rem; flex-wrap: wrap; }
    .toggle-field { display: flex; align-items: center; gap: 0.6rem; font-weight: 600; color: #0f2238; cursor: pointer; font-size: 0.9rem; }
    .toggle-field input { width: 1.1rem; height: 1.1rem; cursor: pointer; accent-color: #0fb3c8; }
    .form-error { color: #c53030; font-size: 0.85rem; margin: 0; }
    .form-actions { display: flex; justify-content: flex-end; gap: 0.75rem; margin-top: 0.5rem; }
    .pw-target { margin: 0; color: #536273; font-size: 0.9rem; }
    .pw-target strong { color: #0f2238; }
    @media (max-width: 860px) {
      .workspace { grid-template-columns: 1fr; }
      .company-panel { max-height: 220px; }
    }
  `
})
export class UsersPageComponent implements OnInit {
  protected readonly locale = inject(LocalizationService);
  private readonly empresaService = inject(EmpresaService);
  private readonly usersService = inject(UsersAdminService);
  private readonly fb = inject(FormBuilder);

  protected readonly companies = signal<Empresa[]>([]);
  protected readonly users = signal<AdminUser[]>([]);
  protected readonly tipoUsuarios = signal<TipoUsuario[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly pageMessage = signal<{ type: 'success' | 'error'; text: string } | null>(null);
  protected readonly selectedCompanyId = signal<string | null>(null);
  protected readonly searchQuery = signal('');

  protected readonly drawerOpen = signal(false);
  protected readonly drawerMode = signal<'create' | 'edit'>('create');
  protected readonly editingUserId = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly formError = signal('');

  protected readonly pwDrawerOpen = signal(false);
  protected readonly pwTargetUser = signal<AdminUser | null>(null);
  protected readonly pwError = signal('');

  protected readonly totalUsers = computed(() => this.users().length);

  protected readonly selectedCompanyName = computed(() => {
    const id = this.selectedCompanyId();
    return this.companies().find((c) => c.id === id)?.nombre ?? '';
  });

  protected readonly filteredUsers = computed(() => {
    const q = this.searchQuery().toLowerCase();
    const companyId = this.selectedCompanyId();
    return this.users().filter((u) => {
      const matchCompany = !companyId || u.empresaId === companyId;
      const matchSearch = !q || u.usuario.toLowerCase().includes(q) || (u.empresaNombre ?? '').toLowerCase().includes(q);
      return matchCompany && matchSearch;
    });
  });

  protected readonly drawerTitle = computed(() =>
    this.drawerMode() === 'create' ? this.locale.t('usersNew') : this.locale.t('usersEdit')
  );

  protected readonly userForm = this.fb.group({
    usuario: ['', [Validators.required, Validators.email]],
    password: [''],
    tipoUsuarioDescripcion: ['', Validators.required],
    empresaId: [null as string | null],
    activo: [true],
    esAdministrador: [false],
    fechaInicio: [''],
    fechaExpiracion: ['']
  });

  protected readonly pwForm = this.fb.group({
    newPassword: ['', [Validators.required, Validators.minLength(8)]]
  });

  async ngOnInit(): Promise<void> {
    await this.loadAll();
  }

  private async loadAll(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    this.pageMessage.set(null);
    try {
      const [companies, users, tipos] = await Promise.all([
        this.empresaService.list(),
        this.usersService.list(),
        this.usersService.listTipoUsuarios()
      ]);
      this.companies.set(companies);
      this.users.set(users);
      this.tipoUsuarios.set(tipos);
    } catch (err: unknown) {
      this.error.set(this.extractApiMessage(err, this.locale.t('usersLoadFailed')));
    } finally {
      this.loading.set(false);
    }
  }

  protected getInputValue(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected selectCompany(id: string | null): void {
    this.selectedCompanyId.set(id);
  }

  protected openCreate(): void {
    this.drawerMode.set('create');
    this.editingUserId.set(null);
    // validators must be set BEFORE reset so FormGroup recalculates with them
    this.userForm.controls.password.setValidators([Validators.required, Validators.minLength(8)]);
    this.userForm.reset({ activo: true, esAdministrador: false });
    if (this.selectedCompanyId()) {
      this.userForm.patchValue({ empresaId: this.selectedCompanyId() });
    }
    this.formError.set('');
    this.pageMessage.set(null);
    this.drawerOpen.set(true);
  }

  protected openEdit(user: AdminUser): void {
    this.drawerMode.set('edit');
    this.editingUserId.set(user.id);
    // validators must be cleared BEFORE reset so FormGroup recalculates without them
    this.userForm.controls.password.clearValidators();
    this.userForm.reset({
      usuario: user.usuario,
      password: '',
      tipoUsuarioDescripcion: user.tipoUsuarioDescripcion,
      empresaId: user.empresaId,
      activo: user.activo,
      esAdministrador: user.esAdministrador,
      fechaInicio: user.fechaInicio ? user.fechaInicio.slice(0, 10) : '',
      fechaExpiracion: user.fechaExpiracion ? user.fechaExpiracion.slice(0, 10) : ''
    });
    this.formError.set('');
    this.pageMessage.set(null);
    this.drawerOpen.set(true);
  }

  protected closeDrawer(): void { this.drawerOpen.set(false); }

  protected openPasswordReset(user: AdminUser): void {
    this.pwTargetUser.set(user);
    this.pwForm.reset();
    this.pwError.set('');
    this.pageMessage.set(null);
    this.pwDrawerOpen.set(true);
  }

  protected closePwDrawer(): void { this.pwDrawerOpen.set(false); }

  protected async saveUser(): Promise<void> {
    if (this.userForm.invalid) { this.userForm.markAllAsTouched(); return; }
    this.saving.set(true);
    this.formError.set('');
    this.pageMessage.set(null);
    const raw = this.userForm.getRawValue();
    try {
      if (this.drawerMode() === 'create') {
        const created = await this.usersService.create({
          usuario: raw.usuario!,
          password: raw.password!,
          tipoUsuarioDescripcion: raw.tipoUsuarioDescripcion!,
          empresaId: raw.empresaId,
          activo: raw.activo ?? true,
          esAdministrador: raw.esAdministrador ?? false
        });
        const empresa = this.companies().find((c) => c.id === raw.empresaId);
        const tipo = this.tipoUsuarios().find((t) => t.descripcion === raw.tipoUsuarioDescripcion);
        this.users.update((list) => [
          ...list,
          { ...created, tipoUsuarioId: tipo?.id ?? '', tipoUsuarioDescripcion: raw.tipoUsuarioDescripcion!, empresaId: raw.empresaId ?? null, empresaNombre: empresa?.nombre ?? null, fechaInicio: null, fechaExpiracion: null }
        ]);
        this.refreshCompanyCount(raw.empresaId ?? null, 1);
      } else {
        const updated = await this.usersService.update(this.editingUserId()!, {
          tipoUsuarioDescripcion: raw.tipoUsuarioDescripcion!,
          empresaId: raw.empresaId,
          activo: raw.activo ?? true,
          esAdministrador: raw.esAdministrador ?? false,
          fechaInicio: raw.fechaInicio ? new Date(raw.fechaInicio).toISOString() : null,
          fechaExpiracion: raw.fechaExpiracion ? new Date(raw.fechaExpiracion).toISOString() : null
        });
        const empresa = this.companies().find((c) => c.id === raw.empresaId);
        this.users.update((list) =>
          list.map((u) => u.id === updated.id ? { ...u, ...updated, tipoUsuarioDescripcion: raw.tipoUsuarioDescripcion!, empresaId: raw.empresaId ?? null, empresaNombre: empresa?.nombre ?? null } : u)
        );
      }
      this.pageMessage.set({
        type: 'success',
        text: this.locale.t(
          this.drawerMode() === 'create' ? 'usersCreateSuccess' : 'usersUpdateSuccess',
          { email: raw.usuario ?? '' }
        )
      });
      this.closeDrawer();
    } catch (err: unknown) {
      const message = this.extractApiMessage(err, this.locale.t('usersSaveFailed'));
      this.formError.set(message);
      this.pageMessage.set({ type: 'error', text: message });
    } finally {
      this.saving.set(false);
    }
  }

  protected async savePassword(): Promise<void> {
    if (this.pwForm.invalid) { this.pwForm.markAllAsTouched(); return; }
    this.saving.set(true);
    this.pwError.set('');
    this.pageMessage.set(null);
    try {
      const targetUser = this.pwTargetUser();
      await this.usersService.resetPassword(targetUser!.id, this.pwForm.value.newPassword!);
      this.pageMessage.set({
        type: 'success',
        text: this.locale.t('usersPasswordResetSuccess', { email: targetUser?.usuario ?? '' })
      });
      this.closePwDrawer();
    } catch (err: unknown) {
      const message = this.extractApiMessage(err, this.locale.t('usersPasswordResetFailed'));
      this.pwError.set(message);
      this.pageMessage.set({ type: 'error', text: message });
    } finally {
      this.saving.set(false);
    }
  }

  private extractApiMessage(errorLike: unknown, fallback: string): string {
    if (errorLike instanceof HttpErrorResponse && errorLike.status === 0) {
      return this.locale.t('usersNetworkError');
    }

    const payload = this.extractPayload(errorLike);
    const primaryMessage = this.pickMessage(payload) ?? this.pickMessage(errorLike);
    const details = this.extractDetails(payload);

    if (primaryMessage && details) {
      return `${primaryMessage} ${this.locale.t('usersErrorDetails', { details })}`;
    }
    return primaryMessage ?? fallback;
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
    if (this.isRecord(nestedError)) {
      const nested = nestedError['message'];
      if (typeof nested === 'string' && nested.trim()) {
        return nested.trim();
      }
    }
    return undefined;
  }

  private extractDetails(source: unknown): string | null {
    if (!this.isRecord(source)) {
      return null;
    }
    const nestedError = source['error'];
    const detailsSource = this.isRecord(nestedError) ? nestedError['details'] : source['details'];
    if (!Array.isArray(detailsSource) || detailsSource.length === 0) {
      return null;
    }

    const details = detailsSource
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

  private refreshCompanyCount(empresaId: string | null, delta: number): void {
    if (!empresaId) return;
    this.companies.update((list) =>
      list.map((c) => (c.id === empresaId ? { ...c, totalUsuarios: (c.totalUsuarios ?? 0) + delta } : c))
    );
  }
}