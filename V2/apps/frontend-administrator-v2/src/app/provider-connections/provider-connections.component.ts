import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, FormRecord, ReactiveFormsModule, Validators } from '@angular/forms';
import { NgTemplateOutlet } from '@angular/common';
import { LocalizationService } from '../core/localization.service';
import { ConnectionTest, ExternalStore, ImportSummary, ProviderCompany, ProviderConnectionsService, ManagedProviderConnection, ReconcileSummary, ConfigurableProvider, ProviderSchema, CompanyStore, ProductSyncState, RealAdapterDescriptor } from '../core/provider-connections.service';

const text = (max: number) => new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(max), Validators.pattern(/\S/)] });

@Component({
  selector: 'app-provider-connections',
  imports: [ReactiveFormsModule, NgTemplateOutlet],
  templateUrl: './provider-connections.component.html',
  styleUrl: './provider-connections.component.css'
})
export class ProviderConnectionsComponent {
  readonly locale = inject(LocalizationService);
  private readonly api = inject(ProviderConnectionsService);
  private readonly destroyRef = inject(DestroyRef);
  readonly companies = signal<ProviderCompany[]>([]);
  readonly providers = signal<ConfigurableProvider[]>([]);
  readonly adapters = signal<RealAdapterDescriptor[]>([]);
  readonly unusedAdapters = computed(() => this.adapters().filter((adapter) => !this.providers().some((provider) => provider.adapterKey === adapter.adapterKey)));
  readonly providerForm = new FormGroup({ code: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/^[a-z][a-z0-9_-]{1,59}$/)] }), displayName: text(140), adapterKey: text(100) });
  readonly providerCode = signal('zkong');
  readonly selectedProvider = computed(() => this.providers().find((provider) => provider.code === this.providerCode()));
  readonly editingProvider = computed(() => this.providers().find((provider) => provider.code === this.connection()?.providerCode));
  readonly companyStores = signal<CompanyStore[]>([]);
  readonly canonicalStoreId = signal('');
  readonly syncState = signal<ProductSyncState | null>(null);
  readonly storeForm = new FormGroup({ code: text(80), name: text(180) });
  configFields = new FormRecord<FormControl<string | number | boolean | null>>({});
  secretFields = new FormRecord<FormControl<string | number | boolean | null>>({});
  editConfigFields = new FormRecord<FormControl<string | number | boolean | null>>({});
  editSecretFields = new FormRecord<FormControl<string | number | boolean | null>>({});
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
    return this.run(async () => {
      const [companies, providers, adapters] = await Promise.all([this.api.companies(), this.api.connectionProviders(), this.api.adapters()]);
      this.companies.set(companies.companies);
      this.providers.set(providers.providers);
      this.adapters.set(adapters.adapters);
      this.selectProvider(providers.providers.some((provider) => provider.code === 'zkong') ? 'zkong' : providers.providers[0]?.code ?? '');
    });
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
    const [stores, state] = await Promise.all([this.api.stores(this.companyId()), this.api.productSyncStatus(this.companyId())]);
    if (this.destroyRef.destroyed) return;
    this.companyStores.set(stores.stores);
    this.syncState.set(state);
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
    this.editConfigFields = this.schemaForm(this.editingProvider()?.configSchema, connection?.config ?? {});
    this.editSecretFields = this.schemaForm(this.editingProvider()?.secretSchema, {}, true);
    this.testResult.set(connection?.lastTestStatus ? { status: connection.lastTestStatus, errorCode: connection.lastErrorCode } : null);
    this.secretVersion.set(connection?.secretVersion ?? null);
    this.stores.set([]);
    this.discovered.set(false);
    this.externalStoreId.set('');
    this.importResult.set(null);
  }

  private resetCompany(id: string): void {
    this.companyId.set(id);
    this.companyStores.set([]);
    this.canonicalStoreId.set('');
    this.syncState.set(null);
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
    if (this.providerCode() !== 'zkong') {
      if (!this.companyId() || this.connectionForm.controls.name.invalid || this.configFields.invalid || this.secretFields.invalid) return;
      try {
        const config = this.schemaValue(this.selectedProvider()?.configSchema, this.configFields);
        const secret = this.schemaValue(this.selectedProvider()?.secretSchema, this.secretFields);
        this.secretFields.reset();
        await this.run(async () => {
          const result = await this.api.createConnection(this.companyId(), { providerCode: this.providerCode(), name: this.connectionForm.controls.name.value.trim(), config, secret });
          await this.refreshConnections(result.id);
          this.testResult.set(result.test);
        });
      } catch { this.error.set(this.locale.t('setupInvalid')); }
      return;
    }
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
    if (this.connection() && this.connection()?.providerCode !== 'zkong') {
      if (this.editConfigFields.invalid) return;
      try {
        const config = this.schemaValue(this.editingProvider()?.configSchema, this.editConfigFields);
        const secret = this.schemaValue(this.editingProvider()?.secretSchema, this.editSecretFields);
        this.editSecretFields.reset();
        await this.run(async () => {
          await this.api.saveCredentials(this.companyId(), this.connection()!.id, { config, secret });
          await this.refreshConnections(this.connection()!.id);
        });
      } catch { this.error.set(this.locale.t('setupInvalid')); }
      return;
    }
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
      const result = await this.api.mapStore(this.companyId(), this.connection()!.id, { externalStoreId: store.externalId, ...(this.canonicalStoreId() ? { storeId: this.canonicalStoreId() } : {}) });
      this.stores.update((stores) => stores.map((item) => item.externalId === store.externalId ? { ...item, storeId: result.storeId } : item));
      this.companyStores.set((await this.api.stores(this.companyId())).stores);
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
        this.error.set(`${this.locale.t('pcRequestFailed')}${code ? ` (${this.locale.code('errorCode', code)})` : ''}`);
      }
    } finally {
      this.busy.set(false);
    }
  }

  private clearPasswords(): void {
    this.connectionForm.controls.password.reset();
    this.credentialsForm.controls.password.reset();
    this.secretFields.reset();
    this.editSecretFields.reset();
  }

  selectProvider(code: string): void {
    this.providerCode.set(code);
    this.configFields = this.schemaForm(this.selectedProvider()?.configSchema);
    this.secretFields = this.schemaForm(this.selectedProvider()?.secretSchema);
    this.clearPasswords();
  }

  fields(schema?: ProviderSchema) {
    return Object.entries(schema?.properties ?? {}).map(([name, field]) => ({ name, ...field }));
  }

  private schemaForm(schema?: ProviderSchema, values: Record<string, unknown> = {}, keepSecrets = false) {
    const form = new FormRecord<FormControl<string | number | boolean | null>>({});
    for (const field of this.fields(schema)) {
      const value = values[field.name];
      const initial = value === undefined ? field.type === 'boolean' ? false : '' : typeof value === 'object' ? JSON.stringify(value) : value as string | number | boolean;
      const validators = !keepSecrets && field.type !== 'boolean' && schema?.required?.includes(field.name) ? [Validators.required] : [];
      if (field.maxLength) validators.push(Validators.maxLength(field.maxLength));
      if (field.minimum !== undefined) validators.push(Validators.min(field.minimum));
      if (field.maximum !== undefined) validators.push(Validators.max(field.maximum));
      form.addControl(field.name, new FormControl<string | number | boolean | null>(initial, validators));
    }
    return form;
  }

  private schemaValue(schema: ProviderSchema | undefined, form: FormRecord<FormControl<string | number | boolean | null>>): Record<string, unknown> {
    return Object.fromEntries(this.fields(schema).flatMap((field) => {
      const value = form.controls[field.name]?.value;
      if (value === '' || value === null || value === undefined) return [];
      return [[field.name, field.type === 'object' || field.type === 'array' ? JSON.parse(String(value)) : field.type === 'integer' || field.type === 'number' ? Number(value) : value]];
    }));
  }

  createStore(): Promise<void> {
    if (!this.companyId() || !this.valid(this.storeForm)) return Promise.resolve();
    return this.run(async () => {
      const value = this.storeForm.getRawValue();
      const store = await this.api.createStore(this.companyId(), { code: value.code.trim(), name: value.name.trim() });
      this.companyStores.update((stores) => [...stores, store]);
      this.canonicalStoreId.set(store.id);
      this.storeForm.reset();
    });
  }

  refreshSync(): Promise<void> {
    return this.run(async () => { this.syncState.set(await this.api.productSyncStatus(this.companyId())); });
  }

  synchronize(retry = false): Promise<void> {
    return this.run(async () => {
      await this.api.synchronize(this.companyId(), retry);
      this.syncState.set(await this.api.productSyncStatus(this.companyId()));
    });
  }

  registerProvider(): Promise<void> {
    if (!this.valid(this.providerForm)) return Promise.resolve();
    return this.run(async () => {
      await this.api.registerProvider(this.providerForm.getRawValue());
      this.providers.set((await this.api.connectionProviders()).providers);
      this.providerForm.reset();
    });
  }

  setConnectionEnabled(enabled: boolean): Promise<void> {
    if (!this.connection()) return Promise.resolve();
    return this.run(async () => {
      await this.api.setConnectionEnabled(this.companyId(), this.connection()!.id, enabled);
      await this.refreshConnections(this.connection()!.id);
    });
  }
}
