// lib/print/trace.js — Vectorización de CONTORNOS: máscara (píxeles) → polígonos → SVG en milímetros. Sin dependencias.
// Dos usos: (1) TRAZO DE CORTE = silueta del diseño (alfa) para plotter/láser/vinil; (2) TRAZO DE 1 TINTA = lo oscuro del diseño (umbral) para separación de serigrafía.
// Algoritmo: se recorren los lados de los píxeles que separan "dentro" de "fuera" (con el dentro siempre a la derecha), se encadenan en lazos cerrados
// y se simplifican con Ramer–Douglas–Peucker. Los huecos salen como lazos aparte: el SVG usa fill-rule="evenodd", así no importa su orientación.
export function maskFromAlpha(rgba, w, h, threshold = 128) { const m = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) m[i] = rgba[i * 4 + 3] >= threshold ? 1 : 0; return m; }
/** Lo OSCURO y visible: luminancia < umbral y alfa ≥ 128 (para trazar un diseño de una tinta). */
export function maskFromLuma(rgba, w, h, threshold = 128) { const m = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) m[i] = rgba[i * 4 + 3] >= 128 && 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2] < threshold ? 1 : 0; return m; }

/** Reduce la máscara por mayoría (para trazar rápido imágenes de miles de píxeles). */
function downMask(mask, w, h, k) {
  if (k <= 1) return { mask, w, h };
  const nw = Math.ceil(w / k), nh = Math.ceil(h / k), out = new Uint8Array(nw * nh);
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) { let s = 0, c = 0; for (let j = 0; j < k && y * k + j < h; j++) for (let i = 0; i < k && x * k + i < w; i++) { s += mask[(y * k + j) * w + x * k + i]; c++; } out[y * nw + x] = s * 2 >= c ? 1 : 0; }
  return { mask: out, w: nw, h: nh };
}

function rdp(pts, eps) {   // Ramer–Douglas–Peucker sobre una polilínea abierta
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(); let dmax = 0, idx = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b], dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs(dy * (pts[i][0] - ax) - dx * (pts[i][1] - ay)) / len; if (d > dmax) { dmax = d; idx = i; } }
    if (dmax > eps) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const area2 = p => { let s = 0; for (let i = 0; i < p.length; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length]; s += x1 * y2 - x2 * y1; } return s; };   // 2 × área con signo

/** @returns polígonos [{ pts: [[x,y],…], area }] en coordenadas de píxel de la máscara ORIGINAL. */
export function traceMask(mask0, w0, h0, { epsilon = 0.8, minArea = 8, maxSide = 1600 } = {}) {
  const k = Math.max(1, Math.ceil(Math.max(w0, h0) / maxSide));
  const { mask, w, h } = downMask(mask0, w0, h0, k), W = w + 1;
  const eFrom = [], eTo = [], outA = new Int32Array(W * (h + 1)).fill(-1), outB = new Int32Array(W * (h + 1)).fill(-1);
  const add = (a, b) => { const e = eFrom.length; eFrom.push(a); eTo.push(b); if (outA[a] < 0) outA[a] = e; else outB[a] = e; };
  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] === 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!mask[y * w + x]) continue;
    if (!inside(x, y - 1)) add(y * W + x, y * W + x + 1);                 // arriba: →
    if (!inside(x + 1, y)) add(y * W + x + 1, (y + 1) * W + x + 1);       // derecha: ↓
    if (!inside(x, y + 1)) add((y + 1) * W + x + 1, (y + 1) * W + x);     // abajo: ←
    if (!inside(x - 1, y)) add((y + 1) * W + x, y * W + x);               // izquierda: ↑
  }
  const used = new Uint8Array(eFrom.length), polys = [];
  for (let e0 = 0; e0 < eFrom.length; e0++) {
    if (used[e0]) continue;
    const loop = []; let e = e0;
    while (e >= 0 && !used[e]) {
      used[e] = 1; const v = eFrom[e]; loop.push([v % W, Math.floor(v / W)]);
      const t = eTo[e], cand = [outA[t], outB[t]].filter(c => c >= 0 && !used[c]);
      if (cand.length === 2) {   // vértice en "silla" (dos píxeles que solo se tocan en diagonal): se gira a la derecha
        const d0 = eTo[e] - eFrom[e], d1 = eTo[cand[0]] - t;                       // d0: dirección de llegada · d1: dirección de la 1.ª salida
        e = (d0 === 1 ? d1 === W : d0 === W ? d1 === -1 : d0 === -1 ? d1 === -W : d1 === 1) ? cand[0] : cand[1];   // ¿la 1.ª es giro a la derecha? si no, la 2.ª
      } else e = cand.length ? cand[0] : -1;
    }
    if (loop.length < 4) continue;
    // quitar puntos colineales (escalera recta) y simplificar
    const pts = loop.filter((p, i) => { const a = loop[(i + loop.length - 1) % loop.length], b = loop[(i + 1) % loop.length]; return !((a[0] === p[0] && p[0] === b[0]) || (a[1] === p[1] && p[1] === b[1])); });
    if (pts.length < 3) continue;
    let far = 0, dmax = -1; for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (d > dmax) { dmax = d; far = i; } }
    const a = rdp(pts.slice(0, far + 1), epsilon), b = rdp([...pts.slice(far), pts[0]], epsilon), simple = [...a, ...b.slice(1, -1)];
    if (simple.length < 3) continue;
    const ar = area2(simple) / 2;
    if (Math.abs(ar) * k * k < minArea) continue;
    polys.push({ pts: simple.map(([x, y]) => [x * k, y * k]), area: ar * k * k });
  }
  return polys;
}

/** Datos del atributo d="…" con coordenadas multiplicadas por `sx`/`sy` (px → mm). */
export const toPathData = (polys, sx = 1, sy = sx, dec = 3) => polys.map(p => 'M' + p.pts.map(([x, y]) => `${+(x * sx).toFixed(dec)} ${+(y * sy).toFixed(dec)}`).join('L') + 'Z').join('');

/**
 * SVG a tamaño REAL (mm): `width`/`height` en mm y viewBox en mm → Illustrator, Inkscape y los plotters lo abren a escala 1:1.
 * mode 'cut'  → solo línea (sin relleno) en magenta 0.2 mm: la convención de contorno de corte.
 * mode 'trace' → relleno negro sólido (separación de 1 tinta).
 */
export function buildSvg(polys, { wPx, hPx, wMm, hMm, mode = 'cut' }) {
  const d = toPathData(polys, wMm / wPx, hMm / hPx), r = n => +n.toFixed(3);
  const style = mode === 'cut' ? 'fill="none" stroke="#ff00ff" stroke-width="0.2" stroke-linejoin="round"' : 'fill="#000000" stroke="none"';
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${r(wMm)}mm" height="${r(hMm)}mm" viewBox="0 0 ${r(wMm)} ${r(hMm)}">\n  <title>${mode === 'cut' ? 'Contorno de corte' : 'Trazo de una tinta'} · PixelCraft</title>\n  <path id="${mode}" fill-rule="evenodd" ${style} d="${d}"/>\n</svg>\n`;
}
