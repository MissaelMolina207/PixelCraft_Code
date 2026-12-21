// js/rotation.js — MOTOR DE ROTACIÓN INTELIGENTE de galerías y bloques de productos (a lo Mercado Libre).
//
// Qué hace (versión junior):
//   • Hay TRES fuentes de productos: «Mejores productos del taller», «Los más vendidos» y «Basado en tus clics recientes».
//   • Cada galería ("slot") muestra UNA fuente a la vez. Los slots son CONSECUTIVOS (0 fila de arriba, 1 cotización, 2 ayuda, 3+ bloques CMS): así, con 2 o 3 fuentes
//     disponibles, galerías vecinas nunca muestran la misma lista.
//   • La rotación avanza cuando (1) RECARGAS la página (un contador `pc-rot` sube en localStorage) y (2) CAMBIAS DE SECCIÓN: al pasar de una
//     sección a otra se rotan las galerías que están FUERA de pantalla, así nadie ve cómo le cambian los productos "en la cara".
//   • El orden dentro de cada lista se baraja con un generador con semilla (mulberry32): estable mientras no rotes, distinto en cada rotación.
//   • Una fuente sin suficientes productos (p. ej. «tus clics» si es tu primera visita, o «más vendidos» si aún no hay ventas) se SALTA sola.
//   • Los botones («pills») dejan al cliente elegir la fuente a mano; la próxima rotación automática lo suelta.
// Datos: `store.products` (catálogo), `store.bestsellers` (ventas netas reales de 90 días, vienen de /api/site) y `pc-recent` (clics del cliente, solo en su navegador).
import { $, fmt } from './utils.js';
import { store } from './store.js';
import { blockRowHtml, bindRows, observeTracks, unobserveTracks, recentIds } from './catalog.js';

export const SOURCES = { best: 'Mejores productos del taller', sold: 'Los más vendidos', recent: 'Basado en tus clics recientes' };
const IDS = Object.keys(SOURCES);
const MIN = 3;                          // una fuente con menos productos que esto no se muestra
const KEY = 'pc-rot';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let tick = 0, started = false;
const rotators = new Set();

