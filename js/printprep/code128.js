// js/printprep/code128.js — Código de barras Code 128 (subconjunto B: ASCII 32–126). Devuelve los módulos como anchos alternos barra/espacio.
const P = '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'.split(' ');
export const CODE128_PATTERNS = P;

/** Texto → patrón de anchos (string de dígitos, empieza con barra). Lanza si hay caracteres fuera de ASCII imprimible. */
export function code128(text) {
  const t = String(text);
  if (!t.length || [...t].some(c => c < ' ' || c > '~')) throw new Error('Código de barras: solo ASCII imprimible (sin acentos)');
  const vals = [...t].map(c => c.charCodeAt(0) - 32);
  const sum = 104 + vals.reduce((a, v, i) => a + v * (i + 1), 0);
  return [104, ...vals, sum % 103, 106].map(v => P[v]).join('');
}

/** Rectángulos { x, w } en unidades de módulo (alto lo decide quien dibuja) + ancho total en módulos. */
export function code128Bars(text) {
  const bars = []; let x = 0, bar = true;
  for (const d of code128(text)) { const w = +d; if (bar) bars.push({ x, w }); x += w; bar = !bar; }
  return { bars, modules: x };
}
