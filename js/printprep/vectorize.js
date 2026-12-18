// js/printprep/vectorize.js — Silueta SVG para trazado de corte. BÁSICO: sigue el contorno de lo opaco (alfa), no recrea colores.
// Para vectorizar arte a color con fidelidad hace falta potrace/imagetracer (pendiente, ver README del bloque).

/** Contornos de los píxeles "llenos" de una rejilla (Uint8Array W×H) → lista de polígonos [[x,y],…]. */
function contours(mask, W, H) {
  const key = (x, y) => y * (W + 1) + x, out = new Map();
  const add = (x1, y1, x2, y2) => { const k = key(x1, y1); (out.get(k) || out.set(k, []).get(k)).push(key(x2, y2)); };
  const on = (x, y) => x >= 0 && y >= 0 && x < W && y < H && mask[y * W + x];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!on(x, y)) continue;
    if (!on(x, y - 1)) add(x, y, x + 1, y);
    if (!on(x + 1, y)) add(x + 1, y, x + 1, y + 1);
    if (!on(x, y + 1)) add(x + 1, y + 1, x, y + 1);
    if (!on(x - 1, y)) add(x, y + 1, x, y);
  }
  const loops = [], pt = k => [k % (W + 1), Math.floor(k / (W + 1))];
  for (const start of [...out.keys()]) {
    while (out.get(start)?.length) {
      const loop = []; let k = start;
      do {
        loop.push(pt(k));
        const nx = out.get(k);
        if (!nx?.length) break;
        const next = nx.pop(); if (!nx.length) out.delete(k);
        k = next;
      } while (k !== start && loop.length < 5e6);
      if (loop.length > 3) loops.push(loop);
    }
  }
  return loops;
}

const dist = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy; if (!l) return Math.hypot(p[0] - a[0], p[1] - a[1]); const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
function rdp(pts, eps) { // Douglas-Peucker iterativo (los contornos pueden ser largos)
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let m = 0, mi = -1;
    for (let i = a + 1; i < b; i++) { const d = dist(pts[i], pts[a], pts[b]); if (d > m) { m = d; mi = i; } }
    if (m > eps && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/**
 * canvas → SVG de silueta. wCm/hCm = tamaño físico (el SVG sale en mm, 1:1 con el estampado).
 * Se trabaja en una rejilla reducida (≤ maxSide px) para que sea rápido; la tolerancia suaviza escalones.
 */
export function silhouetteSvg(canvas, wCm, hCm, { maxSide = 700, alphaMin = 40, tolerance = 1.2 } = {}) {
  const k = Math.min(1, maxSide / Math.max(canvas.width, canvas.height));
  const W = Math.max(1, Math.round(canvas.width * k)), H = Math.max(1, Math.round(canvas.height * k));
  const s = document.createElement('canvas'); s.width = W; s.height = H;
  const g = s.getContext('2d', { willReadFrequently: true }); g.drawImage(canvas, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data, mask = new Uint8Array(W * H);
  for (let i = 0; i < mask.length; i++) mask[i] = d[i * 4 + 3] >= alphaMin ? 1 : 0;
  const paths = contours(mask, W, H).map(l => rdp([...l, l[0]], tolerance)).filter(l => l.length > 3)
    .map(l => 'M' + l.slice(0, -1).map(p => `${p[0]} ${p[1]}`).join('L') + 'Z');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${wCm * 10}mm" height="${hCm * 10}mm" viewBox="0 0 ${W} ${H}">\n  <path id="corte" d="${paths.join(' ')}" fill="none" stroke="#ff00ff" stroke-width="${(0.25 / (wCm * 10 / W)).toFixed(3)}" fill-rule="evenodd"/>\n</svg>\n`;
}
