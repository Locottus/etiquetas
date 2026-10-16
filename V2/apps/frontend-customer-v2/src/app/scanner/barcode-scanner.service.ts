import { Injectable } from '@angular/core';

export type BarcodeScanErrorCode = 'permission-denied' | 'camera-unavailable' | 'unsupported' | 'scanner-error';

export class BarcodeScanError extends Error {
  constructor(readonly code: BarcodeScanErrorCode, message: string) {
    super(message);
    this.name = 'BarcodeScanError';
  }
}

const NATIVE_FORMATS = [
  'ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code',
  'codabar', 'code_93', 'data_matrix', 'pdf417'
];

type NativeDetectedBarcode = { rawValue: string };
type NativeBarcodeDetector = { detect(source: CanvasImageSource): Promise<NativeDetectedBarcode[]> };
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
  if (error instanceof BarcodeScanError) return error;
  const name = error && typeof error === 'object' && 'name' in error
    ? String((error as { name?: string }).name)
    : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return new BarcodeScanError('permission-denied', 'Camera permission was denied. Enter the code manually.');
  }
  if (['NotFoundError', 'OverconstrainedError', 'NotReadableError', 'AbortError'].includes(name)) {
    return new BarcodeScanError('camera-unavailable', 'Camera is unavailable. Enter the code manually.');
  }
  return new BarcodeScanError('scanner-error', 'The camera scanner could not start. Enter the code manually.');
}

@Injectable({ providedIn: 'root' })
export class BarcodeScannerService {
  private stream: MediaStream | null = null;
  private zxingControls: ZxingControls | null = null;
  private animationFrameId: number | null = null;
  private active = false;
  private generation = 0;

  isSupported(): boolean {
    return typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
  }

  async start(video: HTMLVideoElement, onDetect: (value: string) => void): Promise<void> {
    if (!this.isSupported()) throw new BarcodeScanError('unsupported', 'Camera scanning is unavailable. Enter the code manually.');
    this.stop();
    this.active = true;
    const generation = this.generation;

    const emitOnce = (value: string): void => {
      const code = value.trim();
      if (!this.active || generation !== this.generation || !code) return;
      this.active = false;
      onDetect(code);
    };

    try {
      const nativeDetector = getNativeDetectorConstructor();
      if (nativeDetector) {
        await this.startNative(nativeDetector, video, emitOnce, generation);
      } else {
        await this.startZxing(video, emitOnce, generation);
      }
    } catch (error) {
      if (generation !== this.generation) return;
      this.stop();
      throw toScanError(error);
    }
  }

  stop(): void {
    this.generation++;
    this.active = false;
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
    try { this.zxingControls?.stop(); } catch { /* scanner may already be stopped */ }
    this.zxingControls = null;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
  }

  private async startNative(
    detectorConstructor: NativeBarcodeDetectorConstructor,
    video: HTMLVideoElement,
    emit: (value: string) => void,
    generation: number
  ): Promise<void> {
    let formats = NATIVE_FORMATS;
    try {
      const supported = (await detectorConstructor.getSupportedFormats?.()) ?? [];
      const intersection = supported.filter((format) => NATIVE_FORMATS.includes(format));
      if (intersection.length) formats = intersection;
    } catch { /* use standard retail formats */ }
    if (generation !== this.generation) return;

    const detector = new detectorConstructor({ formats });
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
    if (generation !== this.generation) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    this.stream = stream;
    video.srcObject = stream;
    video.setAttribute('playsinline', 'true');
    video.muted = true;
    await video.play();
    if (generation !== this.generation) return;

    const scanFrame = async (): Promise<void> => {
      if (!this.active || generation !== this.generation) return;
      try {
        if (video.readyState >= 2) {
          const results = await detector.detect(video);
          const first = results.find((result) => result.rawValue.trim().length > 0);
          if (first) return emit(first.rawValue);
        }
      } catch { /* transient decode errors occur between frames */ }
      if (this.active && generation === this.generation) this.animationFrameId = requestAnimationFrame(() => void scanFrame());
    };
    this.animationFrameId = requestAnimationFrame(() => void scanFrame());
  }

  private async startZxing(video: HTMLVideoElement, emit: (value: string) => void, generation: number): Promise<void> {
    const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
      import('@zxing/browser'),
      import('@zxing/library')
    ]);
    if (generation !== this.generation) return;
    const hints = new Map<number, unknown>();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [
      BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E,
      BarcodeFormat.CODE_128, BarcodeFormat.CODE_39, BarcodeFormat.CODE_93, BarcodeFormat.ITF,
      BarcodeFormat.CODABAR, BarcodeFormat.QR_CODE, BarcodeFormat.DATA_MATRIX, BarcodeFormat.PDF_417
    ]);
    hints.set(DecodeHintType.TRY_HARDER, true);
    const reader = new BrowserMultiFormatReader(hints as never, { delayBetweenScanAttempts: 120 });
    const controls = await reader.decodeFromConstraints(
      { video: { facingMode: { ideal: 'environment' } }, audio: false },
      video,
      (result) => { if (result) emit(result.getText()); }
    );
    if (generation !== this.generation) {
      controls.stop();
      return;
    }
    this.zxingControls = controls;
    this.stream = video.srcObject instanceof MediaStream ? video.srcObject : null;
  }
}