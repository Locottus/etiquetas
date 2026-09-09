import { Component, inject, OnInit, signal } from '@angular/core';

import { LocalizationService } from '../core/services/localization.service';
import { StoreService, type StoreRecord } from '../core/services/store.service';
import { AuthService } from '../core/services/auth.service';
import { FieldVisibilityService, type FieldVisibilityComponent } from '../core/services/field-visibility.service';

@Component({
  selector: 'app-stores-page',
  standalone: true,
  template: `
    <section class="page">
      <header>
        <div>
          <p class="eyebrow">{{ locale.t('fieldStore') }}</p>
          <h1>{{ locale.t('storesTitle') }}</h1>
          <p>{{ locale.t('storesMessage') }}</p>
          @if (isFieldVisible('syncButton')) {
            <button type="button" [disabled]="syncing()" (click)="syncStores()">
              {{ syncing() ? locale.t('storesSyncingLocal') : locale.t('storesSyncLocalButton') }}
            </button>
          }
        </div>
        <span class="count">{{ stores().length }} {{ locale.t('storesCountSuffix') }}</span>
      </header>
      @if (loading()) {
        <p>{{ locale.t('storesLoadingList') }}</p>
      } @else if (error()) {
        <p class="error">{{ error() }}</p>
      } @else if (stores().length === 0) {
        <p>{{ locale.t('storesNoneSynced') }}</p>
      } @else {
        <div class="store-list">
          @for (store of stores(); track store.id) {
            <article class="store">
              <div>
                @if (isFieldVisible('storeName')) { <h2>{{ store.nombre }}</h2> }
                @if (isFieldVisible('storeAddress')) { <p>{{ store.direccion || locale.t('storesNoAddress') }}</p> }
              </div>
              <dl>
                @if (isFieldVisible('storeId')) { <div><dt>Store ID</dt><dd>{{ store.zkongStoreId || locale.t('storesNotSyncedValue') }}</dd></div> }
                @if (isFieldVisible('externalStoreId')) { <div><dt>{{ locale.t('fieldExternalStoreId') }}</dt><dd>{{ store.externalStoreId || '—' }}</dd></div> }
                @if (isFieldVisible('contact')) { <div><dt>{{ locale.t('fieldContact') }}</dt><dd>{{ store.contacts || store.mailbox || '—' }}</dd></div> }
                @if (isFieldVisible('status')) { <div><dt>{{ locale.t('fieldStatus') }}</dt><dd>{{ store.activo ? locale.t('statusActive') : locale.t('statusInactive') }}</dd></div> }
              </dl>
            </article>
          }
        </div>
      }
    </section>
  `,
  styles: `.page { display: grid; gap: 1rem; } header { display: flex; justify-content: space-between; align-items: end; gap: 1rem; } header button { margin-top: 0.75rem; border: 1px solid #cad8e1; border-radius: 8px; padding: 0.55rem 0.8rem; background: #0f2238; color: white; cursor: pointer; } header button:disabled { opacity: 0.55; cursor: not-allowed; } .eyebrow { margin: 0 0 0.25rem; color: #0fb3c8; text-transform: uppercase; letter-spacing: 0.12em; font-size: 0.75rem; } h1, h2 { margin: 0; color: #0f2238; } h2 { font-size: 1.05rem; } p { margin: 0.25rem 0 0; color: #536273; } .count { color: #536273; } .store-list { display: grid; gap: 0.75rem; } .store { display: grid; grid-template-columns: minmax(0, 1fr) minmax(280px, 1.5fr); gap: 1rem; padding: 1rem; border: 1px solid #cad8e1; border-radius: 10px; background: #fff; } dl { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.55rem 1rem; margin: 0; } dt { color: #536273; font-size: 0.72rem; text-transform: uppercase; } dd { margin: 0.15rem 0 0; color: #0f2238; font-weight: 600; } .error { color: #b42318; } @media (max-width: 700px) { header, .store { display: grid; } dl { grid-template-columns: 1fr; } }`
})
export class StoresPageComponent implements OnInit {
  protected readonly locale = inject(LocalizationService);
  private readonly storeService = inject(StoreService);
  private readonly authService = inject(AuthService);
  private readonly fieldVisibilityService = inject(FieldVisibilityService);
  protected readonly stores = signal<StoreRecord[]>([]);
  protected readonly loading = signal(true);
  protected readonly syncing = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly hiddenFields = signal<Record<string, boolean>>({});

  protected isFieldVisible(field: string): boolean {
    return this.hiddenFields()[field] !== false;
  }

  async ngOnInit(): Promise<void> {
    const empresaId = this.authService.currentEmpresa()?.id ?? null;

    try {
      if (empresaId) {
        const config = await this.fieldVisibilityService.list(empresaId, 'stores' as FieldVisibilityComponent);
        this.hiddenFields.set(config);
      }
      this.stores.set(await this.storeService.list(empresaId));
      await this.locale.loadOverridesForScope(empresaId, 'customer', 'stores', this.locale.currentLanguage());
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : this.locale.t('storesLoadFailed'));
    } finally {
      this.loading.set(false);
    }
  }

  protected async syncStores(): Promise<void> {
    this.syncing.set(true);
    this.error.set(null);
    try {
      await this.storeService.syncLocalFromZkong();
      const empresaId = this.authService.currentEmpresa()?.id ?? null;
      this.stores.set(await this.storeService.list(empresaId));
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : this.locale.t('storesSyncFailed'));
    } finally {
      this.syncing.set(false);
    }
  }
}