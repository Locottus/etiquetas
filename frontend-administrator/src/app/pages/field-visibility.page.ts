import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { EmpresaService, type Empresa } from '../core/services/empresa.service';
import { FieldVisibilityService, type FieldVisibilityComponent, type FieldVisibilityEntry } from '../core/services/field-visibility.service';

const FIELD_MAP: Record<FieldVisibilityComponent, string[]> = {
  products: [
    'productCode',
    'productSku',
    'barCode',
    'itemTitle',
    'price',
    'originalPrice',
    'promotionText',
    'attrCategory',
    'attrName',
    'priceTagBarCode',
    'custFeature3',
    'custFeature4',
    'custFeature5',
    'custFeature6',
    'custFeature7',
    'custFeature8',
    'custFeature9',
    'custFeature10',
    'custFeature11',
    'custFeature12'
  ],
  labels: [
    'productCode',
    'productSku',
    'barCode',
    'itemTitle',
    'promotionText',
    'originalPrice',
    'price',
    'syncStatus',
    'tiendaId',
    'zkongStoreId',
    'priceTagBarCode'
  ],
  dashboard: ['userInfo', 'companyInfo'],
  stores: ['storeName', 'storeAddress', 'storeId', 'externalStoreId', 'contact', 'status', 'syncButton'],
  users: ['userList', 'userEmail', 'userRole', 'userCompany', 'userAdmin', 'userStatus'],
  settings: ['account', 'password', 'baseUrl', 'language', 'storeId'],
  audit: ['title', 'message'],
  handheld: [
    'productSection',
    'productManualCode',
    'scanProductButton',
    'labelSection',
    'labelManualCode',
    'scanLabelButton',
    'syncButton',
    'unbindButton',
    'catalogState',
    'diagnostics'
  ],
  files: [
    'barcode',
    'barCode',
    'picNum',
    'picIndexes',
    'modelColor',
    'modelSize',
    'picSize',
    'itemTitle',
    'parseAlgorithm',
    'pictureBarCode',
    'productBarcode',
    'deleteBarcode'
  ]
};

@Component({
  selector: 'app-field-visibility-page',
  standalone: true,
  imports: [FormsModule],
  template: `
    <section class="page">
      <div class="hero">
        <div>
          <h1>Visibilidad de campos</h1>
          <p>Oculta o muestra campos del frontend customer por empresa y por componente.</p>
        </div>
      </div>

      <div class="filters card">
        <label>
          Empresa
          <select [ngModel]="selectedEmpresaId()" (ngModelChange)="selectedEmpresaId.set($event); void loadCatalog()">
            <option value="">Selecciona una empresa</option>
            @for (empresa of empresas(); track empresa.id) {
              <option [value]="empresa.id">{{ empresa.nombre }}</option>
            }
          </select>
        </label>

        <label>
          Componente customer
          <select [ngModel]="selectedComponent()" (ngModelChange)="selectedComponent.set($event); void loadCatalog()">
            @for (component of components; track component) {
              <option [value]="component">{{ component }}</option>
            }
          </select>
        </label>
      </div>

      @if (loading()) {
        <div class="card">Cargando...</div>
      } @else if (!selectedEmpresaId()) {
        <div class="card empty">Selecciona una empresa para continuar.</div>
      } @else {
        <div class="card">
          <table>
            <thead>
              <tr>
                <th>Campo</th>
                <th>Visible</th>
              </tr>
            </thead>
            <tbody>
              @for (field of rows(); track field.campo) {
                <tr>
                  <td>{{ field.campo }}</td>
                  <td>
                    <input
                      type="checkbox"
                      [checked]="field.visible"
                      (change)="toggleField(field.campo, $any($event.target).checked)"
                    />
                  </td>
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
    '.card { background: #fff; border: 1px solid #d8e2ed; border-radius: 0.75rem; padding: 1rem; }',
    '.filters { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 1rem; }',
    'label { display: grid; gap: 0.35rem; font-weight: 600; }',
    'select, input { padding: 0.6rem 0.75rem; border: 1px solid #c7d2de; border-radius: 0.5rem; }',
    'table { width: 100%; border-collapse: collapse; }',
    'th, td { padding: 0.75rem; border-bottom: 1px solid #e5edf5; text-align: left; }',
    'input[type="checkbox"] { width: 1.1rem; height: 1.1rem; }',
    '.empty { color: #536273; }'
  ]
})
export class FieldVisibilityPageComponent {
  private readonly empresaService = inject(EmpresaService);
  private readonly fieldVisibilityService = inject(FieldVisibilityService);

  protected readonly components: FieldVisibilityComponent[] = ['products', 'labels', 'dashboard', 'stores', 'users', 'settings', 'audit', 'files', 'handheld'];
  protected readonly empresas = signal<Empresa[]>([]);
  protected readonly selectedEmpresaId = signal('');
  protected readonly selectedComponent = signal<FieldVisibilityComponent>('products');
  protected readonly rows = signal<FieldVisibilityEntry[]>([]);
  protected readonly loading = signal(false);

  constructor() {
    void this.loadCompanies();
  }

  async loadCompanies(): Promise<void> {
    this.empresas.set(await this.empresaService.list());
    if (this.empresas().length > 0 && !this.selectedEmpresaId()) {
      this.selectedEmpresaId.set(this.empresas()[0].id);
    }
    await this.loadCatalog();
  }

  protected async loadCatalog(): Promise<void> {
    const empresaId = this.selectedEmpresaId();
    if (!empresaId) {
      this.rows.set([]);
      return;
    }

    this.loading.set(true);
    try {
      const catalog = await this.fieldVisibilityService.list(empresaId, this.selectedComponent());
      const defaultFields = FIELD_MAP[this.selectedComponent()];
      const byCampo = new Map(catalog.fields.map((field) => [field.campo, field]));

      this.rows.set(defaultFields.map((campo) => ({
        campo,
        visible: byCampo.get(campo)?.visible ?? true
      })));
    } finally {
      this.loading.set(false);
    }
  }

  protected async toggleField(campo: string, visible: boolean): Promise<void> {
    const empresaId = this.selectedEmpresaId();
    if (!empresaId) {
      return;
    }

    await this.fieldVisibilityService.upsert({
      empresaId,
      componente: this.selectedComponent(),
      campo,
      visible
    });

    this.rows.update((current) => current.map((item) => item.campo === campo ? { ...item, visible } : item));
  }
}
