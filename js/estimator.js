// js/estimator.js — Estimador rápido del cotizador (columna izquierda de «Cotización»).
// Producto + cantidad → total estimado con los precios REALES del catálogo (1 pieza y mayoreo). Lógica pura en lib/estimate.js.
// El estimado se anexa al mensaje del formulario para que quien cotiza ya vea de qué hablamos.
import { $, fmt } from './utils.js';
import { store } from './store.js';
import { el } from './dom.js';
import { estimate } from '../lib/estimate.js';
import { trackClick } from './catalog.js';

let current = null;   // { product, qty, e } del último estimado válido

/** Texto para el formulario: «Estimador: 24 × Playera … = $5,256 MXN (referencial, sin IVA ni envío)». '' si no hay estimado. */
export const estimateSummary = () => (current ? `Estimador: ${current.qty} × ${current.product.name} (${current.e.tier === 'mayoreo' ? 'precio de mayoreo' : 'precio por pieza'}) = ${fmt(current.e.total)} (referencial, sin IVA ni envío)` : '');

export function initEstimator() {
  const sel = $('#estProduct'), qty = $('#estQty'), out = $('#estOut');
  if (!sel || !qty || !out) return;
  const products = store.products.filter(p => !p.hidden && Number(p.price) > 0);
  sel.replaceChildren(...products.map(p => el('option', { value: p.id }, `${p.name} — ${fmt(p.price)}`)));

  function render() {
    const p = products.find(x => x.id === sel.value), e = estimate(p, qty.value);
    out.replaceChildren();
    if (!e.ok) { current = null; return out.append(el('p', { class: 'est-warn' }, e.reason)); }
    current = { product: p, qty: e.qty, e };
    out.append(...[   // .filter(Boolean): Element.append(null) escribiría el TEXTO «null»
      el('p', { class: 'est-total' }, el('span', { class: 'est-eq' }, `${e.qty} × ${fmt(e.unit)} =`), el('strong', {}, fmt(e.total)), el('span', { class: `est-tier ${e.tier}` }, e.tier === 'mayoreo' ? 'Precio de mayoreo' : 'Precio por pieza')),
      e.saving > 0 ? el('p', { class: 'est-ok' }, `Ahorras ${fmt(e.saving)} frente a pagar todo a precio de 1 pieza.`) : null,
      e.belowMin ? el('p', { class: 'est-warn' }, `Este producto se produce desde ${e.minQty} piezas. Para menos, pide una muestra desde 1 pieza.`) : null,
      e.nudge ? el('p', { class: 'est-nudge' }, `Con ${e.nudge.qty} piezas baja a ${fmt(e.nudge.unit)} c/u (${fmt(e.nudge.total)} en total${e.nudge.cheaper ? ': pagarías MENOS que por tu cantidad actual' : ''}). `,
        el('button', { class: 'linklike', type: 'button', onclick: () => { qty.value = e.nudge.qty; render(); } }, `Usar ${e.nudge.qty} piezas`)) : null,
      el('p', { class: 'est-note' }, 'Estimado referencial en MXN, sin IVA ni envío. El precio final lo confirmamos al revisar tu archivo.')].filter(Boolean));
  }
  sel.addEventListener('change', render);
  qty.addEventListener('input', render);
  render();

  // «Cotizar este» en los recomendados: elige el producto en el estimador y lleva ahí al cliente
  document.addEventListener('quote:pick', ev => {
    const id = ev.detail?.id;
    if (!products.some(p => p.id === id)) return;
    trackClick(id);
    sel.value = id;
    render();
    const box = $('#estimator');
    box.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
    box.classList.remove('flash'); void box.offsetWidth; box.classList.add('flash');   // reflow para poder repetir la animación
    qty.focus({ preventScroll: true });
  });
}
