import { BarcodeScannerService } from './barcode-scanner.service';

describe('BarcodeScannerService lifecycle', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('releases a camera granted after the user has closed the scanner', async () => {
    const track = { stop: vi.fn() };
    const stream = { getTracks: () => [track] };
    let grantCamera!: (value: typeof stream) => void;
    const getUserMedia = vi.fn(() => new Promise<typeof stream>((resolve) => { grantCamera = resolve; }));
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
    vi.stubGlobal('BarcodeDetector', class {
      detect = vi.fn().mockResolvedValue([]);
    });
    const video = document.createElement('video');
    const service = new BarcodeScannerService();
    const pending = service.start(video, vi.fn());
    await Promise.resolve();
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    service.stop();
    grantCamera(stream);
    await pending;
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(video.srcObject).not.toBe(stream);
  });

  it('does not request camera access after closing during format discovery', async () => {
    let finishDiscovery!: (value: string[]) => void;
    const getUserMedia = vi.fn();
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
    vi.stubGlobal('BarcodeDetector', class {
      static getSupportedFormats = () => new Promise<string[]>((resolve) => { finishDiscovery = resolve; });
    });
    const service = new BarcodeScannerService();
    const pending = service.start(document.createElement('video'), vi.fn());
    service.stop();
    finishDiscovery(['ean_13']);
    await pending;
    expect(getUserMedia).not.toHaveBeenCalled();
  });
});
