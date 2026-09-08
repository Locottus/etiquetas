import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { EmpresaService, type Empresa } from '../core/services/empresa.service';
import { UiTextCustomizationService, type UiTextCustomizationRecord, type UiTextCustomizationPortal, type UiTextCustomizationLanguage, type UiTextCustomizationModule } from '../core/services/ui-text-customization.service';
import { LocalizationService } from '../core/services/localization.service';

const allowedModules: UiTextCustomizationModule[] = ['labels', 'products', 'stores', 'dashboard', 'files'];

type UiTextCustomizationRow = {
  id: string | null;
  clave: string;
  textoBase: string;
  textoPersonalizado: string;
  hasOverride: boolean;
};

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
        <div class="hero-actions">
          <button type="button" class="secondary" [disabled]="rebuildingCatalog()" (click)="rebuildCatalog()">
            {{ rebuildingCatalog() ? 'Reimportando...' : 'Reimportar claves (admin + customer)' }}
          </button>
        </div>
      </div>

      <div class="filters card">
        <label>
          Empresa
          <select [ngModel]="selectedEmpresaId()" (ngModelChange)="selectedEmpresaId.set($event); void onScopeChange()">
            <option value="">Selecciona una empresa</option>
            @for (empresa of empresas(); track empresa.id) {
              <option [value]="empresa.id">{{ empresa.nombre }}</option>
            }
          </select>
        </label>
        <label>
          Portal
          <select [ngModel]="selectedPortal()" (ngModelChange)="selectedPortal.set($event); void onScopeChange()">
            <option value="customer">Customer</option>
            <option value="administrator">Administrator</option>
          </select>
        </label>
        <label>
          Idioma
          <select [ngModel]="selectedIdioma()" (ngModelChange)="selectedIdioma.set($event); void onScopeChange()">
            <option value="es">es</option>
            <option value="en">en</option>
            <option value="fr">fr</option>
            <option value="pt">pt</option>
          </select>
        </label>
        <label>
          Módulo
          <select [ngModel]="selectedModulo()" (ngModelChange)="selectedModulo.set($event); void onScopeChange()">
            @for (modulo of allowedModules; track modulo) {
              <option [value]="modulo">{{ modulo }}</option>
            }
          </select>
        </label>
      </div>

      @if (selectedEmpresaId()) {
        <div class="card create-panel">
          <h3>Agregar override</h3>
          <label>
            Clave
            <input [ngModel]="newClave()" (ngModelChange)="newClave.set($event)" list="uiTextSuggestions" placeholder="Ej: labelsTitle" />
          </label>
          <datalist id="uiTextSuggestions">
            @for (key of availableKeys(); track key) {
              <option [value]="key"></option>
            }
          </datalist>
          <label>
            Texto personalizado
            <input [ngModel]="newText()" (ngModelChange)="newText.set($event)" />
          </label>
          <div class="actions">
            <button type="button" class="primary" (click)="createOverride()">Guardar nuevo</button>
          </div>
        </div>
      }

      @if (editingEntry()) {
        <div class="card edit-panel">
          <h3>Editar override</h3>
          <label>
            Clave
            <input [ngModel]="draftClave()" (ngModelChange)="draftClave.set($event)" />
          </label>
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

      @if (errorMessage()) {
        <div class="card error">{{ errorMessage() }}</div>
      }

      @if (successMessage()) {
        <div class="card success">{{ successMessage() }}</div>
      }

      @if (loading()) {
        <div class="card">Cargando...</div>
      } @else if (!selectedEmpresaId()) {
        <div class="card empty">Selecciona una empresa para continuar.</div>
      } @else {
        <div class="card">
          <label>
            Buscar clave o texto
            <input
              [ngModel]="searchTerm()"
              (ngModelChange)="searchTerm.set($event)"
              placeholder="Ej: productsTitle, Guardar, actionDelete"
            />
          </label>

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
              @for (item of filteredRows(); track item.clave) {
                <tr>
                  <td>{{ item.clave }}</td>
                  <td>{{ item.textoBase }}</td>
                  <td>{{ item.textoPersonalizado || '-' }}</td>
                  <td>{{ item.hasOverride ? 'Personalizado' : 'Base' }}</td>
                  <td>
                    <button type="button" [disabled]="!item.hasOverride" (click)="startEdit(item)">Editar</button>
                    <button type="button" [disabled]="!item.id" (click)="remove(item.id)">Eliminar</button>
                  </td>
                </tr>
              }
              @if (rows().length === 0) {
                <tr>
                  <td colspan="5">Sin registros para este alcance.</td>
                </tr>
              } @else if (filteredRows().length === 0) {
                <tr>
                  <td colspan="5">Sin coincidencias para la búsqueda actual.</td>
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
    '.hero { display: flex; justify-content: space-between; align-items: center; gap: 1rem; }',
    '.hero-actions { display: flex; align-items: center; gap: 0.5rem; }',
    '.card { background: #fff; border: 1px solid #d8e2ed; border-radius: 0.75rem; padding: 1rem; }',
    '.filters { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 1rem; }',
    'label { display: grid; gap: 0.35rem; font-weight: 600; }',
    'select, input, button { padding: 0.6rem 0.75rem; border: 1px solid #c7d2de; border-radius: 0.5rem; }',
    'table { width: 100%; border-collapse: collapse; }',
    'th, td { padding: 0.75rem; border-bottom: 1px solid #e5edf5; text-align: left; }',
    '.empty { color: #536273; }',
    '.actions { display: flex; gap: 0.5rem; }',
    '.error { border-color: #f2b8b5; color: #8d1b14; background: #fff3f2; }',
    '.success { border-color: #a8e0b7; color: #165d2b; background: #eefcf2; }'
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
  protected readonly rows = signal<UiTextCustomizationRow[]>([]);
  protected readonly editingEntry = signal<UiTextCustomizationRow | null>(null);
  protected readonly draftClave = signal('');
  protected readonly draftText = signal('');
  protected readonly newClave = signal('');
  protected readonly newText = signal('');
  protected readonly searchTerm = signal('');
  protected readonly rebuildingCatalog = signal(false);
  protected readonly availableKeys = signal<string[]>([]);
  protected readonly errorMessage = signal('');
  protected readonly successMessage = signal('');

  protected readonly filteredRows = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    if (!term) {
      return this.rows();
    }

    return this.rows().filter((item) => {
      return item.clave.toLowerCase().includes(term)
        || item.textoBase.toLowerCase().includes(term)
        || item.textoPersonalizado.toLowerCase().includes(term);
    });
  });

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

  protected async onScopeChange(): Promise<void> {
    this.cancelEdit();
    this.errorMessage.set('');
    this.successMessage.set('');
    await this.loadRows();
  }

  protected async loadRows(): Promise<void> {
    const empresaId = this.selectedEmpresaId();
    if (!empresaId) {
      this.rows.set([]);
      this.availableKeys.set([]);
      return;
    }

    this.loading.set(true);
    try {
      const scope = {
        empresaId,
        portal: this.selectedPortal(),
        idioma: this.selectedIdioma(),
        modulo: this.selectedModulo()
      } as const;

      const [overrides, catalog] = await Promise.all([
        this.uiTextCustomizationService.listScope(scope),
        this.uiTextCustomizationService.getCatalog(scope)
      ]);

      const fallbackKeys = this.getFallbackKeys(scope.modulo, scope.idioma);
      const baseCatalog = this.locale.getTranslationsForLanguage(scope.idioma);
      const candidateKeys = (catalog?.keys ?? []).filter((key) => key.trim().length > 0);

      const keySet = new Set<string>([...candidateKeys, ...fallbackKeys, ...overrides.map((item) => item.clave)]);
      const overrideByKey = new Map<string, UiTextCustomizationRecord>(overrides.map((item) => [item.clave, item]));
      const sortedKeys = [...keySet].sort((a, b) => a.localeCompare(b));

      const composedRows: UiTextCustomizationRow[] = sortedKeys.map((key) => {
        const override = overrideByKey.get(key);
        const textoBase = baseCatalog[key] ?? '-';
        return {
          id: override?.id ?? null,
          clave: key,
          textoBase,
          textoPersonalizado: override?.texto ?? '',
          hasOverride: Boolean(override)
        };
      });

      const keysWithoutOverride = sortedKeys.filter((key) => !overrideByKey.has(key));
      this.availableKeys.set(keysWithoutOverride);
      this.rows.set(composedRows);
      this.errorMessage.set('');
    } catch {
      this.rows.set([]);
      this.availableKeys.set([]);
      this.errorMessage.set('No fue posible cargar el catálogo de textos para este alcance.');
      this.successMessage.set('');
    } finally {
      this.loading.set(false);
    }
  }

  protected async rebuildCatalog(): Promise<void> {
    this.errorMessage.set('');
    this.successMessage.set('');
    this.rebuildingCatalog.set(true);

    try {
      const result = await this.uiTextCustomizationService.rebuildCatalog();
      this.successMessage.set(
        `Catálogo actualizado. Administrator: ${result?.administrator ?? 0} claves. Customer: ${result?.customer ?? 0} claves.`
      );
      await this.loadRows();
    } catch {
      this.errorMessage.set('No fue posible reimportar claves desde ambos frontends.');
    } finally {
      this.rebuildingCatalog.set(false);
    }
  }

  private getFallbackKeys(modulo: UiTextCustomizationModule, idioma: UiTextCustomizationLanguage): string[] {
    const baseCatalog = this.locale.getTranslationsForLanguage(idioma);
    const allKeys = Object.keys(baseCatalog);
    const modulePrefixes: Record<UiTextCustomizationModule, string[]> = {
      labels: ['labels', 'navLabels', 'metricTotalLabels', 'metricConnectedLabels'],
      products: ['products', 'navProducts'],
      stores: ['stores', 'localStores', 'departments', 'companiesStores', 'navStores'],
      dashboard: ['dashboard', 'navDashboard', 'metric'],
      files: ['files', 'navFiles']
    };

    const prefixes = modulePrefixes[modulo] ?? [];
    return allKeys.filter((key) => prefixes.some((prefix) => key.startsWith(prefix)));
  }

  protected async createOverride(): Promise<void> {
    const empresaId = this.selectedEmpresaId();
    const clave = this.newClave().trim();
    const texto = this.newText().trim();

    if (!empresaId) {
      this.errorMessage.set('Selecciona una empresa antes de guardar.');
      return;
    }

    if (!clave) {
      this.errorMessage.set('La clave es obligatoria.');
      return;
    }

    if (!texto) {
      this.errorMessage.set('El texto personalizado es obligatorio.');
      return;
    }

    await this.uiTextCustomizationService.upsert({
      empresaId,
      portal: this.selectedPortal(),
      idioma: this.selectedIdioma(),
      modulo: this.selectedModulo(),
      clave,
      texto
    });

    this.newClave.set('');
    this.newText.set('');
    this.errorMessage.set('');
    this.successMessage.set('Override guardado correctamente.');
    await this.loadRows();
  }

  protected startEdit(item: UiTextCustomizationRow): void {
    if (!item.hasOverride) {
      return;
    }

    this.editingEntry.set(item);
    this.draftClave.set(item.clave);
    this.draftText.set(item.textoPersonalizado);
  }

  protected cancelEdit(): void {
    this.editingEntry.set(null);
    this.draftClave.set('');
    this.draftText.set('');
  }

  protected async saveDraft(): Promise<void> {
    const entry = this.editingEntry();
    const empresaId = this.selectedEmpresaId();
    const nextClave = this.draftClave().trim();
    const nextText = this.draftText().trim();

    if (!entry || !empresaId) {
      return;
    }

    if (!nextClave) {
      this.errorMessage.set('La clave es obligatoria.');
      return;
    }

    if (!nextText) {
      this.errorMessage.set('El texto personalizado es obligatorio.');
      return;
    }

    const scope = {
      empresaId,
      portal: this.selectedPortal(),
      idioma: this.selectedIdioma(),
      modulo: this.selectedModulo()
    } as const;

    await this.uiTextCustomizationService.upsert({
      ...scope,
      clave: nextClave,
      texto: nextText
    });

    if (entry.id && entry.clave !== nextClave) {
      await this.uiTextCustomizationService.remove(entry.id, scope);
    }

    this.cancelEdit();
    this.errorMessage.set('');
    this.successMessage.set('Override actualizado correctamente.');
    await this.loadRows();
  }

  protected async remove(id: string | null): Promise<void> {
    const empresaId = this.selectedEmpresaId();
    if (!id || !empresaId) {
      return;
    }

    await this.uiTextCustomizationService.remove(id, {
      empresaId,
      portal: this.selectedPortal(),
      idioma: this.selectedIdioma(),
      modulo: this.selectedModulo()
    });
    this.successMessage.set('Override eliminado correctamente.');
    await this.loadRows();
  }
}
