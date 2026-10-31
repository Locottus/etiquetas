import { Component, effect, inject, input, untracked } from '@angular/core';
import { ProviderResourceScope } from './provider-resource-scope';

@Component({
  selector: 'app-provider-resource-selector',
  templateUrl: './provider-resource-selector.component.html',
  styleUrl: './provider-resources.css'
})
export class ProviderResourceSelectorComponent {
  readonly scope = inject(ProviderResourceScope);
  readonly companyOnly = input(false);
  constructor() {
    effect(() => {
      const companyOnly = this.companyOnly();
      untracked(() => { if (this.scope.companyId()) void this.scope.selectCompany(this.scope.companyId(), companyOnly); });
    });
  }
}
