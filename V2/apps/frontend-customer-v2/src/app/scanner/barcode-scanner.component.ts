import { AfterViewInit, Component, ElementRef, OnDestroy, inject, input, output, signal, viewChild } from '@angular/core';
import { BarcodeScanError, BarcodeScannerService } from './barcode-scanner.service';
import { LocalizationService } from '../core/localization.service';

@Component({
  selector: 'app-barcode-scanner',
  standalone: true,
  templateUrl: './barcode-scanner.component.html',
  styleUrl: './barcode-scanner.component.css'
})
export class BarcodeScannerComponent implements AfterViewInit, OnDestroy {
  readonly title = input.required<string>();
  readonly detected = output<string>();
  readonly closed = output<void>();
  readonly preview = viewChild.required<ElementRef<HTMLVideoElement>>('preview');
  readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  readonly starting = signal(true);
  readonly errorMessage = signal<string | null>(null);
  protected readonly locale = inject(LocalizationService);

  constructor(private readonly scanner: BarcodeScannerService) {}

  async ngAfterViewInit(): Promise<void> {
    this.dialog().nativeElement.showModal();
    try {
      await this.scanner.start(this.preview().nativeElement, (code) => this.detected.emit(code));
      this.starting.set(false);
    } catch (error) {
      this.starting.set(false);
      const code = error instanceof BarcodeScanError ? error.code : 'scanner-error';
      this.errorMessage.set(code === 'permission-denied'
        ? this.locale.t('scannerPermission')
        : code === 'camera-unavailable'
          ? this.locale.t('scannerUnavailable')
          : this.locale.t('scannerUnsupported'));
    }
  }

  ngOnDestroy(): void {
    this.scanner.stop();
    this.dialog().nativeElement.close();
  }

  close(): void {
    this.scanner.stop();
    this.closed.emit();
  }
}