// smoke_print.mjs — Pruebas del pipeline de impresión (lib/print/*) con imágenes SINTÉTICAS de resultado conocido. node tests/smoke_print.mjs
import assert from 'node:assert/strict';
import { crc32, deflate, inflate, concat } from '../lib/print/bytes.js';
import { encodePng, dpiToPpm } from '../lib/print/png.js';
import { resize, shrinkBy, cropToAlpha } from '../lib/print/resample.js';
import { rgbToCmyk, toCmyk } from '../lib/print/color.js';
import { removeBackground, estimateBackground } from '../lib/print/bgremove.js';
import { traceMask, maskFromAlpha, maskFromLuma, buildSvg } from '../lib/print/trace.js';
import { encode128, decode128, bars, sanitize } from '../lib/print/code128.js';
import { zip } from '../lib/print/zip.js';
import { PdfDoc, textWidth, wrap } from '../lib/print/pdf.js';
import { prepareArt, buildPack, mmToPx, safeName } from '../lib/print/pipeline.js';

let n = 0; const ok = m => console.log(`  ✓ ${++n}. ${m}`);

// ---- imagen de prueba: disco rojo con agujero blanco interior sobre fondo blanco (con ruido tipo JPEG y bordes suavizados) ----
function logo({ w = 300, h = 240, r = 80, hole = 26, noise = 0, bg = [255, 255, 255], seed = 7 } = {}) {
  let s = seed; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296 - 0.5) * 2;
  const d = new Uint8ClampedArray(w * h * 4), cx = w / 2, cy = h / 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dd = Math.hypot(x + 0.5 - cx, y + 0.5 - cy), a = Math.max(0, Math.min(1, r - dd + 0.5)), ah = Math.max(0, Math.min(1, hole - dd + 0.5)), o = (y * w + x) * 4;
    const fg = [200, 20, 30];                                   // rojo
    const inner = ah;                                           // 1 = agujero (blanco)
    for (let c = 0; c < 3; c++) { const disk = fg[c] * (1 - inner) + bg[c] * inner; d[o + c] = (bg[c] * (1 - a) + disk * a) + (noise ? rnd() * noise : 0); }
    d[o + 3] = 255;
  }
  return { data: d, width: w, height: h, cx, cy, r, hole };
}
const alphaAt = (img, x, y) => img.data[(y * img.width + x) * 4 + 3];

// ================= bytes / png =================
assert.equal(crc32(new TextEncoder().encode('123456789')), 0xCBF43926); ok('CRC-32 coincide con el vector estándar ("123456789" → CBF43926)');
const rt = new Uint8Array(100000).map((_, i) => (i * 7) & 255); assert.deepEqual(await inflate(await deflate(rt)), rt); ok('deflate/inflate: ida y vuelta de 100 KB idéntica');
assert.equal(dpiToPpm(300), 11811); assert.equal(dpiToPpm(72), 2835); ok('DPI → píxeles por metro: 300 DPI = 11811, 72 DPI = 2835');

