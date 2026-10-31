import { Component, DestroyRef, effect, ElementRef, inject, signal, untracked, viewChild } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ImportKind, ImportResult, ProviderResourcesService, ImportJob } from '../core/provider-resources.service';
import { ProviderResourceScope } from './provider-resource-scope';
import { ProviderResourceSelectorComponent } from './provider-resource-selector.component';

export const IMPORT_MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = ['.xlsx', '.xls', '.csv'];

const ROW_ERRORS: Record<string, string> = {
  CODE_REQUIRED: 'Falta el código (gtin o sku).',
  CODE_INVALID: 'El código contiene caracteres no permitidos.',
  CODE_DUPLICATED: 'Código repetido en el archivo; se usa la primera fila.',
  TITLE_REQUIRED: 'Falta el nombre del producto.',
  PRICE_INVALID: 'El precio no es válido.',
  ORIGINAL_PRICE_INVALID: 'El precio original no es válido.',
  UNIT_INVALID: 'La unidad no es válida.',
  LABEL_CODE_REQUIRED: 'Falta el código de la etiqueta.',
  LABEL_CODE_INVALID: 'El código de etiqueta no es válido.',
  LABEL_DUPLICATED: 'Etiqueta repetida en el archivo.'
};

@Component({
  selector: 'app-provider-import',
  imports: [ProviderResourceSelectorComponent],
  providers: [ProviderResourceScope],
  templateUrl: './provider-import.component.html',
  styleUrls: ['./provider-resources.css', './provider-import.component.css']
})
export class ProviderImportComponent {
  readonly scope = inject(ProviderResourceScope);
  private readonly api = inject(ProviderResourcesService);
  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');
  readonly kind = signal<ImportKind>('products');
  readonly file = signal<File | null>(null);
  readonly fileError = signal<string | null>(null);
  readonly dragging = signal(false);
  readonly sync = signal(true);
  readonly preview = signal<ImportResult | null>(null);
  readonly result = signal<ImportResult | null>(null);
  readonly templateError = signal<string | null>(null);
  readonly job = signal<ImportJob | null>(null);
  readonly jobs = signal<ImportJob[]>([]);
  readonly jobError = signal<string | null>(null);
  private readonly destroyRef = inject(DestroyRef);
  private jobVersion = 0;
  private polling = false;
  private intent: { signature: string; key: string } | null = null;

  constructor() {
    effect(() => {
      this.scope.storeId();
      untracked(() => { this.reset(); if (this.scope.storeId()) void this.loadJobs(); });
    });
    const timer = setInterval(() => { if (this.jobActive() && !this.polling && !this.scope.busy()) void this.refreshJob(); }, 2000);
    this.destroyRef.onDestroy(() => { this.jobVersion++; clearInterval(timer); });
  }

  rowError(code: string): string { return ROW_ERRORS[code] ?? code; }

  sampleColumns(): string[] {
    const rows = (this.preview() ?? this.result())?.sample ?? [];
    return rows.length ? Object.keys(rows[0]) : [];
  }

  setKind(kind: ImportKind): void {
    if (this.scope.busy() || this.jobActive() || this.kind() === kind) return;
    this.kind.set(kind);
    this.reset();
  }

  chooseFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.setFile(input.files?.[0] ?? null);
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    if (!this.scope.busy()) this.dragging.set(true);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    this.setFile(event.dataTransfer?.files?.[0] ?? null);
  }

  setFile(file: File | null): void {
    if (this.scope.busy() || this.jobActive()) return;
    this.jobVersion++;
    this.job.set(null);
    this.jobError.set(null);
    this.file.set(null);
    this.preview.set(null);
    this.result.set(null);
    this.fileError.set(null);
    if (!file) return;
    const name = file.name.toLowerCase();
    if (!ALLOWED_EXTENSIONS.some((ext) => name.endsWith(ext))) {
      this.fileError.set('Formato no permitido. Usa .xlsx, .xls o .csv.');
    } else if (file.size === 0) {
      this.fileError.set('El archivo está vacío.');
    } else if (file.size > IMPORT_MAX_BYTES) {
      this.fileError.set('El archivo supera el máximo de 10 MB.');
    } else {
      this.file.set(file);
      void this.runImport(false);
    }
  }

  async downloadTemplate(): Promise<void> {
    this.templateError.set(null);
    try {
      const blob = await this.api.importTemplate(this.kind());
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `plantilla-${this.kind() === 'products' ? 'productos' : 'etiquetas'}.xlsx`;
      link.click();
      URL.revokeObjectURL(url);
    } catch { this.templateError.set('No se pudo descargar la plantilla.'); }
  }

  confirm(): Promise<void> {
    const job = this.job();
    if (this.kind() !== 'products' || !job || job.status !== 'completed' || job.commitRequested) return this.runImport(true);
    const version = this.jobVersion;
    const signature = `confirm:${job.id}:${this.sync()}`;
    if (this.intent?.signature !== signature) this.intent = { signature, key: crypto.randomUUID() };
    const key = this.intent.key;
    return this.scope.run(async () => {
      const next = await this.api.confirmImport(this.scope.companyId(), job.id, this.sync(), key);
      if (version === this.jobVersion) { this.applyJob(next); this.intent = null; }
    });
  }

  runImport(commit: boolean): Promise<void> {
    const file = this.file();
    if (!file || this.scope.busy() || !this.scope.storeId()) return Promise.resolve();
    return this.scope.run(async () => {
      if (this.kind() === 'products') {
        const version = this.jobVersion;
        const signature = JSON.stringify([this.scope.companyId(), this.scope.storeId(), file.name, file.size, file.lastModified, commit, this.sync()]);
        if (this.intent?.signature !== signature) this.intent = { signature, key: crypto.randomUUID() };
        const job = await this.api.enqueueImport(this.scope.companyId(), file, { storeId: this.scope.storeId(), commit, sync: this.sync() }, this.intent.key);
        if (version === this.jobVersion) { this.applyJob(job); this.intent = null; }
        return;
      }
      const outcome = await this.api.importFile(this.scope.companyId(), this.scope.connectionId(), this.kind(), file,
        { storeId: this.scope.storeId(), commit, sync: this.sync() });
      if (commit) { this.result.set(outcome); this.preview.set(null); this.clearFile(); }
      else this.preview.set(outcome);
    });
  }

  reset(): void {
    this.jobVersion++;
    this.job.set(null);
    this.jobs.set([]);
    this.intent = null;
    this.jobError.set(null);
    this.preview.set(null);
    this.result.set(null);
    this.clearFile();
  }

  jobActive(): boolean { return this.job()?.status === 'queued' || this.job()?.status === 'running'; }

  private applyJob(job: ImportJob): void {
    this.job.set(job);
    this.jobError.set(null);
    this.jobs.update((jobs) => [job, ...jobs.filter((entry) => entry.id !== job.id)].slice(0, 20));
    if (job.status === 'completed' && job.summary) {
      if (job.commitRequested) { this.result.set(job.summary); this.preview.set(null); this.clearFile(); }
      else { this.preview.set(job.summary); this.result.set(null); }
    }
  }

  async loadJobs(): Promise<void> {
    const version = this.jobVersion;
    try {
      const response = await this.api.importJobs(this.scope.companyId(), this.scope.storeId());
      if (version !== this.jobVersion) return;
      this.jobs.set(response.jobs);
      if (response.jobs[0]) this.applyJob(response.jobs[0]);
    } catch (error) { if (version === this.jobVersion) this.jobError.set(error instanceof HttpErrorResponse ? error.error?.code ?? 'IMPORT_HISTORY_FAILED' : 'IMPORT_HISTORY_FAILED'); }
  }

  selectJob(id: string): void { const job = this.jobs().find((entry) => entry.id === id); if (job) { this.jobVersion++; this.preview.set(null); this.result.set(null); this.applyJob(job); } }

  async refreshJob(): Promise<void> {
    const job = this.job();
    if (!job || this.polling) return;
    const version = this.jobVersion;
    this.polling = true;
    try { const next = await this.api.importJob(this.scope.companyId(), job.id); if (version === this.jobVersion) this.applyJob(next); }
    catch (error) { if (version === this.jobVersion) this.jobError.set(error instanceof HttpErrorResponse ? error.error?.code ?? 'IMPORT_STATUS_FAILED' : 'IMPORT_STATUS_FAILED'); }
    finally { this.polling = false; }
  }

  controlJob(action: 'cancel' | 'retry'): Promise<void> {
    const job = this.job();
    if (!job) return Promise.resolve();
    const version = this.jobVersion;
    return this.scope.run(async () => { const next = await this.api.controlImport(this.scope.companyId(), job.id, action); if (version === this.jobVersion) this.applyJob(next); });
  }

  private clearFile(): void {
    this.file.set(null);
    this.fileError.set(null);
    const input = this.fileInput()?.nativeElement;
    if (input) input.value = '';
  }
}
