// js/admin/print.js — «Impresión»: PIPELINE LISTO PARA PRODUCCIÓN dentro del admin.
// Cargas un diseño (arrastrar, elegir o pegar) → se procesa solo: fondo transparente, recorte, 300 DPI exactos a la medida de estampado, contorno vectorial,
// CMYK → llenas/editas la ficha técnica (con el SKU del proveedor del módulo Proveedores) → descargas el paquete .zip (PNG + SVG + ficha PDF).
// Todo corre en TU navegador: el diseño del cliente no se sube a ningún servidor.
import { api } from './api.js';
import { el, field, select, toast } from './ui.js';
import { PLACEMENTS, TECHNIQUES } from '../../lib/print/presets.js';
import { buildPack, safeName } from '../../lib/print/pipeline.js';
import { loadRgba, previewArt, fullArt, drawRgba, download, bytesToMb } from '../print/browser.js';

export async function renderPrint(root) {
  let orders = [], items = [];
  try { [orders, items] = await Promise.all([api('orders', { query: { stage: 'active' } }).then(r => r.orders), api('supplier-items', { query: { all: '1' } }).then(r => r.items)]); } catch { /* sin DB: la herramienta sigue funcionando sin autocompletar */ }
  let src = null, token = 0, timer = 0;

  // ---------------------------------------------------------------- 1 · diseño
  const file = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true });
  const drop = el('div', { class: 'adm-drop', tabindex: '0', role: 'button', 'aria-label': 'Cargar diseño: arrastra una imagen, haz clic o pega con Ctrl+V' },
    el('strong', {}, 'Arrastra el diseño aquí'), el('span', {}, 'o haz clic para elegirlo · o pégalo con Ctrl+V · PNG, JPG o WebP'));
  const cOrig = el('canvas', { class: 'adm-cv', role: 'img', 'aria-label': 'Diseño original' }), cOut = el('canvas', { class: 'adm-cv checker', role: 'img', 'aria-label': 'Arte procesado sobre tablero de transparencia' });
  const meta = el('p', { class: 'adm-hint', 'aria-live': 'polite' }), warn = el('ul', { class: 'adm-print-warn' }), status = el('p', { class: 'adm-hint ok', 'aria-live': 'polite' });
  const previews = el('div', { class: 'adm-compare', hidden: true }, el('figure', {}, cOrig, el('figcaption', {}, 'Original')), el('figure', {}, cOut, el('figcaption', {}, 'Listo para imprimir (transparente)')));

  // ---------------------------------------------------------------- 2 · parámetros
  const placement = select(PLACEMENTS.map(p => [p.id, p.label]), 'pecho');
  const wIn = el('input', { type: 'number', min: '10', max: '1000', step: '1', value: '280' }), hIn = el('input', { type: 'number', min: '10', max: '1000', step: '1', value: '350' });
  const bgMode = select([['auto', 'Quitar el fondo automáticamente'], ['color', 'Quitar un color de fondo específico'], ['keep', 'Mantener el fondo']], 'auto');
  const bgColor = el('input', { type: 'color', value: '#ffffff', 'aria-label': 'Color de fondo a quitar' });
  const tol = el('input', { type: 'range', min: '4', max: '90', value: '28' }), fea = el('input', { type: 'range', min: '4', max: '60', value: '24' });
  const enc = el('input', { type: 'checkbox' }), margin = el('input', { type: 'number', min: '0', max: '200', value: '0' });
  const vec = select([['cut', 'Contorno de corte (silueta del arte)'], ['trace', 'Trazo de 1 tinta (lo oscuro del arte)'], ['none', 'Sin vector']], 'cut'), thr = el('input', { type: 'range', min: '30', max: '230', value: '128' });
  const params = () => ({ widthMm: +wIn.value, heightMm: +hIn.value, bg: { mode: bgMode.value, color: [1, 3, 5].map(i => parseInt(bgColor.value.slice(i, i + 2), 16)), tolerance: +tol.value, feather: +fea.value, enclosed: enc.checked }, margin: +margin.value, vector: vec.value, traceThreshold: +thr.value });
  placement.addEventListener('change', () => { const p = PLACEMENTS.find(x => x.id === placement.value); if (p.id !== 'custom') { wIn.value = p.w; hIn.value = p.h; } schedule(); });

  // ---------------------------------------------------------------- 3 · ficha técnica (editable)
  const F = {
    order: select([['', '— sin orden (captura manual) —'], ...orders.map(o => [o.folio, `${o.folio} · ${o.customer_name || 's/n'} · ${o.title || ''}`.slice(0, 70)])], ''),
    folio: el('input', { type: 'text', maxlength: '40', placeholder: 'PC-1042' }), cliente: el('input', { type: 'text', maxlength: '80' }), contacto: el('input', { type: 'text', maxlength: '40' }),
    producto: el('input', { type: 'text', maxlength: '100', placeholder: 'Playera cuello redondo 100 % algodón' }), colorTalla: el('input', { type: 'text', maxlength: '60', placeholder: 'Negro / M' }),
    cantidad: el('input', { type: 'number', min: '1', max: '100000' }), tecnica: select(TECHNIQUES.map(t => [t, t]), TECHNIQUES[0]), tintas: el('input', { type: 'text', maxlength: '60', placeholder: '2 (rojo + blanco)' }),
    entrega: el('input', { type: 'text', maxlength: '30', placeholder: '24/12/2026' }),
    insumo: select([['', '— sin proveedor —'], ...items.map(i => [String(i.id), `${i.sku} · ${i.name} (${i.supplier})`.slice(0, 80)])], ''),
    sku: el('input', { type: 'text', maxlength: '40', placeholder: 'CAM-NEG-M' }), proveedor: el('input', { type: 'text', maxlength: '80' }), costo: el('input', { type: 'number', min: '0', step: '0.01' }), unidad: el('input', { type: 'text', maxlength: '20', placeholder: 'pza' }),
    notas: el('textarea', { rows: 4, maxlength: '600', placeholder: 'Registro de tintas, prueba previa, empaque…' })
  };
  F.order.addEventListener('change', () => {
    const o = orders.find(x => x.folio === F.order.value); if (!o) return;
    const its = Array.isArray(o.items) ? o.items : [];
    F.folio.value = o.folio; F.cliente.value = o.customer_name || ''; F.contacto.value = o.phone || ''; F.producto.value = its[0]?.name || o.title || '';
    F.cantidad.value = its.reduce((s, i) => s + (parseInt(i.qty, 10) || 0), 0) || ''; F.entrega.value = o.due_date || ''; if (o.supplier && !F.proveedor.value) F.proveedor.value = o.supplier;
    toast(`Datos de ${o.folio} cargados`);
  });
  F.insumo.addEventListener('change', () => {   // el SKU del proveedor viene del módulo Proveedores: SKU, proveedor y costo base
    const i = items.find(x => String(x.id) === F.insumo.value); if (!i) return;
    F.sku.value = i.sku; F.proveedor.value = i.supplier; F.costo.value = i.cost; F.unidad.value = i.unit; if (!F.producto.value) F.producto.value = i.name;
  });
  const job = () => ({ folio: F.folio.value.trim(), cliente: F.cliente.value.trim(), contacto: F.contacto.value.trim(), producto: F.producto.value.trim(), colorTalla: F.colorTalla.value.trim(), cantidad: F.cantidad.value, tecnica: F.tecnica.value, tintas: F.tintas.value.trim(),
    ubicacionId: placement.value, entrega: F.entrega.value.trim(), notas: F.notas.value.trim(), skuProveedor: F.sku.value.trim(), proveedor: F.proveedor.value.trim(), costoBase: F.costo.value, unidadCosto: F.unidad.value.trim() });

  // ---------------------------------------------------------------- proceso
  function schedule() {
    if (!src) return;
    clearTimeout(timer); timer = setTimeout(async () => {
      const mine = ++token;
      try {
        const a = await previewArt(src, params());
        if (mine !== token) return;
        drawRgba(cOut, a.rgba.data, a.rgba.width, a.rgba.height);
        const m = a.meta, px = m.finalPx, mm = px.map(v => (v / 300) * 25.4);   // medidas FINALES a 300 DPI (la vista previa se calcula a 60)
        meta.textContent = `Salida: ${px[0]} × ${px[1]} px (${(px[0] * px[1] / 1e6).toFixed(1)} MP) = ${mm[0].toFixed(1)} × ${mm[1].toFixed(1)} mm a 300 DPI · el original rinde ${Math.round(m.effDpi)} DPI a este tamaño · fondo quitado: ${m.removedPct.toFixed(0)} %${m.bg?.color ? ` (rgb ${m.bg.color.join(', ')})` : ''}`;
        warn.replaceChildren(...m.warnings.map(w => el('li', {}, w)));
      } catch (e) { if (mine === token) { meta.textContent = e.message; warn.replaceChildren(); cOut.getContext('2d').clearRect(0, 0, cOut.width, cOut.height); } }
    }, 300);
  }
  async function setFile(f) {
    try { src = await loadRgba(f, f.name); } catch (e) { return toast(e.message); }
    drawRgba(cOrig, src.data, src.width, src.height); previews.hidden = false; downloads.hidden = false;
    if (!F.folio.value && f.name) F.folio.placeholder = safeName(f.name.replace(/\.[^.]+$/, ''));
    toast(`Diseño cargado (${src.width} × ${src.height} px)${src.reduced ? ' · se redujo para procesarlo' : ''}`); schedule();
  }
  file.addEventListener('change', () => file.files[0] && setFile(file.files[0]));
  drop.addEventListener('click', () => file.click()); drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } });
  ['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); })); ['dragleave', 'drop'].forEach(t => drop.addEventListener(t, () => drop.classList.remove('over')));
  drop.addEventListener('drop', e => { e.preventDefault(); const f = [...e.dataTransfer.files].find(x => x.type.startsWith('image/')); f ? setFile(f) : toast('Suelta una imagen (PNG, JPG o WebP)'); });
  const onPaste = e => { if (!root.isConnected) return document.removeEventListener('paste', onPaste); const f = [...(e.clipboardData?.files || [])].find(x => x.type.startsWith('image/')); if (f) { e.preventDefault(); setFile(f); } };
  document.addEventListener('paste', onPaste);
  const syncVisibility = () => { bgColor.parentElement.hidden = bgMode.value !== 'color'; thr.parentElement.hidden = vec.value !== 'trace'; };   // inmediato: no espera al procesado
  [wIn, hIn, bgMode, bgColor, tol, fea, enc, margin, vec, thr].forEach(c => c.addEventListener('input', () => { syncVisibility(); schedule(); }));

  const busy = async (fn) => { status.textContent = 'Procesando a 300 DPI… (con diseños grandes puede tardar 5-10 s)'; try { await fn(); } catch (e) { toast(e.message); } finally { status.textContent = ''; } };
  const full = () => fullArt(src, params(), s => { status.textContent = s; });
  const base = () => safeName(F.folio.value || F.folio.placeholder || 'diseno');
  const btnZip = el('button', { class: 'btn red', type: 'button' }, 'Descargar paquete de producción (.zip)');
  btnZip.addEventListener('click', () => busy(async () => { const art = await full(), pack = await buildPack({ job: job(), art }); download(pack.zip, `${base()}_paquete_produccion.zip`, 'application/zip'); toast(`Paquete listo (${bytesToMb(pack.zip.length)}): PNG 300 DPI + contorno SVG + ficha técnica PDF`); }));
  const one = (label, fn) => { const b = el('button', { class: 'btn', type: 'button' }, label); b.addEventListener('click', () => busy(fn)); return b; };
  const downloads = el('div', { class: 'adm-actions', hidden: true }, btnZip,
    one('Solo PNG 300 DPI', async () => download((await full()).png, `${base()}_arte_300dpi_transparente.png`, 'image/png')),
    one('Solo SVG de corte', async () => { const a = await full(); a.svg ? download(a.svg, `${base()}_contorno.svg`, 'image/svg+xml') : toast('No hay vector: elige «Contorno de corte» o «Trazo de 1 tinta»'); }),
    one('Solo ficha técnica PDF', async () => download((await buildPack({ job: job(), art: await full() })).pdf, `${base()}_ficha_tecnica.pdf`, 'application/pdf')));

  const sec = (n, title, ...kids) => el('section', { class: 'adm-panel adm-print-sec' }, el('h2', {}, el('span', { class: 'adm-block-n mono' }, String(n)), ' ', title), ...kids);
  root.replaceChildren(
    el('div', { class: 'adm-toolbar' }, el('h1', {}, 'Archivos de impresión')),
    el('p', { class: 'adm-hint' }, 'Carga un diseño y sale listo para producir: fondo transparente, 300 DPI exactos a la medida de estampado, contorno vectorial, CMYK y ficha técnica con el SKU de tu proveedor. Se procesa en tu navegador; el archivo del cliente no se sube a ningún servidor.'),
    sec(1, 'Diseño', drop, file, previews, meta, warn),
    sec(2, 'Medida de estampado y procesado', el('div', { class: 'adm-grid' },
      field('Ubicación', placement, 'span2'), field('Ancho máximo (mm)', wIn), field('Alto máximo (mm)', hIn), field('Fondo', bgMode, 'span2'), field('Color a quitar', bgColor),
      field('Tolerancia de color', tol), field('Suavizado de bordes', fea), field('Aire alrededor (px)', margin), field('Vectores', vec, 'span2'), field('Umbral de oscuridad', thr),
      el('label', { class: 'adm-check span2' }, enc, el('span', {}, 'Quitar también zonas cerradas del color de fondo (interior de letras como «O», «A»)'))),
      el('p', { class: 'adm-hint' }, 'El arte se ajusta DENTRO del área conservando proporción. Los píxeles salen EXACTOS: mm ÷ 25.4 × 300; el archivo declara 300 DPI. El CMYK es conversión matemática (sin perfil ICC): para tonos críticos usa el PNG RGB con el perfil de tu máquina.')),
    sec(3, 'Ficha técnica de producción (editable)', el('div', { class: 'adm-grid' },
      field('Orden (autocompleta)', F.order, 'span2'), field('Folio', F.folio), field('Cantidad', F.cantidad), field('Cliente', F.cliente), field('Contacto', F.contacto),
      field('Producto base', F.producto, 'span2'), field('Color / talla', F.colorTalla), field('Entrega', F.entrega), field('Técnica', F.tecnica), field('Tintas / colores', F.tintas),
      field('Insumo del proveedor (SKU)', F.insumo, 'span2'), field('SKU proveedor', F.sku), field('Proveedor', F.proveedor), field('Costo base (MXN)', F.costo), field('Unidad del costo', F.unidad),
      field('Notas de producción', F.notas, 'span2'))),
    sec(4, 'Descargar', status, downloads));
  syncVisibility(); schedule();
}
