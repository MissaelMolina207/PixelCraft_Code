// lib/print/spec.js — FICHA TÉCNICA DE PRODUCCIÓN (PDF de 2 páginas), generada con los datos que editas en el admin.
//   Página 1 (A4): datos del pedido, producto base + SKU del proveedor, estampado, vista previa, DIAGRAMA de ubicación del arte,
//                  códigos de barras de producción (Code 128: folio, SKU y trabajo) y lista de control.
//   Página 2:      el ARTE A ESCALA 1:1 (tamaño físico real, en CMYK, con su transparencia) con marcas de corte y cotas.
import { PdfDoc, wrap } from './pdf.js';
import { bars } from './code128.js';
import { placementOf } from './presets.js';

const INK = 0.08, GRAY = 0.45, LIGHT = 0.93;
const SHIRT = [[38, 6], [42, 12], [58, 12], [62, 6], [85, 14], [100, 34], [88, 42], [78, 32], [78, 104], [22, 104], [22, 32], [12, 42], [0, 34], [15, 14]];   // camiseta de frente, en un cuadro de 100 × 104
const GARMENT_MM = 520;                                                                                                                                   // ancho de pecho típico: 100 unidades del dibujo = 52 cm

/** Compone RGBA sobre un tablero de ajedrez (para que se vea la transparencia) → RGB. */
export function compositeOnChecker(rgba, w, h) {
  const out = new Uint8Array(w * h * 3), s = Math.max(6, Math.round(Math.max(w, h) / 40));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, a = rgba[i + 3] / 255, bg = ((Math.floor(x / s) + Math.floor(y / s)) & 1) ? 205 : 238, o = (y * w + x) * 3;
    out[o] = rgba[i] * a + bg * (1 - a); out[o + 1] = rgba[i + 1] * a + bg * (1 - a); out[o + 2] = rgba[i + 2] * a + bg * (1 - a);
  }
  return out;
}

function barcode(page, text, x, y, w, h, label) {
  const { bars: bs, modules } = bars(text), quiet = 10, m = w / (modules + quiet * 2);
  page.rect(x, y, w, h, { fill: 1 });
  for (const b of bs) page.rect(x + (quiet + b.x) * m, y + 1, b.w * m, h - 1 - (label ? 4 : 0), { fill: 0 });
  if (label) page.text(label, x + w / 2, y + h - 0.8, { size: 7, align: 'center', color: 0.1 });
}

function garmentDiagram(page, x, y, boxW, boxH, pl, areaW, areaH) {
  page.text('UBICACIÓN DEL ARTE', x, y, { size: 8, bold: true, color: INK }); y += 3;
  const unit = Math.min(boxW / 100, (boxH - 8) / 104);
  if (pl.kind !== 'prenda') {
    const s = Math.min((boxW - 6) / Math.max(areaW, 1), (boxH - 16) / Math.max(areaH, 1)), w = areaW * s, h = areaH * s, ox = x + (boxW - w) / 2, oy = y + 4;
    page.rect(ox - 2, oy - 2, w + 4, h + 4, { stroke: GRAY, lw: 0.3 });
    page.rect(ox, oy, w, h, { fill: { cmyk: [0.1, 0, 0, 0.05] }, stroke: { cmyk: [1, 0.6, 0, 0] }, lw: 0.4 });
    page.text(`${Math.round(areaW)} × ${Math.round(areaH)} mm`, ox + w / 2, oy + h / 2 + 1, { size: 8, bold: true, align: 'center', color: INK });
    page.text(pl.label.split(' (')[0], x + boxW / 2, oy + h + 9, { size: 7.5, align: 'center', color: GRAY });
    return;
  }
  const X = u => x + (boxW - 100 * unit) / 2 + u * unit, Y = u => y + 3 + u * unit;
  page.poly(SHIRT.map(([u, v]) => [X(u), Y(v)]), { fill: LIGHT, stroke: GRAY, lw: 0.4 });
  const k = 100 / GARMENT_MM, aw = areaW * k, ah = areaH * k;                                      // el arte, a la misma escala que la prenda
  const left = Math.max(2, Math.min(98 - aw, pl.cx - aw / 2)), top = pl.top;
  page.rect(X(left), Y(top), aw * unit, ah * unit, { fill: { cmyk: [0.15, 0, 0, 0] }, stroke: { cmyk: [1, 0.6, 0, 0] }, lw: 0.4 });
  page.text(`${Math.round(areaW)} × ${Math.round(areaH)} mm`, X(left + aw / 2), Y(top + ah / 2) + 1, { size: 6.5, bold: true, align: 'center', color: INK });
  page.text(pl.back ? 'ESPALDA' : 'FRENTE', x + boxW / 2, Y(106) + 3, { size: 7.5, bold: true, align: 'center', color: GRAY });
  page.line(X(50), Y(6), X(50), Y(104), { stroke: 0.7, lw: 0.15, dash: [1.2, 1.2] });                // eje central
}