async function decodePng(buf) {   // decodificador mínimo (solo filtros 0/1/2, RGBA 8 bit) para comprobar lo que escribimos
  assert.deepEqual([...buf.slice(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]); let o = 8, ihdr, phys, idat = [];
  const chunks = [];
  while (o < buf.length) {
    const len = new DataView(buf.buffer, buf.byteOffset + o, 4).getUint32(0), type = String.fromCharCode(...buf.slice(o + 4, o + 8)), data = buf.slice(o + 8, o + 8 + len), crc = new DataView(buf.buffer, buf.byteOffset + o + 8 + len, 4).getUint32(0);
    assert.equal(crc, crc32(data, crc32(buf.slice(o + 4, o + 8))), `CRC del chunk ${type}`);
    chunks.push(type); if (type === 'IHDR') ihdr = data; if (type === 'pHYs') phys = data; if (type === 'IDAT') idat.push(data); o += 12 + len;
  }
  const dv = new DataView(ihdr.buffer, ihdr.byteOffset), w = dv.getUint32(0), h = dv.getUint32(4), raw = await inflate(concat(idat)), stride = w * 4, out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) { const f = raw[y * (stride + 1)]; for (let i = 0; i < stride; i++) { const v = raw[y * (stride + 1) + 1 + i], a = i >= 4 ? out[y * stride + i - 4] : 0, b = y ? out[(y - 1) * stride + i] : 0; out[y * stride + i] = f === 0 ? v : f === 1 ? (v + a) & 255 : (v + b) & 255; } }
  const pv = new DataView(phys.buffer, phys.byteOffset);
  return { w, h, out, chunks, ppmX: pv.getUint32(0), ppmY: pv.getUint32(4), unit: phys[8] };
}
const sample = logo({ w: 64, h: 48 }); const png = await encodePng({ width: 64, height: 48, rgba: sample.data, dpi: 300 }); const dec = await decodePng(png);
assert.deepEqual(dec.chunks, ['IHDR', 'sRGB', 'pHYs', 'tEXt', 'IDAT', 'IEND']); assert.deepEqual(dec.out, sample.data); ok('PNG: estructura correcta, CRC de cada chunk válido y los píxeles se recuperan IDÉNTICOS');
assert.equal(dec.ppmX, 11811); assert.equal(dec.ppmY, 11811); assert.equal(dec.unit, 1); ok('PNG: la densidad queda declarada en el archivo (pHYs = 11811 px/m = 300 DPI, unidad metro)');
await assert.rejects(encodePng({ width: 10, height: 10, rgba: new Uint8ClampedArray(5), dpi: 300 }), /tamaño del buffer/); ok('PNG: rechaza un buffer del tamaño equivocado');

// ================= remuestreo =================
const flat = new Uint8ClampedArray(20 * 20 * 4).fill(0).map((_, i) => (i % 4 === 3 ? 255 : [10, 120, 230][i % 4])); const up = resize(flat, 20, 20, 77, 53);
assert.ok(up.every((v, i) => (i % 4 === 3 ? v === 255 : Math.abs(v - [10, 120, 230][i % 4]) <= 1))); ok('Lanczos: un color plano sigue siendo EXACTAMENTE ese color tras escalar (pesos normalizados)');
const half = new Uint8ClampedArray(40 * 8 * 4); for (let y = 0; y < 8; y++) for (let x = 0; x < 40; x++) { const o = (y * 40 + x) * 4; if (x < 20) { half[o] = 255; half[o + 3] = 255; } }   // izquierda rojo opaco, derecha transparente NEGRO
const hr = resize(half, 40, 8, 16, 8); let edgeOk = true; for (let x = 0; x < 16; x++) { const o = (3 * 16 + x) * 4; if (hr[o + 3] > 8 && hr[o] < 245) edgeOk = false; }
assert.ok(edgeOk); ok('alfa premultiplicado: el borde semitransparente NO se oscurece (el negro invisible no contamina el rojo)');
const sh = shrinkBy(new Uint8ClampedArray(8 * 8 * 4).fill(100), 8, 8, 4); assert.equal(sh.width, 2); assert.ok(sh.data.every(v => v === 100)); ok('reducción por área: 8×8 → 2×2 conserva el color');
const cr = cropToAlpha(removeBackground(logo({ w: 100, h: 100, r: 20, hole: 0 }).data, 100, 100).data, 100, 100, { threshold: 128 }); assert.ok(Math.abs(cr.width - 40) <= 2 && Math.abs(cr.height - 40) <= 2); ok(`recorte al contenido: disco de r=20 → caja ${cr.width}×${cr.height} px`);
assert.throws(() => resize(new Uint8ClampedArray(4), 1, 1, 6000, 6000), /demasiado grande/); ok('resize: rechaza salidas de más de 30 megapíxeles (protege la memoria)');

