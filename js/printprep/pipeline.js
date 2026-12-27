// js/printprep/pipeline.js — Une los pasos: [quitar fondo (servidor)] → 300 DPI exactos → PNG / SVG de corte / PDF de producción.
import { loadImage, toPrintCanvas, canvasToPng, DPI } from './dpi.js';
import { silhouetteSvg } from './vectorize.js';
import { buildTechSheet } from './techsheet.js';
import { softProof } from './cmyk.js';

/** Zonas y medidas habituales de estampado (cm). La medida es editable en la pantalla. */
export const SIZES = [
  ['Pecho completo', 30, 40], ['Pecho centro', 25, 30], ['Pecho izquierdo / logo', 9, 9], ['Espalda completa', 35, 45],
  ['Manga', 8, 10], ['Bolsillo', 8, 8], ['Gorra frente', 11, 5], ['Taza / termo', 20, 9], ['Personalizada', 20, 20]
];

/** Reduce a ≤ maxSide y a JPEG para que el POST quepa en los 4.5 MB de Vercel. */
export async function downscaleForUpload(img, maxSide = 2048) {
  const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.9);
}

/** Pide al servidor quitar el fondo. `api` es el cliente admin (se inyecta para no acoplar el módulo). Devuelve un <img> con transparencia. */
export async function removeBackground(api, img) {
  const r = await api('printprep', { method: 'POST', body: { image: await downscaleForUpload(img) } });
  if (r.image) return loadImage(r.image);
  const blob = await (await fetch(r.url)).blob(); // PNG grande: se baja directo de Replicate
  return loadImage(URL.createObjectURL(blob));
}

/** Escala al lienzo de impresión (300 DPI). */
export const prepare = (img, wCm, hCm) => toPrintCanvas(img, wCm, hCm, DPI);

/** Copia reducida con la simulación CMYK para mostrar en pantalla (no toca el original). */
export function proofPreview(canvas, side = 520) {
  const k = Math.min(1, side / Math.max(canvas.width, canvas.height));
  const c = document.createElement('canvas'); c.width = Math.round(canvas.width * k); c.height = Math.round(canvas.height * k);
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(canvas, 0, 0, c.width, c.height);
  g.putImageData(softProof(g.getImageData(0, 0, c.width, c.height)), 0, 0);
  return c;
}

export const exportPng = canvas => canvasToPng(canvas, DPI);
export const exportSvg = (canvas, wCm, hCm) => new Blob([silhouetteSvg(canvas, wCm, hCm)], { type: 'image/svg+xml' });
export const exportPdf = (canvas, wCm, hCm, d) => buildTechSheet({ canvas, wCm, hCm, dpi: DPI, d });
