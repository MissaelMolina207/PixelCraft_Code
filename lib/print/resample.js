// lib/print/resample.js — Remuestreo Lanczos-3 con alfa PREMULTIPLICADO (los bordes semitransparentes no se ensucian), recorte al contenido y reducción por área.
// Pensado para llevar un diseño al tamaño EXACTO de estampado (mm × DPI). Sin dependencias.
const MAX_PIXELS = 30e6;                 // tope de seguridad de la imagen de SALIDA (~A3 a 300 DPI = 17.4 MP)
const lanczos = x => (x === 0 ? 1 : Math.abs(x) >= 3 ? 0 : (3 * Math.sin(Math.PI * x) * Math.sin(Math.PI * x / 3)) / (Math.PI * Math.PI * x * x));

/** Para cada píxel de salida: desde qué píxel de origen leer y con qué pesos (se ensancha el núcleo al reducir: evita aliasing). */
function weights(srcLen, dstLen) {
  const scale = dstLen / srcLen, fscale = Math.max(1, 1 / scale), support = 3 * fscale, out = new Array(dstLen);
  for (let i = 0; i < dstLen; i++) {
    const center = (i + 0.5) / scale;
    const start = Math.max(0, Math.floor(center - support + 0.5)), end = Math.min(srcLen - 1, Math.ceil(center + support - 0.5));
    const w = new Float32Array(end - start + 1); let sum = 0;
    for (let j = start; j <= end; j++) { const v = lanczos((j + 0.5 - center) / fscale); w[j - start] = v; sum += v; }
    if (sum === 0) { w[Math.min(w.length - 1, Math.floor(w.length / 2))] = 1; sum = 1; }
    for (let k = 0; k < w.length; k++) w[k] /= sum;
    out[i] = { start, w };
  }
  return out;
}

/** Redimensiona RGBA (Uint8ClampedArray). Devuelve un RGBA nuevo de dw × dh. */
export function resize(rgba, sw, sh, dw, dh) {
  if (dw * dh > MAX_PIXELS) throw new Error(`Tamaño demasiado grande (${dw}×${dh} px): el máximo es ${MAX_PIXELS / 1e6} megapíxeles`);
  if (dw === sw && dh === sh) return new Uint8ClampedArray(rgba);
  const hw = weights(sw, dw), vw = weights(sh, dh);
  // Pasada horizontal → intermedio en float con color premultiplicado (r·a, g·a, b·a) y alfa (0-1)
  const tmp = new Float32Array(dw * sh * 4);
  for (let y = 0; y < sh; y++) {
    const row = y * sw;
    for (let x = 0; x < dw; x++) {
      const { start, w } = hw[x]; let r = 0, g = 0, b = 0, a = 0;
      for (let k = 0; k < w.length; k++) {
        const i = (row + start + k) * 4, al = (rgba[i + 3] / 255) * w[k];
        r += rgba[i] * al; g += rgba[i + 1] * al; b += rgba[i + 2] * al; a += al;
      }
      const o = (y * dw + x) * 4; tmp[o] = r; tmp[o + 1] = g; tmp[o + 2] = b; tmp[o + 3] = a;
    }
  }
  // Pasada vertical + des-premultiplicar
  const out = new Uint8ClampedArray(dw * dh * 4);
  for (let y = 0; y < dh; y++) {
    const { start, w } = vw[y];
    for (let x = 0; x < dw; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let k = 0; k < w.length; k++) { const i = ((start + k) * dw + x) * 4, wk = w[k]; r += tmp[i] * wk; g += tmp[i + 1] * wk; b += tmp[i + 2] * wk; a += tmp[i + 3] * wk; }
      const o = (y * dw + x) * 4;
      if (a > 1e-4) { const A = Math.min(1, a); out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; out[o + 3] = A * 255; }
    }
  }
  return out;
}

/** Reduce por un factor entero promediando por ÁREA (premultiplicado): rápido y sin aliasing para reducciones grandes. */
export function shrinkBy(rgba, w, h, k) {
  if (k <= 1) return { data: rgba, width: w, height: h };
  const nw = Math.max(1, Math.floor(w / k)), nh = Math.max(1, Math.floor(h / k)), out = new Uint8ClampedArray(nw * nh * 4);
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const p = ((y * k + j) * w + x * k + i) * 4, al = rgba[p + 3]; r += rgba[p] * al; g += rgba[p + 1] * al; b += rgba[p + 2] * al; a += al; }
    const o = (y * nw + x) * 4;
    if (a > 0) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; out[o + 3] = a / (k * k); }
  }
  return { data: out, width: nw, height: nh };
}

/** Recorta al contenido visible (alfa > umbral) más un margen. Devuelve el recorte y su caja en el original. */
export function cropToAlpha(rgba, w, h, { threshold = 8, margin = 0 } = {}) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (rgba[(y * w + x) * 4 + 3] > threshold) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return { data: new Uint8ClampedArray(rgba), width: w, height: h, box: [0, 0, w, h], empty: true };
  x0 = Math.max(0, x0 - margin); y0 = Math.max(0, y0 - margin); x1 = Math.min(w - 1, x1 + margin); y1 = Math.min(h - 1, y1 + margin);
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1, out = new Uint8ClampedArray(cw * ch * 4);
  for (let y = 0; y < ch; y++) out.set(rgba.subarray(((y0 + y) * w + x0) * 4, ((y0 + y) * w + x0 + cw) * 4), y * cw * 4);
  return { data: out, width: cw, height: ch, box: [x0, y0, cw, ch], empty: false };
}