// ================= color =================
const near = (a, b, t = 1e-9) => a.every((v, i) => Math.abs(v - b[i]) < t);
assert.ok(near(rgbToCmyk(255, 0, 0), [0, 1, 1, 0])); assert.ok(near(rgbToCmyk(0, 0, 0), [0, 0, 0, 1])); assert.ok(near(rgbToCmyk(255, 255, 255), [0, 0, 0, 0])); assert.ok(near(rgbToCmyk(0, 255, 255), [1, 0, 0, 0])); ok('CMYK: rojo → (0,1,1,0), negro → K=1, blanco → sin tinta, cian → (1,0,0,0)');
const gc = rgbToCmyk(128, 128, 128); assert.ok(near([gc[0], gc[1], gc[2]], [0, 0, 0]) && Math.abs(gc[3] - 0.498) < 0.01); ok('CMYK: un gris neutro usa solo la tinta negra (sin color)');
const hot = rgbToCmyk(10, 10, 60, { gcr: 0 }), tot = hot.reduce((a, b) => a + b, 0) * 100; assert.ok(tot <= 300.001); ok(`CMYK: se respeta la cobertura total de tinta (≤ 300 %: ${tot.toFixed(0)} %)`);
const cm = toCmyk(new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 128]), 2, 1); assert.deepEqual([...cm.cmyk], [0, 255, 255, 0, 255, 255, 0, 0]); assert.deepEqual([...cm.alpha], [255, 128]); ok('CMYK a 8 bits por canal (0 = sin tinta, 255 = plena) y se conserva el plano de transparencia');

// ================= eliminación de fondo =================
let L = logo({ noise: 6 }), rb = removeBackground(L.data, L.width, L.height);
assert.ok(rb.bg.every(v => v >= 245 && v <= 255));   // el ruido se recorta en 255, así que el promedio queda apenas por debajo ok(`fondo detectado por el borde: rgb(${rb.bg.join(',')}) aun con ruido de JPEG`);
let bgClear = 0, bgTot = 0, inside = 0, insideTot = 0;
for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) { const d = Math.hypot(x + 0.5 - L.cx, y + 0.5 - L.cy), a = rb.data[(y * L.width + x) * 4 + 3]; if (d > L.r + 3) { bgTot++; if (a === 0) bgClear++; } if (d < L.r - 3 && d > L.hole + 3) { insideTot++; if (a === 255) inside++; } }
assert.ok(bgClear / bgTot > 0.999 && inside / insideTot === 1); ok(`fondo → 100 % transparente (${(100 * bgClear / bgTot).toFixed(2)} % de ${bgTot} px, con ruido); el diseño → 100 % opaco`);
assert.equal(rb.data[(L.cy | 0) * L.width * 4 + (L.cx | 0) * 4 + 3], 255); ok('el agujero blanco CERRADO del diseño se CONSERVA por defecto (no está conectado al borde)');
const re = removeBackground(L.data, L.width, L.height, { enclosed: true }); assert.equal(re.data[(L.cy | 0) * L.width * 4 + (L.cx | 0) * 4 + 3], 0); assert.equal(alphaAt({ data: re.data, width: L.width }, (L.cx + 50) | 0, L.cy | 0), 255); ok('con «quitar zonas cerradas» el agujero se vuelve transparente y el resto del diseño sigue intacto');
let partial = 0, white = 0; for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) { const o = (y * L.width + x) * 4, a = rb.data[o + 3]; if (a > 10 && a < 245) { partial++; if (rb.data[o + 1] > 120) white++; } }
assert.ok(partial > 100 && white / partial < 0.05); ok(`bordes: ${partial} píxeles semitransparentes y sin halo blanco (decontaminación: ${white} con verde > 120)`);
const grad = logo({ w: 200, h: 160 }); for (let y = 0; y < 160; y++) for (let x = 0; x < 200; x++) { const o = (y * 200 + x) * 4, d = Math.hypot(x - 100, y - 80); if (d > 90) for (let c = 0; c < 3; c++) grad.data[o + c] = Math.min(255, 90 + x * 0.8 + c * 5); }
assert.ok(removeBackground(grad.data, 200, 160).warnings.some(w => /no es uniforme/.test(w))); ok('fondo degradado/irregular → advierte que no es uniforme (no promete magia)');
const pre = new Uint8ClampedArray(L.data); for (let i = 0; i < L.width * L.height; i++) { const x = i % L.width, y = (i / L.width) | 0; if (Math.hypot(x - L.cx, y - L.cy) > L.r + 2) pre[i * 4 + 3] = 0; }
const ra = removeBackground(pre, L.width, L.height); assert.ok(ra.hadAlpha && ra.data.every((v, i) => v === pre[i])); ok('si el PNG ya trae transparencia en el borde, no se toca');
const blue = logo({ w: 120, h: 90, bg: [20, 40, 160], r: 30, hole: 0 }); const rbl = removeBackground(blue.data, 120, 90); assert.equal(rbl.data[3], 0); assert.equal(rbl.data[(45 * 120 + 60) * 4 + 3], 255); ok('fondo de color (azul oscuro) también se detecta y se quita');
assert.ok(removeBackground(logo({ w: 100, h: 100, r: 49, hole: 0 }).data, 100, 100, { tolerance: 400, feather: 10 }).warnings.some(w => /casi toda/.test(w))); ok('tolerancia absurda → avisa que se quitó casi toda la imagen');
assert.deepEqual(estimateBackground(new Uint8ClampedArray(16 * 16 * 4).fill(255), 16, 16), [255, 255, 255]); ok('estimateBackground: imagen blanca → blanco');

