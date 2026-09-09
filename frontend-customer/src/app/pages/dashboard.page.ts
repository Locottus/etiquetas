import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';

import { AuthService } from '../core/services/auth.service';
import { FieldVisibilityService, type FieldVisibilityComponent } from '../core/services/field-visibility.service';
import { LocalizationService } from '../core/services/localization.service';

@Component({
  selector: 'app-dashboard-page',
  standalone: true,
  imports: [DatePipe],
  template: `
    <section class="page">
      <header>
        <p class="eyebrow">{{ locale.t('dashboardEyebrow') }}</p>
        <h1>{{ locale.t('dashboardTitle') }}</h1>
        <p>{{ locale.t('dashboardMessage') }}</p>
      </header>

      <div class="cards">
        @if (isFieldVisible('userInfo')) {
          <article class="card">
            <h2>{{ locale.t('userInfoTitle') }}</h2>
            @if (user(); as currentUser) {
              <dl>
                <div><dt>{{ locale.t('fieldUser') }}</dt><dd>{{ currentUser.usuario }}</dd></div>
                <div><dt>{{ locale.t('fieldRole') }}</dt><dd>{{ currentUser.tipoUsuarioDescripcion }}</dd></div>
                <div>
                  <dt>{{ locale.t('fieldStatus') }}</dt>
                  <dd>
                    <span class="badge" [class.badge-off]="!currentUser.activo">
                      {{ currentUser.activo ? locale.t('statusActive') : locale.t('statusInactive') }}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>{{ locale.t('fieldAccessStart') }}</dt>
                  <dd>{{ (currentUser.fechaInicio | date: 'mediumDate') || locale.t('notAvailable') }}</dd>
                </div>
                <div>
                  <dt>{{ locale.t('fieldAccessEnd') }}</dt>
                  <dd>{{ (currentUser.fechaExpiracion | date: 'mediumDate') || locale.t('notAvailable') }}</dd>
                </div>
              </dl>
            } @else {
              <p class="muted">{{ locale.t('notAvailable') }}</p>
            }
          </article>
        }

        @if (isFieldVisible('companyInfo')) {
          <article class="card">
            <h2>{{ locale.t('companyInfoTitle') }}</h2>
            @if (empresa(); as company) {
              <dl>
                <div><dt>{{ locale.t('fieldCompany') }}</dt><dd>{{ company.nombre }}</dd></div>
                <div><dt>{{ locale.t('fieldAddress') }}</dt><dd>{{ company.direccion || locale.t('notAvailable') }}</dd></div>
                <div><dt>{{ locale.t('fieldPhone') }}</dt><dd>{{ company.telefono || locale.t('notAvailable') }}</dd></div>
                <div><dt>{{ locale.t('fieldWebsite') }}</dt><dd>{{ company.paginaWeb || locale.t('notAvailable') }}</dd></div>
                <div>
                  <dt>{{ locale.t('fieldStatus') }}</dt>
                  <dd>
                    <span class="badge" [class.badge-off]="!company.activo">
                      {{ company.activo ? locale.t('statusActive') : locale.t('statusInactive') }}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>{{ locale.t('fieldServiceStart') }}</dt>
                  <dd>{{ (company.fechaInicio | date: 'mediumDate') || locale.t('notAvailable') }}</dd>
                </div>
                <div class="highlight">
                  <dt>{{ locale.t('fieldServiceEnd') }}</dt>
                  <dd>
                    {{ (company.fechaExpiracion | date: 'mediumDate') || locale.t('notAvailable') }}
                    @if (serviceDaysRemaining() !== null) {
                      <small [class.expired]="isServiceExpired()">
                        @if (isServiceExpired()) {
                          {{ locale.t('serviceExpired') }}
                        } @else {
                          {{ serviceDaysRemaining() }} {{ locale.t('fieldDaysRemaining') }}
                        }
                      </small>
                    }
                  </dd>
                </div>
                <div><dt>{{ locale.t('fieldMerchant') }}</dt><dd>{{ company.merchantName || locale.t('notAvailable') }}</dd></div>
                <div><dt>{{ locale.t('fieldZkongStore') }}</dt><dd>{{ company.zkongStoreId || locale.t('notAvailable') }}</dd></div>
                <div>
                  <dt>{{ locale.t('fieldLastSync') }}</dt>
                  <dd>{{ (company.fechaSincronizacion | date: 'medium') || locale.t('notAvailable') }}</dd>
                </div>
              </dl>
            } @else {
              <p class="muted">{{ locale.t('noCompany') }}</p>
            }
          </article>
        }
      </div>
<!--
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
     -->
  `,
  styles: `
    .page { display: grid; gap: 1rem; }
    .eyebrow { margin: 0; text-transform: uppercase; letter-spacing: 0.12em; color: #0fb3c8; font-size: 0.78rem; }
    h1 { margin: 0.25rem 0; }
    header p:last-child { color: #536273; margin: 0; }
    .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 1rem; align-items: start; }
    .card { padding: 1rem; border: 1px solid #cad8e1; border-radius: 12px; background: #ffffff; display: grid; gap: 0.6rem; }
    .card h2 { margin: 0; font-size: 1.05rem; color: #081627; }
    dl { margin: 0; display: grid; gap: 0.45rem; }
    dl > div { display: grid; grid-template-columns: minmax(120px, 45%) 1fr; gap: 0.5rem; }
    dt { color: #536273; font-size: 0.85rem; }
    dd { margin: 0; color: #081627; font-size: 0.9rem; word-break: break-word; }
    .highlight dd { font-weight: 600; }
    .highlight small { display: block; font-weight: 400; color: #0f766e; }
    .highlight small.expired { color: #b42318; }
    .badge { display: inline-block; padding: 0.15rem 0.55rem; border-radius: 999px; background: #d1fadf; color: #05603a; font-size: 0.78rem; }
    .badge-off { background: #fee4e2; color: #b42318; }
    .muted { color: #536273; margin: 0; font-size: 0.88rem; }
    .metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 1rem; }
    .metrics article { padding: 1rem; border: 1px solid #cad8e1; border-radius: 12px; background: #f8fbfd; }
    .metrics span { display: block; color: #536273; margin-bottom: 0.6rem; }
    .metrics strong { font-size: 1.6rem; color: #081627; }
  `
})
export class DashboardPageComponent implements OnInit {
  protected readonly locale = inject(LocalizationService);
  private readonly auth = inject(AuthService);
  private readonly fieldVisibilityService = inject(FieldVisibilityService);

