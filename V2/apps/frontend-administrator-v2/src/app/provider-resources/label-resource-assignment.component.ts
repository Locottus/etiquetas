import { Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { AssignmentTarget, ProviderResourcesService, ResourceKind, ResourceOperation } from '../core/provider-resources.service';
import { ProviderResourceScope } from './provider-resource-scope';

@Component({
  selector: 'app-label-resource-assignment',
  templateUrl: './label-resource-assignment.component.html',
  styleUrl: './provider-resources.css'
})
export class LabelResourceAssignmentComponent {
  readonly kind = input.required<ResourceKind>();
  readonly resourceId = input('');
  readonly scope = inject(ProviderResourceScope);
  private readonly api = inject(ProviderResourcesService);
  private readonly destroyRef = inject(DestroyRef);
  readonly labels = signal<AssignmentTarget[]>([]);
  readonly selected = signal<string[]>([]);
  readonly operations = signal<ResourceOperation[]>([]);
  readonly search = signal('');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  private version = 0;
  private intent: { signature: string; key: string } | null = null;
  private reloadPending = false;

  constructor() {
    effect(() => {
      const companyId = this.scope.companyId();
      const connectionId = this.scope.connectionId();
      const storeId = this.scope.storeId();
      this.resourceId();
      this.version++;
      this.intent = null;
      this.selected.set([]);
      this.labels.set([]);
      this.operations.set([]);
      this.error.set(null);
      if (companyId && connectionId && storeId) untracked(() => { void this.load(); });
    });
    const timer = setInterval(() => {
      if (!this.busy() && this.operations().some((operation) => ['queued', 'sending'].includes(operation.status))) void this.refresh();
    }, 3000);
    this.destroyRef.onDestroy(() => { this.version++; clearInterval(timer); });
  }

  async load(): Promise<void> {
    if (this.busy()) { this.reloadPending = true; return; }
    const companyId = this.scope.companyId();
    const version = this.version;
    await this.run(async () => {
      const response = await this.api.assignmentTargets(companyId, this.scope.connectionId(), this.scope.storeId(), this.search());
      if (version === this.version) this.labels.set(response.labels);
      await this.fetchOperations(version);
    });
  }

  toggle(id: string, checked: boolean): void {
    if (this.busy() || (checked && this.selected().length >= 20)) return;
    this.selected.update((selected) => checked ? [...new Set([...selected, id])] : selected.filter((entry) => entry !== id));
  }

  async assign(): Promise<void> {
    if (!this.resourceId() || !this.selected().length || this.busy()) return;
    const version = this.version;
    const labelIds = [...this.selected()];
    const signature = JSON.stringify([this.scope.companyId(), this.kind(), this.resourceId(), [...labelIds].sort()]);
    if (this.intent?.signature !== signature) this.intent = { signature, key: crypto.randomUUID() };
    const key = this.intent.key;
    await this.run(async () => {
      const response = await this.api.assignResource(this.scope.companyId(), { kind: this.kind(), resourceId: this.resourceId(), labelIds, idempotencyKey: key });
      if (version !== this.version) return;
      this.intent = null;
      this.operations.set(response.results);
      const queued = new Set(response.results.filter((entry) => entry.status !== 'rejected').map((entry) => entry.labelId));
      this.selected.set(labelIds.filter((id) => !queued.has(id)));
    });
  }

  refresh(): Promise<void> { return this.run(() => this.fetchOperations(this.version)); }

  reconcile(operation: ResourceOperation): Promise<void> {
    if (!operation.id || operation.status !== 'unknown') return Promise.resolve();
    return this.run(async () => {
      await this.api.reconcileResource(this.scope.companyId(), operation.id!);
      await this.fetchOperations(this.version);
    });
  }

  private async fetchOperations(version: number): Promise<void> {
    const response = await this.api.resourceOperations(this.scope.companyId(), this.scope.connectionId(), this.scope.storeId());
    if (version === this.version) this.operations.set(response.operations);
  }

  private async run(action: () => Promise<void>): Promise<void> {
    if (this.busy() || this.destroyRef.destroyed) return;
    const version = this.version;
    this.busy.set(true);
    this.error.set(null);
    try { await action(); }
    catch (error) {
      if (version === this.version) this.error.set(error instanceof HttpErrorResponse ? error.error?.code ?? 'REQUEST_FAILED' : 'REQUEST_FAILED');
    } finally {
      this.busy.set(false);
      if (this.reloadPending && !this.destroyRef.destroyed && this.scope.storeId()) {
        this.reloadPending = false;
        void this.load();
      }
    }
  }
}