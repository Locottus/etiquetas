import { Component, inject } from '@angular/core';

import { LocalizationService } from '../core/services/localization.service';

@Component({
  selector: 'app-users-page',
  standalone: true,
  template: `
    <section class="page">
      <h1>{{ locale.t('usersTitle') }}</h1>
      <p>{{ locale.t('usersMessage') }}</p>
    </section>
  `,
  styles: `.page { display: grid; gap: 0.75rem; } p { margin: 0; color: #536273; }`
})
export class UsersPageComponent {
  protected readonly locale = inject(LocalizationService);
}