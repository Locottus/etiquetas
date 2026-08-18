export type HandheldCapture = {
  producto: string | null;
  etiqueta: string | null;
};

export type HandheldCaptureTarget = 'producto' | 'etiqueta';

export function createEmptyCapture(): HandheldCapture {
  return { producto: null, etiqueta: null };
}

export function normalizeCode(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  const text = value.trim();
  return text.length > 0 ? text : null;
}
