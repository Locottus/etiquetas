import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { BarcodeScannerComponent } from '../shared/barcode-scanner.component';
import { BarcodeScannerService } from '../core/services/barcode-scanner.service';
import { LocalizationService } from '../core/services/localization.service';
import { HandheldCapture, HandheldCaptureTarget, normalizeCode } from '../core/models/handheld-capture.model';

type HandheldState =
  | 'idle'
  | 'scanning-product'
  | 'product-captured'
  | 'scanning-label'
  | 'label-captured'
  | 'ready-to-sync';

@Component({
  selector: 'app-handheld-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BarcodeScannerComponent],
  template: `
    <section class="handheld">
      <header>
        <p class="eyebrow">{{ locale.t('handheldEyebrow') }}</p>
        <h1>{{ locale.t('handheldTitle') }}</h1>
        <p class="muted">{{ locale.t('handheldSubtitle') }}</p>
      </header>

      @if (!cameraSupported) {
        <p class="notice" role="status">{{ locale.t('handheldErrUnsupported') }}</p>
      }

      <article class="capture" [class.done]="capture().producto !== null">
        <div class="capture-head">
          <h2>{{ locale.t('handheldProductSection') }}</h2>
          @if (capture().producto !== null) {
            <span class="ok">&#10003; {{ locale.t('handheldProductCaptured') }}</span>
          }
        </div>

        <label class="field">
          <span>{{ locale.t('handheldManualHint') }}</span>
          <input
            type="text"
            inputmode="text"
            autocomplete="off"
            [value]="capture().producto ?? ''"
            (input)="setManual('producto', $event)"
            [attr.aria-label]="locale.t('handheldProductSection')"
          />
        </label>

        <button type="button" class="primary" [disabled]="isScanning()" (click)="openScanner('producto')">
          <span aria-hidden="true">&#128247;</span>
          {{ capture().producto === null ? locale.t('handheldScanProduct') : locale.t('handheldRescan') }}
        </button>
      </article>

      <article class="capture" [class.done]="capture().etiqueta !== null">
        <div class="capture-head">
          <h2>{{ locale.t('handheldLabelSection') }}</h2>
          @if (capture().etiqueta !== null) {
            <span class="ok">&#10003; {{ locale.t('handheldLabelCaptured') }}</span>
          }
        </div>

        <label class="field">
          <span>{{ locale.t('handheldManualHint') }}</span>
          <input
            type="text"
            inputmode="text"
            autocomplete="off"
            [value]="capture().etiqueta ?? ''"
            (input)="setManual('etiqueta', $event)"
            [attr.aria-label]="locale.t('handheldLabelSection')"
          />
        </label>

        <button type="button" class="primary" [disabled]="isScanning()" (click)="openScanner('etiqueta')">
          <span aria-hidden="true">&#128247;</span>
          {{ capture().etiqueta === null ? locale.t('handheldScanLabel') : locale.t('handheldRescan') }}
        </button>
      </article>

      <button type="button" class="sync" [disabled]="!canSync() || syncing()" (click)="sync()">
        {{ syncing() ? locale.t('handheldSyncing') : locale.t('handheldSync') }}
      </button>

      @if (feedback(); as message) {
        <p class="notice" role="status">{{ message }}</p>
      }
    </section>

    @if (scanTarget(); as target) {
      <app-barcode-scanner
        [title]="target === 'producto' ? locale.t('handheldScannerProductTitle') : locale.t('handheldScannerLabelTitle')"
        (detected)="onDetected($event)"
        (closed)="closeScanner()"
      />
    }
  `,
  styles: `
    .handheld { display: grid; gap: 1rem; max-width: 640px; margin: 0 auto; }
    .eyebrow { margin: 0; text-transform: uppercase; letter-spacing: 0.12em; color: #0fb3c8; font-size: 0.78rem; }
    h1 { margin: 0.25rem 0; font-size: 1.5rem; }
    .muted { color: #536273; margin: 0; }
    .capture {
      display: grid;
      gap: 0.75rem;
      padding: 1rem;
      border: 1px solid #cad8e1;
      border-left: 5px solid #cad8e1;
      border-radius: 14px;
      background: #ffffff;
    }
    .capture.done { border-left-color: #12b76a; }
    .capture-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem; }
    .capture h2 { margin: 0; font-size: 1.05rem; color: #081627; }
    .ok { color: #05603a; background: #d1fadf; border-radius: 999px; padding: 0.2rem 0.6rem; font-size: 0.82rem; }
    .field { display: grid; gap: 0.3rem; }
    .field span { color: #536273; font-size: 0.85rem; }
    input {
      min-height: 52px;
      padding: 0.6rem 0.75rem;
      border: 1px solid #cad8e1;
      border-radius: 12px;
      font: inherit;
      font-size: 1.05rem;
      letter-spacing: 0.04em;
    }
    button {
      font: inherit;
      cursor: pointer;
      border-radius: 12px;
      min-height: 56px;
    }
    button:disabled { opacity: 0.55; cursor: not-allowed; }
    .primary {
      border: 1px solid #0fb3c8;
      background: #0fb3c8;
      color: #ffffff;
      font-size: 1.05rem;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
    }
    .sync {
      border: none;
      background: #081627;
      color: #ffffff;
      font-size: 1.1rem;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      min-height: 60px;
    }
    .sync:disabled { background: #7d8b99; }
    .notice { margin: 0; padding: 0.7rem 0.9rem; border-radius: 12px; background: #eef4f8; color: #334155; font-size: 0.9rem; }
    @media (max-width: 480px) {
      h1 { font-size: 1.3rem; }
      .capture { padding: 0.85rem; }
    }
  `
})
export class HandheldPageComponent {
  protected readonly locale = inject(LocalizationService);
  private readonly scanner = inject(BarcodeScannerService);

