// js/rotation.js — Motor de rotación inteligente de galerías y bloques. Sin dependencias ni red.
//
// Tres criterios ("modos") que se alternan:
//   taller   → "Mejores productos del taller": fijados del admin (pinned/pinOrder) y luego aleatorio con semilla.
//   vendidos → "Los más vendidos": campo OPCIONAL p.sales (mayor = primero). Sin ese dato, cae a "taller".
//   clics    → "Basado en tus clics recientes": categorías/subcategorías/ids que el usuario tocó (localStorage 'pc-clicks').
//
// Cuándo rota (siempre FUERA de pantalla, para que nada salte frente al usuario):
//   • al cargar la página (semilla nueva), y
//   • cada vez que una galería/carrusel sale de la vista (cambio de sección).
// El panel de recomendados de #cotizacion además alterna solo entre los 3 modos (pausa con cursor/foco/pestaña oculta).
import { $ } from './utils.js';
import { store } from './store.js';
import { blockRowHtml, bindRows, observeTracks, unobserveTracks, rotateCatalog } from './catalog.js';

export const MODES = [
  { id: 'taller', label: 'Mejores del taller', title: 'Mejores productos del taller' },
  { id: 'vendidos', label: 'Más vendidos', title: 'Los más vendidos' },
  { id: 'clics', label: 'Para ti', title: 'Basado en tus clics recientes' }
];
const CLICKS_KEY = 'pc-clicks', MAX_CLICKS = 20, ROTATE_MS = 12000;
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------------------------------------------------------- clics recientes (ligero: id + categoría, máx. 20)
const read = () => { try { return JSON.parse(localStorage.getItem(CLICKS_KEY) || '[]'); } catch { return []; } };
export const recentClicks = read;

export function trackClick(id) {
  const p = store.products.find(x => x.id === id);
  if (!p) return;
  const list = [{ id: p.id, c: p.categoria || '', s: p.subcategoria || '' }, ...read().filter(x => x.id !== id)].slice(0, MAX_CLICKS);
  try { localStorage.setItem(CLICKS_KEY, JSON.stringify(list)); } catch { /* sin storage: no pasa nada */ }
}