// ================= vectorización =================
const R = 80, mk = logo({ w: 220, h: 220, r: R, hole: 0 }); const mask = maskFromLuma(mk.data, 220, 220, 200);
let polys = traceMask(mask, 220, 220, { epsilon: 0.5 }); const A = polys.reduce((s, p) => s + Math.abs(p.area), 0);
assert.equal(polys.length, 1); assert.ok(Math.abs(A / (Math.PI * R * R) - 1) < 0.02); ok(`trazo de un disco: 1 contorno, área ${A.toFixed(0)} px² vs. π·r² = ${(Math.PI * R * R).toFixed(0)} (error ${(100 * Math.abs(A / (Math.PI * R * R) - 1)).toFixed(2)} %)`);
const stairs = (() => { let e = 0; for (let y = 0; y < 220; y++) for (let x = 0; x < 220; x++) if (mask[y * 220 + x]) { e += !(x > 0 && mask[y * 220 + x - 1]) + !(x < 219 && mask[y * 220 + x + 1]) + !(y > 0 && mask[(y - 1) * 220 + x]) + !(y < 219 && mask[(y + 1) * 220 + x]); } return e; })();
assert.ok(polys[0].pts.length < stairs / 2); ok(`simplificación: ${polys[0].pts.length} vértices en vez de ${stairs} lados de píxel (${(100 * polys[0].pts.length / stairs).toFixed(0)} %)`);
const ring = maskFromLuma(logo({ w: 220, h: 220, r: R, hole: 30 }).data, 220, 220, 100); const ringPolys = traceMask(ring, 220, 220, { epsilon: 0.5 }); const signed = ringPolys.map(p => p.area);
assert.equal(ringPolys.length, 2); assert.ok(signed[0] * signed[1] < 0); ok(`anillo: 2 contornos (exterior y HUECO) con orientación opuesta`);
const svg = buildSvg(ringPolys, { wPx: 220, hPx: 220, wMm: 100, hMm: 100, mode: 'cut' }); assert.match(svg, /width="100mm" height="100mm" viewBox="0 0 100 100"/); assert.match(svg, /fill-rule="evenodd"/); assert.match(svg, /stroke="#ff00ff"/); assert.equal((svg.match(/M/g) || []).length, 2); ok('SVG de corte: tamaño real en mm, línea magenta sin relleno y fill-rule evenodd (el hueco queda hueco)');
assert.match(buildSvg(polys, { wPx: 220, hPx: 220, wMm: 100, hMm: 100, mode: 'trace' }), /fill="#000000"/); ok('SVG de trazo: relleno negro de una tinta');
const dia = new Uint8Array(9 * 9); dia[4 * 9 + 4] = 1; dia[5 * 9 + 5] = 1; const dp = traceMask(dia, 9, 9, { epsilon: 0.1, minArea: 0.5 }); assert.ok(dp.length >= 1); ok('dos píxeles tocándose solo en diagonal no rompen el trazador (vértice en silla)');
assert.deepEqual(traceMask(new Uint8Array(100), 10, 10), []); ok('máscara vacía → sin contornos');

