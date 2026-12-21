// gen_print_samples.mjs — Genera un paquete de producción de tamaño COMPLETO (28 × 35 cm a 300 DPI) para que lo verifique tests/verify_print.py con herramientas externas.
import { writeFileSync, mkdirSync } from 'node:fs';
import { prepareArt, buildPack } from '../lib/print/pipeline.js';
const out = process.argv[2] || '/tmp/pc-print'; mkdirSync(out, { recursive: true });
// Diseño: disco rojo (r=300) con un agujero blanco (r=100) sobre fondo blanco con ruido de JPEG, en un lienzo de 900 × 700.
const w = 900, h = 700, d = new Uint8ClampedArray(w * h * 4); let s = 11; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296 - 0.5) * 2;
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
  const dd = Math.hypot(x + 0.5 - 450, y + 0.5 - 350), a = Math.max(0, Math.min(1, 300 - dd + 0.5)), ah = Math.max(0, Math.min(1, 100 - dd + 0.5)), o = (y * w + x) * 4, fg = [200, 20, 30];
  for (let c = 0; c < 3; c++) d[o + c] = 255 * (1 - a) + (fg[c] * (1 - ah) + 255 * ah) * a + rnd() * 5; d[o + 3] = 255;
}
const t0 = performance.now();
const art = await prepareArt({ data: d, width: w, height: h }, { widthMm: 280, heightMm: 350, vector: 'cut' });
const t1 = performance.now();
const pack = await buildPack({ job: { folio: 'PC-1042', cliente: 'Taquería «La Güera»', contacto: '477 123 4567', producto: 'Playera cuello redondo 100 % algodón', colorTalla: 'Negro / M', cantidad: 24, tecnica: 'Serigrafía', tintas: '2 (rojo + blanco)', ubicacionId: 'pecho', entrega: '24/12/2026', notas: 'Revisar registro de la 2.ª tinta.\nCliente pide prueba aprobada antes de producir. Entregar en caja de 12 pzs, con etiqueta de folio visible.', skuProveedor: 'CAM-NEG-M', proveedor: 'Textiles del Bajío', costoBase: 61, unidadCosto: 'pza' }, art });
const t2 = performance.now();
writeFileSync(`${out}/pack.zip`, pack.zip);
writeFileSync(`${out}/truth.json`, JSON.stringify({ px: art.meta.px, mm: art.meta.mm, effDpi: art.meta.effDpi, removedPct: art.meta.removedPct, warnings: art.meta.warnings, discMm: 280, vectorPaths: art.meta.vectorPaths }));
console.log(`prepareArt ${(t1 - t0).toFixed(0)} ms · buildPack ${(t2 - t1).toFixed(0)} ms · ${art.meta.px.join('×')} px (${(art.meta.px[0] * art.meta.px[1] / 1e6).toFixed(1)} MP) · zip ${(pack.zip.length / 1e6).toFixed(1)} MB`);
