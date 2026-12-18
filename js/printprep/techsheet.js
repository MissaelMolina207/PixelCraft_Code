// js/printprep/techsheet.js — Ficha Técnica de Producción (PDF): pág. 1 datos + códigos de barras; pág. 2 el arte 1:1 en CMYK con transparencia y marcas de corte.
import { Pdf, C } from './pdf.js';
import { toCmykPlanes, profileName } from './cmyk.js';
import { code128Bars } from './code128.js';

const PT = cm => cm / 2.54 * 72;
const A4 = [595.28, 841.89], M = 36;

function wrap(text, max) {
  const out = [];
  for (const para of String(text || '').split('\n')) {
    let line = '';
    for (const w of para.split(/\s+/)) { if ((line + ' ' + w).trim().length > max) { out.push(line); line = w; } else line = (line + ' ' + w).trim(); }
    out.push(line);
  }
  return out;
}

/** d: { company, contact, notes, product, sku, supplier, zone, order, qty, date, barcodes:[{label,text}] } */
export async function buildTechSheet({ canvas, wCm, hCm, dpi = 300, d }) {
  const pdf = new Pdf();
  const { cmyk, alpha } = toCmykPlanes(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data);
  const mask = await pdf.image({ w: canvas.width, h: canvas.height, cs: 'DeviceGray', data: alpha });
  const art = await pdf.image({ w: canvas.width, h: canvas.height, cs: 'DeviceCMYK', data: cmyk, smask: mask });

  // ---------- Página 1: datos ----------
  const [W, H] = A4; let y = H - M; let s = '';
  s += C.text(M, y - 14, 'FICHA TÉCNICA DE PRODUCCIÓN', 16, true) + C.text(W - M - 160, y - 12, d.company || 'Pixel Craft', 11, true, 0.3);
  y -= 24; s += C.line(M, y, W - M, y, 1.2);
  const rows = [
    ['Producto', d.product], ['SKU proveedor', d.sku], ['Proveedor', d.supplier], ['Ubicación del arte', d.zone],
    ['Medida de estampado', `${wCm} × ${hCm} cm`], ['Resolución', `${dpi} DPI · ${canvas.width} × ${canvas.height} px`],
    ['Color', `CMYK (${profileName() === 'aprox' ? 'aproximado, sin perfil ICC' : profileName()})`], ['Pedido / referencia', d.order],
    ['Cantidad', d.qty], ['Fecha', d.date]
  ];
  y -= 22;
  for (const [k, v] of rows) { s += C.text(M, y, k.toUpperCase(), 7, true, 0.45) + C.text(M, y - 12, v || '—', 11); y -= 32; }
  // vista previa (derecha): fondo gris para que se note la transparencia
  const bx = W - M - 230, by = H - M - 60 - 230, k = Math.min(230 / canvas.width, 230 / canvas.height);
  const iw = canvas.width * k, ih = canvas.height * k;
  s += C.rect(bx, by, 230, 230, 0.88) + C.image('Im1', bx + (230 - iw) / 2, by + (230 - ih) / 2, iw, ih);
  s += C.text(bx, by - 12, 'Vista previa · el arte 1:1 está en la página 2', 7, false, 0.45);
  // códigos de barras
  y = Math.min(y, by - 40) - 6; s += C.line(M, y, W - M, y, 0.5, 0.6); y -= 20;
  for (const b of d.barcodes || []) {
    const { bars, modules } = code128Bars(b.text), mw = Math.min(1.1, 240 / (modules + 20)), x0 = M + 10 * mw;
    s += C.text(M, y, b.label.toUpperCase(), 7, true, 0.45);
    for (const r of bars) s += C.rect(x0 + r.x * mw, y - 46, r.w * mw, 38);
    s += C.text(M, y - 58, b.text, 9); y -= 84;
  }
  if (d.notes) { s += C.text(M, y, 'NOTAS DE PRODUCCIÓN', 7, true, 0.45); y -= 12; for (const l of wrap(d.notes, 100).slice(0, 12)) { s += C.text(M, y, l, 9); y -= 12; } }
  if (d.contact) s += C.text(M, M - 6, d.contact, 8, false, 0.4);
  pdf.page(W, H, s, { Im1: art });

  // ---------- Página 2: arte 1:1 ----------
  const aw = PT(wCm), ah = PT(hCm), mg = PT(1.2), top = 26;
  let p = C.rect(mg, mg, aw, ah, 0.9) + C.image('Im1', mg, mg, aw, ah);
  const len = 14;
  for (const [cx, cy] of [[mg, mg], [mg + aw, mg], [mg, mg + ah], [mg + aw, mg + ah]]) {
    const sx = cx === mg ? -1 : 1, sy = cy === mg ? -1 : 1;
    p += C.line(cx + sx * 3, cy, cx + sx * len, cy, 0.4) + C.line(cx, cy + sy * 3, cx, cy + sy * len, 0.4);
  }
  p += C.text(mg, mg + ah + mg + 6, `${d.product || 'Arte'} · ${wCm}×${hCm} cm · 1:1 · ${d.sku || ''} · ${d.zone || ''}`, 8, false, 0.3);
  pdf.page(aw + mg * 2, ah + mg * 2 + top, p, { Im1: art });
  return pdf.build();
}
