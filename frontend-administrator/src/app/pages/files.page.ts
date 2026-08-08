import { Component, inject } from '@angular/core';

import { LocalizationService } from '../core/services/localization.service';

@Component({
  selector: 'app-files-page',
  standalone: true,
  template: `
    <section class="page">
      <h1>{{ locale.t('filesTitle') }}</h1>
      <p>{{ locale.t('filesMessage') }}</p>
    </section>
  `,
  styles: `.page { display: grid; gap: 0.75rem; } p { margin: 0; color: #536273; }`
})
export class FilesPageComponent {
  protected readonly locale = inject(LocalizationService);
}