// ---------------------------------------------------------------- azar con semilla
const mulberry = seed => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export function shuffle(arr, seed) { const a = [...arr], r = mulberry(seed); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// ---------------------------------------------------------------- fuentes
const visible = () => store.products.filter(p => !p.hidden);

/** Parecido a lo que el cliente tocó últimamente (sus 3 últimos clics): misma subcategoría/categoría/técnica. Sin historial → []. */
function similarToRecent(seed) {
  const all = visible(), byId = new Map(all.map(p => [p.id, p]));
  const seeds = recentIds().slice(0, 3).map(id => byId.get(id)).filter(Boolean);
  if (!seeds.length) return [];
  const seedIds = new Set(seeds.map(s => s.id)), r = mulberry(seed);
  return all.filter(p => !seedIds.has(p.id)).map(p => {
    let s = 0;
    seeds.forEach((q, k) => { const w = k === 0 ? 1.5 : 1; if (q.subcategoria && p.subcategoria === q.subcategoria) s += 3 * w; if (q.categoria && p.categoria === q.categoria) s += 2 * w; if (q.tech?.some(t => p.tech?.includes(t))) s += 2 * w; if (q.cat === p.cat) s += w; });
    return { p, s, j: r() };
  }).filter(o => o.s > 0).sort((a, b) => b.s - a.s || a.j - b.j).map(o => o.p);
}

/** Lista de productos de una fuente, ya en el orden de esta rotación. */
export function candidates(source, seed = 0) {
  const all = visible();
  if (source === 'best') return [...shuffle(all.filter(p => p.best), seed), ...shuffle(all.filter(p => !p.best), seed + 1)];   // los marcados «Mejor del taller» primero, en orden distinto cada vez
  if (source === 'sold') { const byId = new Map(all.map(p => [p.id, p])); return (store.bestsellers || []).map(id => byId.get(id)).filter(Boolean); }   // el ranking real NO se baraja
  if (source === 'recent') return similarToRecent(seed);
  return [];
}
export const available = () => IDS.filter(id => candidates(id, 0).length >= MIN);

/** Qué fuente le toca a un slot en esta rotación (slots distintos → fuentes distintas). */
export function choose(slot, forced = '') {
  const av = available();
  if (!av.length) return null;
  return forced && av.includes(forced) ? forced : av[(tick + slot) % av.length];
}

// ---------------------------------------------------------------- pintar
const thumb = p => (p.img ? `<img class="rec-img" src="${esc(p.img)}" alt="" loading="lazy" decoding="async">` : `<span class="rec-img rec-ph" aria-hidden="true">${esc(p.tag) || '📦'}</span>`);
const priceOf = p => (Number(p.pmayoreo) > 0 ? `${fmt(p.price)} · mayoreo ${fmt(p.pmayoreo)}` : fmt(p.price));
const recItem = p => `<li><button class="rec-item" type="button" data-quote-id="${esc(p.id)}">${thumb(p)}<span class="rec-text"><b>${esc(p.name)}</b><small>${esc(priceOf(p))}</small></span><span class="rec-cta">Cotizar</span></button></li>`;

function pills(r, src, av) {
  return `<span class="rot-pills" role="group" aria-label="Elegir qué productos ver">${av.map(id => `<button class="rot-pill" type="button" data-source="${id}" aria-pressed="${id === src}">${esc(SOURCES[id])}</button>`).join('')}</span>`;
}

function paint(r) {
  const src = choose(r.slot, r.forced), av = available();
  if (!src) { r.el.hidden = true; unobserveTracks(r.el); r.el.innerHTML = ''; return; }
  r.el.hidden = !!r.el.dataset.filtered;   // la fila de arriba sigue oculta mientras haya filtros del catálogo
  r.source = src;
  const list = candidates(src, tick * 7919 + r.slot * 104729 + IDS.indexOf(src)).slice(0, r.n);
  const label = SOURCES[src];
  unobserveTracks(r.el);
  if (r.variant === 'row') {
    r.el.innerHTML = `<div class="rot-head"><h3 class="rot-title" aria-live="polite">${r.title ? `${esc(r.title)}: ` : ''}<span>${esc(label)}</span></h3>${pills(r, src, av)}</div>${blockRowHtml(list, `rot-${r.slot}`, label, r.tag)}`;
    bindRows(r.el);
    observeTracks(r.el);
  } else {
    r.el.innerHTML = `<div class="rot-head"><h3 class="rot-title" aria-live="polite">${esc(label)}</h3>${pills(r, src, av)}</div><ul class="rec-list">${list.map(recItem).join('')}</ul>`;
  }
}

/** Cambio con fundido: sale lo viejo (180 ms) y entra lo nuevo. Con «reducir movimiento» cambia sin animación. */
function render(r, animated) {
  if (!animated || reduceMotion() || r.el.hidden || !r.el.firstChild) return paint(r);
  r.el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(6px)' }], { duration: 160, easing: 'ease-in', fill: 'forwards' }).finished.then(() => {
    paint(r);
    r.el.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
  }).catch(() => paint(r));
}

/** Monta una galería rotativa. variant: 'row' (carrusel de tarjetas), 'side' (lista compacta) o 'strip' (tira de la ayuda). */
export function mountRotator(el, { slot = 0, n = 10, variant = 'row', title = '', tag = '' } = {}) {
  if (!el) return null;
  const r = { el, slot, n, variant, title, tag, forced: '', source: '' };
  rotators.add(r);
  el.addEventListener('click', e => {
    const pill = e.target.closest('.rot-pill');
    if (pill) { r.forced = pill.dataset.source; render(r, true); }                         // elección manual del cliente
    const rec = e.target.closest('[data-quote-id]');
    if (rec) document.dispatchEvent(new CustomEvent('quote:pick', { detail: { id: rec.dataset.quoteId } }));
  });
  paint(r);
  return r;
}
export function unmountRotators(root) { for (const r of rotators) if (root.contains(r.el)) { unobserveTracks(r.el); rotators.delete(r); } }