  protected readonly capture = signal<HandheldCapture>({ producto: null, etiqueta: null });
  protected readonly scanTarget = signal<HandheldCaptureTarget | null>(null);
  protected readonly syncing = signal(false);
  protected readonly feedback = signal<string | null>(null);

  protected readonly cameraSupported = this.scanner.isSupported();
  protected readonly isScanning = computed(() => this.scanTarget() !== null);
  protected readonly canSync = computed(() => {
    const current = this.capture();
    return current.producto !== null && current.etiqueta !== null;
  });

  protected readonly state = computed<HandheldState>(() => {
    const target = this.scanTarget();
    if (target === 'producto') return 'scanning-product';
    if (target === 'etiqueta') return 'scanning-label';

    const current = this.capture();
    if (current.producto !== null && current.etiqueta !== null) return 'ready-to-sync';
    if (current.etiqueta !== null) return 'label-captured';
    if (current.producto !== null) return 'product-captured';
    return 'idle';
  });

  protected openScanner(target: HandheldCaptureTarget): void {
    if (this.isScanning()) {
      return;
    }

    this.feedback.set(null);
    this.scanTarget.set(target);
  }

  protected closeScanner(): void {
    this.scanTarget.set(null);
  }

  protected onDetected(value: string): void {
    const target = this.scanTarget();
    const code = normalizeCode(value);

    if (!target || !code) {
      return;
    }

    this.capture.update((current) => ({ ...current, [target]: code }));
    this.scanTarget.set(null);
    this.feedback.set(
      target === 'producto' ? this.locale.t('handheldProductCaptured') : this.locale.t('handheldLabelCaptured')
    );
  }

  protected setManual(target: HandheldCaptureTarget, event: Event): void {
    const value = normalizeCode((event.target as HTMLInputElement).value);
    this.capture.update((current) => ({ ...current, [target]: value }));
  }

  protected sync(): void {
    if (!this.canSync()) {
      return;
    }

    // TODO: Integrar endpoint de sincronizacion con el backend.
    this.feedback.set(this.locale.t('handheldSyncPending'));
  }
}
