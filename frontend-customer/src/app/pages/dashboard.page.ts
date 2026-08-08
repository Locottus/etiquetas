import { Component, inject } from '@angular/core';

import { LocalizationService } from '../core/services/localization.service';

@Component({
  selector: 'app-dashboard-page',
  standalone: true,
  template: `
    <section class="page">
      <header>
        <p class="eyebrow">{{ locale.t('dashboardEyebrow') }}</p>
        <h1>{{ locale.t('dashboardTitle') }}</h1>
        <p>{{ locale.t('dashboardMessage') }}</p>
      </header>

      <div class="metrics">
        <article>
          <span>{{ locale.t('metricTotalLabels') }}</span>
          <strong>1,248</strong>
        </article>
        <article>
          <span>{{ locale.t('metricConnectedLabels') }}</span>
          <strong>1,182</strong>
        </article>
        <article>
          <span>{{ locale.t('metricActiveStores') }}</span>
          <strong>18</strong>
        </article>
        <article>
          <span>{{ locale.t('metricPendingChanges') }}</span>
          <strong>23</strong>
        </article>
      </div>
    </section>
  `,
  styles: `
    .page { display: grid; gap: 1rem; }
    .eyebrow { margin: 0; text-transform: uppercase; letter-spacing: 0.12em; color: #0fb3c8; font-size: 0.78rem; }
    h1 { margin: 0.25rem 0; }
    header p:last-child { color: #536273; margin: 0; }
    .metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 1rem; }
    article { padding: 1rem; border: 1px solid #cad8e1; border-radius: 12px; background: #f8fbfd; }
    span { display: block; color: #536273; margin-bottom: 0.6rem; }
    strong { font-size: 1.6rem; color: #081627; }
  `
})
export class DashboardPageComponent {
  protected readonly locale = inject(LocalizationService);
}