// ---------------------------------------------------------------- ordenamiento
let seed = Math.random();
const hash = (id, s) => { let h = 2166136261 ^ Math.floor(s * 1e9); for (const ch of id) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
const isPinned = p => p.pinned === true || Number.isFinite(p.pinOrder);
const pinRank = p => (Number.isFinite(p.pinOrder) ? p.pinOrder : 9999);
const visible = () => store.products.filter(p => !p.hidden);

/** Puntaje (mayor = antes). Empates y "ruido" vienen de la semilla: cada rotación mezcla distinto sin perder el criterio. */
function score(p, mode) {
  const noise = hash(p.id, seed);
  if (mode === 'vendidos') return (Number(p.sales) > 0 ? 1e6 + Number(p.sales) : 0) + (isPinned(p) ? 1e3 - pinRank(p) / 10 : 0) + noise;
  if (mode === 'clics') {
    const clicks = read();
    let s = 0;
    clicks.forEach((k, i) => {
      const w = 1 - i / (MAX_CLICKS + 1);                         // el clic más reciente pesa más
      if (k.id === p.id) s -= 2;                                  // ya lo tocó: sube lo nuevo (igual que related())
      if (k.s && k.s === p.subcategoria) s += 3 * w;
      if (k.c && k.c === p.categoria) s += 2 * w;
    });
    return s * 10 + noise;
  }
  return (isPinned(p) ? 1e6 - pinRank(p) : 0) + noise;           // taller
}

/** ¿Hay datos para este modo? Si no, el modo cae a "taller" en vez de mostrar algo vacío o engañoso. */
export const modeHasData = mode =>
  mode === 'vendidos' ? store.products.some(p => Number(p.sales) > 0)
  : mode === 'clics' ? read().length > 0 : true;

export function rank(list, mode) {
  const m = modeHasData(mode) ? mode : 'taller';
  return [...list].sort((a, b) => score(b, m) - score(a, m));
}

// ---------------------------------------------------------------- panel de recomendados (#cotizacion, derecha)
let current = 0, timer = 0, paused = false;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function availableModes() { return MODES.filter(m => modeHasData(m.id)); }

function renderReco(index, { animate = true } = {}) {
  const body = $('#recoBody'), tabs = $('#recoTabs');
  if (!body || !tabs) return;
  const modes = availableModes();
  current = ((index % modes.length) + modes.length) % modes.length;
  const m = modes[current];
  tabs.innerHTML = modes.map((x, i) => `<button class="reco-tab" type="button" role="tab" data-mode="${x.id}" aria-selected="${i === current}">${esc(x.label)}</button>`).join('');
  const items = rank(visible(), m.id).slice(0, 8);
  const paint = () => {
    unobserveTracks(body);
    body.innerHTML = items.length ? blockRowHtml(items, `reco-${m.id}`, m.title) : '';
    body.insertAdjacentHTML('afterbegin', `<h3 class="reco-title">${esc(m.title)}</h3>`);
    observeTracks(body);
  };
  if (animate && !reduceMotion()) {
    body.classList.add('swap');
    setTimeout(() => { paint(); body.classList.remove('swap'); }, 220);
  } else paint();
}

function schedule() {
  clearInterval(timer);
  if (reduceMotion()) return;                                      // quien pide menos movimiento no recibe rotación automática
  timer = setInterval(() => { if (!paused && !document.hidden && availableModes().length > 1) renderReco(current + 1); }, ROTATE_MS);
}

function initReco() {
  const box = $('#quoteReco');
  if (!box) return;
  bindRows(box);                                                   // mismas tarjetas = mismo comportamiento (detalle, carrito, Estudio IA)
  renderReco(0, { animate: false });
  box.addEventListener('click', e => {
    const t = e.target.closest('.reco-tab');
    if (!t) return;
    renderReco(availableModes().findIndex(m => m.id === t.dataset.mode));
    schedule();                                                    // elección manual: reinicia el reloj
  });
  box.addEventListener('mouseenter', () => { paused = true; });
  box.addEventListener('mouseleave', () => { paused = false; });
  box.addEventListener('focusin', () => { paused = true; });
  box.addEventListener('focusout', () => { paused = false; });
  schedule();
}

// ---------------------------------------------------------------- rotación al salir de pantalla
/** Reordena las tarjetas de un carrusel CMS sin volver a pintar (los listeners son delegados, así que no se pierde nada). */
function reorderBlock(section) {
  const row = section.querySelector('.cat-row');
  if (!row || row.querySelector('.detail:not([hidden])')) return;   // con el detalle abierto no se toca
  const track = row.querySelector(':scope > .row-wrap .row-track');
  if (!track) return;
  const cards = [...track.children];
  const byId = Object.fromEntries(store.products.map(p => [p.id, p]));
  const mode = availableModes()[Math.floor(hash(section.dataset.block || '', seed) * availableModes().length)].id;
  const ordered = rank(cards.map(c => byId[c.dataset.id]).filter(Boolean), mode);
  const map = new Map(cards.map(c => [c.dataset.id, c]));
  ordered.forEach(p => track.appendChild(map.get(p.id)));
  track.scrollTo({ left: 0, behavior: 'instant' });
}

function watchSections() {
  if (!('IntersectionObserver' in window)) return;
  const seen = new Set();
  const io = new IntersectionObserver(entries => {
    for (const en of entries) {
      const el = en.target;
      if (en.isIntersecting) { seen.add(el); continue; }
      if (!seen.has(el)) continue;                                 // solo cuenta si estuvo a la vista y ya salió
      seen.delete(el);
      seed = Math.random();
      if (el.id === 'catalogo') rotateCatalog();
      else if (el.dataset.type === 'carousel') reorderBlock(el);
    }
  }, { threshold: 0 });
  const attach = () => {
    const cat = $('#catalogo');
    if (cat) io.observe(cat);
    document.querySelectorAll('#blocks .cms-block[data-type="carousel"]').forEach(b => io.observe(b));
  };
  attach();
  document.addEventListener('blocks:ready', attach);               // los bloques CMS llegan después de la red
}

// ---------------------------------------------------------------- arranque
export function initRotation() {
  // Registro de clics: un solo listener delegado sobre cualquier tarjeta (catálogo, bloques, recomendados, relacionados).
  document.addEventListener('click', e => {
    const card = e.target.closest('.pro-card');
    if (card?.dataset.id) { trackClick(card.dataset.id); }
  });
  // Los CLICS ya se escribieron: el modo "Para ti" aparece/actualiza en el siguiente giro del panel.
  initReco();
  watchSections();
}