  protected readonly user = computed(() => this.auth.currentUser());
  protected readonly empresa = computed(() => this.auth.currentEmpresa());
  protected readonly hiddenFields = signal<Record<string, boolean>>({});

  protected readonly serviceDaysRemaining = computed(() => {
    const end = this.auth.currentEmpresa()?.fechaExpiracion;
    if (!end) {
      return null;
    }

    const endTime = new Date(end).getTime();
    if (Number.isNaN(endTime)) {
      return null;
    }

    return Math.ceil((endTime - Date.now()) / 86_400_000);
  });

  protected readonly isServiceExpired = computed(() => (this.serviceDaysRemaining() ?? 0) < 0);

  protected isFieldVisible(field: string): boolean {
    return this.hiddenFields()[field] !== false;
  }

  constructor() {
    void this.auth.loadProfile();
  }

  async ngOnInit(): Promise<void> {
    const empresaId = this.auth.currentEmpresa()?.id ?? null;
    if (empresaId) {
      const config = await this.fieldVisibilityService.list(empresaId, 'dashboard' as FieldVisibilityComponent);
      this.hiddenFields.set(config);
    }

    await this.locale.loadOverridesForScope(
      empresaId,
      'customer',
      'dashboard',
      this.locale.currentLanguage()
    );
  }
}