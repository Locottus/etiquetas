import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { LocalizationService } from '../core/services/localization.service';

@Component({
  selector: 'app-not-found-page',
  standalone: true,
  imports: [RouterLink],
  template: `
    <section class="page">
      <p class="code">404</p>
      <h1>{{ locale.t('notFoundTitle') }}</h1>
      <p>{{ locale.t('notFoundMessage') }}</p>
      <a routerLink="/dashboard">{{ locale.t('backToDashboard') }}</a>
    </section>
  `,
  styles: `
    .page { display: grid; gap: 0.75rem; place-items: start; }
    .code { margin: 0; color: #0fb3c8; font-weight: 700; letter-spacing: 0.2em; }
    a { color: #0f2238; font-weight: 600; }
  `
})
export class NotFoundPageComponent {
  protected readonly locale = inject(LocalizationService);
}