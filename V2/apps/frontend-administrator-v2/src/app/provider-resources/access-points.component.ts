import { Component, effect, inject, signal } from '@angular/core';
import { AccessPoint, ProviderResourcesService } from '../core/provider-resources.service';
import { ProviderResourceScope } from './provider-resource-scope';
import { ProviderResourceList } from './provider-resource-list';
import { ProviderResourceSelectorComponent } from './provider-resource-selector.component';
import { LabelResourceAssignmentComponent } from './label-resource-assignment.component';

@Component({
  selector: 'app-access-points',
  imports: [ProviderResourceSelectorComponent, LabelResourceAssignmentComponent],
  providers: [ProviderResourceScope],
  templateUrl: './access-points.component.html',
  styleUrl: './provider-resources.css'
})
export class AccessPointsComponent {
  readonly scope = inject(ProviderResourceScope);
  private readonly api = inject(ProviderResourcesService);
  readonly assignmentResourceId = signal('');
  constructor() { effect(() => { this.scope.storeId(); this.assignmentResourceId.set(''); }); }
  readonly list = new ProviderResourceList<AccessPoint>(async () => (await this.api.accessPoints(this.scope.companyId(), this.scope.storeId(), this.scope.connectionId())).accessPoints);

  sync(): Promise<void> {
    if (!this.scope.storeId()) return Promise.resolve();
    return this.scope.run(async () => {
      this.list.message.set(null);
      const result = await this.api.syncAccessPoints(this.scope.companyId(), this.scope.connectionId(), this.scope.storeId());
      this.list.message.set(`Sincronizados: ${result.synced}. Marcados fuera de línea: ${result.markedOffline}.`);
      await this.list.fetchRows();
    });
  }
}
