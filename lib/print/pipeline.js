// lib/print/pipeline.js — PIPELINE "LISTO PARA IMPRESIÓN": diseño (RGBA) → fondo transparente → recorte → escala a 300 DPI EXACTOS → vectores → CMYK → ficha técnica → paquete ZIP.
// Todo es JavaScript puro y corre en el NAVEGADOR (el archivo del cliente no se sube a ningún servidor) y en Node (pruebas).
import { removeBackground } from './bgremove.js';
import { cropToAlpha, resize, shrinkBy } from './resample.js';
import { encodePng } from './png.js';
import { toCmyk } from './color.js';
import { traceMask, maskFromAlpha, maskFromLuma, buildSvg } from './trace.js';
import { buildSpecPdf, compositeOnChecker } from './spec.js';
import { zip } from './zip.js';
import { tick, utf8 } from './bytes.js';

export const DPI = 300;
export const mmToPx = (mm, dpi = DPI) => Math.round((mm / 25.4) * dpi);
export const pxToMm = (px, dpi = DPI) => (px / dpi) * 25.4;
export const safeName = s => String(s || 'diseno').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'diseno';

/**
 * @param src     { data: Uint8ClampedArray RGBA, width, height }
 * @param params  { widthMm, heightMm,            área MÁXIMA de impresión (el arte se ajusta DENTRO conservando proporción)
 *                  dpi = 300,                    densidad de salida (para vistas previas rápidas se usa una menor)
 *                  bg: { mode: 'auto'|'keep'|'color', color, tolerance, feather, enclosed },
 *                  margin = 0,                   píxeles de aire alrededor del arte al recortar
 *                  vector: 'cut'|'trace'|'none', traceThreshold = 128,
 *                  gcr = 1, png = true, cmyk = true }
 */
export async function prepareArt(src, params = {}, onStep = () => {}) {
  const { widthMm, heightMm, dpi = DPI, bg: bgp = {}, margin = 0, vector = 'cut', traceThreshold = 128, gcr = 1 } = params;
  if (!(widthMm > 0 && heightMm > 0)) throw new Error('Indica el ancho y el alto del área de impresión en mm.');
  if (widthMm > 1000 || heightMm > 1000) throw new Error('El área de impresión máxima es de 1000 mm por lado.');
  const warnings = []; let data = new Uint8ClampedArray(src.data), width = src.width, height = src.height, bgInfo = { mode: 'keep' }, removedPct = 0;

  if ((bgp.mode || 'auto') !== 'keep') {
    onStep('Quitando el fondo…'); await tick();
    const r = removeBackground(data, width, height, { tolerance: bgp.tolerance ?? 28, feather: bgp.feather ?? 24, color: bgp.mode === 'color' ? bgp.color : null, enclosed: !!bgp.enclosed });
    data = r.data; removedPct = r.removedPct; bgInfo = { mode: r.hadAlpha ? 'alpha-existente' : bgp.mode || 'auto', color: r.bg, coverage: r.coverage }; warnings.push(...r.warnings);
  }
  onStep('Recortando al contenido…'); await tick();
  const c = cropToAlpha(data, width, height, { margin: Math.max(0, Math.round(margin)) });
  if (c.empty) throw new Error('El diseño quedó vacío (todo se detectó como fondo). Baja la tolerancia o elige «Mantener el fondo».');

  const fit = Math.min(widthMm / c.width, heightMm / c.height);                       // mm por píxel de origen
  const dw = Math.max(1, mmToPx(c.width * fit, dpi)), dh = Math.max(1, mmToPx(c.height * fit, dpi));
  const effDpi = c.width / ((c.width * fit) / 25.4);                                  // DPI que el ORIGINAL rinde a este tamaño
  if (effDpi < 100) warnings.push(`Resolución muy baja: el original rinde solo ${Math.round(effDpi)} DPI a este tamaño (se verá pixelado). Pide el archivo original o uno vectorial.`);
  else if (effDpi < 200) warnings.push(`Resolución justa: el original rinde ${Math.round(effDpi)} DPI a este tamaño (lo ideal son 300). Se reescala con interpolación Lanczos, pero no se inventa detalle.`);

  onStep(`Escalando a ${dw} × ${dh} px…`); await tick();
  let s = { data: c.data, width: c.width, height: c.height };
  const k = Math.floor(Math.min(s.width / dw, s.height / dh)); if (k >= 2) s = shrinkBy(s.data, s.width, s.height, k);   // reducción grande: primero por área
  const out = resize(s.data, s.width, s.height, dw, dh);

  const res = { rgba: { data: out, width: dw, height: dh }, png: null, svg: null, cmyk: null,
    meta: { px: [dw, dh], mm: [pxToMm(dw, dpi), pxToMm(dh, dpi)], dpi, effDpi,
      finalPx: [mmToPx(c.width * fit, DPI), mmToPx(c.height * fit, DPI)],   // tamaño a 300 DPI aunque ésta sea una vista previa a menos resolución
 srcPx: [src.width, src.height], cropPx: [c.width, c.height], bg: bgInfo, removedPct, warnings } };
  if (params.png !== false) { onStep('Codificando PNG con 300 DPI…'); await tick(); res.png = await encodePng({ width: dw, height: dh, rgba: out, dpi }); }
  if (vector !== 'none') {
    onStep('Vectorizando el contorno…'); await tick();
    const mask = vector === 'trace' ? maskFromLuma(out, dw, dh, traceThreshold) : maskFromAlpha(out, dw, dh);
    const polys = traceMask(mask, dw, dh, { epsilon: Math.max(0.8, Math.max(dw, dh) / 1600) });
    if (polys.length) res.svg = buildSvg(polys, { wPx: dw, hPx: dh, wMm: res.meta.mm[0], hMm: res.meta.mm[1], mode: vector === 'trace' ? 'trace' : 'cut' }); else warnings.push('No se encontró ningún contorno para vectorizar.');
    res.meta.vectorPaths = polys.length;
  }
  if (params.cmyk !== false) { onStep('Convirtiendo a CMYK…'); await tick(); res.cmyk = toCmyk(out, dw, dh, { gcr }); }
  return res;
}

