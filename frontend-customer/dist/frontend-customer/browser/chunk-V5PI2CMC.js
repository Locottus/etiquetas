import {
  ArticleService,
  AuthService,
  ChangeDetectionStrategy,
  Component,
  Injectable,
  Input,
  LabelsService,
  LocalizationService,
  Output,
  ViewChild,
  computed,
  inject,
  input,
  output,
  setClassMetadata,
  signal,
  viewChild,
  ɵsetClassDebugInfo,
  ɵɵadvance,
  ɵɵattribute,
  ɵɵclassProp,
  ɵɵconditional,
  ɵɵconditionalCreate,
  ɵɵdefineComponent,
  ɵɵdefineInjectable,
  ɵɵdomElement,
  ɵɵdomElementEnd,
  ɵɵdomElementStart,
  ɵɵdomListener,
  ɵɵelementEnd,
  ɵɵelementStart,
  ɵɵgetCurrentView,
  ɵɵlistener,
  ɵɵnextContext,
  ɵɵproperty,
  ɵɵqueryAdvance,
  ɵɵresetView,
  ɵɵrestoreView,
  ɵɵtext,
  ɵɵtextInterpolate,
  ɵɵtextInterpolate1,
  ɵɵtextInterpolate2,
  ɵɵviewQuerySignal
} from "./chunk-TPSINS2M.js";
import {
  __spreadProps,
  __spreadValues
} from "./chunk-GOMI4DH3.js";

// src/app/core/services/barcode-scanner.service.ts
var BarcodeScanError = class extends Error {
  code;
  constructor(code, message) {
    super(message);
    this.code = code;
    this.name = "BarcodeScanError";
  }
};
var NATIVE_FORMATS = [
  "ean_13",
  "ean_8",
  "upc_a",
  "upc_e",
  "code_128",
  "code_39",
  "itf",
  "qr_code",
  "codabar",
  "code_93",
  "data_matrix",
  "pdf417"
];
function getNativeDetectorConstructor() {
  const candidate = globalThis.BarcodeDetector;
  return typeof candidate === "function" ? candidate : null;
}
function toScanError(error) {
  if (error instanceof BarcodeScanError) {
    return error;
  }
  const name = error && typeof error === "object" && "name" in error ? String(error.name) : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return new BarcodeScanError("permission-denied", "Camera permission denied");
  }
  if (name === "NotFoundError" || name === "OverconstrainedError" || name === "NotReadableError" || name === "AbortError") {
    return new BarcodeScanError("camera-unavailable", "Camera not available");
  }
  return new BarcodeScanError("scanner-error", "Barcode scanner failure");
}
var BarcodeScannerService = class _BarcodeScannerService {
  stream = null;
  zxingControls = null;
  animationFrameId = null;
  active = false;
  isSupported() {
    return typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);
  }
  async start(video, onDetect) {
    if (!this.isSupported()) {
      throw new BarcodeScanError("unsupported", "Camera scanning is not supported in this browser");
    }
    this.stop();
    this.active = true;
    const emitOnce = (value) => {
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
  stop() {
    this.active = false;
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
    if (this.zxingControls) {
      try {
        this.zxingControls.stop();
      } catch {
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
  async startNative(detectorCtor, video, emit) {
    let formats = NATIVE_FORMATS;
    try {
      const supported = await detectorCtor.getSupportedFormats?.() ?? [];
      const intersection = supported.filter((format) => NATIVE_FORMATS.includes(format));
      if (intersection.length > 0) {
        formats = intersection;
      }
    } catch {
    }
    const detector = new detectorCtor({ formats });
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
    video.srcObject = this.stream;
    video.setAttribute("playsinline", "true");
    video.muted = true;
    await video.play();
    const scanFrame = async () => {
      if (!this.active) {
        return;
      }
      try {
        if (video.readyState >= 2) {
          const results = await detector.detect(video);
          const first = results.find((result) => typeof result.rawValue === "string" && result.rawValue.trim().length > 0);
          if (first) {
            emit(first.rawValue);
            return;
          }
        }
      } catch {
      }
      if (this.active) {
        this.animationFrameId = requestAnimationFrame(() => void scanFrame());
      }
    };
    this.animationFrameId = requestAnimationFrame(() => void scanFrame());
  }
  async startZxing(video, emit) {
    const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
      import("./chunk-ESJTIOPC.js"),
      import("./chunk-BX62UTNR.js")
    ]);
    const hints = /* @__PURE__ */ new Map();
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
    const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 120 });
    this.zxingControls = await reader.decodeFromConstraints({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    }, video, (result) => {
      if (result) {
        emit(result.getText());
      }
    });
    const source = video.srcObject;
    this.stream = source instanceof MediaStream ? source : null;
  }
  static \u0275fac = function BarcodeScannerService_Factory(__ngFactoryType__) {
    return new (__ngFactoryType__ || _BarcodeScannerService)();
  };
  static \u0275prov = /* @__PURE__ */ \u0275\u0275defineInjectable({ token: _BarcodeScannerService, factory: _BarcodeScannerService.\u0275fac, providedIn: "root" });
};
(() => {
  (typeof ngDevMode === "undefined" || ngDevMode) && setClassMetadata(BarcodeScannerService, [{
    type: Injectable,
    args: [{ providedIn: "root" }]
  }], null, null);
})();

