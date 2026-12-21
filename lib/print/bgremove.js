// lib/print/bgremove.js — Eliminación automática de FONDO para diseños sobre fondo liso (logos, ilustraciones, arte de la IA, PNG/JPG).
//
// Cómo funciona (versión junior):
//   1. Se mira el BORDE de la imagen para saber de qué color es el fondo (el color más frecuente del marco).
//   2. Desde cada píxel del borde se "inunda" hacia adentro mientras el color siga PARECIDO al fondo. Solo se borra lo que está CONECTADO al borde:
//      un blanco que está dentro del diseño (el ojo de un personaje, el centro de una "O") se conserva… salvo que pidas `enclosed`.
//   3. Los píxeles de BORDE (el contorno suavizado del dibujo) reciben una transparencia proporcional a cuánto fondo mezclan (modelo de dos colores)
//      y se les quita el tinte del fondo ("decontaminación"): así no queda un halo blanco al estampar sobre tela oscura.
//
// LÍMITE HONESTO: es un algoritmo de color, no un modelo de IA. Funciona muy bien con fondos lisos o casi lisos (JPEG con ruido incluido);
// con fotos de fondo complejo no puede "entender" qué es el sujeto. Para esos casos usa un recorte manual o un servicio de IA.
const dist = (d, i, r, g, b) => { const dr = d[i] - r, dg = d[i + 1] - g, db = d[i + 2] - b; return Math.sqrt(dr * dr + dg * dg + db * db) * 0.57735; };   // 0-255 (÷√3)

/** Color de fondo = color más frecuente del marco de 2 px (cuantizado a 5 bits por canal y promediado). */
export function estimateBackground(rgba, w, h) {
  const bins = new Map();
  const add = (x, y) => {
    const i = (y * w + x) * 4; if (rgba[i + 3] < 128) return;
    const key = ((rgba[i] >> 3) << 10) | ((rgba[i + 1] >> 3) << 5) | (rgba[i + 2] >> 3);
    const b = bins.get(key) || { n: 0, r: 0, g: 0, b: 0 }; b.n++; b.r += rgba[i]; b.g += rgba[i + 1]; b.b += rgba[i + 2]; bins.set(key, b);
  };
  for (let t = 0; t < Math.min(2, Math.floor(h / 2)); t++) for (let x = 0; x < w; x++) { add(x, t); add(x, h - 1 - t); }
  for (let t = 0; t < Math.min(2, Math.floor(w / 2)); t++) for (let y = 2; y < h - 2; y++) { add(t, y); add(w - 1 - t, y); }
  let best = null; for (const b of bins.values()) if (!best || b.n > best.n) best = b;
  if (!best) return [255, 255, 255];
  return [Math.round(best.r / best.n), Math.round(best.g / best.n), Math.round(best.b / best.n)];
}

/**
 * @param tolerance  hasta qué distancia de color (0-255) un píxel es TOTALMENTE fondo.
 * @param feather    holgura extra con la que la inundación sigue considerando "fondo" a un píxel (para atravesar el borde suave y ruido).
 * @param color      [r,g,b] fuerza el color de fondo (si no, se detecta).
 * @param enclosed   también quita las zonas CERRADAS del color de fondo (el hueco de una «O», el interior de un aro).
 */
