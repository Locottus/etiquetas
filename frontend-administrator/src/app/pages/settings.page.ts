import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { LocalizationService } from '../core/services/localization.service';
import { AuthService } from '../core/services/auth.service';

@Component({
  selector: 'app-settings-page',
  standalone: true,
  imports: [FormsModule],
  template: `
    <section class="page">
      <div class="hero">
        <div>
          <h1>{{ locale.t('settingsTitle') }}</h1>
          <p>{{ locale.t('settingsMessage') }}</p>
        </div>
      </div>

      <div class="stats-grid">
        <article class="stat-card">
          <span>{{ locale.t('settingsPortalStatusLabel') }}</span>
          <strong>{{ locale.t('statusActive') }}</strong>
        </article>
        <article class="stat-card">
          <span>{{ locale.t('settingsAuthLabel') }}</span>
          <strong>JWT</strong>
        </article>
        <article class="stat-card">
          <span>{{ locale.t('settingsProviderLabel') }}</span>
          <strong>ESL</strong>
        </article>
      </div>

      <form class="card" (ngSubmit)="testConnection()">
        <div class="section-title">{{ locale.t('settingsZkongConnectionTitle') }}</div>
        <div class="form-grid">
          <label>
            {{ locale.t('settingsAccountLabel') }}
            <input [(ngModel)]="account" name="account" placeholder="account" />
          </label>
          <label>
            {{ locale.t('formPassword') }}
            <input [(ngModel)]="password" name="password" type="password" placeholder="password" />
          </label>
          <label>
            {{ locale.t('settingsBaseUrlLabel') }}
            <input [(ngModel)]="baseUrl" name="baseUrl" placeholder="https://provider.example" />
          </label>
          <label>
            {{ locale.t('settingsProviderLanguageLabel') }}
            <input [(ngModel)]="language" name="language" placeholder="en" />
          </label>
          <label>
            {{ locale.t('labelsStoreIdField') }}
            <input [(ngModel)]="storeId" name="storeId" placeholder="1760015968050" />
          </label>
        </div>

        <div class="actions">
          <button type="button" class="secondary" [disabled]="isSubmitting()" (click)="saveCredentials()">{{ locale.t('settingsSaveCredentials') }}</button>
          <button type="submit" [disabled]="isSubmitting()">{{ locale.t('settingsTestConnection') }}</button>
        </div>
      </form>

      @if (message()) {
        <div class="message" [class.error]="isError()">{{ message() }}</div>
      }
    </section>
  `,
  styles: [`.page { display: grid; gap: 1rem; } .hero { display: flex; justify-content: space-between; align-items: center; gap: 1rem; } h1 { margin: 0 0 0.25rem; } p { margin: 0; color: #536273; } .stats-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 1rem; } .stat-card { padding: 1rem; border: 1px solid #d8e2ed; border-radius: 0.75rem; background: white; display: grid; gap: 0.3rem; } .stat-card span { color: #536273; font-size: 0.9rem; } .stat-card strong { font-size: 1.2rem; color: #081627; } .card { display: grid; gap: 0.75rem; max-width: 42rem; padding: 1rem; border: 1px solid #d8e2ed; border-radius: 0.75rem; background: #fff; } .section-title { font-weight: 700; color: #23313f; } .form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0.75rem; } .actions { display: flex; gap: 0.6rem; flex-wrap: wrap; } label { display: grid; gap: 0.25rem; font-weight: 600; } input { padding: 0.6rem 0.75rem; border: 1px solid #c7d2de; border-radius: 0.5rem; } button { padding: 0.7rem 0.9rem; border: 0; border-radius: 0.5rem; background: #1f6feb; color: white; cursor: pointer; width: max-content; } .secondary { background: #35506f; } button[disabled] { opacity: 0.7; cursor: wait; } .message { padding: 0.75rem; border-radius: 0.5rem; background: #eef7ee; color: #1f5b2f; } .message.error { background: #fce9e9; color: #a12727; }`]
})
export class SettingsPageComponent implements OnInit {
  protected readonly locale = inject(LocalizationService);
  private readonly authService = inject(AuthService);

  protected readonly account = signal('');
  protected readonly password = signal('');
  protected readonly baseUrl = signal('');
  protected readonly language = signal('en');
  protected readonly storeId = signal('');
  protected readonly isSubmitting = signal(false);
  protected readonly message = signal('');
  protected readonly isError = signal(false);

  async ngOnInit(): Promise<void> {
    this.account.set((await this.authService.loadProviderSetting('zkong.account')) || '');
    this.password.set((await this.authService.loadProviderSetting('zkong.password')) || '');
    this.baseUrl.set((await this.authService.loadProviderSetting('zkong.baseUrl')) || '');
    this.language.set((await this.authService.loadProviderSetting('zkong.language')) || 'en');
    this.storeId.set((await this.authService.loadProviderSetting('zkong.storeId')) || '');
  }

  protected async saveCredentials(): Promise<void> {
    this.isSubmitting.set(true);
    this.message.set('');
    this.isError.set(false);

    const saved = await this.authService.saveProviderSettings([
      { name: 'zkong.account', value: this.account() },
      { name: 'zkong.password', value: this.password() },
      { name: 'zkong.baseUrl', value: this.baseUrl() },
      { name: 'zkong.language', value: this.language() || 'en' },
      { name: 'zkong.storeId', value: this.storeId() }
    ]);

    this.isSubmitting.set(false);

    if (!saved) {
      this.isError.set(true);
      this.message.set(this.locale.t('settingsSaveFailed'));
      return;
    }

    this.message.set(this.locale.t('settingsSaveSuccess'));
  }

  protected async testConnection(): Promise<void> {
    this.isSubmitting.set(true);
    this.message.set('');
    this.isError.set(false);

    const saved = await this.authService.saveProviderSettings([
      { name: 'zkong.account', value: this.account() },
      { name: 'zkong.password', value: this.password() },
      { name: 'zkong.baseUrl', value: this.baseUrl() },
      { name: 'zkong.language', value: this.language() || 'en' },
      { name: 'zkong.storeId', value: this.storeId() }
    ]);

    if (!saved) {
      this.isSubmitting.set(false);
      this.isError.set(true);
      this.message.set(this.locale.t('settingsSaveFailed'));
      return;
    }

    const response = await this.authService.authenticateZkong({
      account: this.account(),
      password: this.password(),
      baseUrl: this.baseUrl() || undefined,
      language: this.language() || undefined
    });

    this.isSubmitting.set(false);

    if (response.success && response.data) {
      this.message.set(this.locale.t('settingsConnectionSuccess'));
      return;
    }

    this.isError.set(true);
    this.message.set(response.error?.message || this.locale.t('settingsConnectionFailed'));
  }
}