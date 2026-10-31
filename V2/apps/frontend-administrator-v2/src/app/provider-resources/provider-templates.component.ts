import { Component, computed, effect, inject, signal } from '@angular/core';
import { ProviderResourcesService, ProviderTemplate } from '../core/provider-resources.service';
import { ProviderResourceScope } from './provider-resource-scope';
import { ProviderResourceList } from './provider-resource-list';
import { ProviderResourceSelectorComponent } from './provider-resource-selector.component';
import { LabelResourceAssignmentComponent } from './label-resource-assignment.component';

@Component({
  selector: 'app-provider-templates',
  imports: [ProviderResourceSelectorComponent, LabelResourceAssignmentComponent],
  providers: [ProviderResourceScope],
  templateUrl: './provider-templates.component.html',
  styleUrl: './provider-resources.css'
})
export class ProviderTemplatesComponent {
  readonly scope = inject(ProviderResourceScope);
  private readonly api = inject(ProviderResourcesService);
  readonly list = new ProviderResourceList<ProviderTemplate>(async () => (await this.api.templates(this.scope.companyId(), this.scope.storeId(), this.scope.connectionId())).templates);
  readonly sizeFilter = signal('');
  readonly assignmentResourceId = signal('');
  constructor() { effect(() => { this.scope.storeId(); this.assignmentResourceId.set(''); }); }
  readonly enabledFilter = signal('');
  readonly sizes = computed(() => [...new Set(this.list.rows().map((item) => item.size).filter((size): size is string => size !== null))].sort());
  readonly filtered = computed(() => this.list.rows().filter((item) =>
    (!this.sizeFilter() || item.size === this.sizeFilter()) &&
    (!this.enabledFilter() || item.enabled === (this.enabledFilter() === 'enabled'))));

  sync(): Promise<void> {
    if (!this.scope.storeId()) return Promise.resolve();
    return this.scope.run(async () => {
      this.list.message.set(null);
      const result = await this.api.syncTemplates(this.scope.companyId(), this.scope.connectionId(), this.scope.storeId());
      this.list.message.set(`Sincronizadas: ${result.synced}. Deshabilitadas: ${result.disabled}.`);
      await this.list.fetchRows();
    });
  }
}
