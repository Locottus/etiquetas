import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';

import { EmpresaService, type Empresa } from '../core/services/empresa.service';
import { UiTextCustomizationService, type UiTextCustomizationRecord, type UiTextCustomizationPortal, type UiTextCustomizationLanguage, type UiTextCustomizationModule } from '../core/services/ui-text-customization.service';
import { LocalizationService } from '../core/services/localization.service';

const allowedModules: UiTextCustomizationModule[] = ['labels', 'products', 'stores', 'dashboard', 'files'];

@Component({
  selector: 'app-ui-text-customizations-page',
  standalone: true,
  imports: [FormsModule],
  template: `
    <section class="page">
      <div class="hero">
        <div>
          <h1>Textos UI</h1>
          <p>Personaliza textos por empresa, portal, idioma y módulo.</p>
        </div>
      </div>

      <div class="filters card">
        <label>
          Empresa
          <select [ngModel]="selectedEmpresaId()" (ngModelChange)="selectedEmpresaId.set($event)">
            <option value="">Selecciona una empresa</option>
            @for (empresa of empresas(); track empresa.id) {
              <option [value]="empresa.id">{{ empresa.nombre }}</option>
            }
          </select>
        </label>
        <label>
          Portal
          <select [ngModel]="selectedPortal()" (ngModelChange)="selectedPortal.set($event)">
            <option value="customer">Customer</option>
            <option value="administrator">Administrator</option>
          </select>
        </label>
        <label>
          Idioma
          <select [ngModel]="selectedIdioma()" (ngModelChange)="selectedIdioma.set($event)">
            <option value="es">es</option>
            <option value="en">en</option>
            <option value="fr">fr</option>
            <option value="pt">pt</option>
          </select>
        </label>
        <label>
          Módulo
          <select [ngModel]="selectedModulo()" (ngModelChange)="selectedModulo.set($event); void loadRows()">
            @for (modulo of allowedModules; track modulo) {
              <option [value]="modulo">{{ modulo }}</option>
            }
          </select>
        </label>
      </div>

      @if (editingEntry()) {
        <div class="card edit-panel">
          <h3>Editar override</h3>
          <label>
            Texto personalizado
            <input [ngModel]="draftText()" (ngModelChange)="draftText.set($event)" />
          </label>
          <div class="actions">
            <button type="button" class="primary" (click)="saveDraft()">Guardar</button>
            <button type="button" class="secondary" (click)="cancelEdit()">Cancelar</button>
          </div>
        </div>
      }

      @if (loading()) {
        <div class="card">Cargando...</div>
      } @else if (!selectedEmpresaId()) {
        <div class="card empty">Selecciona una empresa para continuar.</div>
      } @else {
        <div class="card">
          <table>
            <thead>
              <tr>
                <th>Clave</th>
                <th>Texto base</th>
                <th>Texto personalizado</th>
                <th>Estado</th>
                <th>Acción</th>
              </tr>
            </thead>
            <tbody>
              @for (item of rows(); track item.id) {
                <tr>
                  <td>{{ item.clave }}</td>
                  <td>{{ getBaseText(item.clave) }}</td>
                  <td>{{ item.texto || '-' }}</td>
                  <td>Personalizado</td>
                  <td>
                    <button type="button" (click)="startEdit(item)">Editar</button>
                    <button type="button" (click)="remove(item.id)">Eliminar</button>
                  </td>
                </tr>
              }
              @if (rows().length === 0) {
                <tr>
                  <td colspan="5">Sin registros para este alcance.</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </section>
  `,
  styles: [
    '.page { display: grid; gap: 1rem; }',
    '.hero { display: flex; justify-content: space-between; align-items: center; }',
    '.card { background: #fff; border: 1px solid #d8e2ed; border-radius: 0.75rem; padding: 1rem; }',
    '.filters { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 1rem; }',
    'label { display: grid; gap: 0.35rem; font-weight: 600; }',
    'select, button { padding: 0.6rem 0.75rem; border: 1px solid #c7d2de; border-radius: 0.5rem; }',
    'table { width: 100%; border-collapse: collapse; }',
    'th, td { padding: 0.75rem; border-bottom: 1px solid #e5edf5; text-align: left; }',
    '.empty { color: #536273; }'
  ]
})
export class UiTextCustomizationPageComponent {
  private readonly empresaService = inject(EmpresaService);
  private readonly uiTextCustomizationService = inject(UiTextCustomizationService);
  private readonly locale = inject(LocalizationService);

  protected readonly empresas = signal<Empresa[]>([]);
  protected readonly loading = signal(false);
  protected readonly selectedEmpresaId = signal('');
  protected readonly selectedPortal = signal<UiTextCustomizationPortal>('customer');
  protected readonly selectedIdioma = signal<UiTextCustomizationLanguage>('es');
  protected readonly selectedModulo = signal<UiTextCustomizationModule>('products');
  protected readonly rows = signal<UiTextCustomizationRecord[]>([]);
  protected readonly editingEntry = signal<UiTextCustomizationRecord | null>(null);
  protected readonly draftText = signal('');

  protected readonly allowedModules = allowedModules;

  constructor() {
    void this.loadCompanies();
  }

  async loadCompanies(): Promise<void> {
    this.empresas.set(await this.empresaService.list());
    if (this.empresas().length > 0) {
      this.selectedEmpresaId.set(this.empresas()[0].id);
      await this.loadRows();
    }
  }

  protected async loadRows(): Promise<void> {
    const empresaId = this.selectedEmpresaId();
    if (!empresaId) {
      this.rows.set([]);
      return;
    }

    this.loading.set(true);
    try {
      const data = await this.uiTextCustomizationService.listScope({
        empresaId,
        portal: this.selectedPortal(),
        idioma: this.selectedIdioma(),
        modulo: this.selectedModulo()
      });
      this.rows.set(data);
    } finally {
      this.loading.set(false);
    }
  }

  protected getBaseText(clave: string): string {
    try {
      return this.locale.t(clave as never);
    } catch {
      return '-';
    }
  }

  protected startEdit(item: UiTextCustomizationRecord): void {
    this.editingEntry.set(item);
    this.draftText.set(item.texto);
  }

  protected cancelEdit(): void {
    this.editingEntry.set(null);
    this.draftText.set('');
  }

  protected async saveDraft(): Promise<void> {
    const entry = this.editingEntry();
    const empresaId = this.selectedEmpresaId();
    if (!entry || !empresaId) {
      return;
    }

    await this.uiTextCustomizationService.upsert({
      empresaId,
      portal: this.selectedPortal(),
      idioma: this.selectedIdioma(),
      modulo: this.selectedModulo(),
      clave: entry.clave,
      texto: this.draftText()
    });

    this.cancelEdit();
    await this.loadRows();
  }

  protected async remove(id: string): Promise<void> {
    await this.uiTextCustomizationService.remove(id);
    await this.loadRows();
  }

  protected readonly localeText = computed(() => this.locale.t('labelsTitle'));
}
