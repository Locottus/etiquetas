import { DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { ProviderResourceScope } from './provider-resource-scope';

export class ProviderResourceList<T extends { connectionId: string }> {
  readonly scope = inject(ProviderResourceScope);
  private readonly destroyRef = inject(DestroyRef);
  readonly rows = signal<T[]>([]);
  readonly loaded = signal(false);
  readonly message = signal<string | null>(null);

  constructor(private readonly fetch: () => Promise<T[]>) {
    effect(() => {
      const storeId = this.scope.storeId();
      untracked(() => {
        this.rows.set([]);
        this.loaded.set(false);
        this.message.set(null);
        if (storeId) void this.reload();
      });
    });
  }

  reload(): Promise<void> {
    if (!this.scope.storeId()) return Promise.resolve();
    return this.scope.run(() => this.fetchRows());
  }

  async fetchRows(): Promise<void> {
    this.loaded.set(false);
    this.rows.set([]);
    const rows = await this.fetch();
    if (this.destroyRef.destroyed) return;
    // Store queries can include rows belonging to other provider connections.
    this.rows.set(rows.filter((row) => row.connectionId === this.scope.connectionId()));
    this.loaded.set(true);
  }
}
