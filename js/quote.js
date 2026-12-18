// js/quote.js — Cotizador ligero de #cotizacion: producto + cantidad → precio por pieza (mayoreo si aplica) y total ESTIMADO.
// Usa solo price / pmayoreo / minmay del catálogo; el total final lo confirma el taller por WhatsApp.
import { $, fmt, wa } from './utils.js';
import { store } from './store.js';
import { ambitoOf } from '../lib/geofence.js';
import { check, msgFor, getCP } from './geofence.js';

export function initQuote() {
  const sel = $('#quoteProduct'), qty = $('#quoteQty');
  if (!sel || !qty) return;
  const list = store.products.filter(p => !p.hidden);
  sel.replaceChildren(...list.map(p => Object.assign(document.createElement('option'), { value: p.id, textContent: p.name })));

  // Por defecto: el último producto que el usuario tocó (si existe).
  try { const last = JSON.parse(localStorage.getItem('pc-clicks') || '[]')[0]; if (last && list.some(p => p.id === last.id)) sel.value = last.id; } catch { /* sin storage */ }

  const update = () => {
    const p = list.find(x => x.id === sel.value);
    const n = Math.min(100000, Math.max(1, Math.floor(Number(qty.value)) || 1));
    if (!p) return;
    const ws = Number(p.pmayoreo) > 0 && Number(p.minmay) >= 2;
    const unit = ws && n >= p.minmay ? p.pmayoreo : p.price;
    $('#quoteUnit').textContent = fmt(unit);
    $('#quoteTotal').textContent = fmt(unit * n);
    $('#quoteNote').textContent = !ws ? 'Precio por pieza del catálogo.'
      : n >= p.minmay ? `Precio de mayoreo aplicado (${p.minmay}+ piezas).`
      : `Desde ${p.minmay} piezas: ${fmt(p.pmayoreo)} c/u.`;
    const geo = check(p), cp = getCP();
    if (!geo.ok) $('#quoteNote').textContent = msgFor(geo);
    $('#quoteWa').classList.toggle('disabled', !geo.ok);
    $('#quoteWa').setAttribute('aria-disabled', String(!geo.ok));
    $('#quoteWa').href = geo.ok ? wa(store.site.whatsapp, `Hola PixelCraft, quiero cotizar ${n} × ${p.name} (estimado ${fmt(unit * n)})${cp ? ` — CP ${cp}` : ''}${ambitoOf(p) === 'local' ? ' [producto local]' : ''}.`) : '#';
  };
  sel.addEventListener('change', update);
  qty.addEventListener('input', update);
  document.addEventListener('cp:change', update);
  $('#quoteForm').addEventListener('submit', e => e.preventDefault());
  update();
}
