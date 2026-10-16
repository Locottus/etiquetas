import { Component, computed, inject, input, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { DemoAdminService } from '../core/demo-admin.service';
import { LocalizationService } from '../core/localization.service';

@Component({
  selector: 'app-provider-setup',
  imports: [ReactiveFormsModule],
  templateUrl: './provider-setup.component.html',
  styleUrl: './provider-setup.component.css'
})
export class ProviderSetupComponent {
  readonly mode = input.required<'providers' | 'connections' | 'routing'>();
  readonly demo = inject(DemoAdminService);
  readonly locale = inject(LocalizationService);
  readonly message = signal<string | null>(null);
  readonly availableAdapters = computed(() => this.demo.adapters().filter((adapter) =>
    adapter.simulated && !this.demo.providers().some((provider) => provider.adapterKey === adapter.adapterKey)));
  readonly availableProviders = computed(() => this.demo.providers().filter((provider) =>
    provider.enabled && provider.adapterInstalled && provider.simulated));
  readonly availableConnections = computed(() => this.demo.connections().filter((connection) =>
    connection.status === 'active' && connection.providerEnabled));
  readonly providerForm = new FormGroup({
    code: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/^[a-z][a-z0-9_-]{1,59}$/)] }),
    displayName: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(140)] }),
    adapterKey: new FormControl('', { nonNullable: true, validators: [Validators.required] })
  });
  readonly connectionForm = new FormGroup({
    providerId: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(180)] }),
    storeId: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    externalStoreId: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(180)] })
  });
  readonly labelForm = new FormGroup({
    connectionId: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    storeId: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    displayCode: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(140)] })
  });

  async create(): Promise<void> {
    if (this.demo.saving() || this.demo.loading()) return;
    this.message.set(null);
    const mode = this.mode();
    const form = mode === 'providers' ? this.providerForm : mode === 'connections' ? this.connectionForm : this.labelForm;
    if (form.invalid) {
      form.markAllAsTouched();
      return;
    }
    const provider = this.providerForm.getRawValue();
    const connection = this.connectionForm.getRawValue();
    const label = this.labelForm.getRawValue();
    const succeeded = mode === 'providers'
      ? await this.demo.createProvider({ ...provider, code: provider.code.trim(), displayName: provider.displayName.trim() })
      : mode === 'connections'
        ? await this.demo.createConnection({ ...connection, name: connection.name.trim(), externalStoreId: connection.externalStoreId.trim() })
        : await this.demo.createLabel({ ...label, displayCode: label.displayCode.trim() });
    if (succeeded) {
      form.reset();
      this.message.set(this.locale.t('resourceCreated'));
    }
  }

}
