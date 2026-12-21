// js/print/studio-print.js — «Listo para imprimir» para CLIENTES: el diseño generado por el Estudio IA (o cualquier imagen) → PNG con fondo transparente a 300 DPI
// + contorno de corte (SVG). Todo ocurre en el dispositivo del cliente: la imagen no se sube a ningún servidor. Se descarga solo si el cliente lo pide (import dinámico).
import { toast } from '../utils.js';
import { el } from '../dom.js';
import { PLACEMENTS } from '../../lib/print/presets.js';
import { loadRgba, previewArt, fullArt, drawRgba, download } from './browser.js';

export async function openPrintModal(imageUrl) {
  let src;
  try { src = await loadRgba(imageUrl, 'diseno-ia'); } catch (e) { return toast(e.message); }
  const dlg = el('dialog', { class: 'print-dlg', 'aria-labelledby': 'printTitle' });
  const pl = el('select', { id: 'prPlace', 'aria-label': 'Dónde se va a imprimir' }, PLACEMENTS.map(p => el('option', { value: p.id }, p.label)));
  const wIn = el('input', { type: 'number', min: '10', max: '1000', value: '280', 'aria-label': 'Ancho máximo en mm' }), hIn = el('input', { type: 'number', min: '10', max: '1000', value: '350', 'aria-label': 'Alto máximo en mm' });
  const bg = el('input', { type: 'checkbox', checked: true }), enc = el('input', { type: 'checkbox' });
  const cv = el('canvas', { class: 'checker', role: 'img', 'aria-label': 'Vista previa del arte sin fondo' }), info = el('p', { class: 'print-info', 'aria-live': 'polite' }), warn = el('ul', { class: 'print-warn' }), status = el('p', { class: 'print-status', 'aria-live': 'polite' });
  const custom = el('div', { class: 'print-custom', hidden: true }, el('label', {}, 'Ancho (mm) ', wIn), el('label', {}, 'Alto (mm) ', hIn));
  const params = () => { const p = PLACEMENTS.find(x => x.id === pl.value); return { widthMm: pl.value === 'custom' ? +wIn.value : p.w, heightMm: pl.value === 'custom' ? +hIn.value : p.h, bg: { mode: bg.checked ? 'auto' : 'keep', enclosed: enc.checked }, vector: 'cut', cmyk: false }; };
  let token = 0, timer;
  const refresh = () => { clearTimeout(timer); timer = setTimeout(async () => {
    const mine = ++token; custom.hidden = pl.value !== 'custom';
    try {
      const a = await previewArt(src, params());
      if (mine !== token) return;                                  // llegó tarde: ya hay una petición más nueva
      drawRgba(cv, a.rgba.data, a.rgba.width, a.rgba.height);
      const m = a.meta, px = m.finalPx; info.textContent = `Salida a 300 DPI: ${px[0]} × ${px[1]} px = ${(px[0] / 300 * 25.4).toFixed(0)} × ${(px[1] / 300 * 25.4).toFixed(0)} mm. Resolución del original a este tamaño: ${Math.round(m.effDpi)} DPI.`;
      warn.replaceChildren(...m.warnings.map(w => el('li', {}, w)));
    } catch (e) { if (mine === token) { info.textContent = e.message; warn.replaceChildren(); } }
  }, 250); };
  [pl, wIn, hIn, bg, enc].forEach(c => c.addEventListener('input', () => { custom.hidden = pl.value !== 'custom'; refresh(); }));   // el campo de medida aparece al instante
  const go = async (kind) => {
    status.textContent = 'Procesando a 300 DPI… (puede tardar unos segundos)';
    try {
      const art = await fullArt(src, params(), s => { status.textContent = s; });
      if (kind === 'png') download(art.png, 'pixelcraft-arte-300dpi-transparente.png', 'image/png');
      else if (art.svg) download(art.svg, 'pixelcraft-contorno-corte.svg', 'image/svg+xml'); else toast('No se encontró contorno para vectorizar');
      status.textContent = '';
    } catch (e) { status.textContent = e.message; }
  };
  dlg.append(el('form', { method: 'dialog', class: 'print-body' },
    el('h2', { id: 'printTitle' }, 'Listo para imprimir'),
    el('p', {}, 'Quitamos el fondo, escalamos a 300 DPI exactos para la medida de estampado y te damos el PNG transparente y el contorno de corte. Todo ocurre en tu dispositivo: tu imagen no se sube a ningún servidor.'),
    el('label', {}, 'Dónde se imprime ', pl), custom,
    el('label', { class: 'print-chk' }, bg, ' Quitar el fondo automáticamente'), el('label', { class: 'print-chk' }, enc, ' Quitar también zonas cerradas del color de fondo (interior de letras)'),
    cv, info, warn,
    el('div', { class: 'row print-actions' }, el('button', { class: 'btn red', type: 'button', onclick: () => go('png') }, 'Descargar PNG transparente (300 DPI)'), el('button', { class: 'btn', type: 'button', onclick: () => go('svg') }, 'Descargar contorno de corte (SVG)'), el('button', { class: 'btn', value: 'cancel' }, 'Cerrar')),
    status));
  document.body.append(dlg); dlg.addEventListener('close', () => dlg.remove()); dlg.showModal(); refresh();
}
