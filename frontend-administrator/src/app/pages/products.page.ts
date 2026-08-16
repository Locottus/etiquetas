import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { LocalizationService } from '../core/services/localization.service';
import { EmpresaService, type Empresa } from '../core/services/empresa.service';
import { ArticleService, type ArticleRecord } from '../core/services/article.service';

@Component({
  selector: 'app-products-page',
  standalone: true,
  imports: [FormsModule],
  template: `
    <section class="page">
      <div class="hero">
        <div>
          <h1>{{ locale.t('productsTitle') }}</h1>
          <p>Catalogo de articulos alineado a ZKONG por store/empresa.</p>
        </div>
        <button type="button" class="primary" (click)="resetForm()">Nuevo articulo</button>
      </div>

      <div class="context-card">
        <label>
          Empresa / Store
          <select [ngModel]="selectedCompanyId()" (ngModelChange)="onCompanyChange($event)">
            <option [ngValue]="null">Selecciona una empresa...</option>
            @for (company of companies(); track company.id) {
              <option [ngValue]="company.id">{{ company.nombre }}</option>
            }
          </select>
        </label>
      </div>

      @if (!selectedCompanyId()) {
        <div class="state">Selecciona una empresa para operar articulos.</div>
      } @else {
        <div class="form-card">
          <form (ngSubmit)="save()">
            <div class="form-row">
              <label>
                Product Code
                <input [(ngModel)]="form.productCode" name="productCode" required placeholder="816753723" />
              </label>
              <label>
                Product SKU
                <input [(ngModel)]="form.productSku" name="productSku" placeholder="SKU-816753723" />
              </label>
              <label>
                BarCode
                <input [(ngModel)]="form.barCode" name="barCode" placeholder="816753723" />
              </label>
            </div>
            <div class="form-row">
              <label>
                Item Title
                <input [(ngModel)]="form.itemTitle" name="itemTitle" placeholder="ZKONG 2.9 ESL-BWRY" />
              </label>
              <label>
                Price
                <input [(ngModel)]="form.price" name="price" placeholder="157.90" />
              </label>
              <label>
                Original Price
                <input [(ngModel)]="form.originalPrice" name="originalPrice" placeholder="157.90" />
              </label>
            </div>
            <div class="form-row">
              <label>
                Promotion Text
                <input [(ngModel)]="form.promotionText" name="promotionText" placeholder="Promocion" />
              </label>
              <label>
                Attr Category
                <input [(ngModel)]="form.attrCategory" name="attrCategory" placeholder="default" />
              </label>
              <label>
                Attr Name
                <input [(ngModel)]="form.attrName" name="attrName" placeholder="default" />
              </label>
            </div>
            <div class="actions">
              <button type="submit" class="primary" [disabled]="saving()">{{ editingId() ? 'Guardar cambios' : 'Crear articulo' }}</button>
              <button type="button" class="secondary" (click)="resetForm()">Limpiar</button>
            </div>
          </form>
        </div>

        <div class="table-card">
          @if (loading()) {
            <p class="state">Cargando articulos...</p>
          } @else if (filteredArticles().length === 0) {
            <p class="state">No hay articulos para esta empresa.</p>
          } @else {
            <div class="toolbar">
              <input [ngModel]="searchText()" (ngModelChange)="searchText.set($event || '')" placeholder="Buscar codigo, SKU o nombre" />
            </div>
            <table>
              <thead>
                <tr>
                  <th>Product Code</th>
                  <th>SKU</th>
                  <th>Item Title</th>
                  <th>Price</th>
                  <th>Activo</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (article of filteredArticles(); track article.id) {
                  <tr>
                    <td>{{ article.productCode }}</td>
                    <td>{{ article.productSku || '-' }}</td>
                    <td>{{ article.itemTitle || '-' }}</td>
                    <td>{{ article.price || '-' }}</td>
                    <td>{{ article.activo ? 'Si' : 'No' }}</td>
                    <td>
                      <button type="button" class="secondary small" (click)="edit(article)">Editar</button>
                      <button type="button" class="danger small" (click)="deactivate(article)">Baja</button>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          }
        </div>
      }
    </section>
  `,
  styles: `.page { display: grid; gap: 1rem; }
.hero { display: flex; justify-content: space-between; align-items: center; gap: 1rem; }
h1 { margin: 0 0 0.25rem; }
p { margin: 0; color: #536273; }
.context-card, .form-card, .table-card { padding: 1rem; border: 1px solid #cad8e1; border-radius: 12px; background: #fff; }
.form-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0.7rem; margin-bottom: 0.75rem; }
label { display: grid; gap: 0.35rem; font-weight: 600; color: #23313f; }
input, select, button { font: inherit; }
input, select { padding: 0.65rem 0.75rem; border: 1px solid #cad8e1; border-radius: 8px; }
.actions { display: flex; gap: 0.6rem; }
button { border: 0; border-radius: 999px; padding: 0.7rem 1rem; cursor: pointer; }
.primary { background: #0f6fff; color: #fff; }
.secondary { background: #eef3f8; color: #23313f; }
.danger { background: #fde9e9; color: #9f1d1d; }
.small { padding: 0.45rem 0.7rem; font-size: 0.9rem; }
.state { color: #536273; }
.toolbar { margin-bottom: 0.65rem; }
table { width: 100%; border-collapse: collapse; }
th, td { padding: 0.65rem 0.45rem; border-bottom: 1px solid #e8edf2; text-align: left; }`
})
export class ProductsPageComponent implements OnInit {
  protected readonly locale = inject(LocalizationService);
  private readonly empresaService = inject(EmpresaService);
  private readonly articleService = inject(ArticleService);

