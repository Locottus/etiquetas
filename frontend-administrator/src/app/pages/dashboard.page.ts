import { Component, inject, OnInit, signal } from '@angular/core';

import { LocalizationService } from '../core/services/localization.service';
import { LabelsService } from '../core/services/labels.service';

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
          <strong>{{ totalLabels() }}</strong>
        </article>
        <article>
          <span>{{ locale.t('metricConnectedLabels') }}</span>
          <strong>{{ synchronizedLabels() }}</strong>
        </article>
        <article>
          <span>{{ locale.t('metricActiveStores') }}</span>
          <strong>{{ storesCount() }}</strong>
        </article>
        <article>
          <span>{{ locale.t('metricPendingChanges') }}</span>
          <strong>{{ pendingLabels() }}</strong>
        </article>
      </div>

      <section class="company-summary">
        <h2>Fast-Price.com</h2>
        <p>{{ locale.t('dashboardSummaryMessage') }}</p>
        <table>
          <thead>
            <tr>
              <th>{{ locale.t('formCompany') }}</th>
              <th>{{ locale.t('fieldStore') }}</th>
              <th>{{ locale.t('fieldStatus') }}</th>
              <th>{{ locale.t('navLabels') }}</th>
            </tr>
          </thead>
          <tbody>
            @for (row of summaryRows(); track row.company + row.store + row.status) {
              <tr>
                <td>{{ row.company }}</td>
                <td>{{ row.store }}</td>
                <td><span class="status" [class.ok]="row.status === 'sincronizado'" [class.pending]="row.status === 'pendiente'" [class.error]="row.status === 'error'">{{ row.status }}</span></td>
                <td>{{ row.count }}</td>
              </tr>
            }
          </tbody>
        </table>
      </section>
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
    .company-summary { display: grid; gap: 0.75rem; padding: 1rem; border: 1px solid #cad8e1; border-radius: 12px; background: white; }
.company-summary { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 0.75rem; text-align: left; border-bottom: 1px solid #e8edf2; }
    .status { display: inline-flex; padding: 0.3rem 0.6rem; border-radius: 999px; font-size: 0.8rem; font-weight: 700; text-transform: capitalize; }
    .status.ok { background: #e8f8ef; color: #1e7f4a; }
    .status.pending { background: #fff4d9; color: #8a5a00; }
    .status.error { background: #fde8e8; color: #b42318; }
  `
})
export class DashboardPageComponent implements OnInit {
  protected readonly locale = inject(LocalizationService);
  private readonly labelsService = inject(LabelsService);

  protected readonly totalLabels = signal(0);
  protected readonly synchronizedLabels = signal(0);
  protected readonly pendingLabels = signal(0);
  protected readonly storesCount = signal(0);
  protected readonly summaryRows = signal<Array<{ company: string; store: string; status: string; count: number }>>([]);

  async ngOnInit(): Promise<void> {
    const labels = await this.labelsService.list();
    this.totalLabels.set(labels.length);
    this.synchronizedLabels.set(labels.filter((label) => label.syncStatus === 'sincronizado').length);
    this.pendingLabels.set(labels.filter((label) => label.syncStatus === 'pendiente').length);

    const storeSet = new Set(labels.map((label) => label.tiendaNombre || 'Sin tienda').filter(Boolean));
    this.storesCount.set(storeSet.size);

    const summary = new Map<string, { company: string; store: string; status: string; count: number }>();
    labels.forEach((label) => {
      const company = label.empresaNombre || 'Sin empresa';
      const store = label.tiendaNombre || 'Sin tienda';
      const key = `${company}::${store}::${label.syncStatus}`;
      const current = summary.get(key);
      if (current) {
        current.count += 1;
      } else {
        summary.set(key, { company, store, status: label.syncStatus, count: 1 });
      }
    });

    this.summaryRows.set(Array.from(summary.values()).sort((a, b) => b.count - a.count));
  }
}