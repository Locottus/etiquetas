import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  AfterViewInit,
  inject,
  input,
  output,
  signal,
  viewChild
} from '@angular/core';

import { BarcodeScanError, BarcodeScannerService } from '../core/services/barcode-scanner.service';
import { LocalizationService } from '../core/services/localization.service';

@Component({
  selector: 'app-barcode-scanner',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="scanner" role="dialog" aria-modal="true" [attr.aria-label]="title()">
      <header>
        <button type="button" class="icon" [attr.aria-label]="locale.t('handheldCancel')" (click)="cancel()">&#8592;</button>
        <h2>{{ title() }}</h2>
      </header>

      <div class="viewport">
        <video #preview class="preview" playsinline muted autoplay></video>
        <div class="frame" aria-hidden="true"></div>

        @if (errorMessage(); as message) {
          <p class="error" role="alert">{{ message }}</p>
        } @else if (starting()) {
          <p class="status" role="status">{{ locale.t('handheldStarting') }}</p>
        } @else {
          <p class="status" role="status">
            <span class="dot" aria-hidden="true"></span>
            {{ locale.t('handheldScannerHint') }}
          </p>
        }
      </div>

      <footer>
        <button type="button" class="cancel" (click)="cancel()">{{ locale.t('handheldCancel') }}</button>
      </footer>
    </div>
  `,
  styles: `
    .scanner {
      position: fixed;
      inset: 0;
      z-index: 1000;
      background: #05101d;
      color: #ffffff;
      display: grid;
      grid-template-rows: auto 1fr auto;
    }
    header { display: flex; align-items: center; gap: 0.75rem; padding: 0.9rem 1rem; }
    header h2 { margin: 0; font-size: 1rem; letter-spacing: 0.04em; text-transform: uppercase; }
    .icon {
      width: 44px;
      height: 44px;
      border-radius: 50%;
      border: 1px solid #26415c;
      background: transparent;
      color: #ffffff;
      font-size: 1.2rem;
      cursor: pointer;
    }
    .viewport { position: relative; overflow: hidden; display: grid; }
    .preview { width: 100%; height: 100%; object-fit: cover; background: #000000; }
    .frame {
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      width: min(78vw, 420px);
      height: min(42vw, 220px);
      border: 3px solid #0fb3c8;
      border-radius: 16px;
      box-shadow: 0 0 0 100vmax rgba(5, 16, 29, 0.55);
    }
    .status, .error {
      position: absolute;
      left: 50%;
      bottom: 1.25rem;
      transform: translateX(-50%);
      margin: 0;
      max-width: 90%;
      text-align: center;
      padding: 0.6rem 1rem;
      border-radius: 999px;
      background: rgba(5, 16, 29, 0.85);
      font-size: 0.95rem;
    }
    .error { background: #7a271a; }
    .dot {
      display: inline-block;
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background: #12d18e;
      margin-right: 0.45rem;
      animation: pulse 1.2s ease-in-out infinite;
    }
    @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.25; } }
    footer { padding: 1rem; display: grid; }
    .cancel {
      min-height: 52px;
      border-radius: 12px;
      border: 1px solid #26415c;
      background: #0c1c2e;
      color: #ffffff;
      font-size: 1rem;
      cursor: pointer;
    }
    @media (min-width: 900px) {
      .scanner { max-width: 620px; margin: 0 auto; inset: 2rem auto; border-radius: 18px; overflow: hidden; }
    }
  `
})
export class BarcodeScannerComponent implements AfterViewInit, OnDestroy {
  readonly title = input.required<string>();
  readonly detected = output<string>();
  readonly closed = output<void>();

  protected readonly locale = inject(LocalizationService);
  private readonly scanner = inject(BarcodeScannerService);
  private readonly preview = viewChild.required<ElementRef<HTMLVideoElement>>('preview');

  protected readonly starting = signal(true);
  protected readonly errorMessage = signal<string | null>(null);

  async ngAfterViewInit(): Promise<void> {
    try {
      await this.scanner.start(this.preview().nativeElement, (value) => {
        this.scanner.stop();
        this.detected.emit(value);
      });
      this.starting.set(false);
    } catch (error) {
      this.starting.set(false);
      this.errorMessage.set(this.translateError(error));
    }
  }

  ngOnDestroy(): void {
    this.scanner.stop();
  }

  protected cancel(): void {
    this.scanner.stop();
    this.closed.emit();
  }

  private translateError(error: unknown): string {
    const code = error instanceof BarcodeScanError ? error.code : 'scanner-error';

    switch (code) {
      case 'permission-denied':
        return this.locale.t('handheldErrPermission');
      case 'camera-unavailable':
        return this.locale.t('handheldErrCamera');
      case 'unsupported':
        return this.locale.t('handheldErrUnsupported');
      default:
        return this.locale.t('handheldErrScanner');
    }
  }
}