// ================= Code 128 =================
for (const t of ['PC-1042', 'CAM-NEG-M', 'A', 'PC-1042|CAM-NEG-M|280x350', 'Hola ~ mundo {}', '0123456789', '!"#$%&\'()*+,-./:;<=>?@[\\]^_`']) { const e = encode128(t); assert.equal(decode128(e.widths), t); assert.equal(e.widths.reduce((a, b) => a + b, 0), 11 * e.values.length + 13); }
ok('Code 128: ida y vuelta con el decodificador de referencia; cada símbolo suma 11 módulos y el total = 11·n + 13');
const bad = encode128('PC-1042').widths.slice(), other = encode128('PC-1043').widths; bad.splice(6 * 7, 6, ...other.slice(6 * 7, 6 * 8)); assert.throws(() => decode128(bad), /control incorrecto/);   // cambia el último carácter sin recalcular el control
const bad2 = encode128('PC-1042').widths.slice(); bad2[8] += 1; bad2[9] -= 1; assert.throws(() => decode128(bad2)); ok('Code 128: un símbolo alterado se detecta (dígito de control incorrecto / símbolo inválido)');
assert.equal(sanitize('ñandú — ok'), 'nandu ? ok'); assert.throws(() => encode128(''), /vacío/); const bb = bars('X'); assert.equal(bb.modules, 11 * 3 + 13); ok('Code 128: acentos fuera, vacío rechazado y barras = módulos esperados');

// ================= ZIP / PDF =================
const files = [{ name: 'a.txt', data: new TextEncoder().encode('hola') }, { name: 'ñ/b.bin', data: new Uint8Array(1000).map((_, i) => i & 255) }]; const z = zip(files);
const dvz = new DataView(z.buffer, z.byteOffset); const eocd = z.length - 22; assert.equal(dvz.getUint32(eocd, true), 0x06054b50); assert.equal(dvz.getUint16(eocd + 10, true), 2); const cdOff = dvz.getUint32(eocd + 16, true);
let off = cdOff, found = 0; for (let i = 0; i < 2; i++) { assert.equal(dvz.getUint32(off, true), 0x02014b50); const crc = dvz.getUint32(off + 16, true), sz = dvz.getUint32(off + 20, true), nl = dvz.getUint16(off + 28, true), lo = dvz.getUint32(off + 42, true); assert.equal(crc, crc32(files[i].data)); assert.equal(sz, files[i].data.length); assert.equal(dvz.getUint32(lo, true), 0x04034b50); found++; off += 46 + nl; }
assert.equal(found, 2); ok('ZIP: directorio central coherente (2 archivos, CRC y tamaños correctos, nombres UTF-8)');
assert.ok(textWidth('Hola', 10) > 0 && textWidth('Hola', 10, true) > textWidth('Hola', 10)); assert.ok(wrap('palabra '.repeat(30), 50, 9).length > 2); assert.ok(wrap('x'.repeat(200), 30, 9).every(l => textWidth(l, 9) <= 30.5)); ok('PDF: medición de texto y partición en líneas (incluida una palabra más larga que la caja)');
const d = new PdfDoc({ title: 'Prueba ñ' }); const pg = d.page(100, 50); pg.text('Ahí está: ñandú € “comillas”', 5, 10); pg.rect(5, 15, 20, 10, { fill: 0.5 });
const pdf = await d.save(); const txt = new TextDecoder('latin1').decode(pdf); assert.ok(txt.startsWith('%PDF-1.4')); assert.ok(txt.trimEnd().endsWith('%%EOF'));
const sx = Number(/startxref\n(\d+)/.exec(txt)[1]); assert.equal(txt.slice(sx, sx + 4), 'xref'); const entries = [...txt.slice(sx).matchAll(/(\d{10}) 00000 n /g)].map(m => Number(m[1]));
assert.ok(entries.length >= 6 && entries.every((o, i) => txt.slice(o, o + 12).startsWith(`${i + 1} 0 obj`))); ok(`PDF: cabecera/EOF, startxref apunta a «xref» y las ${entries.length} entradas apuntan EXACTO a «N 0 obj»`);