const leeme = (job, m) => `PIXELCRAFT · PAQUETE DE PRODUCCIÓN · ${job.folio || 'sin folio'}
==========================================================

CONTENIDO
- *_arte_300dpi_transparente.png   Arte con fondo transparente, ${m.px[0]} × ${m.px[1]} px, ${m.dpi} DPI declarados en el archivo
                                   = ${m.mm[0].toFixed(1)} × ${m.mm[1].toFixed(1)} mm físicos (RGB sRGB).
- *_contorno_corte.svg             Contorno vectorial a tamaño real (mm). Línea magenta 0.2 mm, sin relleno (corte / plotter / láser).
- *_ficha_tecnica.pdf              Ficha de producción (pág. 1) y ARTE A ESCALA 1:1 en CMYK con transparencia (pág. 2).

NOTAS HONESTAS
- Resolución efectiva del ORIGINAL a este tamaño: ${Math.round(m.effDpi)} DPI. Escalar no agrega detalle: un original chico se verá suave, no nítido.
- Fondo: quitado por color (flood fill desde el borde), no por IA. Revisa los bordes sobre la prenda real antes de producir en volumen.
- CMYK: conversión matemática SIN perfil ICC. Para tonos críticos (azules y verdes vivos) convierte con el perfil de tu máquina/RIP
  partiendo del PNG RGB incluido.
${m.warnings.length ? '\nAVISOS DE ESTE TRABAJO\n' + m.warnings.map(w => '- ' + w).join('\n') + '\n' : ''}`;

/** Arma el ZIP de producción a partir del arte procesado y los datos (editables) de la ficha. */
export async function buildPack({ job, art }) {
  if (!art.png || !art.cmyk) throw new Error('El arte no está procesado a resolución completa.');
  const { rgba, meta } = art, base = safeName(job.folio || 'diseno');
  const scale = Math.min(1, 520 / Math.max(rgba.width, rgba.height)), pw = Math.max(1, Math.round(rgba.width * scale)), ph = Math.max(1, Math.round(rgba.height * scale));
  const small = resize(rgba.data, rgba.width, rgba.height, pw, ph);
  const pdf = await buildSpecPdf({ job: { fecha: new Date().toLocaleDateString('es-MX'), ...job }, preview: { rgb: compositeOnChecker(small, pw, ph), w: pw, h: ph },
    design: { cmyk: art.cmyk.cmyk, alpha: art.cmyk.alpha, w: rgba.width, h: rgba.height, wMm: meta.mm[0], hMm: meta.mm[1], dpi: meta.dpi } });
  const files = [{ name: `${base}_arte_300dpi_transparente.png`, data: art.png }, { name: `${base}_ficha_tecnica.pdf`, data: pdf }, { name: `${base}_LEEME.txt`, data: utf8(leeme(job, meta)) }];
  if (art.svg) files.splice(1, 0, { name: `${base}_contorno_corte.svg`, data: utf8(art.svg) });
  return { zip: zip(files), pdf, files };
}