/**
 * @param job     { folio, cliente, contacto, producto, colorTalla, cantidad, tecnica, tintas, ubicacionId, entrega, notas, skuProveedor, proveedor, costoBase, unidadCosto, fecha }
 * @param preview { rgb, w, h }                 vista previa pequeña ya sobre tablero (ver compositeOnChecker)
 * @param design  { cmyk, alpha, w, h, wMm, hMm, dpi }   el arte final en CMYK
 */
export async function buildSpecPdf({ job, preview, design }) {
  const doc = new PdfDoc({ title: `Ficha técnica de producción · ${job.folio || 'sin folio'}`, author: 'PixelCraft', subject: 'Ficha técnica de producción' });
  const prev = await doc.addImage({ width: preview.w, height: preview.h, data: preview.rgb, space: 'DeviceRGB' });
  const art = await doc.addImage({ width: design.w, height: design.h, data: design.cmyk, space: 'DeviceCMYK', alpha: design.alpha });
  const pl = placementOf(job.ubicacionId), M = 12;
  const dash = v => (v == null || String(v).trim() === '' ? '—' : String(v));

  // ================= PÁGINA 1 =================
  const p = doc.page(210, 297);
  p.rect(0, 0, 210, 30, { fill: INK });
  p.text('PIXELCRAFT', M, 14, { size: 19, bold: true, color: 1 });
  p.text('FICHA TÉCNICA DE PRODUCCIÓN', M, 21.5, { size: 9, color: 0.85 });
  barcode(p, dash(job.folio).slice(0, 40), 112, 4, 86, 22, `FOLIO ${dash(job.folio)}`);

  const section = (title, y) => { p.text(title, M, y, { size: 8.5, bold: true, color: INK }); p.line(M, y + 1.4, 122, y + 1.4, { stroke: 0.7, lw: 0.25 }); return y + 6.5; };
  const row = (label, value, y, { big = false } = {}) => {
    const size = big ? 11 : 9, lines = wrap(dash(value), 74, size, big).slice(0, 3);
    p.text(label, M, y, { size: 7.5, color: GRAY });
    lines.forEach((l, i) => p.text(l, 46, y + i * (size * 0.43), { size, bold: big, color: INK }));
    return y + Math.max(1, lines.length) * (size * 0.43) + 2.2;
  };
  let y = 40;
  y = section('DATOS DEL PEDIDO', y);
  y = row('Folio', job.folio, y, { big: true }); y = row('Cliente', job.cliente, y); y = row('Contacto', job.contacto, y); y = row('Cantidad', job.cantidad ? `${job.cantidad} pzs` : '', y); y = row('Entrega', job.entrega, y);
  y = section('PRODUCTO BASE Y PROVEEDOR', y + 3);
  y = row('Producto', job.producto, y); y = row('Color / talla', job.colorTalla, y); y = row('SKU proveedor', job.skuProveedor, y, { big: true }); y = row('Proveedor', job.proveedor, y);
  y = row('Costo base', job.costoBase ? `$${Number(job.costoBase).toLocaleString('es-MX', { minimumFractionDigits: 2 })} MXN${job.unidadCosto ? ' / ' + job.unidadCosto : ''}` : '', y);
  y = section('ESTAMPADO', y + 3);
  y = row('Técnica', job.tecnica, y); y = row('Tintas / colores', job.tintas, y); y = row('Ubicación', pl.label.split(' (')[0], y);
  y = row('Medida del arte', `${design.wMm.toFixed(1)} × ${design.hMm.toFixed(1)} mm`, y); y = row('Resolución', `${design.dpi} DPI · ${design.w} × ${design.h} px`, y); y = row('Color', 'CMYK por conversión matemática (sin perfil ICC)', y);

  // vista previa
  const bw = 66, bh = 66, s = Math.min(bw / preview.w, bh / preview.h), pw = preview.w * s, ph = preview.h * s;
  p.rect(132, 38, bw, bh, { stroke: 0.7, lw: 0.3 });
  p.image(prev, 132 + (bw - pw) / 2, 38 + (bh - ph) / 2, pw, ph);
  p.text('Vista previa (arte 1:1 en la página 2)', 132 + bw / 2, 108, { size: 7, align: 'center', color: GRAY });

  // diagrama + códigos
  const dy = Math.max(y + 6, 150);
  garmentDiagram(p, M, dy, 78, 84, pl, design.wMm, design.hMm);
  p.text('CÓDIGOS DE PRODUCCIÓN', 100, dy, { size: 8, bold: true, color: INK });
  barcode(p, dash(job.folio).slice(0, 40), 100, dy + 4, 98, 17, `FOLIO ${dash(job.folio)}`);
  barcode(p, dash(job.skuProveedor).slice(0, 40), 100, dy + 24, 98, 17, `SKU ${dash(job.skuProveedor)}`);
  barcode(p, `${dash(job.folio)}|${dash(job.skuProveedor)}|${Math.round(design.wMm)}x${Math.round(design.hMm)}`.slice(0, 44), 100, dy + 44, 98, 17, 'TRABAJO · folio | sku | medida (mm)');
  p.text('CONTROL DE CALIDAD', 100, dy + 69, { size: 8, bold: true, color: INK });
  ['Arte revisado', 'Pantallas / matriz listas', 'Prueba aprobada', 'Empaque y etiqueta'].forEach((t, i) => { p.rect(100 + (i % 2) * 50, dy + 73 + Math.floor(i / 2) * 6.5, 3.6, 3.6, { stroke: INK, lw: 0.3 }); p.text(t, 105 + (i % 2) * 50, dy + 76.4 + Math.floor(i / 2) * 6.5, { size: 7.5, color: INK }); });

  const ny = Math.max(dy + 92, 246);
  p.rect(M, ny, 186, 38, { stroke: 0.7, lw: 0.3 });
  p.text('NOTAS DE PRODUCCIÓN', M + 3, ny + 5, { size: 7.5, bold: true, color: INK });
  wrap(dash(job.notas), 180, 8.5).slice(0, 7).forEach((l, i) => p.text(l, M + 3, ny + 11 + i * 3.8, { size: 8.5, color: INK }));
  p.text(`Generado el ${dash(job.fecha)} · PixelCraft · El arte a escala real está en la página 2`, 105, 293, { size: 7, align: 'center', color: GRAY });

  // ================= PÁGINA 2: ARTE 1:1 =================
  const mar = 16, top = 22, p2w = Math.max(100, design.wMm + mar * 2), p2h = design.hMm + top + mar;
  const q = doc.page(p2w, p2h, { trim: [mar, mar, mar + design.wMm, p2h - top] });
  q.text(`ARTE A ESCALA 1:1  ·  ${design.wMm.toFixed(1)} × ${design.hMm.toFixed(1)} mm  ·  ${design.dpi} DPI  ·  CMYK`, mar, 9, { size: 9, bold: true, color: INK });
  q.text(`${dash(job.folio)}  ·  SKU ${dash(job.skuProveedor)}  ·  ${pl.label.split(' (')[0]}`, mar, 14.5, { size: 8, color: GRAY });
  const ax = mar, ay = top;
  q.rect(ax, ay, design.wMm, design.hMm, { fill: { cmyk: [0, 0, 0, 0.04] } });                              // fondo claro: la transparencia del arte se nota
  q.image(art, ax, ay, design.wMm, design.hMm);
  const mk = (x1, y1, x2, y2) => q.line(x1, y1, x2, y2, { stroke: { cmyk: [1, 1, 1, 1] }, lw: 0.15 });      // marcas de corte (registro)
  for (const [cx, cy, sx, sy] of [[ax, ay, -1, -1], [ax + design.wMm, ay, 1, -1], [ax, ay + design.hMm, -1, 1], [ax + design.wMm, ay + design.hMm, 1, 1]]) { mk(cx + sx * 2, cy, cx + sx * 8, cy); mk(cx, cy + sy * 2, cx, cy + sy * 8); }
  q.text(`${design.wMm.toFixed(1)} mm`, ax + design.wMm / 2, ay + design.hMm + 9.5, { size: 7.5, align: 'center', color: GRAY });
  q.text(`${design.hMm.toFixed(1)} mm`, ax + design.wMm + 4, ay + design.hMm / 2, { size: 7.5, color: GRAY });
  return doc.save();
}