  protected readonly companies = signal<Empresa[]>([]);
  protected readonly selectedCompanyId = signal<string | null>(null);
  protected readonly articles = signal<ArticleRecord[]>([]);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly searchText = signal('');
  protected readonly editingId = signal<string | null>(null);

  protected readonly filteredArticles = computed(() => {
    const q = this.searchText().trim().toLowerCase();
    if (!q) {
      return this.articles();
    }

    return this.articles().filter((article) =>
      article.productCode.toLowerCase().includes(q) ||
      (article.productSku || '').toLowerCase().includes(q) ||
      (article.itemTitle || '').toLowerCase().includes(q)
    );
  });

  protected form: {
    productCode: string;
    productSku: string;
    itemTitle: string;
    promotionText: string;
    barCode: string;
    originalPrice: string;
    price: string;
    attrCategory: string;
    attrName: string;
  } = {
    productCode: '',
    productSku: '',
    itemTitle: '',
    promotionText: '',
    barCode: '',
    originalPrice: '',
    price: '',
    attrCategory: '',
    attrName: ''
  };

  async ngOnInit(): Promise<void> {
    const companies = await this.empresaService.list();
    this.companies.set(companies);
  }

  protected async onCompanyChange(empresaId: string | null): Promise<void> {
    this.selectedCompanyId.set(empresaId);
    this.resetForm();
    if (!empresaId) {
      this.articles.set([]);
      return;
    }

    await this.loadArticles(empresaId);
  }

  private toNullable(value: string): string | null {
    const normalized = value.trim();
    return normalized.length > 0 ? normalized : null;
  }

  private async loadArticles(empresaId: string): Promise<void> {
    this.loading.set(true);
    try {
      const records = await this.articleService.list(empresaId);
      this.articles.set(records.filter((item) => item.activo));
    } finally {
      this.loading.set(false);
    }
  }

  protected edit(article: ArticleRecord): void {
    this.editingId.set(article.id);
    this.form = {
      productCode: article.productCode,
      productSku: article.productSku || '',
      itemTitle: article.itemTitle || '',
      promotionText: article.promotionText || '',
      barCode: article.barCode || '',
      originalPrice: article.originalPrice || '',
      price: article.price || '',
      attrCategory: article.attrCategory || '',
      attrName: article.attrName || ''
    };
  }

  protected resetForm(): void {
    this.editingId.set(null);
    this.form = {
      productCode: '',
      productSku: '',
      itemTitle: '',
      promotionText: '',
      barCode: '',
      originalPrice: '',
      price: '',
      attrCategory: '',
      attrName: ''
    };
  }

  protected async save(): Promise<void> {
    const empresaId = this.selectedCompanyId();
    if (!empresaId) {
      return;
    }

    if (!this.form.productCode.trim()) {
      return;
    }

    this.saving.set(true);
    try {
      const payload = {
        empresaId,
        productCode: this.form.productCode.trim(),
        productSku: this.toNullable(this.form.productSku),
        itemTitle: this.toNullable(this.form.itemTitle),
        promotionText: this.toNullable(this.form.promotionText),
        barCode: this.toNullable(this.form.barCode),
        originalPrice: this.toNullable(this.form.originalPrice),
        price: this.toNullable(this.form.price),
        attrCategory: this.toNullable(this.form.attrCategory),
        attrName: this.toNullable(this.form.attrName),
        activo: true
      };

      const editingId = this.editingId();
      if (editingId) {
        await this.articleService.update(editingId, payload);
      } else {
        await this.articleService.create(payload);
      }

      await this.loadArticles(empresaId);
      this.resetForm();
    } finally {
      this.saving.set(false);
    }
  }

  protected async deactivate(article: ArticleRecord): Promise<void> {
    const empresaId = this.selectedCompanyId();
    if (!empresaId) {
      return;
    }

    await this.articleService.deactivate(article.id);
    await this.loadArticles(empresaId);
  }
}