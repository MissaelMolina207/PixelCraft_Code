// lib/print/code128.js — Código de barras Code 128 (juego B: ASCII 32-126), vectorial. Sin dependencias.
// Cada símbolo son 6 anchuras alternadas (barra, espacio, barra…) que suman 11 módulos; el de parada tiene 7 y suma 13.
const P = ('212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 ' +
  '221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 ' +
  '231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 ' +
  '314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 ' +
  '111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 ' +
  '114131 311141 411131 211412 211214 211232').split(' ').map(s => [...s].map(Number));
export const PATTERNS = P;   // solo para pruebas
const STOP = [2, 3, 3, 1, 1, 1, 2];
const START_B = 104;

/** Quita acentos y deja solo ASCII imprimible (un código de barras no puede llevar «ñ»). */
export const sanitize = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '?');

/** @returns { text, values, widths } — `widths` alterna barra/espacio empezando por barra; suma = 11·(n+2) + 13 módulos. */
export function encode128(text) {
  const t = sanitize(text); if (!t) throw new Error('Code128: texto vacío');
  const values = [START_B, ...[...t].map(c => c.charCodeAt(0) - 32)];
  const sum = values.reduce((s, v, i) => s + (i === 0 ? v : v * i), 0) % 103;
  values.push(sum);
  return { text: t, values, widths: [...values.flatMap(v => P[v]), ...STOP] };
}

/** Decodificador de referencia (para pruebas): anchuras → texto, verificando el dígito de control. */
export function decode128(widths) {
  const inv = new Map(P.map((p, v) => [p.join(''), v]));
  const syms = []; let i = 0;
  while (i + 6 <= widths.length - 7) { syms.push(inv.get(widths.slice(i, i + 6).join(''))); i += 6; }
  if (widths.slice(i).join('') !== STOP.join('')) throw new Error('Code128: sin símbolo de parada');
  if (syms[0] !== START_B || syms.some(v => v == null)) throw new Error('Code128: símbolo inválido');
  const chk = syms.pop(), sum = syms.reduce((s, v, k) => s + (k === 0 ? v : v * k), 0) % 103;
  if (chk !== sum) throw new Error('Code128: dígito de control incorrecto');
  return String.fromCharCode(...syms.slice(1).map(v => v + 32));
}

/** Rectángulos de las barras en módulos: [{ x, w }]. La zona de silencio (10 módulos a cada lado) la pone quien dibuja. */
export function bars(text) {
  const { widths } = encode128(text); const out = []; let x = 0;
  widths.forEach((w, i) => { if (i % 2 === 0) out.push({ x, w }); x += w; });
  return { bars: out, modules: x };
}