// src/app/shared/barcode-scanner.component.ts
var _c0 = ["preview"];
function BarcodeScannerComponent_Conditional_10_Template(rf, ctx) {
  if (rf & 1) {
    \u0275\u0275domElementStart(0, "p", 6);
    \u0275\u0275text(1);
    \u0275\u0275domElementEnd();
  }
  if (rf & 2) {
    \u0275\u0275advance();
    \u0275\u0275textInterpolate(ctx);
  }
}
function BarcodeScannerComponent_Conditional_11_Template(rf, ctx) {
  if (rf & 1) {
    \u0275\u0275domElementStart(0, "p", 7);
    \u0275\u0275text(1);
    \u0275\u0275domElementEnd();
  }
  if (rf & 2) {
    const ctx_r0 = \u0275\u0275nextContext();
    \u0275\u0275advance();
    \u0275\u0275textInterpolate(ctx_r0.locale.t("handheldStarting"));
  }
}
function BarcodeScannerComponent_Conditional_12_Template(rf, ctx) {
  if (rf & 1) {
    \u0275\u0275domElementStart(0, "p", 7);
    \u0275\u0275domElement(1, "span", 9);
    \u0275\u0275text(2);
    \u0275\u0275domElementEnd();
  }
  if (rf & 2) {
    const ctx_r0 = \u0275\u0275nextContext();
    \u0275\u0275advance(2);
    \u0275\u0275textInterpolate1(" ", ctx_r0.locale.t("handheldScannerHint"), " ");
  }
}
var BarcodeScannerComponent = class _BarcodeScannerComponent {
  title = input.required(...ngDevMode ? [{ debugName: "title" }] : (
    /* istanbul ignore next */
    []
  ));
  detected = output();
  closed = output();
  locale = inject(LocalizationService);
  scanner = inject(BarcodeScannerService);
  preview = viewChild.required("preview");
  starting = signal(true, ...ngDevMode ? [{ debugName: "starting" }] : (
    /* istanbul ignore next */
    []
  ));
  errorMessage = signal(null, ...ngDevMode ? [{ debugName: "errorMessage" }] : (
    /* istanbul ignore next */
    []
  ));
  async ngAfterViewInit() {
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
  ngOnDestroy() {
    this.scanner.stop();
  }
  cancel() {
    this.scanner.stop();
    this.closed.emit();
  }
  translateError(error) {
    const code = error instanceof BarcodeScanError ? error.code : "scanner-error";
    switch (code) {
      case "permission-denied":
        return this.locale.t("handheldErrPermission");
      case "camera-unavailable":
        return this.locale.t("handheldErrCamera");
      case "unsupported":
        return this.locale.t("handheldErrUnsupported");
      default:
        return this.locale.t("handheldErrScanner");
    }
  }
  static \u0275fac = function BarcodeScannerComponent_Factory(__ngFactoryType__) {
    return new (__ngFactoryType__ || _BarcodeScannerComponent)();
  };
  static \u0275cmp = /* @__PURE__ */ \u0275\u0275defineComponent({ type: _BarcodeScannerComponent, selectors: [["app-barcode-scanner"]], viewQuery: function BarcodeScannerComponent_Query(rf, ctx) {
    if (rf & 1) {
      \u0275\u0275viewQuerySignal(ctx.preview, _c0, 5);
    }
    if (rf & 2) {
      \u0275\u0275queryAdvance();
    }
  }, inputs: { title: [1, "title"] }, outputs: { detected: "detected", closed: "closed" }, decls: 16, vars: 5, consts: [["preview", ""], ["role", "dialog", "aria-modal", "true", 1, "scanner"], ["type", "button", 1, "icon", 3, "click"], [1, "viewport"], ["playsinline", "", "muted", "", "autoplay", "", 1, "preview"], ["aria-hidden", "true", 1, "frame"], ["role", "alert", 1, "error"], ["role", "status", 1, "status"], ["type", "button", 1, "cancel", 3, "click"], ["aria-hidden", "true", 1, "dot"]], template: function BarcodeScannerComponent_Template(rf, ctx) {
    if (rf & 1) {
      \u0275\u0275domElementStart(0, "div", 1)(1, "header")(2, "button", 2);
      \u0275\u0275domListener("click", function BarcodeScannerComponent_Template_button_click_2_listener() {
        return ctx.cancel();
      });
      \u0275\u0275text(3, "\u2190");
      \u0275\u0275domElementEnd();
      \u0275\u0275domElementStart(4, "h2");
      \u0275\u0275text(5);
      \u0275\u0275domElementEnd()();
      \u0275\u0275domElementStart(6, "div", 3);
      \u0275\u0275domElement(7, "video", 4, 0)(9, "div", 5);
      \u0275\u0275conditionalCreate(10, BarcodeScannerComponent_Conditional_10_Template, 2, 1, "p", 6)(11, BarcodeScannerComponent_Conditional_11_Template, 2, 1, "p", 7)(12, BarcodeScannerComponent_Conditional_12_Template, 3, 1, "p", 7);
      \u0275\u0275domElementEnd();
      \u0275\u0275domElementStart(13, "footer")(14, "button", 8);
      \u0275\u0275domListener("click", function BarcodeScannerComponent_Template_button_click_14_listener() {
        return ctx.cancel();
      });
      \u0275\u0275text(15);
      \u0275\u0275domElementEnd()()();
    }
    if (rf & 2) {
      let tmp_4_0;
      \u0275\u0275attribute("aria-label", ctx.title());
      \u0275\u0275advance(2);
      \u0275\u0275attribute("aria-label", ctx.locale.t("handheldCancel"));
      \u0275\u0275advance(3);
      \u0275\u0275textInterpolate(ctx.title());
      \u0275\u0275advance(5);
      \u0275\u0275conditional((tmp_4_0 = ctx.errorMessage()) ? 10 : ctx.starting() ? 11 : 12, tmp_4_0);
      \u0275\u0275advance(5);
      \u0275\u0275textInterpolate(ctx.locale.t("handheldCancel"));
    }
  }, styles: ["\n.scanner[_ngcontent-%COMP%] {\n  position: fixed;\n  inset: 0;\n  z-index: 1000;\n  background: #05101d;\n  color: #ffffff;\n  display: grid;\n  grid-template-rows: auto 1fr auto;\n}\nheader[_ngcontent-%COMP%] {\n  display: flex;\n  align-items: center;\n  gap: 0.75rem;\n  padding: 0.9rem 1rem;\n}\nheader[_ngcontent-%COMP%]   h2[_ngcontent-%COMP%] {\n  margin: 0;\n  font-size: 1rem;\n  letter-spacing: 0.04em;\n  text-transform: uppercase;\n}\n.icon[_ngcontent-%COMP%] {\n  width: 44px;\n  height: 44px;\n  border-radius: 50%;\n  border: 1px solid #26415c;\n  background: transparent;\n  color: #ffffff;\n  font-size: 1.2rem;\n  cursor: pointer;\n}\n.viewport[_ngcontent-%COMP%] {\n  position: relative;\n  overflow: hidden;\n  display: grid;\n}\n.preview[_ngcontent-%COMP%] {\n  width: 100%;\n  height: 100%;\n  object-fit: cover;\n  background: #000000;\n}\n.frame[_ngcontent-%COMP%] {\n  position: absolute;\n  top: 50%;\n  left: 50%;\n  transform: translate(-50%, -50%);\n  width: min(78vw, 420px);\n  height: min(42vw, 220px);\n  border: 3px solid #0fb3c8;\n  border-radius: 16px;\n  box-shadow: 0 0 0 100vmax rgba(5, 16, 29, 0.55);\n}\n.status[_ngcontent-%COMP%], \n.error[_ngcontent-%COMP%] {\n  position: absolute;\n  left: 50%;\n  bottom: 1.25rem;\n  transform: translateX(-50%);\n  margin: 0;\n  max-width: 90%;\n  text-align: center;\n  padding: 0.6rem 1rem;\n  border-radius: 999px;\n  background: rgba(5, 16, 29, 0.85);\n  font-size: 0.95rem;\n}\n.error[_ngcontent-%COMP%] {\n  background: #7a271a;\n}\n.dot[_ngcontent-%COMP%] {\n  display: inline-block;\n  width: 9px;\n  height: 9px;\n  border-radius: 50%;\n  background: #12d18e;\n  margin-right: 0.45rem;\n  animation: _ngcontent-%COMP%_pulse 1.2s ease-in-out infinite;\n}\n@keyframes _ngcontent-%COMP%_pulse {\n  0%, 100% {\n    opacity: 1;\n  }\n  50% {\n    opacity: 0.25;\n  }\n}\nfooter[_ngcontent-%COMP%] {\n  padding: 1rem;\n  display: grid;\n}\n.cancel[_ngcontent-%COMP%] {\n  min-height: 52px;\n  border-radius: 12px;\n  border: 1px solid #26415c;\n  background: #0c1c2e;\n  color: #ffffff;\n  font-size: 1rem;\n  cursor: pointer;\n}\n@media (min-width: 900px) {\n  .scanner[_ngcontent-%COMP%] {\n    max-width: 620px;\n    margin: 0 auto;\n    inset: 2rem auto;\n    border-radius: 18px;\n    overflow: hidden;\n  }\n}\n/*# sourceMappingURL=barcode-scanner.component.css.map */"], changeDetection: 0 });
};
(() => {
  (typeof ngDevMode === "undefined" || ngDevMode) && setClassMetadata(BarcodeScannerComponent, [{
    type: Component,
    args: [{ selector: "app-barcode-scanner", standalone: true, changeDetection: ChangeDetectionStrategy.OnPush, template: `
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
  `, styles: ["/* angular:styles/component:scss;3dbea87450f20ddc09ae9aab6924cf2477c5d924f7b45d268c34dbb7069f6c00;C:/angular/etiquetas/frontend-customer/src/app/shared/barcode-scanner.component.ts */\n.scanner {\n  position: fixed;\n  inset: 0;\n  z-index: 1000;\n  background: #05101d;\n  color: #ffffff;\n  display: grid;\n  grid-template-rows: auto 1fr auto;\n}\nheader {\n  display: flex;\n  align-items: center;\n  gap: 0.75rem;\n  padding: 0.9rem 1rem;\n}\nheader h2 {\n  margin: 0;\n  font-size: 1rem;\n  letter-spacing: 0.04em;\n  text-transform: uppercase;\n}\n.icon {\n  width: 44px;\n  height: 44px;\n  border-radius: 50%;\n  border: 1px solid #26415c;\n  background: transparent;\n  color: #ffffff;\n  font-size: 1.2rem;\n  cursor: pointer;\n}\n.viewport {\n  position: relative;\n  overflow: hidden;\n  display: grid;\n}\n.preview {\n  width: 100%;\n  height: 100%;\n  object-fit: cover;\n  background: #000000;\n}\n.frame {\n  position: absolute;\n  top: 50%;\n  left: 50%;\n  transform: translate(-50%, -50%);\n  width: min(78vw, 420px);\n  height: min(42vw, 220px);\n  border: 3px solid #0fb3c8;\n  border-radius: 16px;\n  box-shadow: 0 0 0 100vmax rgba(5, 16, 29, 0.55);\n}\n.status,\n.error {\n  position: absolute;\n  left: 50%;\n  bottom: 1.25rem;\n  transform: translateX(-50%);\n  margin: 0;\n  max-width: 90%;\n  text-align: center;\n  padding: 0.6rem 1rem;\n  border-radius: 999px;\n  background: rgba(5, 16, 29, 0.85);\n  font-size: 0.95rem;\n}\n.error {\n  background: #7a271a;\n}\n.dot {\n  display: inline-block;\n  width: 9px;\n  height: 9px;\n  border-radius: 50%;\n  background: #12d18e;\n  margin-right: 0.45rem;\n  animation: pulse 1.2s ease-in-out infinite;\n}\n@keyframes pulse {\n  0%, 100% {\n    opacity: 1;\n  }\n  50% {\n    opacity: 0.25;\n  }\n}\nfooter {\n  padding: 1rem;\n  display: grid;\n}\n.cancel {\n  min-height: 52px;\n  border-radius: 12px;\n  border: 1px solid #26415c;\n  background: #0c1c2e;\n  color: #ffffff;\n  font-size: 1rem;\n  cursor: pointer;\n}\n@media (min-width: 900px) {\n  .scanner {\n    max-width: 620px;\n    margin: 0 auto;\n    inset: 2rem auto;\n    border-radius: 18px;\n    overflow: hidden;\n  }\n}\n/*# sourceMappingURL=barcode-scanner.component.css.map */\n"] }]
  }], null, { title: [{ type: Input, args: [{ isSignal: true, alias: "title", required: true }] }], detected: [{ type: Output, args: ["detected"] }], closed: [{ type: Output, args: ["closed"] }], preview: [{ type: ViewChild, args: ["preview", { isSignal: true }] }] });
})();
(() => {
  (typeof ngDevMode === "undefined" || ngDevMode) && \u0275setClassDebugInfo(BarcodeScannerComponent, { className: "BarcodeScannerComponent", filePath: "src/app/shared/barcode-scanner.component.ts", lineNumber: 123 });
})();

// src/app/core/models/handheld-capture.model.ts
function normalizeCode(value) {
  if (typeof value !== "string") {
    return null;
  }
  const text = value.trim();
  return text.length > 0 ? text : null;
}

// src/app/pages/handheld.page.ts
function HandheldPageComponent_Conditional_8_Template(rf, ctx) {
  if (rf & 1) {
    \u0275\u0275elementStart(0, "p", 3);
    \u0275\u0275text(1);
    \u0275\u0275elementEnd();
  }
  if (rf & 2) {
    const ctx_r0 = \u0275\u0275nextContext();
    \u0275\u0275advance();
    \u0275\u0275textInterpolate(ctx_r0.locale.t("handheldErrUnsupported"));
  }
}
function HandheldPageComponent_Conditional_13_Template(rf, ctx) {
  if (rf & 1) {
    \u0275\u0275elementStart(0, "span", 6);
    \u0275\u0275text(1);
    \u0275\u0275elementEnd();
  }
  if (rf & 2) {
    const ctx_r0 = \u0275\u0275nextContext();
    \u0275\u0275advance();
    \u0275\u0275textInterpolate1("\u2713 ", ctx_r0.locale.t("handheldProductCaptured"));
  }
}
function HandheldPageComponent_Conditional_22_Template(rf, ctx) {
  if (rf & 1) {
    \u0275\u0275elementStart(0, "p", 11);
    \u0275\u0275text(1, "El producto escaneado no existe en el catalogo precargado.");
    \u0275\u0275elementEnd();
  }
}
function HandheldPageComponent_Conditional_27_Template(rf, ctx) {
  if (rf & 1) {
    \u0275\u0275elementStart(0, "span", 6);
    \u0275\u0275text(1);
    \u0275\u0275elementEnd();
  }
  if (rf & 2) {
    const ctx_r0 = \u0275\u0275nextContext();
    \u0275\u0275advance();
    \u0275\u0275textInterpolate1("\u2713 ", ctx_r0.locale.t("handheldLabelCaptured"));
  }
}
function HandheldPageComponent_Conditional_48_Template(rf, ctx) {
  if (rf & 1) {
    \u0275\u0275elementStart(0, "p", 3);
    \u0275\u0275text(1);
    \u0275\u0275elementEnd();
  }
  if (rf & 2) {
    \u0275\u0275advance();
    \u0275\u0275textInterpolate(ctx);
  }
}
function HandheldPageComponent_Conditional_49_Template(rf, ctx) {
  if (rf & 1) {
    const _r2 = \u0275\u0275getCurrentView();
    \u0275\u0275elementStart(0, "article", 16)(1, "div", 18)(2, "h3");
    \u0275\u0275text(3, "Diagnostico de provisioning");
    \u0275\u0275elementEnd();
    \u0275\u0275elementStart(4, "span", 19);
    \u0275\u0275text(5);
    \u0275\u0275elementEnd()();
    \u0275\u0275elementStart(6, "dl")(7, "div")(8, "dt");
    \u0275\u0275text(9, "Producto escaneado");
    \u0275\u0275elementEnd();
    \u0275\u0275elementStart(10, "dd");
    \u0275\u0275text(11);
    \u0275\u0275elementEnd()();
    \u0275\u0275elementStart(12, "div")(13, "dt");
    \u0275\u0275text(14, "Etiqueta escaneada");
    \u0275\u0275elementEnd();
    \u0275\u0275elementStart(15, "dd");
    \u0275\u0275text(16);
    \u0275\u0275elementEnd()();
    \u0275\u0275elementStart(17, "div")(18, "dt");
    \u0275\u0275text(19, "Empresa");
    \u0275\u0275elementEnd();
    \u0275\u0275elementStart(20, "dd");
    \u0275\u0275text(21);
    \u0275\u0275elementEnd()();
    \u0275\u0275elementStart(22, "div")(23, "dt");
    \u0275\u0275text(24, "Catalogo productos");
    \u0275\u0275elementEnd();
    \u0275\u0275elementStart(25, "dd");
    \u0275\u0275text(26);
    \u0275\u0275elementEnd()();
    \u0275\u0275elementStart(27, "div")(28, "dt");
    \u0275\u0275text(29, "Catalogo etiquetas");
    \u0275\u0275elementEnd();
    \u0275\u0275elementStart(30, "dd");
    \u0275\u0275text(31);
    \u0275\u0275elementEnd()();
    \u0275\u0275elementStart(32, "div")(33, "dt");
    \u0275\u0275text(34, "Articulo ID resuelto");
    \u0275\u0275elementEnd();
    \u0275\u0275elementStart(35, "dd");
    \u0275\u0275text(36);
    \u0275\u0275elementEnd()();
    \u0275\u0275elementStart(37, "div")(38, "dt");
    \u0275\u0275text(39, "Articulo code");
    \u0275\u0275elementEnd();
    \u0275\u0275elementStart(40, "dd");
    \u0275\u0275text(41);
    \u0275\u0275elementEnd()();
    \u0275\u0275elementStart(42, "div")(43, "dt");
    \u0275\u0275text(44, "Articulo sku");
    \u0275\u0275elementEnd();
    \u0275\u0275elementStart(45, "dd");
    \u0275\u0275text(46);
    \u0275\u0275elementEnd()();
    \u0275\u0275elementStart(47, "div")(48, "dt");
    \u0275\u0275text(49, "Articulo barCode");
    \u0275\u0275elementEnd();
    \u0275\u0275elementStart(50, "dd");
    \u0275\u0275text(51);
    \u0275\u0275elementEnd()();
    \u0275\u0275elementStart(52, "div")(53, "dt");
    \u0275\u0275text(54, "Label ID resuelto");
    \u0275\u0275elementEnd();
    \u0275\u0275elementStart(55, "dd");
    \u0275\u0275text(56);
    \u0275\u0275elementEnd()();
    \u0275\u0275elementStart(57, "div")(58, "dt");
    \u0275\u0275text(59, "Product code resuelto");
    \u0275\u0275elementEnd();
    \u0275\u0275elementStart(60, "dd");
    \u0275\u0275text(61);
    \u0275\u0275elementEnd()();
    \u0275\u0275elementStart(62, "div")(63, "dt");
    \u0275\u0275text(64, "Store ID resuelto");
    \u0275\u0275elementEnd();
    \u0275\u0275elementStart(65, "dd");
    \u0275\u0275text(66);
    \u0275\u0275elementEnd()();
    \u0275\u0275elementStart(67, "div")(68, "dt");
    \u0275\u0275text(69, "itemBarCode enviado");
    \u0275\u0275elementEnd();
    \u0275\u0275elementStart(70, "dd");
    \u0275\u0275text(71);
    \u0275\u0275elementEnd()();
    \u0275\u0275elementStart(72, "div")(73, "dt");
    \u0275\u0275text(74, "priceTagCode enviado");
    \u0275\u0275elementEnd();
    \u0275\u0275elementStart(75, "dd");
    \u0275\u0275text(76);
    \u0275\u0275elementEnd()();
    \u0275\u0275elementStart(77, "div")(78, "dt");
    \u0275\u0275text(79, "apMac enviado");
    \u0275\u0275elementEnd();
    \u0275\u0275elementStart(80, "dd");
    \u0275\u0275text(81);
    \u0275\u0275elementEnd()()();
    \u0275\u0275elementStart(82, "p", 20);
    \u0275\u0275text(83);
    \u0275\u0275elementEnd();
    \u0275\u0275elementStart(84, "div", 21)(85, "button", 22);
    \u0275\u0275listener("click", function HandheldPageComponent_Conditional_49_Template_button_click_85_listener() {
      \u0275\u0275restoreView(_r2);
      const ctx_r0 = \u0275\u0275nextContext();
      return \u0275\u0275resetView(ctx_r0.clearDiagnostics());
    });
    \u0275\u0275text(86, "Limpiar diagnostico");
    \u0275\u0275elementEnd();
    \u0275\u0275elementStart(87, "button", 9);
    \u0275\u0275listener("click", function HandheldPageComponent_Conditional_49_Template_button_click_87_listener() {
      \u0275\u0275restoreView(_r2);
      const ctx_r0 = \u0275\u0275nextContext();
      return \u0275\u0275resetView(ctx_r0.retryLastBind());
    });
    \u0275\u0275text(88, " Reintentar ultimo bind ");
    \u0275\u0275elementEnd()()();
  }
  if (rf & 2) {
    const debug_r3 = ctx;
    const ctx_r0 = \u0275\u0275nextContext();
    \u0275\u0275advance(4);
    \u0275\u0275classProp("badge-ok", debug_r3.result === "success")("badge-err", debug_r3.result === "error");
    \u0275\u0275advance();
    \u0275\u0275textInterpolate1(" ", debug_r3.result === "pending" ? "Pendiente" : debug_r3.result === "success" ? "OK" : "Error", " ");
    \u0275\u0275advance(6);
    \u0275\u0275textInterpolate(debug_r3.scannedProductCode);
    \u0275\u0275advance(5);
    \u0275\u0275textInterpolate(debug_r3.scannedLabelCode);
    \u0275\u0275advance(5);
    \u0275\u0275textInterpolate(debug_r3.empresaId || "-");
    \u0275\u0275advance(5);
    \u0275\u0275textInterpolate(debug_r3.catalogProducts);
    \u0275\u0275advance(5);
    \u0275\u0275textInterpolate(debug_r3.catalogLabels);
    \u0275\u0275advance(5);
    \u0275\u0275textInterpolate(debug_r3.resolvedArticleId || "-");
    \u0275\u0275advance(5);
    \u0275\u0275textInterpolate(debug_r3.resolvedArticleCode || "-");
    \u0275\u0275advance(5);
    \u0275\u0275textInterpolate(debug_r3.resolvedArticleSku || "-");
    \u0275\u0275advance(5);
    \u0275\u0275textInterpolate(debug_r3.resolvedArticleBarCode || "-");
    \u0275\u0275advance(5);
    \u0275\u0275textInterpolate(debug_r3.resolvedLabelId || "-");
    \u0275\u0275advance(5);
    \u0275\u0275textInterpolate(debug_r3.resolvedProductCode || "-");
    \u0275\u0275advance(5);
    \u0275\u0275textInterpolate(debug_r3.resolvedStoreId || "-");
    \u0275\u0275advance(5);
    \u0275\u0275textInterpolate(debug_r3.resolvedItemBarCode || "-");
    \u0275\u0275advance(5);
    \u0275\u0275textInterpolate(debug_r3.resolvedPriceTagCode || "-");
    \u0275\u0275advance(5);
    \u0275\u0275textInterpolate(debug_r3.resolvedApMac || "-");
    \u0275\u0275advance(2);
    \u0275\u0275textInterpolate(debug_r3.message);
    \u0275\u0275advance(4);
    \u0275\u0275property("disabled", !ctx_r0.lastBindPayload() || ctx_r0.syncing());
  }
}
function HandheldPageComponent_Conditional_50_Template(rf, ctx) {
  if (rf & 1) {
    const _r4 = \u0275\u0275getCurrentView();
    \u0275\u0275elementStart(0, "app-barcode-scanner", 23);
    \u0275\u0275listener("detected", function HandheldPageComponent_Conditional_50_Template_app_barcode_scanner_detected_0_listener($event) {
      \u0275\u0275restoreView(_r4);
      const ctx_r0 = \u0275\u0275nextContext();
      return \u0275\u0275resetView(ctx_r0.onDetected($event));
    })("closed", function HandheldPageComponent_Conditional_50_Template_app_barcode_scanner_closed_0_listener() {
      \u0275\u0275restoreView(_r4);
      const ctx_r0 = \u0275\u0275nextContext();
      return \u0275\u0275resetView(ctx_r0.closeScanner());
    });
    \u0275\u0275elementEnd();
  }
  if (rf & 2) {
    const ctx_r0 = \u0275\u0275nextContext();
    \u0275\u0275property("title", ctx === "producto" ? ctx_r0.locale.t("handheldScannerProductTitle") : ctx_r0.locale.t("handheldScannerLabelTitle"));
  }
}
var HandheldPageComponent = class _HandheldPageComponent {
  locale = inject(LocalizationService);
  scanner = inject(BarcodeScannerService);
  articleService = inject(ArticleService);
  auth = inject(AuthService);
  labels = inject(LabelsService);
  capture = signal({ producto: null, etiqueta: null }, ...ngDevMode ? [{ debugName: "capture" }] : (
    /* istanbul ignore next */
    []
  ));
  scanTarget = signal(null, ...ngDevMode ? [{ debugName: "scanTarget" }] : (
    /* istanbul ignore next */
    []
  ));
  syncing = signal(false, ...ngDevMode ? [{ debugName: "syncing" }] : (
    /* istanbul ignore next */
    []
  ));
  feedback = signal(null, ...ngDevMode ? [{ debugName: "feedback" }] : (
    /* istanbul ignore next */
    []
  ));
  diagnostics = signal(null, ...ngDevMode ? [{ debugName: "diagnostics" }] : (
    /* istanbul ignore next */
    []
  ));
  loadingCatalog = signal(false, ...ngDevMode ? [{ debugName: "loadingCatalog" }] : (
    /* istanbul ignore next */
    []
  ));
  productsCatalog = signal([], ...ngDevMode ? [{ debugName: "productsCatalog" }] : (
    /* istanbul ignore next */
    []
  ));
  labelsCatalog = signal([], ...ngDevMode ? [{ debugName: "labelsCatalog" }] : (
    /* istanbul ignore next */
    []
  ));
  lastBindPayload = signal(null, ...ngDevMode ? [{ debugName: "lastBindPayload" }] : (
    /* istanbul ignore next */
    []
  ));
  cameraSupported = this.scanner.isSupported();
  isScanning = computed(() => this.scanTarget() !== null, ...ngDevMode ? [{ debugName: "isScanning" }] : (
    /* istanbul ignore next */
    []
  ));
  hasProductMatch = computed(() => {
    const scannedProduct = this.capture().producto;
    if (!scannedProduct) {
      return false;
    }
    const products = this.productsCatalog();
    return this.findArticleByScan(products, scannedProduct) !== null;
  }, ...ngDevMode ? [{ debugName: "hasProductMatch" }] : (
    /* istanbul ignore next */
    []
  ));
  canSync = computed(() => {
    const current = this.capture();
    return current.producto !== null && current.etiqueta !== null && this.hasProductMatch();
  }, ...ngDevMode ? [{ debugName: "canSync" }] : (
    /* istanbul ignore next */
    []
  ));
  canUnbind = computed(() => this.capture().etiqueta !== null, ...ngDevMode ? [{ debugName: "canUnbind" }] : (
    /* istanbul ignore next */
    []
  ));
  state = computed(() => {
    const target = this.scanTarget();
    if (target === "producto")
      return "scanning-product";
    if (target === "etiqueta")
      return "scanning-label";
    const current = this.capture();
    if (current.producto !== null && current.etiqueta !== null)
      return "ready-to-sync";
    if (current.etiqueta !== null)
      return "label-captured";
    if (current.producto !== null)
      return "product-captured";
    return "idle";
  }, ...ngDevMode ? [{ debugName: "state" }] : (
    /* istanbul ignore next */
    []
  ));
  constructor() {
    void this.reloadCatalog();
  }
  openScanner(target) {
    if (this.isScanning()) {
      return;
    }
    this.feedback.set(null);
    this.scanTarget.set(target);
  }
  closeScanner() {
    this.scanTarget.set(null);
  }
  onDetected(value) {
    const target = this.scanTarget();
    const code = normalizeCode(value);
    if (!target || !code) {
      return;
    }
    this.capture.update((current) => __spreadProps(__spreadValues({}, current), { [target]: code }));
    this.scanTarget.set(null);
    this.feedback.set(target === "producto" ? this.locale.t("handheldProductCaptured") : this.locale.t("handheldLabelCaptured"));
  }
  setManual(target, event) {
    const value = normalizeCode(event.target.value);
    this.capture.update((current) => __spreadProps(__spreadValues({}, current), { [target]: value }));
  }
  clearDiagnostics() {
    this.diagnostics.set(null);
    this.feedback.set(null);
  }
  async retryLastBind() {
    const payload = this.lastBindPayload();
    if (!payload || this.syncing()) {
      return;
    }
    this.syncing.set(true);
    this.feedback.set("Reintentando bind con ultimo payload...");
    try {
      const bindResult = await this.labels.bindLabel(payload);
      this.feedback.set(bindResult.success ? `Provision OK (reintento). ${bindResult.message || ""}`.trim() : `Provision con error (reintento): ${bindResult.message || "No se pudo completar el bind."}`);
      this.diagnostics.update((current) => current ? __spreadProps(__spreadValues({}, current), {
        result: bindResult.success ? "success" : "error",
        message: bindResult.message || (bindResult.success ? "Bind completado en reintento." : "Bind fallido en reintento.")
      }) : current);
    } finally {
      this.syncing.set(false);
    }
  }
  async reloadCatalog() {
    const empresaId = this.auth.currentEmpresa()?.id ?? null;
    if (!empresaId) {
      return;
    }
    this.loadingCatalog.set(true);
    try {
      const [products, labels] = await Promise.all([
        this.articleService.list(empresaId),
        this.labels.list(empresaId)
      ]);
      this.productsCatalog.set(products.filter((product) => product.activo !== false));
      this.labelsCatalog.set(labels);
    } catch {
      this.feedback.set("No se pudo precargar el catalogo local de productos y etiquetas.");
    } finally {
      this.loadingCatalog.set(false);
    }
  }
  async sync() {
    if (!this.canSync()) {
      return;
    }
    const currentCapture = this.capture();
    const scannedProductCode = currentCapture.producto;
    const scannedLabelCode = currentCapture.etiqueta;
    if (!scannedProductCode || !scannedLabelCode) {
      return;
    }
    const empresaId = this.auth.currentEmpresa()?.id ?? null;
    const cachedProducts = this.productsCatalog();
    const cachedLabels = this.labelsCatalog();
    this.diagnostics.set({
      scannedProductCode,
      scannedLabelCode,
      empresaId,
      catalogProducts: cachedProducts.length,
      catalogLabels: cachedLabels.length,
      resolvedArticleId: null,
      resolvedArticleCode: null,
      resolvedArticleSku: null,
      resolvedArticleBarCode: null,
      resolvedLabelId: null,
      resolvedProductCode: null,
      resolvedStoreId: null,
      resolvedItemBarCode: scannedProductCode,
      resolvedPriceTagCode: scannedLabelCode,
      resolvedApMac: null,
      result: "pending",
      message: "Pendiente de resolver etiqueta local para el producto escaneado."
    });
    if (!empresaId) {
      this.feedback.set(this.locale.t("noCompany"));
      this.diagnostics.update((current) => current ? __spreadProps(__spreadValues({}, current), { result: "error", message: this.locale.t("noCompany") }) : current);
      return;
    }
    this.syncing.set(true);
    this.feedback.set("Buscando producto para provisionar...");
    try {
      if (cachedProducts.length === 0 || cachedLabels.length === 0) {
        await this.reloadCatalog();
      }
      const products = this.productsCatalog();
      const labels = this.labelsCatalog();
      const selectedArticle = this.findArticleByScan(products, scannedProductCode);
      if (!selectedArticle) {
        this.feedback.set(`No encontramos producto local para el codigo escaneado: ${scannedProductCode}.`);
        this.diagnostics.update((current) => current ? __spreadProps(__spreadValues({}, current), { result: "error", message: `No se encontro producto local para ${scannedProductCode}.` }) : current);
        return;
      }
      const selectedLabel = this.findLabelForArticle(labels, selectedArticle, scannedProductCode);
      const itemBarCode = selectedArticle.productCode || selectedArticle.productSku || selectedArticle.barCode || scannedProductCode;
      const storeId = selectedLabel?.zkongStoreId || selectedArticle.zkongStoreId || this.auth.currentEmpresa()?.zkongStoreId || null;
      this.diagnostics.update((current) => current ? __spreadProps(__spreadValues({}, current), {
        catalogProducts: products.length,
        catalogLabels: labels.length,
        resolvedArticleId: selectedArticle.id,
        resolvedArticleCode: selectedArticle.productCode,
        resolvedArticleSku: selectedArticle.productSku,
        resolvedArticleBarCode: selectedArticle.barCode,
        resolvedLabelId: selectedLabel?.id ?? null,
        resolvedProductCode: selectedLabel?.productCode ?? selectedArticle.productCode,
        resolvedStoreId: storeId,
        resolvedItemBarCode: itemBarCode,
        resolvedPriceTagCode: scannedLabelCode,
        resolvedApMac: selectedLabel?.accessPointMac ?? null,
        message: selectedLabel ? "Producto y etiqueta locales encontrados. Preparando payload de bind." : "Producto local encontrado. Se usara bind directo con ESL escaneado."
      }) : current);
      if (!storeId) {
        this.feedback.set("Falta Store ID para ejecutar el provisioning. Configura el Store ID en la empresa o en Configuracion.");
        this.diagnostics.update((current) => current ? __spreadProps(__spreadValues({}, current), {
          result: "error",
          message: "No se pudo resolver Store ID para bind."
        }) : current);
        return;
      }
      const targetProductCode = selectedLabel?.productCode || selectedArticle.productCode || itemBarCode;
      this.feedback.set(`Provisionando producto ${targetProductCode} en etiqueta ${scannedLabelCode}...`);
      const bindPayload = {
        labelId: selectedLabel?.id || null,
        storeId,
        productCode: selectedArticle.productCode || itemBarCode,
        itemBarCode,
        priceTagCode: scannedLabelCode,
        shelfNum: null,
        apMac: selectedLabel?.accessPointMac ?? null
      };
      this.lastBindPayload.set(bindPayload);
      const bindResult = await this.labels.bindLabel(bindPayload);
      this.feedback.set(bindResult.success ? `Provision OK: producto ${targetProductCode} vinculado a etiqueta ${scannedLabelCode}. ${bindResult.message || ""}`.trim() : `Provision con error: ${bindResult.message || "No se pudo completar el bind."}`);
      this.diagnostics.update((current) => current ? __spreadProps(__spreadValues({}, current), {
        result: bindResult.success ? "success" : "error",
        message: bindResult.message || (bindResult.success ? "Bind completado." : "Bind fallido.")
      }) : current);
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudo completar la provision handheld.";
      this.feedback.set(message);
      this.diagnostics.update((current) => current ? __spreadProps(__spreadValues({}, current), { result: "error", message }) : current);
    } finally {
      this.syncing.set(false);
    }
  }
  async unbindScannedLabel() {
    const scannedLabelCode = this.capture().etiqueta;
    if (!scannedLabelCode || this.syncing()) {
      return;
    }
    const empresaId = this.auth.currentEmpresa()?.id ?? null;
    const scannedProductCode = this.capture().producto ?? "-";
    this.diagnostics.set({
      scannedProductCode,
      scannedLabelCode,
      empresaId,
      catalogProducts: this.productsCatalog().length,
      catalogLabels: this.labelsCatalog().length,
      resolvedArticleId: null,
      resolvedArticleCode: null,
      resolvedArticleSku: null,
      resolvedArticleBarCode: null,
      resolvedLabelId: null,
      resolvedProductCode: null,
      resolvedStoreId: null,
      resolvedItemBarCode: null,
      resolvedPriceTagCode: scannedLabelCode,
      resolvedApMac: null,
      result: "pending",
      message: "Pendiente de resolver etiqueta local para desvinculacion."
    });
    this.syncing.set(true);
    this.feedback.set(`Buscando etiqueta ${scannedLabelCode} para desvincular...`);
    try {
      if (this.labelsCatalog().length === 0) {
        await this.reloadCatalog();
      }
      const labels = this.labelsCatalog();
      let selectedLabel = this.findLabelByScannedTag(labels, scannedLabelCode);
      if (!selectedLabel) {
        const scannedProductCode2 = this.capture().producto;
        if (scannedProductCode2) {
          const article = this.findArticleByScan(this.productsCatalog(), scannedProductCode2);
          if (article) {
            selectedLabel = this.findLabelForArticle(labels, article, scannedProductCode2);
          }
        }
      }
      const storeId = selectedLabel?.zkongStoreId || this.auth.currentEmpresa()?.zkongStoreId || null;
      this.diagnostics.update((current) => current ? __spreadProps(__spreadValues({}, current), {
        catalogProducts: this.productsCatalog().length,
        catalogLabels: labels.length,
        resolvedLabelId: selectedLabel?.id ?? null,
        resolvedProductCode: selectedLabel?.productCode ?? null,
        resolvedStoreId: storeId,
        resolvedPriceTagCode: scannedLabelCode,
        resolvedApMac: selectedLabel?.accessPointMac ?? null,
        message: selectedLabel ? "Etiqueta local encontrada. Preparando payload de unbind." : "No se encontro etiqueta local; se usara unbind directo por ESL barcode."
      }) : current);
      if (!storeId) {
        this.feedback.set("Falta Store ID para ejecutar la desvinculacion. Configura el store id externo en la empresa o en Settings.");
        this.diagnostics.update((current) => current ? __spreadProps(__spreadValues({}, current), {
          result: "error",
          message: "No se pudo resolver Store ID para unbind."
        }) : current);
        return;
      }
      const payload = {
        labelId: selectedLabel?.id || null,
        storeId,
        priceTagCodes: [scannedLabelCode]
      };
      const unbindResult = await this.labels.unbindLabel(payload);
      this.feedback.set(unbindResult.success ? `Desvinculacion OK: etiqueta ${scannedLabelCode}. ${unbindResult.message || ""}`.trim() : `Desvinculacion con error: ${unbindResult.message || "No se pudo completar el unbind."}`);
      this.diagnostics.update((current) => current ? __spreadProps(__spreadValues({}, current), {
        result: unbindResult.success ? "success" : "error",
        message: unbindResult.message || (unbindResult.success ? "Unbind completado." : "Unbind fallido.")
      }) : current);
      if (unbindResult.success) {
        this.capture.update((current) => __spreadProps(__spreadValues({}, current), { etiqueta: null }));
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudo completar la desvinculacion handheld.";
      this.feedback.set(message);
      this.diagnostics.update((current) => current ? __spreadProps(__spreadValues({}, current), { result: "error", message }) : current);
    } finally {
      this.syncing.set(false);
    }
  }
  findArticleByScan(products, scannedCode) {
    const target = normalizeSearch(scannedCode);
    if (!target) {
      return null;
    }
    return products.find((product) => {
      const candidates = [product.productCode, product.productSku, product.barCode];
      return candidates.some((candidate) => normalizeSearch(candidate) === target);
    }) ?? null;
  }
  findLabelForArticle(labels, article, scannedCode) {
    const byProductCode = labels.find((label) => normalizeSearch(label.productCode) === normalizeSearch(article.productCode));
    if (byProductCode) {
      return byProductCode;
    }
    const bySku = article.productSku ? labels.find((label) => normalizeSearch(label.productSku) === normalizeSearch(article.productSku)) : null;
    if (bySku) {
      return bySku;
    }
    return this.labels.findByScannedProduct(labels, scannedCode);
  }
  findLabelByScannedTag(labels, scannedLabelCode) {
    const target = normalizeSearch(scannedLabelCode);
    if (!target) {
      return null;
    }
    return labels.find((label) => normalizeSearch(label.priceTagBarCode) === target) ?? null;
  }
  static \u0275fac = function HandheldPageComponent_Factory(__ngFactoryType__) {
    return new (__ngFactoryType__ || _HandheldPageComponent)();
  };
  static \u0275cmp = /* @__PURE__ */ \u0275\u0275defineComponent({ type: _HandheldPageComponent, selectors: [["app-handheld-page"]], decls: 51, vars: 34, consts: [[1, "handheld"], [1, "eyebrow"], [1, "muted"], ["role", "status", 1, "notice"], [1, "capture"], [1, "capture-head"], [1, "ok"], [1, "field"], ["type", "text", "inputmode", "text", "autocomplete", "off", 3, "input", "value"], ["type", "button", 1, "primary", 3, "click", "disabled"], ["aria-hidden", "true"], ["role", "status", 1, "notice", "warn"], ["type", "button", 1, "sync", 3, "click", "disabled"], ["type", "button", 1, "danger", 3, "click", "disabled"], [1, "catalog-state"], ["type", "button", 1, "ghost", 3, "click", "disabled"], ["aria-label", "Diagnostico de provisioning handheld", 1, "diagnostics"], [3, "title"], [1, "diagnostics-head"], [1, "badge"], [1, "diag-message"], [1, "diag-actions"], ["type", "button", 1, "ghost", 3, "click"], [3, "detected", "closed", "title"]], template: function HandheldPageComponent_Template(rf, ctx) {
    if (rf & 1) {
      \u0275\u0275elementStart(0, "section", 0)(1, "header")(2, "p", 1);
      \u0275\u0275text(3);
      \u0275\u0275elementEnd();
      \u0275\u0275elementStart(4, "h1");
      \u0275\u0275text(5);
      \u0275\u0275elementEnd();
      \u0275\u0275elementStart(6, "p", 2);
      \u0275\u0275text(7);
      \u0275\u0275elementEnd()();
      \u0275\u0275conditionalCreate(8, HandheldPageComponent_Conditional_8_Template, 2, 1, "p", 3);
      \u0275\u0275elementStart(9, "article", 4)(10, "div", 5)(11, "h2");
      \u0275\u0275text(12);
      \u0275\u0275elementEnd();
      \u0275\u0275conditionalCreate(13, HandheldPageComponent_Conditional_13_Template, 2, 1, "span", 6);
      \u0275\u0275elementEnd();
      \u0275\u0275elementStart(14, "label", 7)(15, "span");
      \u0275\u0275text(16);
      \u0275\u0275elementEnd();
      \u0275\u0275elementStart(17, "input", 8);
      \u0275\u0275listener("input", function HandheldPageComponent_Template_input_input_17_listener($event) {
        return ctx.setManual("producto", $event);
      });
      \u0275\u0275elementEnd()();
      \u0275\u0275elementStart(18, "button", 9);
      \u0275\u0275listener("click", function HandheldPageComponent_Template_button_click_18_listener() {
        return ctx.openScanner("producto");
      });
      \u0275\u0275elementStart(19, "span", 10);
      \u0275\u0275text(20, "\u{1F4F7}");
      \u0275\u0275elementEnd();
      \u0275\u0275text(21);
      \u0275\u0275elementEnd();
      \u0275\u0275conditionalCreate(22, HandheldPageComponent_Conditional_22_Template, 2, 0, "p", 11);
      \u0275\u0275elementEnd();
      \u0275\u0275elementStart(23, "article", 4)(24, "div", 5)(25, "h2");
      \u0275\u0275text(26);
      \u0275\u0275elementEnd();
      \u0275\u0275conditionalCreate(27, HandheldPageComponent_Conditional_27_Template, 2, 1, "span", 6);
      \u0275\u0275elementEnd();
      \u0275\u0275elementStart(28, "label", 7)(29, "span");
      \u0275\u0275text(30);
      \u0275\u0275elementEnd();
      \u0275\u0275elementStart(31, "input", 8);
      \u0275\u0275listener("input", function HandheldPageComponent_Template_input_input_31_listener($event) {
        return ctx.setManual("etiqueta", $event);
      });
      \u0275\u0275elementEnd()();
      \u0275\u0275elementStart(32, "button", 9);
      \u0275\u0275listener("click", function HandheldPageComponent_Template_button_click_32_listener() {
        return ctx.openScanner("etiqueta");
      });
      \u0275\u0275elementStart(33, "span", 10);
      \u0275\u0275text(34, "\u{1F4F7}");
      \u0275\u0275elementEnd();
      \u0275\u0275text(35);
      \u0275\u0275elementEnd()();
      \u0275\u0275elementStart(36, "button", 12);
      \u0275\u0275listener("click", function HandheldPageComponent_Template_button_click_36_listener() {
        return ctx.sync();
      });
      \u0275\u0275text(37);
      \u0275\u0275elementEnd();
      \u0275\u0275elementStart(38, "button", 13);
      \u0275\u0275listener("click", function HandheldPageComponent_Template_button_click_38_listener() {
        return ctx.unbindScannedLabel();
      });
      \u0275\u0275text(39);
      \u0275\u0275elementEnd();
      \u0275\u0275elementStart(40, "article", 14)(41, "div")(42, "strong");
      \u0275\u0275text(43, "Catalogo local");
      \u0275\u0275elementEnd();
      \u0275\u0275elementStart(44, "p");
      \u0275\u0275text(45);
      \u0275\u0275elementEnd()();
      \u0275\u0275elementStart(46, "button", 15);
      \u0275\u0275listener("click", function HandheldPageComponent_Template_button_click_46_listener() {
        return ctx.reloadCatalog();
      });
      \u0275\u0275text(47);
      \u0275\u0275elementEnd()();
      \u0275\u0275conditionalCreate(48, HandheldPageComponent_Conditional_48_Template, 2, 1, "p", 3);
      \u0275\u0275conditionalCreate(49, HandheldPageComponent_Conditional_49_Template, 89, 22, "article", 16);
      \u0275\u0275elementEnd();
      \u0275\u0275conditionalCreate(50, HandheldPageComponent_Conditional_50_Template, 1, 1, "app-barcode-scanner", 17);
    }
    if (rf & 2) {
      let tmp_28_0;
      let tmp_29_0;
      let tmp_30_0;
      \u0275\u0275advance(3);
      \u0275\u0275textInterpolate(ctx.locale.t("handheldEyebrow"));
      \u0275\u0275advance(2);
      \u0275\u0275textInterpolate(ctx.locale.t("handheldTitle"));
      \u0275\u0275advance(2);
      \u0275\u0275textInterpolate(ctx.locale.t("handheldSubtitle"));
      \u0275\u0275advance();
      \u0275\u0275conditional(!ctx.cameraSupported ? 8 : -1);
      \u0275\u0275advance();
      \u0275\u0275classProp("done", ctx.capture().producto !== null);
      \u0275\u0275advance(3);
      \u0275\u0275textInterpolate(ctx.locale.t("handheldProductSection"));
      \u0275\u0275advance();
      \u0275\u0275conditional(ctx.capture().producto !== null ? 13 : -1);
      \u0275\u0275advance(3);
      \u0275\u0275textInterpolate(ctx.locale.t("handheldManualHint"));
      \u0275\u0275advance();
      \u0275\u0275property("value", ctx.capture().producto ?? "");
      \u0275\u0275attribute("aria-label", ctx.locale.t("handheldProductSection"));
      \u0275\u0275advance();
      \u0275\u0275property("disabled", ctx.isScanning());
      \u0275\u0275advance(3);
      \u0275\u0275textInterpolate1(" ", ctx.capture().producto === null ? ctx.locale.t("handheldScanProduct") : ctx.locale.t("handheldRescan"), " ");
      \u0275\u0275advance();
      \u0275\u0275conditional(ctx.capture().producto !== null && !ctx.hasProductMatch() ? 22 : -1);
      \u0275\u0275advance();
      \u0275\u0275classProp("done", ctx.capture().etiqueta !== null);
      \u0275\u0275advance(3);
      \u0275\u0275textInterpolate(ctx.locale.t("handheldLabelSection"));
      \u0275\u0275advance();
      \u0275\u0275conditional(ctx.capture().etiqueta !== null ? 27 : -1);
      \u0275\u0275advance(3);
      \u0275\u0275textInterpolate(ctx.locale.t("handheldManualHint"));
      \u0275\u0275advance();
      \u0275\u0275property("value", ctx.capture().etiqueta ?? "");
      \u0275\u0275attribute("aria-label", ctx.locale.t("handheldLabelSection"));
      \u0275\u0275advance();
      \u0275\u0275property("disabled", ctx.isScanning());
      \u0275\u0275advance(3);
      \u0275\u0275textInterpolate1(" ", ctx.capture().etiqueta === null ? ctx.locale.t("handheldScanLabel") : ctx.locale.t("handheldRescan"), " ");
      \u0275\u0275advance();
      \u0275\u0275property("disabled", !ctx.canSync() || ctx.syncing());
      \u0275\u0275advance();
      \u0275\u0275textInterpolate1(" ", ctx.syncing() ? ctx.locale.t("handheldSyncing") : ctx.locale.t("handheldSync"), " ");
      \u0275\u0275advance();
      \u0275\u0275property("disabled", !ctx.canUnbind() || ctx.syncing());
      \u0275\u0275advance();
      \u0275\u0275textInterpolate1(" ", ctx.syncing() ? "Desvinculando..." : "Desvincular etiqueta escaneada", " ");
      \u0275\u0275advance(6);
      \u0275\u0275textInterpolate2("", ctx.productsCatalog().length, " productos | ", ctx.labelsCatalog().length, " etiquetas");
      \u0275\u0275advance();
      \u0275\u0275property("disabled", ctx.syncing() || ctx.loadingCatalog());
      \u0275\u0275advance();
      \u0275\u0275textInterpolate1(" ", ctx.loadingCatalog() ? "Cargando..." : "Recargar catalogo", " ");
      \u0275\u0275advance();
      \u0275\u0275conditional((tmp_28_0 = ctx.feedback()) ? 48 : -1, tmp_28_0);
      \u0275\u0275advance();
      \u0275\u0275conditional((tmp_29_0 = ctx.diagnostics()) ? 49 : -1, tmp_29_0);
      \u0275\u0275advance();
      \u0275\u0275conditional((tmp_30_0 = ctx.scanTarget()) ? 50 : -1, tmp_30_0);
    }
  }, dependencies: [BarcodeScannerComponent], styles: ["\n.handheld[_ngcontent-%COMP%] {\n  display: grid;\n  gap: 1rem;\n  max-width: 640px;\n  margin: 0 auto;\n}\n.eyebrow[_ngcontent-%COMP%] {\n  margin: 0;\n  text-transform: uppercase;\n  letter-spacing: 0.12em;\n  color: #0fb3c8;\n  font-size: 0.78rem;\n}\nh1[_ngcontent-%COMP%] {\n  margin: 0.25rem 0;\n  font-size: 1.5rem;\n}\n.muted[_ngcontent-%COMP%] {\n  color: #536273;\n  margin: 0;\n}\n.capture[_ngcontent-%COMP%] {\n  display: grid;\n  gap: 0.75rem;\n  padding: 1rem;\n  border: 1px solid #cad8e1;\n  border-left: 5px solid #cad8e1;\n  border-radius: 14px;\n  background: #ffffff;\n}\n.capture.done[_ngcontent-%COMP%] {\n  border-left-color: #12b76a;\n}\n.capture-head[_ngcontent-%COMP%] {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 0.5rem;\n}\n.capture[_ngcontent-%COMP%]   h2[_ngcontent-%COMP%] {\n  margin: 0;\n  font-size: 1.05rem;\n  color: #081627;\n}\n.ok[_ngcontent-%COMP%] {\n  color: #05603a;\n  background: #d1fadf;\n  border-radius: 999px;\n  padding: 0.2rem 0.6rem;\n  font-size: 0.82rem;\n}\n.field[_ngcontent-%COMP%] {\n  display: grid;\n  gap: 0.3rem;\n}\n.field[_ngcontent-%COMP%]   span[_ngcontent-%COMP%] {\n  color: #536273;\n  font-size: 0.85rem;\n}\ninput[_ngcontent-%COMP%] {\n  min-height: 52px;\n  padding: 0.6rem 0.75rem;\n  border: 1px solid #cad8e1;\n  border-radius: 12px;\n  font: inherit;\n  font-size: 1.05rem;\n  letter-spacing: 0.04em;\n}\nbutton[_ngcontent-%COMP%] {\n  font: inherit;\n  cursor: pointer;\n  border-radius: 12px;\n  min-height: 56px;\n}\nbutton[_ngcontent-%COMP%]:disabled {\n  opacity: 0.55;\n  cursor: not-allowed;\n}\n.primary[_ngcontent-%COMP%] {\n  border: 1px solid #0fb3c8;\n  background: #0fb3c8;\n  color: #ffffff;\n  font-size: 1.05rem;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  gap: 0.5rem;\n}\n.sync[_ngcontent-%COMP%] {\n  border: none;\n  background: #081627;\n  color: #ffffff;\n  font-size: 1.1rem;\n  letter-spacing: 0.06em;\n  text-transform: uppercase;\n  min-height: 60px;\n}\n.sync[_ngcontent-%COMP%]:disabled {\n  background: #7d8b99;\n}\n.danger[_ngcontent-%COMP%] {\n  border: 1px solid #d92d20;\n  background: #fef3f2;\n  color: #b42318;\n  font-size: 1rem;\n  min-height: 52px;\n}\n.catalog-state[_ngcontent-%COMP%] {\n  border: 1px solid #d8e4ee;\n  background: #ffffff;\n  border-radius: 12px;\n  padding: 0.65rem 0.8rem;\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 0.6rem;\n  flex-wrap: wrap;\n}\n.catalog-state[_ngcontent-%COMP%]   strong[_ngcontent-%COMP%] {\n  color: #0f2238;\n  font-size: 0.88rem;\n}\n.catalog-state[_ngcontent-%COMP%]   p[_ngcontent-%COMP%] {\n  margin: 0.12rem 0 0;\n  color: #536273;\n  font-size: 0.8rem;\n}\n.notice[_ngcontent-%COMP%] {\n  margin: 0;\n  padding: 0.7rem 0.9rem;\n  border-radius: 12px;\n  background: #eef4f8;\n  color: #334155;\n  font-size: 0.9rem;\n}\n.notice.warn[_ngcontent-%COMP%] {\n  background: #fff4e5;\n  color: #9a6700;\n  border: 1px solid #ffe2b2;\n}\n.diagnostics[_ngcontent-%COMP%] {\n  display: grid;\n  gap: 0.6rem;\n  border: 1px dashed #adc5d6;\n  border-radius: 12px;\n  background: #f8fbfd;\n  padding: 0.8rem;\n}\n.diagnostics-head[_ngcontent-%COMP%] {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 0.5rem;\n}\n.diagnostics[_ngcontent-%COMP%]   h3[_ngcontent-%COMP%] {\n  margin: 0;\n  font-size: 0.95rem;\n  color: #0f2238;\n}\n.badge[_ngcontent-%COMP%] {\n  border-radius: 999px;\n  padding: 0.15rem 0.55rem;\n  font-size: 0.76rem;\n  background: #e2e8f0;\n  color: #334155;\n}\n.badge-ok[_ngcontent-%COMP%] {\n  background: #d1fadf;\n  color: #05603a;\n}\n.badge-err[_ngcontent-%COMP%] {\n  background: #fee4e2;\n  color: #b42318;\n}\n.diagnostics[_ngcontent-%COMP%]   dl[_ngcontent-%COMP%] {\n  margin: 0;\n  display: grid;\n  gap: 0.35rem;\n}\n.diagnostics[_ngcontent-%COMP%]   dl[_ngcontent-%COMP%]   div[_ngcontent-%COMP%] {\n  display: grid;\n  grid-template-columns: minmax(140px, 45%) 1fr;\n  gap: 0.45rem;\n}\n.diagnostics[_ngcontent-%COMP%]   dt[_ngcontent-%COMP%] {\n  color: #536273;\n  font-size: 0.8rem;\n}\n.diagnostics[_ngcontent-%COMP%]   dd[_ngcontent-%COMP%] {\n  margin: 0;\n  color: #0f2238;\n  font-size: 0.83rem;\n  word-break: break-word;\n}\n.diag-message[_ngcontent-%COMP%] {\n  margin: 0;\n  color: #334155;\n  font-size: 0.84rem;\n}\n.diag-actions[_ngcontent-%COMP%] {\n  display: flex;\n  gap: 0.55rem;\n  flex-wrap: wrap;\n}\n.ghost[_ngcontent-%COMP%] {\n  border: 1px solid #cad8e1;\n  background: #ffffff;\n  color: #0f2238;\n  min-height: 44px;\n  padding: 0.45rem 0.8rem;\n  font-size: 0.9rem;\n}\n@media (max-width: 480px) {\n  h1[_ngcontent-%COMP%] {\n    font-size: 1.3rem;\n  }\n  .capture[_ngcontent-%COMP%] {\n    padding: 0.85rem;\n  }\n  .diagnostics[_ngcontent-%COMP%]   dl[_ngcontent-%COMP%]   div[_ngcontent-%COMP%] {\n    grid-template-columns: 1fr;\n  }\n  .diag-actions[_ngcontent-%COMP%]   button[_ngcontent-%COMP%] {\n    width: 100%;\n  }\n}\n/*# sourceMappingURL=handheld.page.css.map */"], changeDetection: 0 });
};
(() => {
  (typeof ngDevMode === "undefined" || ngDevMode) && setClassMetadata(HandheldPageComponent, [{
    type: Component,
    args: [{ selector: "app-handheld-page", standalone: true, changeDetection: ChangeDetectionStrategy.OnPush, imports: [BarcodeScannerComponent], template: `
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

        @if (capture().producto !== null && !hasProductMatch()) {
          <p class="notice warn" role="status">El producto escaneado no existe en el catalogo precargado.</p>
        }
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

      <button type="button" class="danger" [disabled]="!canUnbind() || syncing()" (click)="unbindScannedLabel()">
        {{ syncing() ? 'Desvinculando...' : 'Desvincular etiqueta escaneada' }}
      </button>

      <article class="catalog-state">
        <div>
          <strong>Catalogo local</strong>
          <p>{{ productsCatalog().length }} productos | {{ labelsCatalog().length }} etiquetas</p>
        </div>
        <button type="button" class="ghost" [disabled]="syncing() || loadingCatalog()" (click)="reloadCatalog()">
          {{ loadingCatalog() ? 'Cargando...' : 'Recargar catalogo' }}
        </button>
      </article>

      @if (feedback(); as message) {
        <p class="notice" role="status">{{ message }}</p>
      }

      @if (diagnostics(); as debug) {
        <article class="diagnostics" aria-label="Diagnostico de provisioning handheld">
          <div class="diagnostics-head">
            <h3>Diagnostico de provisioning</h3>
            <span class="badge" [class.badge-ok]="debug.result === 'success'" [class.badge-err]="debug.result === 'error'">
              {{ debug.result === 'pending' ? 'Pendiente' : (debug.result === 'success' ? 'OK' : 'Error') }}
            </span>
          </div>

          <dl>
            <div><dt>Producto escaneado</dt><dd>{{ debug.scannedProductCode }}</dd></div>
            <div><dt>Etiqueta escaneada</dt><dd>{{ debug.scannedLabelCode }}</dd></div>
            <div><dt>Empresa</dt><dd>{{ debug.empresaId || '-' }}</dd></div>
            <div><dt>Catalogo productos</dt><dd>{{ debug.catalogProducts }}</dd></div>
            <div><dt>Catalogo etiquetas</dt><dd>{{ debug.catalogLabels }}</dd></div>
            <div><dt>Articulo ID resuelto</dt><dd>{{ debug.resolvedArticleId || '-' }}</dd></div>
            <div><dt>Articulo code</dt><dd>{{ debug.resolvedArticleCode || '-' }}</dd></div>
            <div><dt>Articulo sku</dt><dd>{{ debug.resolvedArticleSku || '-' }}</dd></div>
            <div><dt>Articulo barCode</dt><dd>{{ debug.resolvedArticleBarCode || '-' }}</dd></div>
            <div><dt>Label ID resuelto</dt><dd>{{ debug.resolvedLabelId || '-' }}</dd></div>
            <div><dt>Product code resuelto</dt><dd>{{ debug.resolvedProductCode || '-' }}</dd></div>
            <div><dt>Store ID resuelto</dt><dd>{{ debug.resolvedStoreId || '-' }}</dd></div>
            <div><dt>itemBarCode enviado</dt><dd>{{ debug.resolvedItemBarCode || '-' }}</dd></div>
            <div><dt>priceTagCode enviado</dt><dd>{{ debug.resolvedPriceTagCode || '-' }}</dd></div>
            <div><dt>apMac enviado</dt><dd>{{ debug.resolvedApMac || '-' }}</dd></div>
          </dl>

          <p class="diag-message">{{ debug.message }}</p>

          <div class="diag-actions">
            <button type="button" class="ghost" (click)="clearDiagnostics()">Limpiar diagnostico</button>
            <button type="button" class="primary" [disabled]="!lastBindPayload() || syncing()" (click)="retryLastBind()">
              Reintentar ultimo bind
            </button>
          </div>
        </article>
      }
    </section>

    @if (scanTarget(); as target) {
      <app-barcode-scanner
        [title]="target === 'producto' ? locale.t('handheldScannerProductTitle') : locale.t('handheldScannerLabelTitle')"
        (detected)="onDetected($event)"
        (closed)="closeScanner()"
      />
    }
  `, styles: ["/* angular:styles/component:scss;f5eeba2b918e46e7335765cccb3bb556331f14cb64ce1923f1ea5f582fdbe63d;C:/angular/etiquetas/frontend-customer/src/app/pages/handheld.page.ts */\n.handheld {\n  display: grid;\n  gap: 1rem;\n  max-width: 640px;\n  margin: 0 auto;\n}\n.eyebrow {\n  margin: 0;\n  text-transform: uppercase;\n  letter-spacing: 0.12em;\n  color: #0fb3c8;\n  font-size: 0.78rem;\n}\nh1 {\n  margin: 0.25rem 0;\n  font-size: 1.5rem;\n}\n.muted {\n  color: #536273;\n  margin: 0;\n}\n.capture {\n  display: grid;\n  gap: 0.75rem;\n  padding: 1rem;\n  border: 1px solid #cad8e1;\n  border-left: 5px solid #cad8e1;\n  border-radius: 14px;\n  background: #ffffff;\n}\n.capture.done {\n  border-left-color: #12b76a;\n}\n.capture-head {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 0.5rem;\n}\n.capture h2 {\n  margin: 0;\n  font-size: 1.05rem;\n  color: #081627;\n}\n.ok {\n  color: #05603a;\n  background: #d1fadf;\n  border-radius: 999px;\n  padding: 0.2rem 0.6rem;\n  font-size: 0.82rem;\n}\n.field {\n  display: grid;\n  gap: 0.3rem;\n}\n.field span {\n  color: #536273;\n  font-size: 0.85rem;\n}\ninput {\n  min-height: 52px;\n  padding: 0.6rem 0.75rem;\n  border: 1px solid #cad8e1;\n  border-radius: 12px;\n  font: inherit;\n  font-size: 1.05rem;\n  letter-spacing: 0.04em;\n}\nbutton {\n  font: inherit;\n  cursor: pointer;\n  border-radius: 12px;\n  min-height: 56px;\n}\nbutton:disabled {\n  opacity: 0.55;\n  cursor: not-allowed;\n}\n.primary {\n  border: 1px solid #0fb3c8;\n  background: #0fb3c8;\n  color: #ffffff;\n  font-size: 1.05rem;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  gap: 0.5rem;\n}\n.sync {\n  border: none;\n  background: #081627;\n  color: #ffffff;\n  font-size: 1.1rem;\n  letter-spacing: 0.06em;\n  text-transform: uppercase;\n  min-height: 60px;\n}\n.sync:disabled {\n  background: #7d8b99;\n}\n.danger {\n  border: 1px solid #d92d20;\n  background: #fef3f2;\n  color: #b42318;\n  font-size: 1rem;\n  min-height: 52px;\n}\n.catalog-state {\n  border: 1px solid #d8e4ee;\n  background: #ffffff;\n  border-radius: 12px;\n  padding: 0.65rem 0.8rem;\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 0.6rem;\n  flex-wrap: wrap;\n}\n.catalog-state strong {\n  color: #0f2238;\n  font-size: 0.88rem;\n}\n.catalog-state p {\n  margin: 0.12rem 0 0;\n  color: #536273;\n  font-size: 0.8rem;\n}\n.notice {\n  margin: 0;\n  padding: 0.7rem 0.9rem;\n  border-radius: 12px;\n  background: #eef4f8;\n  color: #334155;\n  font-size: 0.9rem;\n}\n.notice.warn {\n  background: #fff4e5;\n  color: #9a6700;\n  border: 1px solid #ffe2b2;\n}\n.diagnostics {\n  display: grid;\n  gap: 0.6rem;\n  border: 1px dashed #adc5d6;\n  border-radius: 12px;\n  background: #f8fbfd;\n  padding: 0.8rem;\n}\n.diagnostics-head {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 0.5rem;\n}\n.diagnostics h3 {\n  margin: 0;\n  font-size: 0.95rem;\n  color: #0f2238;\n}\n.badge {\n  border-radius: 999px;\n  padding: 0.15rem 0.55rem;\n  font-size: 0.76rem;\n  background: #e2e8f0;\n  color: #334155;\n}\n.badge-ok {\n  background: #d1fadf;\n  color: #05603a;\n}\n.badge-err {\n  background: #fee4e2;\n  color: #b42318;\n}\n.diagnostics dl {\n  margin: 0;\n  display: grid;\n  gap: 0.35rem;\n}\n.diagnostics dl div {\n  display: grid;\n  grid-template-columns: minmax(140px, 45%) 1fr;\n  gap: 0.45rem;\n}\n.diagnostics dt {\n  color: #536273;\n  font-size: 0.8rem;\n}\n.diagnostics dd {\n  margin: 0;\n  color: #0f2238;\n  font-size: 0.83rem;\n  word-break: break-word;\n}\n.diag-message {\n  margin: 0;\n  color: #334155;\n  font-size: 0.84rem;\n}\n.diag-actions {\n  display: flex;\n  gap: 0.55rem;\n  flex-wrap: wrap;\n}\n.ghost {\n  border: 1px solid #cad8e1;\n  background: #ffffff;\n  color: #0f2238;\n  min-height: 44px;\n  padding: 0.45rem 0.8rem;\n  font-size: 0.9rem;\n}\n@media (max-width: 480px) {\n  h1 {\n    font-size: 1.3rem;\n  }\n  .capture {\n    padding: 0.85rem;\n  }\n  .diagnostics dl div {\n    grid-template-columns: 1fr;\n  }\n  .diag-actions button {\n    width: 100%;\n  }\n}\n/*# sourceMappingURL=handheld.page.css.map */\n"] }]
  }], () => [], null);
})();
(() => {
  (typeof ngDevMode === "undefined" || ngDevMode) && \u0275setClassDebugInfo(HandheldPageComponent, { className: "HandheldPageComponent", filePath: "src/app/pages/handheld.page.ts", lineNumber: 294 });
})();
function normalizeSearch(value) {
  return (value ?? "").trim().toLowerCase();
}
export {
  HandheldPageComponent
};
//# sourceMappingURL=chunk-V5PI2CMC.js.map