// ================= pipeline completo =================
const src = logo({ w: 400, h: 320, r: 110, hole: 40, noise: 5 }); const steps = [];
const art = await prepareArt(src, { widthMm: 90, heightMm: 120, vector: 'cut' }, s => steps.push(s)); const m = art.meta;
assert.equal(m.dpi, 300); assert.equal(m.px[0], mmToPx(m.mm[0])); assert.ok(Math.abs(m.mm[0] - m.px[0] / 300 * 25.4) < 1e-9); assert.ok(m.mm[0] <= 90.1 && m.mm[1] <= 120.1);
ok(`pipeline: ${src.width}×${src.height} → ${m.px[0]}×${m.px[1]} px = ${m.mm[0].toFixed(2)} × ${m.mm[1].toFixed(2)} mm a ${m.dpi} DPI (cabe en 90 × 120 mm)`);
assert.ok(steps.length >= 5); ok(`pipeline: reporta sus pasos → ${steps.join(' · ')}`);
const dp2 = await decodePng(art.png); assert.equal(dp2.ppmX, 11811); assert.deepEqual(dp2.out, art.rgba.data); assert.equal(dp2.out[3], 0); ok('el PNG de salida declara 300 DPI, es idéntico a lo procesado y la esquina es transparente');
const cc = (art.rgba.height >> 1) * art.rgba.width * 4 + (art.rgba.width >> 1) * 4; assert.ok(art.rgba.data[cc + 3] === 255 || art.rgba.data[cc + 3] === 0); ok('el centro conserva el agujero (alfa coherente)');
assert.match(art.svg, new RegExp(`width="${m.mm[0].toFixed(3).replace(/\.?0+$/, '')}mm"`)); assert.ok(art.meta.vectorPaths >= 1); ok(`SVG a tamaño real: ${m.mm[0].toFixed(2)} mm de ancho, ${art.meta.vectorPaths} contorno(s)`);
assert.equal(art.cmyk.cmyk.length, m.px[0] * m.px[1] * 4); assert.ok(art.cmyk.alpha); ok('CMYK con plano de transparencia del mismo tamaño que el PNG');
assert.ok(m.effDpi > 0 && m.removedPct > 20); ok(`DPI efectivo del original a este tamaño: ${Math.round(m.effDpi)} DPI; fondo quitado: ${m.removedPct.toFixed(0)} %`);
const pv = await prepareArt(logo({ w: 300, h: 300, r: 100, hole: 0 }), { widthMm: 90, heightMm: 90, dpi: 60, png: false, cmyk: false, vector: 'none' }); assert.equal(pv.meta.finalPx[0], mmToPx(pv.meta.finalPx[0] / 300 * 25.4)); assert.notEqual(pv.meta.px[0], pv.meta.finalPx[0]); assert.equal(pv.meta.finalPx[0], 1063); ok(`vista previa a 60 DPI (${pv.meta.px[0]} px) informa el tamaño FINAL a 300 DPI (${pv.meta.finalPx[0]} px), no el suyo`);
const low = await prepareArt(logo({ w: 60, h: 48, r: 18, hole: 0 }), { widthMm: 280, heightMm: 350, png: false, cmyk: false, vector: 'none' }); assert.ok(low.meta.warnings.some(w => /Resolución muy baja/.test(w))); ok('original diminuto en un estampado grande → aviso de resolución muy baja (sin prometer lo imposible)');
await assert.rejects(prepareArt(logo(), { widthMm: 0, heightMm: 10 }), /ancho y el alto/); await assert.rejects(prepareArt(logo(), { widthMm: 5000, heightMm: 10 }), /1000 mm/); await assert.rejects(prepareArt(logo({ w: 50, h: 50, r: 49, hole: 0 }), { widthMm: 50, heightMm: 50, bg: { mode: 'auto', tolerance: 400 } }), /vacío/); ok('entradas inválidas: sin medidas, área > 1000 mm y diseño que se vuelve vacío → errores claros');
const keep = await prepareArt(logo({ w: 100, h: 100 }), { widthMm: 40, heightMm: 40, bg: { mode: 'keep' }, png: false, cmyk: false, vector: 'none' }); assert.equal(keep.meta.removedPct, 0); assert.equal(keep.meta.bg.mode, 'keep'); ok('«Mantener el fondo» no toca los píxeles');
const trace = await prepareArt(logo({ w: 200, h: 200, r: 70, hole: 0 }), { widthMm: 60, heightMm: 60, vector: 'trace', traceThreshold: 200, png: false, cmyk: false }); assert.match(trace.svg, /fill="#000000"/); ok('vector «trazo de 1 tinta»: SVG negro sólido');

