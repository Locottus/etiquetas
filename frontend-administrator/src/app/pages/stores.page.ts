import { Component, inject } from '@angular/core';

import { LocalizationService } from '../core/services/localization.service';

@Component({
  selector: 'app-stores-page',
  standalone: true,
  template: `
    <section class="page">
      <h1>{{ locale.t('storesTitle') }}</h1>
      <p>{{ locale.t('storesMessage') }}</p>
    </section>
  `,
  styles: `.page { display: grid; gap: 0.75rem; } p { margin: 0; color: #536273; }`
})
export class StoresPageComponent {
  protected readonly locale = inject(LocalizationService);
}