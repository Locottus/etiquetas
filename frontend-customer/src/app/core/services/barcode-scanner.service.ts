import { Injectable } from '@angular/core';

export type BarcodeScanErrorCode = 'permission-denied' | 'camera-unavailable' | 'unsupported' | 'scanner-error';

export class BarcodeScanError extends Error {
  constructor(readonly code: BarcodeScanErrorCode, message: string) {
    super(message);
    this.name = 'BarcodeScanError';
  }
}

/** Formats requested to the underlying engines; each device may support only a subset. */
const NATIVE_FORMATS = [
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'code_128',
  'code_39',
  'itf',
  'qr_code',
  'codabar',
  'code_93',
  'data_matrix',
  'pdf417'
];

type NativeDetectedBarcode = { rawValue: string };

type NativeBarcodeDetector = {
  detect(source: CanvasImageSource): Promise<NativeDetectedBarcode[]>;
};

type NativeBarcodeDetectorConstructor = {
  new (options?: { formats?: string[] }): NativeBarcodeDetector;
  getSupportedFormats?: () => Promise<string[]>;
};

type ZxingControls = { stop(): void };

function getNativeDetectorConstructor(): NativeBarcodeDetectorConstructor | null {
  const candidate = (globalThis as { BarcodeDetector?: NativeBarcodeDetectorConstructor }).BarcodeDetector;
  return typeof candidate === 'function' ? candidate : null;
}

function toScanError(error: unknown): BarcodeScanError {
  if (error instanceof BarcodeScanError) {
    return error;
  }

  const name = error && typeof error === 'object' && 'name' in error ? String((error as { name?: string }).name) : '';

  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return new BarcodeScanError('permission-denied', 'Camera permission denied');
  }

  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'NotReadableError' || name === 'AbortError') {
    return new BarcodeScanError('camera-unavailable', 'Camera not available');
  }

  return new BarcodeScanError('scanner-error', 'Barcode scanner failure');
}

@Injectable({ providedIn: 'root' })
export class BarcodeScannerService {
  private stream: MediaStream | null = null;
  private zxingControls: ZxingControls | null = null;
  private animationFrameId: number | null = null;
  private active = false;

  isSupported(): boolean {
    return typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
  }

  async start(video: HTMLVideoElement, onDetect: (value: string) => void): Promise<void> {
    if (!this.isSupported()) {
      throw new BarcodeScanError('unsupported', 'Camera scanning is not supported in this browser');
    }

    this.stop();
    this.active = true;

    const emitOnce = (value: string): void => {
      if (!this.active) {
        return;
      }

      const code = value.trim();
      if (code.length === 0) {
        return;
      }

      this.active = false;
      onDetect(code);
    };

    try {
      const nativeDetector = getNativeDetectorConstructor();
      if (nativeDetector) {
        await this.startNative(nativeDetector, video, emitOnce);
        return;
      }

      await this.startZxing(video, emitOnce);
    } catch (error) {
      this.stop();
      throw toScanError(error);
    }
  }

  stop(): void {
    this.active = false;

    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }

    if (this.zxingControls) {
      try {
        this.zxingControls.stop();
      } catch {
        // The reader may already be stopped.
      }
      this.zxingControls = null;
    }

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
  }

  private async startNative(
    detectorCtor: NativeBarcodeDetectorConstructor,
    video: HTMLVideoElement,
    emit: (value: string) => void
  ): Promise<void> {
    let formats = NATIVE_FORMATS;

    try {
      const supported = (await detectorCtor.getSupportedFormats?.()) ?? [];
      const intersection = supported.filter((format) => NATIVE_FORMATS.includes(format));
      if (intersection.length > 0) {
        formats = intersection;
      }
    } catch {
      // Keep the default format list when the browser cannot report capabilities.
    }

    const detector = new detectorCtor({ formats });
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });

    video.srcObject = this.stream;
    video.setAttribute('playsinline', 'true');
    video.muted = true;
    await video.play();

    const scanFrame = async (): Promise<void> => {
      if (!this.active) {
        return;
      }

      try {
        if (video.readyState >= 2) {
          const results = await detector.detect(video);
          const first = results.find((result) => typeof result.rawValue === 'string' && result.rawValue.trim().length > 0);
          if (first) {
            emit(first.rawValue);
            return;
          }
        }
      } catch {
        // Transient decode failures are expected between frames.
      }

      if (this.active) {
        this.animationFrameId = requestAnimationFrame(() => void scanFrame());
      }
    };

    this.animationFrameId = requestAnimationFrame(() => void scanFrame());
  }

  private async startZxing(video: HTMLVideoElement, emit: (value: string) => void): Promise<void> {
    const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
      import('@zxing/browser'),
      import('@zxing/library')
    ]);

    const hints = new Map<number, unknown>();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [
      BarcodeFormat.EAN_13,
      BarcodeFormat.EAN_8,
      BarcodeFormat.UPC_A,
      BarcodeFormat.UPC_E,
      BarcodeFormat.CODE_128,
      BarcodeFormat.CODE_39,
      BarcodeFormat.CODE_93,
      BarcodeFormat.ITF,
      BarcodeFormat.CODABAR,
      BarcodeFormat.QR_CODE,
      BarcodeFormat.DATA_MATRIX,
      BarcodeFormat.PDF_417
    ]);
    hints.set(DecodeHintType.TRY_HARDER, true);

    const reader = new BrowserMultiFormatReader(hints as never, { delayBetweenScanAttempts: 120 });

    this.zxingControls = await reader.decodeFromConstraints(
      {
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      },
      video,
      (result) => {
        if (result) {
          emit(result.getText());
        }
      }
    );

    const source = video.srcObject;
    this.stream = source instanceof MediaStream ? source : null;
  }
}