export function removeBackground(rgba, w, h, { tolerance = 28, feather = 24, color = null, enclosed = false } = {}) {
  const n = w * h, out = new Uint8ClampedArray(rgba);
  // ¿Ya viene con transparencia en el borde? Entonces no hay nada que quitar.
  let border = 0, clear = 0;
  for (let x = 0; x < w; x++) { border += 2; clear += (rgba[x * 4 + 3] < 16) + (rgba[((h - 1) * w + x) * 4 + 3] < 16); }
  for (let y = 1; y < h - 1; y++) { border += 2; clear += (rgba[y * w * 4 + 3] < 16) + (rgba[(y * w + w - 1) * 4 + 3] < 16); }
  if (clear / border > 0.9) return { data: out, width: w, height: h, bg: null, hadAlpha: true, removedPct: 100 * countClear(out, n) / n, coverage: 1, warnings: [] };

  const [br, bg, bb] = color || estimateBackground(rgba, w, h);
  const t1 = tolerance, t2 = tolerance + Math.max(1, feather), D = i => dist(rgba, i * 4, br, bg, bb);
  const region = new Uint8Array(n), stack = new Int32Array(n);
  let sp = 0, seeds = 0, matched = 0;
  const seed = i => { seeds++; if (!region[i] && D(i) <= t2) { region[i] = 1; stack[sp++] = i; matched++; } };
  for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
  for (let y = 1; y < h - 1; y++) { seed(y * w); seed(y * w + w - 1); }
  const flood = () => {
    while (sp) {
      const i = stack[--sp], x = i % w, y = (i - x) / w;
      if (x > 0 && !region[i - 1] && D(i - 1) <= t2) { region[i - 1] = 1; stack[sp++] = i - 1; }
      if (x < w - 1 && !region[i + 1] && D(i + 1) <= t2) { region[i + 1] = 1; stack[sp++] = i + 1; }
      if (y > 0 && !region[i - w] && D(i - w) <= t2) { region[i - w] = 1; stack[sp++] = i - w; }
      if (y < h - 1 && !region[i + w] && D(i + w) <= t2) { region[i + w] = 1; stack[sp++] = i + w; }
    }
  };
  flood();
  if (enclosed) {   // zonas cerradas: cada isla de color "casi exactamente fondo" (d ≤ tolerancia) se trata como otro fondo
    for (let i = 0; i < n; i++) if (!region[i] && D(i) <= t1) { region[i] = 1; stack[sp++] = i; flood(); }
  }
  // ---- Alfa del BORDE por «modelo de dos colores» ----
  // Un píxel de borde es una mezcla  p = α·F + (1-α)·fondo  (F = color puro del dibujo). Conociendo el fondo y estimando F (el píxel más
  // alejado del fondo en su vecindad de 5×5), α es la PROYECCIÓN de (p - fondo) sobre la recta (F - fondo). Así un píxel mitad blanco / mitad rojo
  // queda con α ≈ 0.5 y color rojo puro: sin halo rosado al estampar sobre tela oscura. (La rampa por distancia no basta: ese píxel está lejos del fondo.)
  const inBand = new Uint8Array(n), mark = i => { const x = i % w, y = (i - x) / w; for (let j = Math.max(0, y - 2); j <= Math.min(h - 1, y + 2); j++) for (let k = Math.max(0, x - 2); k <= Math.min(w - 1, x + 2); k++) inBand[j * w + k] = 1; };
  for (let i = 0; i < n; i++) {
    if (!region[i]) continue;
    const x = i % w, y = (i - x) / w;
    if ((x > 0 && !region[i - 1]) || (x < w - 1 && !region[i + 1]) || (y > 0 && !region[i - w]) || (y < h - 1 && !region[i + w]) || D(i) > t1) mark(i);   // borde de la región (o transición)
  }
  const apply = new Uint8ClampedArray(rgba);
  for (let i = 0; i < n; i++) {
    if (region[i] && !inBand[i]) { out[i * 4 + 3] = 0; continue; }                          // fondo puro, lejos del dibujo
    if (!inBand[i]) continue;
    const x = i % w, y = (i - x) / w; let best = -1, bd = -1;
    for (let j = Math.max(0, y - 2); j <= Math.min(h - 1, y + 2); j++) for (let k = Math.max(0, x - 2); k <= Math.min(w - 1, x + 2); k++) { const q = j * w + k, dq = D(q); if (dq > bd) { bd = dq; best = q; } }
    const o = i * 4, d = D(i);
    if (bd < t1) { if (region[i]) out[o + 3] = 0; continue; }                               // no hay dibujo cerca: es fondo (ruido)
    const f = best * 4, vx = [apply[f] - br, apply[f + 1] - bg, apply[f + 2] - bb], px = [rgba[o] - br, rgba[o + 1] - bg, rgba[o + 2] - bb];
    let a = (px[0] * vx[0] + px[1] * vx[1] + px[2] * vx[2]) / (vx[0] * vx[0] + vx[1] * vx[1] + vx[2] * vx[2]);
    if (region[i] && d <= t1) a = 0;                                                         // dentro de la tolerancia: fondo (mata el ruido JPEG)
    a = a < 0.04 ? 0 : a > 0.96 ? 1 : a;
    out[o + 3] = Math.round(rgba[o + 3] * a);
    if (a > 0 && a < 1) {
      if (a < 0.25) { out[o] = apply[f]; out[o + 1] = apply[f + 1]; out[o + 2] = apply[f + 2]; }   // casi transparente: color del dibujo (el desmezclado amplificaría ruido)
      else { out[o] = (rgba[o] - br * (1 - a)) / a; out[o + 1] = (rgba[o + 1] - bg * (1 - a)) / a; out[o + 2] = (rgba[o + 2] - bb * (1 - a)) / a; }
    }
  }
  const coverage = seeds ? matched / seeds : 0, warnings = [];
  if (coverage < 0.7) warnings.push(`El fondo no es uniforme (solo ${Math.round(coverage * 100)}% del borde coincide): sube la tolerancia o usa un fondo liso; con fondos complejos conviene un recorte manual.`);
  const removedPct = 100 * countClear(out, n) / n;
  if (removedPct < 0.5) warnings.push('No se quitó prácticamente nada de fondo: revisa el color de fondo o la tolerancia.');
  if (removedPct > 92) warnings.push('Se quitó casi toda la imagen: la tolerancia es demasiado alta para este diseño.');
  return { data: out, width: w, height: h, bg: [br, bg, bb], hadAlpha: false, removedPct, coverage, warnings };
}
const countClear = (d, n) => { let c = 0; for (let i = 0; i < n; i++) if (d[i * 4 + 3] < 128) c++; return c; };
