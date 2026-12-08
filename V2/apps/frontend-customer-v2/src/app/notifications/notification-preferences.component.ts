import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { LocalizationService } from '../core/localization.service';

interface NotificationPreferences {
  informationalEnabled: boolean;
}

@Component({
  selector: 'app-notification-preferences',
  standalone: true,
  templateUrl: './notification-preferences.component.html',
  styleUrl: './notification-preferences.component.css',
})
export class NotificationPreferencesComponent {
  readonly locale = inject(LocalizationService);
  private readonly http = inject(HttpClient);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly enabled = signal(true);
  readonly error = signal<string | null>(null);
  readonly saved = signal(false);

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const preferences = await firstValueFrom(this.http.get<NotificationPreferences>('/api/v2/auth/notifications/preferences'));
      this.enabled.set(preferences.informationalEnabled);
    } catch (error) {
      this.error.set(this.errorMessage(error));
    } finally {
      this.loading.set(false);
    }
  }

  async save(): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    this.saved.set(false);
    try {
      const preferences = await firstValueFrom(this.http.patch<NotificationPreferences>(
        '/api/v2/auth/notifications/preferences',
        { informationalEnabled: this.enabled() },
      ));
      this.enabled.set(preferences.informationalEnabled);
      this.saved.set(true);
    } catch (error) {
      this.error.set(this.errorMessage(error));
    } finally {
      this.saving.set(false);
    }
  }

  private errorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse && error.status === 0) return this.locale.t('networkError');
    return this.locale.t('notificationPreferencesFailed');
  }
}
