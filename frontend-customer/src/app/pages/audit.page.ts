import { Component, inject, signal } from '@angular/core';

import { LocalizationService } from '../core/services/localization.service';
import { AuthService } from '../core/services/auth.service';
import { FieldVisibilityService, type FieldVisibilityComponent } from '../core/services/field-visibility.service';

@Component({
  selector: 'app-audit-page',
  standalone: true,
  template: `
    <section class="page">
      @if (isFieldVisible('title')) { <h1>{{ locale.t('auditTitle') }}</h1> }
      @if (isFieldVisible('message')) { <p>{{ locale.t('auditMessage') }}</p> }
    </section>
  `,
  styles: `.page { display: grid; gap: 0.75rem; } p { margin: 0; color: #536273; }`
})
export class AuditPageComponent {
  protected readonly locale = inject(LocalizationService);
  private readonly auth = inject(AuthService);
  private readonly fieldVisibilityService = inject(FieldVisibilityService);
  protected readonly hiddenFields = signal<Record<string, boolean>>({});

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

    const config = await this.fieldVisibilityService.list(empresaId, 'audit' as FieldVisibilityComponent);
    this.hiddenFields.set(config);
  }
}