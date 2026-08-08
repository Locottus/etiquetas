import { Component, inject } from '@angular/core';

import { LocalizationService } from '../core/services/localization.service';

@Component({
  selector: 'app-settings-page',
  standalone: true,
  template: `
    <section class="page">
      <h1>{{ locale.t('settingsTitle') }}</h1>
      <p>{{ locale.t('settingsMessage') }}</p>
    </section>
  `,
  styles: `.page { display: grid; gap: 0.75rem; } p { margin: 0; color: #536273; }`
})
export class SettingsPageComponent {
  protected readonly locale = inject(LocalizationService);
}