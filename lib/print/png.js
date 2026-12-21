// lib/print/png.js — Codificador PNG RGBA de 8 bits, sin dependencias, con la DENSIDAD (DPI) escrita en el archivo.
// Por qué importa: un PNG "de 300 DPI" no lo es por tener muchos píxeles; lo es porque el chunk pHYs lo declara (píxeles por METRO:
// 300 DPI = 11811 px/m). Photoshop, Illustrator, RIPs y bibliotecas de impresión leen ese valor para decidir el tamaño físico.
import { concat, be32, ascii, crc32, deflate } from './bytes.js';

const chunk = (type, data) => { const t = ascii(type); return concat([be32(data.length), t, data, be32(crc32(data, crc32(t)))]); };

/** Píxeles por metro a partir de DPI (el PNG guarda enteros: 300 DPI → 11811). */
export const dpiToPpm = dpi => Math.round(dpi / 0.0254);

export async function encodePng({ width, height, rgba, dpi = 300, software = 'PixelCraft print-ready' }) {
  if (rgba.length !== width * height * 4) throw new Error('PNG: el tamaño del buffer no coincide con ancho × alto × 4');
  const stride = width * 4, raw = new Uint8Array((stride + 1) * height);
  // Filtro por fila (0 ninguno, 1 Sub, 2 Up): se elige el que deja menos "energía" → comprime mejor
  for (let y = 0; y < height; y++) {
    const o = y * stride, p = o - stride, hasPrev = y > 0;
    let sNone = 0, sSub = 0, sUp = 0;
    for (let i = 0; i < stride; i++) {
      const v = rgba[o + i], a = i >= 4 ? rgba[o + i - 4] : 0, b = hasPrev ? rgba[p + i] : 0;
      sNone += Math.abs((v << 24) >> 24); sSub += Math.abs(((v - a) << 24) >> 24); sUp += Math.abs(((v - b) << 24) >> 24);
    }
    const f = sSub < sNone && sSub <= sUp ? 1 : sUp < sNone ? 2 : 0, d = y * (stride + 1);
    raw[d] = f;
    for (let i = 0; i < stride; i++) {
      const v = rgba[o + i];
      raw[d + 1 + i] = f === 0 ? v : f === 1 ? (v - (i >= 4 ? rgba[o + i - 4] : 0)) & 255 : (v - (hasPrev ? rgba[p + i] : 0)) & 255;
    }
  }
  const ppm = dpiToPpm(dpi);
  return concat([
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', concat([be32(width), be32(height), new Uint8Array([8, 6, 0, 0, 0])])),
    chunk('sRGB', new Uint8Array([0])),                                           // el RGB del archivo es sRGB (intento perceptual)
    chunk('pHYs', concat([be32(ppm), be32(ppm), new Uint8Array([1])])),           // unidad 1 = metro
    chunk('tEXt', concat([ascii('Software'), new Uint8Array([0]), ascii(software)])),
    chunk('IDAT', await deflate(raw)),
    chunk('IEND', new Uint8Array(0))
  ]);
}
