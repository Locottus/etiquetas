import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DepartmentService, type DepartmentRecord } from '../core/services/department.service';
import { EmpresaService, type Empresa } from '../core/services/empresa.service';

@Component({
  selector: 'app-departments-page',
  standalone: true,
  imports: [FormsModule],
  template: `
    <section class="page">
      <div class="hero">
        <div>
          <h1>Departamentos</h1>
          <p>Organiza los departamentos por empresa.</p>
        </div>
        <button type="button" class="primary" (click)="resetForm()">Nuevo departamento</button>
      </div>

      <div class="form-card">
        <form (ngSubmit)="submitDepartment()">
          <div class="form-row">
            <label>
              Nombre
              <input [(ngModel)]="form.nombre" name="nombre" placeholder="Compras" required />
            </label>
            <label>
              Código
              <input [(ngModel)]="form.codigo" name="codigo" placeholder="CMP" />
            </label>
          </div>
          <div class="form-row">
            <label>
              Empresa
              <select [(ngModel)]="form.empresaId" name="empresaId">
                <option [value]="null">— Sin empresa —</option>
                @for (company of companies(); track company.id) {
                  <option [value]="company.id">{{ company.nombre }}</option>
                }
              </select>
            </label>
          </div>
          <div class="actions">
            <button type="submit" class="primary">Guardar</button>
            <button type="button" class="secondary" (click)="resetForm()">Limpiar</button>
          </div>
        </form>
      </div>

      <div class="table-card">
        @if (loading()) {
          <p class="helper">Cargando departamentos...</p>
        } @else {
          <table>
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Código</th>
                <th>Empresa</th>
                <th>Activo</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (department of departments(); track department.id) {
                <tr>
                  <td>{{ department.nombre }}</td>
                  <td>{{ department.codigo || '—' }}</td>
                  <td>{{ department.empresaNombre || 'Sin empresa' }}</td>
                  <td>{{ department.activo ? 'Sí' : 'No' }}</td>
                  <td>
                    <button type="button" class="secondary" (click)="editDepartment(department)">Editar</button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        }
      </div>
    </section>
  `,
  styles: `.page { display: grid; gap: 1rem; } .hero { display: flex; justify-content: space-between; align-items: center; gap: 1rem; } h1 { margin: 0 0 0.25rem; } p { margin: 0; color: #536273; } .form-card, .table-card { padding: 1rem; border: 1px solid #cad8e1; border-radius: 12px; background: white; box-shadow: 0 1px 2px rgba(0,0,0,0.04); } .form-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0.75rem; margin-bottom: 0.75rem; } label { display: grid; gap: 0.35rem; font-weight: 600; color: #23313f; } input, select, button { font: inherit; } input, select { padding: 0.7rem 0.75rem; border: 1px solid #cad8e1; border-radius: 8px; } .actions { display: flex; gap: 0.75rem; } button { border: 0; border-radius: 999px; padding: 0.7rem 1rem; cursor: pointer; } .primary { background: #0f6fff; color: white; } .secondary { background: #eef3f8; color: #23313f; } table { width: 100%; border-collapse: collapse; } th, td { padding: 0.7rem 0.5rem; border-bottom: 1px solid #e8edf2; text-align: left; } .helper { color: #536273; }`
})
export class DepartmentsPageComponent implements OnInit {
  private readonly departmentService = inject(DepartmentService);
  private readonly empresaService = inject(EmpresaService);

  protected readonly departments = signal<DepartmentRecord[]>([]);
  protected readonly companies = signal<Empresa[]>([]);
  protected readonly loading = signal(true);
  protected editingId: string | null = null;
  protected form: Partial<DepartmentRecord> = { nombre: '', codigo: '', activo: true, empresaId: null };

  async ngOnInit(): Promise<void> {
    await Promise.all([this.loadDepartments(), this.loadCompanies()]);
  }

  protected async submitDepartment(): Promise<void> {
    const payload = {
      nombre: this.form.nombre?.trim(),
      codigo: this.form.codigo?.trim() || null,
      activo: this.form.activo ?? true,
      empresaId: this.form.empresaId ?? null
    };

    if (!payload.nombre) {
      return;
    }

    try {
      if (this.editingId) {
        await this.departmentService.update(this.editingId, payload);
      } else {
        await this.departmentService.create(payload);
      }
      await this.loadDepartments();
      this.resetForm();
    } catch (error) {
      console.error('Unable to save department', error);
    }
  }

  protected editDepartment(department: DepartmentRecord): void {
    this.editingId = department.id;
    this.form = { ...department };
  }

  protected resetForm(): void {
    this.editingId = null;
    this.form = { nombre: '', codigo: '', activo: true, empresaId: null };
  }

  private async loadDepartments(): Promise<void> {
    this.loading.set(true);
    try {
      this.departments.set(await this.departmentService.list());
    } finally {
      this.loading.set(false);
    }
  }

  private async loadCompanies(): Promise<void> {
    try {
      this.companies.set(await this.empresaService.list());
    } catch (error) {
      console.error('Unable to load companies', error);
    }
  }
}
