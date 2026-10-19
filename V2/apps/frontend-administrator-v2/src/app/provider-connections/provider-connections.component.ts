import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { LocalizationService } from '../core/localization.service';
import { ConnectionTest, ExternalStore, ImportSummary, ProviderCompany, ProviderConnectionsService, ManagedProviderConnection, ReconcileSummary } from '../core/provider-connections.service';

const text = (max: number) => new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(max), Validators.pattern(/\S/)] });

@Component({
  selector: 'app-provider-connections',
  imports: [ReactiveFormsModule],
  templateUrl: './provider-connections.component.html',
  styleUrl: './provider-connections.component.css'
})
export class ProviderConnectionsComponent {
  readonly locale = inject(LocalizationService);
  private readonly api = inject(ProviderConnectionsService);
  private readonly destroyRef = inject(DestroyRef);
  readonly companies = signal<ProviderCompany[]>([]);
  readonly companyId = signal('');
  readonly connections = signal<ManagedProviderConnection[]>([]);
  readonly connection = signal<ManagedProviderConnection | null>(null);
  readonly testResult = signal<ConnectionTest | null>(null);
  readonly stores = signal<ExternalStore[]>([]);
  readonly discovered = signal(false);
  readonly externalStoreId = signal('');
  readonly selectedStore = computed(() => this.stores().find((store) => store.externalId === this.externalStoreId()));
  readonly importResult = signal<ImportSummary | null>(null);
  readonly reconcileResult = signal<ReconcileSummary | null>(null);
  readonly secretVersion = signal<number | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly companyForm = new FormGroup({ code: text(80), name: text(180) });
  readonly connectionForm = new FormGroup({
    name: text(180), account: text(200),
    baseUrl: new FormControl('', { nonNullable: true, validators: [Validators.pattern(/^https:\/\/\S+$/)] }),
    password: text(500)
  });
  readonly credentialsForm = new FormGroup({
    account: text(200),
    baseUrl: new FormControl('', { nonNullable: true, validators: [Validators.pattern(/^https:\/\/\S+$/)] }),
    password: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(500)] })
  });
  readonly importForm = new FormGroup({
    maxPages: new FormControl<number | null>(null, [Validators.min(1), Validators.max(200), Validators.pattern(/^\d+$/)])
  });

  constructor() {
    this.companyForm.controls.code.addValidators(Validators.pattern(/^[A-Za-z0-9._-]+$/));
    this.destroyRef.onDestroy(() => this.clearPasswords());
    void this.loadCompanies();
  }

  loadCompanies(): Promise<void> {
    return this.run(async () => { this.companies.set((await this.api.companies()).companies); });
  }

  selectCompany(id: string): Promise<void> {
    if (this.busy()) return Promise.resolve();
    this.resetCompany(id);
    return id ? this.loadConnections() : Promise.resolve();
  }

  loadConnections(): Promise<void> {
    if (!this.companyId()) return Promise.resolve();
    return this.run(() => this.refreshConnections(this.connection()?.id));
  }

  private async refreshConnections(selectedId?: string): Promise<void> {
    const result = await this.api.connections(this.companyId());
    if (this.destroyRef.destroyed) return;
    this.connections.set(result.connections);
    this.loadConnection(result.connections.find((item) => item.id === selectedId) ?? null);
  }

  selectConnection(id: string): void {
    if (this.busy()) return;
    this.error.set(null);
    this.loadConnection(this.connections().find((item) => item.id === id) ?? null);
  }

  private loadConnection(connection: ManagedProviderConnection | null): void {
    this.connection.set(connection);
    this.credentialsForm.reset({ account: connection?.account ?? '', baseUrl: connection?.baseUrl ?? '', password: '' });
    this.testResult.set(connection?.lastTestStatus ? { status: connection.lastTestStatus, errorCode: connection.lastErrorCode } : null);
    this.secretVersion.set(connection?.secretVersion ?? null);
    this.stores.set([]);
    this.discovered.set(false);
    this.externalStoreId.set('');
    this.importResult.set(null);
  }

  private resetCompany(id: string): void {
    this.companyId.set(id);
    this.connections.set([]);
    this.connection.set(null);
    this.testResult.set(null);
    this.stores.set([]);
    this.discovered.set(false);
    this.externalStoreId.set('');
    this.importResult.set(null);
    this.reconcileResult.set(null);
    this.secretVersion.set(null);
    this.error.set(null);
    this.connectionForm.reset();
    this.credentialsForm.reset();
  }

  async createCompany(): Promise<void> {
    if (!this.valid(this.companyForm)) return;
    const value = this.companyForm.getRawValue();
    await this.run(async () => {
      const company = await this.api.createCompany({ code: value.code.trim(), name: value.name.trim() });
      this.companies.update((companies) => [...companies, company]);
      this.resetCompany(company.id);
      this.companyForm.reset();
      await this.refreshConnections();
    });
  }

  async createConnection(): Promise<void> {
    if (this.busy()) return;
    if (!this.companyId() || !this.valid(this.connectionForm)) {
      this.clearPasswords();
      return;
    }
    const value = this.connectionForm.getRawValue();
    this.connectionForm.controls.password.reset();
    await this.run(async () => {
      const result = await this.api.createConnection(this.companyId(), {
        providerCode: 'zkong', name: value.name.trim(),
        config: { account: value.account.trim(), ...(value.baseUrl.trim() ? { baseUrl: value.baseUrl.trim() } : {}) },
        password: value.password
      });
      this.connectionForm.reset();
      await this.refreshConnections(result.id);
      this.testResult.set(result.test);
    });
    this.clearPasswords();
  }

  async saveCredentials(): Promise<void> {
    if (this.busy()) return;
    if (!this.connection() || this.connection()?.providerCode !== 'zkong' || !this.valid(this.credentialsForm)) {
      this.clearPasswords();
      return;
    }
    const value = this.credentialsForm.getRawValue();
    this.credentialsForm.controls.password.reset();
    await this.run(async () => {
      const result = await this.api.saveCredentials(this.companyId(), this.connection()!.id, {
        account: value.account.trim(), baseUrl: value.baseUrl.trim(),
        ...(value.password ? { password: value.password } : {})
      });
      await this.refreshConnections(this.connection()!.id);
      this.secretVersion.set(result.secretVersion);
      this.testResult.set(result.test);
    });
    this.clearPasswords();
  }

  test(): Promise<void> {
    if (this.busy() || !this.connection()) return Promise.resolve();
    this.testResult.set(null);
    return this.run(async () => {
      const result = await this.api.test(this.companyId(), this.connection()!.id);
      await this.refreshConnections(this.connection()!.id);
      this.testResult.set(result);
    });
  }

  discover(): Promise<void> {
    if (this.busy() || !this.connection()) return Promise.resolve();
    return this.run(async () => {
      const result = await this.api.discover(this.companyId(), this.connection()!.id);
      this.stores.set(result.stores);
      this.discovered.set(true);
      this.externalStoreId.set('');
      this.importResult.set(null);
    });
  }

  selectStore(id: string): void {
    if (this.busy()) return;
    this.externalStoreId.set(id);
    this.importResult.set(null);
    this.error.set(null);
  }

  mapStore(): Promise<void> {
    const store = this.selectedStore();
    if (!this.connection() || !store?.enabled || store.storeId) return Promise.resolve();
    return this.run(async () => {
      const result = await this.api.mapStore(this.companyId(), this.connection()!.id, { externalStoreId: store.externalId });
      this.stores.update((stores) => stores.map((item) => item.externalId === store.externalId ? { ...item, storeId: result.storeId } : item));
    });
  }

  importStore(): Promise<void> {
    const store = this.selectedStore();
    if (this.busy() || !this.connection() || !store?.enabled || !store.storeId || !this.valid(this.importForm)) return Promise.resolve();
    const maxPages = this.importForm.controls.maxPages.value;
    this.importResult.set(null);
    return this.run(async () => {
      this.importResult.set(await this.api.importStore(this.companyId(), this.connection()!.id, {
        storeId: store.storeId!, ...(maxPages !== null ? { maxPages } : {})
      }));
    });
  }

  reconcile(): Promise<void> {
    if (this.busy() || !this.companyId()) return Promise.resolve();
    this.reconcileResult.set(null);
    return this.run(async () => { this.reconcileResult.set(await this.api.reconcile(this.companyId())); });
  }

  private valid(form: FormGroup): boolean {
    if (this.busy()) return false;
    if (form.valid) return true;
    form.markAllAsTouched();
    this.error.set(this.locale.t('setupInvalid'));
    return false;
  }

  private async run(action: () => Promise<void>): Promise<void> {
    if (this.busy() || this.destroyRef.destroyed) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await action();
    } catch (error) {
      if (!this.destroyRef.destroyed) {
        // Only render the problem code: upstream details may contain account data.
        const code = error instanceof HttpErrorResponse && typeof error.error?.code === 'string' ? error.error.code : null;
        this.error.set(`${this.locale.t('pcRequestFailed')}${code ? ` (${code})` : ''}`);
      }
    } finally {
      this.busy.set(false);
    }
  }

  private clearPasswords(): void {
    this.connectionForm.controls.password.reset();
    this.credentialsForm.controls.password.reset();
  }
}
