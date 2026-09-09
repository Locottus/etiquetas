import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';

import { LocalizationService } from '../core/services/localization.service';
import { ZkongCredentialsService } from '../core/services/zkong-credentials.service';
import { AuthService } from '../core/services/auth.service';
import { FieldVisibilityService, type FieldVisibilityComponent } from '../core/services/field-visibility.service';

@Component({
  selector: 'app-settings-page',
  standalone: true,
  imports: [ReactiveFormsModule],
  template: `
    <section class="page">
      <h1>{{ locale.t('settingsTitle') }}</h1>
      <p>{{ locale.t('settingsMessage') }}</p>

      <article class="card">
        <h2>{{ locale.t('zkongTitle') }}</h2>
        <p class="muted">{{ locale.t('zkongMessage') }}</p>

        <form [formGroup]="form" (ngSubmit)="save()">
          @if (isFieldVisible('account')) { <label><span>{{ locale.t('zkongAccount') }}</span><input type="text" formControlName="account" autocomplete="off" /></label> }
          @if (isFieldVisible('password')) { <label><span>{{ locale.t('zkongPassword') }}</span><input type="password" formControlName="password" autocomplete="new-password" /></label> }
          @if (isFieldVisible('baseUrl')) { <label><span>{{ locale.t('zkongBaseUrl') }}</span><input type="url" formControlName="baseUrl" placeholder="https://..." /></label> }
          @if (isFieldVisible('language')) { <label><span>{{ locale.t('zkongLanguage') }}</span><input type="text" formControlName="language" /></label> }
          @if (isFieldVisible('storeId')) { <label><span>{{ locale.t('zkongStoreId') }}</span><input type="text" formControlName="storeId" /></label> }

          <div class="actions">
            <button type="submit">{{ locale.t('zkongSave') }}</button>
            <button type="button" (click)="test()" [disabled]="testing()">{{ locale.t('zkongTest') }}</button>
            <button type="button" class="ghost" (click)="clear()">{{ locale.t('zkongClear') }}</button>
          </div>
        </form>

        @if (message(); as feedback) {
          <p class="feedback" [class.error]="hasError()">{{ feedback }}</p>
        }
      </article>
    </section>
  `,
  styles: `
    .page { display: grid; gap: 0.75rem; }
    p { margin: 0; color: #536273; }
    .card { padding: 1rem; border: 1px solid #cad8e1; border-radius: 12px; background: #ffffff; display: grid; gap: 0.75rem; max-width: 560px; }
    .card h2 { margin: 0; font-size: 1.05rem; color: #081627; }
    form { display: grid; gap: 0.6rem; }
    label { display: grid; gap: 0.25rem; }
    label span { color: #536273; font-size: 0.85rem; }
    input { padding: 0.5rem 0.6rem; border: 1px solid #cad8e1; border-radius: 8px; font: inherit; }
    .actions { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.25rem; }
    button { padding: 0.5rem 0.9rem; border-radius: 8px; border: 1px solid #0fb3c8; background: #0fb3c8; color: #ffffff; font: inherit; cursor: pointer; }
    button.ghost { background: transparent; color: #b42318; border-color: #f0b4ae; }
    button:disabled { opacity: 0.6; cursor: progress; }
    .feedback { color: #05603a; font-size: 0.88rem; }
    .feedback.error { color: #b42318; }
    .muted { font-size: 0.88rem; }
  `
})
export class SettingsPageComponent {
  protected readonly locale = inject(LocalizationService);
  private readonly zkong = inject(ZkongCredentialsService);
  private readonly formBuilder = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly fieldVisibilityService = inject(FieldVisibilityService);

  protected readonly message = signal<string | null>(null);
  protected readonly hasError = signal(false);
  protected readonly testing = signal(false);
  protected readonly hiddenFields = signal<Record<string, boolean>>({});

  protected readonly form = this.formBuilder.nonNullable.group({
    account: this.zkong.credentials().account,
    password: this.zkong.credentials().password,
    baseUrl: this.zkong.credentials().baseUrl,
    language: this.zkong.credentials().language,
    storeId: this.zkong.credentials().storeId ?? ''
  });

  constructor() {
    void this.loadVisibility();
  }

  protected isFieldVisible(field: string): boolean {
    return this.hiddenFields()[field] !== false;
  }

  private async loadVisibility(): Promise<void> {
    const empresaId = this.auth.currentEmpresa()?.id ?? null;
    if (!empresaId) {
      return;
    }

    const config = await this.fieldVisibilityService.list(empresaId, 'settings' as FieldVisibilityComponent);
    this.hiddenFields.set(config);
  }

  save(): void {
    this.zkong.save(this.form.getRawValue());
    this.hasError.set(false);
    this.message.set(this.locale.t('zkongSaved'));
  }

  clear(): void {
    this.zkong.clear();
    this.form.reset({ account: '', password: '', baseUrl: '', language: 'en', storeId: '' });
    this.hasError.set(false);
    this.message.set(this.locale.t('zkongCleared'));
  }

  async test(): Promise<void> {
    this.save();
    this.testing.set(true);
    const result = await this.zkong.testConnection();
    this.testing.set(false);
    this.hasError.set(!result.success);
    this.message.set(result.message);
  }
}