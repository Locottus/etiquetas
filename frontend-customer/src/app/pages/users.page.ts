import { Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';

import { LocalizationService } from '../core/services/localization.service';
import { AuthService } from '../core/services/auth.service';
import { FieldVisibilityService, type FieldVisibilityComponent } from '../core/services/field-visibility.service';

@Component({
  selector: 'app-users-page',
  standalone: true,
  template: `
    <section class="page">
      @if (isFieldVisible('userList')) { <h1>{{ locale.t('usersTitle') }}</h1> }
      @if (isFieldVisible('userStatus')) { <p>{{ locale.t('usersMessage') }}</p> }
      @if (isFieldVisible('userStatus') && visibilityApiMessage()) {
        <p class="api-state" [class.api-state--success]="visibilityApiMessage()!.type === 'success'" [class.api-state--error]="visibilityApiMessage()!.type === 'error'">
          {{ visibilityApiMessage()!.text }}
        </p>
      }
    </section>
  `,
  styles: `
    .page { display: grid; gap: 0.75rem; }
    p { margin: 0; color: #536273; }
    .api-state { border-radius: 10px; padding: 0.65rem 0.8rem; font-size: 0.85rem; font-weight: 600; }
    .api-state--success { background: #e8f8ee; border: 1px solid #bfe8cf; color: #1b6f44; }
    .api-state--error { background: #fde9e9; border: 1px solid #f5c2c2; color: #9d2020; }
  `
})
export class UsersPageComponent {
  protected readonly locale = inject(LocalizationService);
  private readonly auth = inject(AuthService);
  private readonly fieldVisibilityService = inject(FieldVisibilityService);
  protected readonly hiddenFields = signal<Record<string, boolean>>({});
  protected readonly visibilityApiMessage = signal<{ type: 'success' | 'error'; text: string } | null>(null);

  constructor() {
    void this.loadVisibility();
  }

  protected isFieldVisible(field: string): boolean {
    return this.hiddenFields()[field] !== false;
  }

  private async loadVisibility(): Promise<void> {
    const empresaId = this.auth.currentEmpresa()?.id ?? null;
    if (!empresaId) {
      this.visibilityApiMessage.set({ type: 'error', text: this.locale.t('usersVisibilityNoCompany') });
      return;
    }

    try {
      const config = await this.fieldVisibilityService.list(empresaId, 'users' as FieldVisibilityComponent);
      this.hiddenFields.set(config);
      this.visibilityApiMessage.set({ type: 'success', text: this.locale.t('usersVisibilityLoaded') });
    } catch (error: unknown) {
      this.visibilityApiMessage.set({ type: 'error', text: this.extractApiMessage(error) });
    }
  }

  private extractApiMessage(errorLike: unknown): string {
    if (errorLike instanceof HttpErrorResponse && errorLike.status === 0) {
      return this.locale.t('usersNetworkError');
    }
    const payload = this.extractPayload(errorLike);
    if (payload?.error?.message) {
      return payload.error.message;
    }
    if (payload?.message) {
      return payload.message;
    }
    return this.locale.t('usersVisibilityLoadFailed');
  }

  private extractPayload(errorLike: unknown): { message?: string; error?: { message?: string } } | null {
    if (errorLike instanceof HttpErrorResponse && errorLike.error && typeof errorLike.error === 'object') {
      return errorLike.error as { message?: string; error?: { message?: string } };
    }
    if (errorLike && typeof errorLike === 'object') {
      return errorLike as { message?: string; error?: { message?: string } };
    }
    return null;
  }
}