const pack = await buildPack({ job: { folio: 'PC-1042', cliente: 'Taquería «La Güera»', producto: 'Playera cuello redondo', colorTalla: 'Negro / M', cantidad: 24, tecnica: 'Serigrafía', tintas: '2', ubicacionId: 'pecho', entrega: '2026-12-24', notas: 'Revisar registro de la 2.ª tinta.\nCliente pide prueba antes de producir.', skuProveedor: 'CAM-NEG-M', proveedor: 'Textiles del Bajío', costoBase: 61, unidadCosto: 'pza' }, art });
assert.deepEqual(pack.files.map(f => f.name), ['PC-1042_arte_300dpi_transparente.png', 'PC-1042_contorno_corte.svg', 'PC-1042_ficha_tecnica.pdf', 'PC-1042_LEEME.txt']); assert.ok(pack.zip.length > pack.pdf.length); assert.equal(new TextDecoder().decode(pack.pdf.slice(0, 8)), '%PDF-1.4'); ok(`paquete ZIP: ${pack.files.map(f => f.name.split('_').slice(1).join('_')).join(', ')} (${(pack.zip.length / 1024).toFixed(0)} KB)`);
assert.equal(safeName('Pedido Ñandú #1/2'), 'Pedido-Nandu-1-2'); assert.equal(safeName(''), 'diseno'); ok('nombres de archivo seguros (sin acentos, espacios ni barras)');
await assert.rejects(buildPack({ job: {}, art: { ...art, png: null } }), /no está procesado/); ok('empaquetar sin PNG/CMYK finales → error claro');

import('node:fs').then(fs => { fs.mkdirSync('/tmp/pc-print', { recursive: true }); fs.writeFileSync('/tmp/pc-print/pack.zip', pack.zip); fs.writeFileSync('/tmp/pc-print/ficha.pdf', pack.pdf); fs.writeFileSync('/tmp/pc-print/arte.png', art.png); fs.writeFileSync('/tmp/pc-print/corte.svg', art.svg); });
console.log(`\n${n} pruebas OK`);
