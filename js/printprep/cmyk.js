// js/printprep/cmyk.js — RGB → CMYK APROXIMADO (sin perfil ICC). Sirve para el PDF y la vista previa; NO sustituye a un perfil real (FOGRA/SWOP).
// Para conectar un perfil real después: registerProfile('fogra39', { toCmyk(r,g,b)→[c,m,y,k] 0..1, toRgb(c,m,y,k)→[r,g,b] 0..255 }) y usar setProfile('fogra39').
const approx = {
  inkLimit: 3, // cobertura total máxima (300 %)
  toCmyk(r, g, b) {
    const R = r / 255, G = g / 255, B = b / 255, k = 1 - Math.max(R, G, B);
    if (k >= 1) return [0, 0, 0, 1];
    let c = (1 - R - k) / (1 - k), m = (1 - G - k) / (1 - k), y = (1 - B - k) / (1 - k), kk = k;
    const total = c + m + y + kk;
    if (total > this.inkLimit) { const s = (this.inkLimit - kk) / (c + m + y || 1); c *= s; m *= s; y *= s; }
    return [c, m, y, kk];
  },
  // Soft-proof: las tintas reales no llegan al RGB puro, así que se atenúan un poco los cromáticos.
  toRgb(c, m, y, k) {
    const f = (v) => Math.round(255 * (1 - Math.min(1, v * 0.93)) * (1 - k * 0.97));
    return [f(c), f(m), f(y)];
  }
};
const profiles = { aprox: approx };
let current = 'aprox';
export const registerProfile = (name, p) => { profiles[name] = p; };
export const setProfile = name => { if (!profiles[name]) throw new Error('Perfil desconocido'); current = name; };
export const profileName = () => current;
export const convertColor = (r, g, b) => profiles[current].toCmyk(r, g, b);

/** ImageData RGBA → { cmyk: Uint8Array (4 bytes/px), alpha: Uint8Array } para el PDF (DeviceCMYK + SMask). */
export function toCmykPlanes(data) {
  const n = data.length / 4, cmyk = new Uint8Array(n * 4), alpha = new Uint8Array(n);
  for (let i = 0, o = 0; i < n; i++, o += 4) {
    const [c, m, y, k] = convertColor(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    cmyk[o] = Math.round(c * 255); cmyk[o + 1] = Math.round(m * 255); cmyk[o + 2] = Math.round(y * 255); cmyk[o + 3] = Math.round(k * 255);
    alpha[i] = data[i * 4 + 3];
  }
  return { cmyk, alpha };
}

/** Vista previa "cómo saldrá impreso": ida y vuelta por CMYK. Modifica el ImageData en sitio. */
export function softProof(imageData) {
  const d = imageData.data, p = profiles[current];
  for (let i = 0; i < d.length; i += 4) { const [r, g, b] = p.toRgb(...p.toCmyk(d[i], d[i + 1], d[i + 2])); d[i] = r; d[i + 1] = g; d[i + 2] = b; }
  return imageData;
}
