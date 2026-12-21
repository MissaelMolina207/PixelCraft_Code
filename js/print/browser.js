// js/print/browser.js — Pegamento NAVEGADOR ↔ lib/print: leer una imagen a píxeles, vista previa rápida, descargas.
// El archivo del cliente NUNCA sale del dispositivo: se decodifica con el navegador, se procesa aquí y se descarga.
import { prepareArt } from '../../lib/print/pipeline.js';

const MAX_SIDE = 6000;                    // por encima de esto se reduce al leer (memoria del navegador)

/** File | Blob | URL (incluye data:) → { data: Uint8ClampedArray RGBA, width, height, name } */
export async function loadRgba(input, name = '') {
  let bmp;
  try {
    const blob = input instanceof Blob ? input : await (await fetch(input)).blob();
    try { bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' }); }   // respeta la rotación EXIF de las fotos de celular
    catch { bmp = await new Promise((ok, no) => { const u = URL.createObjectURL(blob), im = new Image(); im.onload = () => { URL.revokeObjectURL(u); ok(im); }; im.onerror = () => no(new Error('No se pudo leer la imagen')); im.src = u; }); }
  } catch { throw new Error('No se pudo leer el archivo como imagen (usa PNG, JPG o WebP).'); }
  const s = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height)), w = Math.max(1, Math.round(bmp.width * s)), h = Math.max(1, Math.round(bmp.height * s));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.drawImage(bmp, 0, 0, w, h);
  const id = ctx.getImageData(0, 0, w, h);
  return { data: id.data, width: w, height: h, name: name || input.name || 'diseno', reduced: s < 1 };
}

/** Pinta RGBA en un <canvas>. La transparencia se ve por el tablero CSS del propio canvas (clase .checker). */
export function drawRgba(canvas, rgba, w, h) {
  canvas.width = w; canvas.height = h;
  canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);
}

/** Descarga un archivo generado en el navegador. */
export function download(bytesOrText, name, type = 'application/octet-stream') {
  const blob = new Blob([bytesOrText], { type }), url = URL.createObjectURL(blob), a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Vista previa RÁPIDA (60 DPI, sin PNG/CMYK/vectores): se usa mientras mueves los controles. */
export const previewArt = (src, params, onStep) => prepareArt(src, { ...params, dpi: 60, png: false, cmyk: false, vector: 'none' }, onStep);

/** Resultado COMPLETO a 300 DPI, con caché por parámetros (descargar varias veces no recalcula). */
const cache = new WeakMap();
export async function fullArt(src, params, onStep) {
  const key = JSON.stringify(params), hit = cache.get(src);
  if (hit && hit.key === key) return hit.art;
  const art = await prepareArt(src, { ...params, dpi: 300 }, onStep);
  cache.set(src, { key, art });
  return art;
}

export const bytesToMb = n => `${(n / 1048576).toFixed(1)} MB`;
