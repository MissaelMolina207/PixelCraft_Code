// js/admin/printprep.js — Producción: prepara un diseño para imprimir (fondo, 300 DPI, CMYK aprox.) y arma la Ficha Técnica en PDF.
// Quitar fondo es lo único que va al servidor (Replicate, cuesta crédito). Todo lo demás corre en tu navegador.
import { api } from './api.js';
import { el, field, select, toast } from './ui.js';
import { loadImage } from '../printprep/dpi.js';
import { SIZES, removeBackground, prepare, proofPreview, exportPng, exportSvg, exportPdf } from '../printprep/pipeline.js';

const ascii = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^ -~]/g, '').trim();
const today = () => new Date().toISOString().slice(0, 10);

function download(blob, name) {
  const a = el('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export async function renderPrintPrep(root) {
  const [{ products }, { items }, { value: cfg }] = await Promise.all([
    api('products'), api('supplier-items', { query: { all: '1' } }), api('settings', { query: { key: 'printprep' } })
  ]);
  let img = null, work = null; // img = arte original (o ya sin fondo) · work = lienzo a 300 DPI

  const f = {
    file: el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp' }),
    nobg: el('input', { type: 'checkbox', checked: true }),
    zone: select(SIZES.map(s => s[0]), SIZES[0][0]),
    w: el('input', { type: 'number', min: '1', max: '120', step: '0.1', value: SIZES[0][1] }),
    h: el('input', { type: 'number', min: '1', max: '120', step: '0.1', value: SIZES[0][2] }),
    product: select([['', '— (opcional) —'], ...products.map(p => [p.name, p.name])]),
    item: select([['', '— sin SKU —'], ...items.map(i => [String(i.id), `${i.sku} · ${i.name} (${i.supplier})`])]),
    order: el('input', { type: 'text', maxlength: '40', placeholder: 'PC-1024' }),
    qty: el('input', { type: 'text', maxlength: '20', placeholder: '24 pzas' }),
    code: el('input', { type: 'text', maxlength: '40' }),
    company: el('input', { type: 'text', maxlength: '60', value: cfg.company }),
    contact: el('input', { type: 'text', maxlength: '80', value: cfg.contact }),
    notes: el('textarea', { rows: 4, maxlength: '600', value: cfg.notes, placeholder: 'Instrucciones fijas de producción…' })
  };
  const item = () => items.find(i => String(i.id) === f.item.value);
  const autoCode = () => { f.code.value = ascii(`PC-${item()?.sku || f.order.value || 'ART'}-${today().replace(/-/g, '')}`).slice(0, 40); };
  autoCode();
  f.zone.addEventListener('change', () => { const s = SIZES.find(s => s[0] === f.zone.value); if (s) { f.w.value = s[1]; f.h.value = s[2]; } });
  f.item.addEventListener('change', autoCode); f.order.addEventListener('change', autoCode);

  const info = el('p', { class: 'adm-hint' }, 'Sube un diseño y pulsa «Preparar».');
  const preview = el('div', { class: 'adm-pp-preview' });
  const proof = el('input', { type: 'checkbox' });
  const dl = el('div', { class: 'adm-actions' });
  const busy = (btn, on) => { btn.disabled = on; };

  async function onFile() {
    const file = f.file.files[0]; if (!file) return;
    img = await loadImage(URL.createObjectURL(file)); work = null; dl.replaceChildren();
    info.textContent = `Original: ${img.naturalWidth} × ${img.naturalHeight} px`;
  }
  f.file.addEventListener('change', () => onFile().catch(e => toast(e.message)));

  function show() {
    if (!work) return;
    let c;
    if (proof.checked) c = proofPreview(work.canvas);
    else { c = document.createElement('canvas'); const k = Math.min(1, 520 / Math.max(work.W, work.H)); c.width = Math.round(work.W * k); c.height = Math.round(work.H * k); c.getContext('2d').drawImage(work.canvas, 0, 0, c.width, c.height); }
    c.className = 'adm-pp-canvas'; preview.replaceChildren(c);
  }
  proof.addEventListener('change', show);

  const runBtn = el('button', { class: 'btn red', type: 'button' }, 'Preparar');
  runBtn.addEventListener('click', async () => {
    if (!img) return toast('Primero sube un diseño');
    const w = Number(f.w.value), h = Number(f.h.value);
    if (!(w > 0 && h > 0)) return toast('Escribe una medida válida en cm');
    busy(runBtn, true); runBtn.textContent = 'Procesando…';
    try {
      let src = img;
      if (f.nobg.checked) { info.textContent = 'Quitando fondo (Replicate)…'; src = await removeBackground(api, img); }
      work = prepare(src, w, h);
      const low = work.effectiveDpi < 150 ? ' ⚠ resolución baja: el arte se verá pixelado, pide un original más grande.' : work.effectiveDpi < 300 ? ' (menos de 300 DPI reales: se escaló por interpolación)' : '';
      info.textContent = `Lienzo ${work.W} × ${work.H} px = ${w}×${h} cm a 300 DPI · DPI reales del arte: ${work.effectiveDpi}.${low}`;
      show();
      dl.replaceChildren(
        el('button', { class: 'btn', type: 'button', onclick: guard(async () => download(await exportPng(work.canvas), `arte-${w}x${h}cm-300dpi.png`)) }, 'PNG 300 DPI'),
        el('button', { class: 'btn', type: 'button', onclick: guard(async () => download(exportSvg(work.canvas, w, h), `corte-${w}x${h}cm.svg`)) }, 'SVG de corte'),
        el('button', { class: 'btn red', type: 'button', onclick: guard(makePdf) }, 'Ficha técnica PDF'));
    } catch (e) { toast(e.message); info.textContent = 'No se pudo preparar: ' + e.message; }
    busy(runBtn, false); runBtn.textContent = 'Preparar';
  });
  const guard = fn => async () => { try { await fn(); } catch (e) { toast(e.message); } };

  async function makePdf() {
    const it = item(), w = Number(f.w.value), h = Number(f.h.value);
    const codes = [{ label: 'Código de producción', text: ascii(f.code.value) }];
    if (it?.sku && ascii(it.sku)) codes.push({ label: 'SKU proveedor', text: ascii(it.sku) });
    if (!codes[0].text) return toast('Escribe un código de producción (solo letras sin acentos y números)');
    toast('Generando PDF…');
    const blob = await exportPdf(work.canvas, w, h, {
      company: f.company.value, contact: f.contact.value, notes: f.notes.value, product: f.product.value || it?.name || '', sku: it?.sku || '', supplier: it?.supplier || '',
      zone: f.zone.value, order: f.order.value, qty: f.qty.value, date: today(), barcodes: codes
    });
    download(blob, `ficha-${ascii(f.code.value) || 'produccion'}.pdf`);
  }

  const saveBtn = el('button', { class: 'btn', type: 'button' }, 'Guardar textos de la ficha');
  saveBtn.addEventListener('click', guard(async () => {
    await api('settings', { method: 'PUT', query: { key: 'printprep' }, body: { value: { company: f.company.value, contact: f.contact.value, notes: f.notes.value } } });
    toast('Guardado');
  }));

  root.replaceChildren(
    el('h1', {}, 'Producción'),
    el('p', { class: 'adm-hint' }, 'Quitar fondo usa crédito de Replicate. Escalado a 300 DPI, SVG, CMYK aproximado (sin perfil ICC) y PDF se calculan en tu navegador.'),
    el('div', { class: 'adm-panel' }, el('h2', {}, '1 · Diseño y medida'),
      el('div', { class: 'adm-grid' },
        field('Archivo del diseño', f.file, 'span2'),
        el('label', { class: 'fld check span2' }, f.nobg, el('span', {}, 'Quitar fondo automáticamente (PNG con transparencia)')),
        field('Ubicación del arte', f.zone), el('div', { class: 'adm-grid' }, field('Ancho (cm)', f.w), field('Alto (cm)', f.h))),
      el('div', { class: 'adm-actions' }, runBtn), info,
      el('label', { class: 'fld check' }, proof, el('span', {}, 'Vista previa CMYK simulada')), preview, dl),
    el('div', { class: 'adm-panel' }, el('h2', {}, '2 · Ficha técnica de producción'),
      el('div', { class: 'adm-grid' },
        field('Producto base', f.product), field('Insumo / SKU del proveedor', f.item),
        field('Pedido / referencia', f.order), field('Cantidad', f.qty), field('Código de barras de producción', f.code, 'span2'),
        field('Empresa', f.company), field('Contacto (pie de página)', f.contact), field('Notas de producción', f.notes, 'span2')),
      el('div', { class: 'adm-actions' }, saveBtn)));
}
