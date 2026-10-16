import { TestBed } from '@angular/core/testing';
import { BarcodeScannerComponent } from './barcode-scanner.component';
import { BarcodeScannerService } from './barcode-scanner.service';

describe('BarcodeScannerComponent modal', () => {
  const prototype = HTMLDialogElement.prototype;
  const originalShow = Object.getOwnPropertyDescriptor(prototype, 'showModal');
  const originalClose = Object.getOwnPropertyDescriptor(prototype, 'close');
  const showModal = vi.fn();
  const close = vi.fn();
  const scanner = { start: vi.fn().mockResolvedValue(undefined), stop: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(prototype, 'showModal', { configurable: true, value: showModal });
    Object.defineProperty(prototype, 'close', { configurable: true, value: close });
    TestBed.configureTestingModule({
      imports: [BarcodeScannerComponent],
      providers: [{ provide: BarcodeScannerService, useValue: scanner }]
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    if (originalShow) Object.defineProperty(prototype, 'showModal', originalShow);
    else Reflect.deleteProperty(prototype, 'showModal');
    if (originalClose) Object.defineProperty(prototype, 'close', originalClose);
    else Reflect.deleteProperty(prototype, 'close');
  });

  it('opens a native modal and releases camera resources when Escape closes it', async () => {
    const fixture = TestBed.createComponent(BarcodeScannerComponent);
    fixture.componentRef.setInput('title', 'Scan label');
    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(showModal).toHaveBeenCalledTimes(1);
    const dialog = (fixture.nativeElement as HTMLElement).querySelector('dialog')!;
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(scanner.stop).toHaveBeenCalled();
    expect(closed).toHaveBeenCalledTimes(1);
    fixture.destroy();
    expect(close).toHaveBeenCalled();
  });

  it('handles native dialog cancel without leaving an invisible scanner active', async () => {
    const fixture = TestBed.createComponent(BarcodeScannerComponent);
    fixture.componentRef.setInput('title', 'Scan label');
    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);
    fixture.detectChanges();
    await fixture.whenStable();
    const event = new Event('cancel', { cancelable: true });
    (fixture.nativeElement as HTMLElement).querySelector('dialog')!.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(closed).toHaveBeenCalledTimes(1);
    expect(scanner.stop).toHaveBeenCalled();
  });
});
