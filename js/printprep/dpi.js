// js/printprep/dpi.js — Escala una imagen a los píxeles EXACTOS de una medida de estampado a 300 DPI y marca el PNG con pHYs.
export const DPI = 300;
export const pxOf = (cm, dpi = DPI) => Math.round(cm / 2.54 * dpi);

export async function loadImage(src) {
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  await img.decode();
  return img;
}

/** Dibuja la imagen "contain" y centrada en un lienzo transparente de wCm×hCm a 300 DPI. Interpolación (no es upscale con IA). */
export function toPrintCanvas(img, wCm, hCm, dpi = DPI) {
  const W = pxOf(wCm, dpi), H = pxOf(hCm, dpi);
  if (W < 1 || H < 1 || W * H > 120e6) throw new Error('Medida fuera de rango');
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  const k = Math.min(W / img.naturalWidth, H / img.naturalHeight);
  const w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
  g.drawImage(img, Math.round((W - w) / 2), Math.round((H - h) / 2), w, h);
  return { canvas: c, W, H, srcPx: [img.naturalWidth, img.naturalHeight], effectiveDpi: Math.round(Math.min(img.naturalWidth / (wCm / 2.54), img.naturalHeight / (hCm / 2.54))) };
}

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = u8 => { let c = 0xFFFFFFFF; for (const b of u8) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };

/** Inserta el chunk pHYs (píxeles por metro) justo tras IHDR. Devuelve Uint8Array. */
export function setPngDpi(png, dpi = DPI) {
  const ppm = Math.round(dpi / 0.0254);
  const chunk = new Uint8Array(21), v = new DataView(chunk.buffer);
  v.setUint32(0, 9); chunk.set([0x70, 0x48, 0x59, 0x73], 4); v.setUint32(8, ppm); v.setUint32(12, ppm); chunk[16] = 1; // unidad = metro
  v.setUint32(17, crc32(chunk.subarray(4, 17)));
  const at = 33; // firma (8) + IHDR (25)
  const out = new Uint8Array(png.length + 21);
  out.set(png.subarray(0, at)); out.set(chunk, at); out.set(png.subarray(at), at + 21);
  return out;
}

export async function canvasToPng(canvas, dpi = DPI) {
  const blob = await new Promise((ok, no) => canvas.toBlob(b => (b ? ok(b) : no(new Error('No se pudo generar el PNG'))), 'image/png'));
  return new Blob([setPngDpi(new Uint8Array(await blob.arrayBuffer()), dpi)], { type: 'image/png' });
}