/** Avanza la rotación y repinta las galerías que NO están en pantalla (nadie ve cambiar lo que mira). */
export function rotateNow({ force = false } = {}) {
  tick++;
  try { localStorage.setItem(KEY, String(tick)); } catch { /* sin storage */ }
  const vh = innerHeight;
  for (const r of rotators) {
    if (!r.el.isConnected) { rotators.delete(r); continue; }
    const b = r.el.getBoundingClientRect(), inView = b.bottom > 0 && b.top < vh && !r.el.hidden;
    if (force || !inView) {
      r.forced = '';
      // Una galería POR ENCIMA de lo que el cliente ve puede cambiar de alto al repintarse (títulos que se parten en 2 líneas, menos tarjetas…):
      // sin compensar, la página se "corre" y lo que miraba se mueve. Se ajusta el scroll por la diferencia (anclaje de scroll manual).
      const above = b.bottom <= 0, before = r.el.offsetHeight;
      render(r, inView);
      if (above && !r.el.hidden) { const delta = r.el.offsetHeight - before; if (delta) scrollBy({ top: delta, behavior: 'instant' }); }
    }
  }
}

// ---------------------------------------------------------------- arranque
/** Una vez por carga: sube el contador (recargar = rotar), monta lo fijo de la página y vigila el cambio de sección. */
export function initRotation(content) {
  if (!started) {
    started = true;
    try { tick = (Number(localStorage.getItem(KEY)) || 0) + 1; localStorage.setItem(KEY, String(tick)); } catch { tick = Math.floor(Math.random() * 1e6); }
    watchSections();
  }
  const top = $('#rotRow');
  if (top && content?.catalog?.rotating !== false) {
    if (![...rotators].some(r => r.el === top)) mountRotator(top, { slot: 0, n: 10, variant: 'row' });
  } else if (top) { top.hidden = true; }
  const side = $('#quoteSide'); if (side && ![...rotators].some(r => r.el === side)) mountRotator(side, { slot: 1, n: 4, variant: 'side' });
  const help = $('#helpRec');  if (help && ![...rotators].some(r => r.el === help)) mountRotator(help, { slot: 2, n: 5, variant: 'strip' });
}

/** Sección activa = la que cruza la franja central de la pantalla. Al cambiar → rotar lo que está fuera de vista. */
function watchSections() {
  if (!('IntersectionObserver' in window)) return;
  let active = '', armed = false, candidate = '', timer = 0;
  // «Cambiar de sección» = que el CLIENTE se desplace. Los cambios de layout al cargar (imágenes, bloques que aparecen) no cuentan.
  addEventListener('scroll', () => { armed = true; }, { once: true, passive: true });
  const io = new IntersectionObserver(entries => {
    // Varias secciones pueden cruzar la franja a la vez (secciones cortas pegadas): se elige UNA — la de mayor solapamiento.
    const hits = entries.filter(e => e.isIntersecting).sort((x, y) => y.intersectionRect.height - x.intersectionRect.height);
    if (!hits.length) return;
    candidate = hits[0].target.id || hits[0].target.dataset.block || '';
    // ESTABILIZACIÓN: solo cuenta si la sección se mantiene 350 ms. Un fling rápido o un layout que aún se acomoda no gasta rotaciones.
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!candidate || candidate === active) return;
      const first = !active || !armed;
      active = candidate;
      if (!first) rotateNow();
    }, 350);
  }, { rootMargin: '-40% 0px -40% 0px' });
  document.querySelectorAll('main > section[id], #blocks').forEach(s => io.observe(s));
  new MutationObserver(() => document.querySelectorAll('#blocks > section').forEach(s => io.observe(s))).observe($('#blocks') || document.body, { childList: true });
}

/** Mostrar/ocultar la fila rotativa según haya filtros del catálogo activos (la dispara js/catalog.js). */
document.addEventListener('catalog:filter', e => {
  const top = $('#rotRow');
  if (!top) return;
  const rot = [...rotators].find(x => x.el === top);
  top.dataset.filtered = e.detail.active ? '1' : '';
  if (e.detail.active) { unobserveTracks(top); top.innerHTML = ''; top.hidden = true; }      // con filtros no hay fila rotativa (ni tarjetas ocultas en el DOM)
  else if (rot) paint(rot);
});
