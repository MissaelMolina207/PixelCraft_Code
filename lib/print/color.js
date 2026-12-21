// lib/print/color.js — RGB → CMYK por MATEMÁTICA DIRECTA (sin perfil ICC).
// HONESTIDAD: esto separa los canales de forma correcta y repetible, pero NO es una conversión con perfil (FOGRA39, GRACoL, SWOP…).
// Un RIP o Photoshop con el perfil de TU máquina ajustará mejor los tonos (sobre todo azules y verdes vivos, que el RGB tiene y la tinta no).
// Por eso el paquete incluye SIEMPRE también el PNG RGB original: úsalo si tu proveedor convierte con su perfil.
/**
 * @param gcr  0-1: cuánto del componente gris se pasa a negro (1 = máximo, la fórmula clásica; 0 = solo CMY).
 * @param tac  cobertura total de tinta máxima en % (300 = estándar offset/serigrafía). Reduce CMY proporcionalmente si se excede.
 */
export function rgbToCmyk(r, g, b, { gcr = 1, tac = 300 } = {}) {
  r /= 255; g /= 255; b /= 255;
  const kFull = 1 - Math.max(r, g, b);
  if (kFull >= 1) return [0, 0, 0, 1];
  const k = kFull * gcr;
  let c = (1 - r - k) / (1 - k), m = (1 - g - k) / (1 - k), y = (1 - b - k) / (1 - k);
  const total = (c + m + y + k) * 100;
  if (total > tac) { const f = (tac / 100 - k) / (c + m + y); c *= f; m *= f; y *= f; }
  return [c, m, y, k];
}

/** RGBA → planos CMYK entrelazados (0 = sin tinta, 255 = tinta plena; así lo espera /DeviceCMYK de PDF) + plano alfa. */
export function toCmyk(rgba, w, h, opts = {}) {
  const n = w * h, cmyk = new Uint8Array(n * 4), alpha = new Uint8Array(n);
  let hasAlpha = false;
  for (let i = 0; i < n; i++) {
    const [c, m, y, k] = rgbToCmyk(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2], opts);
    cmyk[i * 4] = Math.round(c * 255); cmyk[i * 4 + 1] = Math.round(m * 255); cmyk[i * 4 + 2] = Math.round(y * 255); cmyk[i * 4 + 3] = Math.round(k * 255);
    const a = rgba[i * 4 + 3]; alpha[i] = a; if (a !== 255) hasAlpha = true;
  }
  return { cmyk, alpha: hasAlpha ? alpha : null, width: w, height: h };
}
