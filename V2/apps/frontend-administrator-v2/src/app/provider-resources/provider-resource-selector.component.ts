import { Component, inject } from '@angular/core';
import { ProviderResourceScope } from './provider-resource-scope';

@Component({
  selector: 'app-provider-resource-selector',
  template: `
    @if (scope.busy()) { <p role="status">Cargando…</p> }
    @if (scope.error()) { <p class="error" role="alert">{{ scope.error() }}</p> }
    <fieldset [disabled]="scope.busy()">
      <label>Empresa<select [value]="scope.companyId()" (change)="scope.selectCompany($any($event.target).value)">
        <option value="">Selecciona una empresa</option>
        @for (company of scope.companies(); track company.id) { <option [value]="company.id">{{ company.name }}</option> }
      </select></label>
      <label>Conexión<select [disabled]="!scope.companyId()" [value]="scope.connectionId()" (change)="scope.selectConnection($any($event.target).value)">
        <option value="">Selecciona una conexión</option>
        @for (connection of scope.connections(); track connection.id) { <option [value]="connection.id">{{ connection.name }} ({{ connection.providerCode }})</option> }
      </select></label>
      <label>Tienda mapeada<select [disabled]="!scope.connectionId()" [value]="scope.storeId()" (change)="scope.selectStore($any($event.target).value)">
        <option value="">Selecciona una tienda</option>
        @for (store of scope.stores(); track store.externalId) { <option [value]="store.storeId">{{ store.name }} ({{ store.externalId }})</option> }
      </select></label>
    </fieldset>
    @if (!scope.busy()) {
      @if (!scope.companies().length) { <p>No hay empresas disponibles.</p> }
      @else if (scope.companyId() && !scope.connections().length) { <p>La empresa no tiene conexiones.</p> }
      @else if (scope.connectionId() && !scope.stores().length) { <p>La conexión no tiene tiendas mapeadas.</p> }
    }
    <div class="actions">
      <button type="button" [disabled]="scope.busy()" (click)="scope.loadCompanies()">Recargar empresas</button>
      @if (scope.companyId()) { <button type="button" [disabled]="scope.busy()" (click)="scope.selectCompany(scope.companyId())">Recargar conexiones</button> }
      @if (scope.connectionId()) { <button type="button" [disabled]="scope.busy()" (click)="scope.selectConnection(scope.connectionId())">Recargar tiendas</button> }
    </div>
  `,
  styleUrl: './provider-resources.css'
})
export class ProviderResourceSelectorComponent { readonly scope = inject(ProviderResourceScope); }
