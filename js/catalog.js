// js/catalog.js — Catálogo: chips de categoría en UNA línea + filas de carruseles + vista expandida inline.
//
// Comportamiento pedido:
//   • "Todo el catálogo": todas las categorías principales, en una sola línea.
//   • Al elegir una categoría: su botón pasa a ser el PRIMERO de la izquierda y, pegadas a él, aparecen sus
//     subcategorías con icono. Las demás categorías quedan a la derecha de un separador (para poder cambiar o volver).
//
// Técnica FLIP (First, Last, Invert, Play) — la forma barata de animar un reordenamiento:
//   1) First : mide dónde está cada chip ANTES de reordenar.
//   2) Last  : reordena el DOM y mide dónde quedó cada uno.
//   3) Invert: con `transform` lo regresas visualmente a donde estaba (parece que no se movió).
//   4) Play  : animas el transform hasta 0. El navegador anima SOLO transform (rápido, sin recalcular layout).
import { $, fmt, wa } from './utils.js';
import { store } from './store.js';
import { iconSvg } from './icons.js';
import { addItem, openCart } from './cart.js';
import { TECHS, techOf } from '../lib/techs.js';
import { ambitoOf } from '../lib/geofence.js';
import { check, msgFor } from './geofence.js';

// Los textos del catálogo se editan en /admin: SIEMPRE escapados antes de ir a innerHTML.
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// `icon` = nombre del registro lib/icons.js (SVG que hereda el color del tema; los emoji cambian de dibujo según el sistema).
export const SECTORS = {
  all: { name: 'Todo el Catálogo', subs: [] },
  textil: {
    name: 'Sector Textil',
    subs: [
      { id: 'playeras-camisas', name: 'Playeras y camisas', icon: 'shirt' },
      { id: 'sudaderas-hoodies', name: 'Sudaderas y hoodies', icon: 'hoodie' },
      { id: 'uniformes', name: 'Uniformes de trabajo', icon: 'tie' },
      { id: 'mandiles', name: 'Mandiles y delantales', icon: 'apron' }
    ]
  },
  promocionales: {
    name: 'Artículos Promocionales',
    subs: [
      { id: 'gorras-viseras', name: 'Gorras y viseras', icon: 'cap' },
      { id: 'bolsas-ecologicas', name: 'Bolsas ecológicas (tote)', icon: 'bag' },
      { id: 'cristaleria-tazas', name: 'Tazas y vasos', icon: 'mug' },
      { id: 'papeleria-oficina', name: 'Papelería y oficina', icon: 'notebook' },
      { id: 'llaveros-encendedores', name: 'Llaveros y encendedores', icon: 'key' }
    ]
  },
  publicidad: {
    name: 'Impresión, Corte y Publicidad',
    subs: [
      { id: 'plotter', name: 'Impresión en plotter', icon: 'plotter' },
      { id: 'sellos', name: 'Sellos', icon: 'stamp' },
      { id: 'laser', name: 'Impresión láser', icon: 'printer' },
      { id: 'senaletica', name: 'Señalética', icon: 'signpost' },
      { id: 'corte-laser', name: 'Corte láser', icon: 'bolt' },
      { id: 'grabado-laser', name: 'Grabado láser', icon: 'flame' },
      { id: 'promocionales', name: 'Promocionales', icon: 'gift' },
      { id: 'recorte-vinil', name: 'Recorte de vinil', icon: 'scissors' },
      { id: 'etiquetas', name: 'Etiquetas', icon: 'tag' },
      { id: 'tarjetas', name: 'Tarjetas de presentación', icon: 'card' }
    ]
  }
};

let activeSector = 'all';
let activeSub = '';
let scrolled = false;

// ---------------------------------------------------------------- chips
const sectorBtn = ([k, v]) =>
  `<button class="chip sector" type="button" data-sector="${k}" aria-pressed="${k === activeSector}">${esc(v.name)}</button>`;

/** Orden del DOM: [categoría elegida][sus subcategorías] | [las demás categorías]. */
function chipsMarkup() {
  const all = Object.entries(SECTORS);
  if (activeSector === 'all') return all.map(sectorBtn).join('');
  const subs = SECTORS[activeSector].subs.map(s =>
    `<button class="chip sub" type="button" data-sub="${s.id}" aria-pressed="${activeSub === s.id}">${iconSvg(s.icon, 18)}<span>${esc(s.name)}</span></button>`).join('');
  return sectorBtn([activeSector, SECTORS[activeSector]]) + subs +
    '<span class="chips-sep" aria-hidden="true"></span>' + all.filter(([k]) => k !== activeSector).map(sectorBtn).join('');
}

const visibleLeft = (el, box) => el.getBoundingClientRect().left - box.getBoundingClientRect().left;

function renderChips({ animate = false } = {}) {
  const box = $('#chips');
  if (!box) return;

  // 1) FIRST
  const first = animate ? new Map([...box.querySelectorAll('.sector')].map(b => [b.dataset.sector, visibleLeft(b, box)])) : null;

  // 2) LAST
  box.innerHTML = chipsMarkup();
  box.scrollTo({ left: 0, behavior: 'instant' });   // el elegido queda a la vista, pegado a la izquierda

  if (animate && !reduceMotion()) {
    const ease = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
    for (const b of box.querySelectorAll('.sector')) {
      const dx = (first.get(b.dataset.sector) ?? 0) - visibleLeft(b, box);
      // 3) INVERT + 4) PLAY
      if (Math.abs(dx) > 1) b.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 360, easing: ease });
    }
    // Las subcategorías entran en cascada: opacidad + un pequeño desplazamiento, con retraso escalonado
    box.querySelectorAll('.sub').forEach((b, i) =>
      b.animate([{ opacity: 0, transform: 'translateX(-14px) scale(0.94)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: 90 + i * 35, easing: ease, fill: 'backwards' }));
  }
  updateChipArrows();
}

/** Las flechas solo aparecen si hay algo que desplazar en esa dirección. */
function updateChipArrows() {
  const box = $('#chips'), prev = $('#chipsPrev'), next = $('#chipsNext');
  if (!box || !prev || !next) return;
  const max = box.scrollWidth - box.clientWidth;
  prev.hidden = max <= 2 || box.scrollLeft <= 2;
  next.hidden = max <= 2 || box.scrollLeft >= max - 2;
}

// ---------------------------------------------------------------- productos (carruseles por filas)
const ROW_SIZE = 10;                                          // máximo de productos por carrusel
const DEFAULT_ROWS = ['Diseños destacados', 'Nuevos diseños']; // si el admin no definió títulos (/admin → Sitio)

const hasWholesale = p => Number(p.pmayoreo) > 0 && Number(p.minmay) >= 2;
const discount = p => Math.max(0, Math.round((1 - p.pmayoreo / p.price) * 100));
const ls = k => { try { return JSON.parse(localStorage.getItem(k) || '[]'); } catch { return []; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin storage: no pasa nada */ } };

/** Insignias técnicas: solo las del registro lib/techs.js. */
const techBadges = p => (p.tech || []).map(techOf).filter(Boolean)
  .map(t => `<span class="tech-badge">${iconSvg(t.icon, 13)}${esc(t.label)}</span>`).join('');

/** "$89 MXN (1 pza) | $65 MXN (mayoreo 10+)". Sin mayoreo: precio + unidad. */
const priceLine = p => hasWholesale(p)
  ? `<div class="price-line"><span><b>${fmt(p.price)}</b> <small>(1 pza)</small></span><span class="sep" aria-hidden="true">|</span><span class="pw"><b>${fmt(p.pmayoreo)}</b> <small>(mayoreo ${p.minmay}+)</small></span><span class="save">-${discount(p)}%</span></div>`
  : `<div class="price-line"><span><b>${fmt(p.price)}</b> <small>${esc(p.unit) || 'pieza'}</small></span></div>`;

const media = (p, tag = '') => `<div class="card-gallery">${p.img ? `<img src="${esc(p.img)}" alt="${esc(p.name)}" loading="lazy">` : `<div class="thumb" aria-hidden="true">${esc(p.tag) || '📦'}</div>`}${(p.tech || []).length ? `<div class="tech-badges">${techBadges(p)}</div>` : ''}${tag ? `<span class="urgency-badge">${esc(tag)}</span>` : ''}</div>`;

const inCartCount = id => store.cart.filter(i => i.id === id).length;

/** El número junto a "Añadir al carrito" sigue al carrito (también al quitar una pieza desde el panel). */
function syncCartButtons() {
  document.querySelectorAll('[data-cart="stay"]').forEach(b => {
    const n = inCartCount(b.dataset.add);
    if (n) b.dataset.inCart = String(n);
    else delete b.dataset.inCart;
  });
}

/** Insignia logística (Nacional / Local) + aviso si el CP no alcanza. */
const ambitoBadge = p => `<span class="ambito-badge ${ambitoOf(p)}" title="${ambitoOf(p) === 'local' ? 'Requiere pruebas físicas en taller: cobertura por código postal' : 'Envío nacional'}">${ambitoOf(p) === 'local' ? 'Local · taller' : 'Nacional'}</span>`;
const geoNote = p => { const m = msgFor(check(p)); return m ? `<p class="geo-note" data-geo="${esc(p.id)}">${esc(m)}</p>` : ''; };

const card = (p, tag = '') => `
  <article class="card pro-card" role="listitem" data-id="${esc(p.id)}" data-open="false">
    ${media(p, tag)}
    <h3>${esc(p.name)}</h3>
    ${ambitoBadge(p)}
    ${p.specs ? `<p class="specs">${esc(p.specs)}</p>` : ''}
    ${priceLine(p)}
    ${geoNote(p)}
    <div class="card-actions">
      <button class="btn red" type="button" data-add="${esc(p.id)}" data-cart="stay" ${check(p).ok ? '' : 'disabled aria-disabled="true"'} ${inCartCount(p.id) ? `data-in-cart="${inCartCount(p.id)}"` : ''} aria-label="Añadir ${esc(p.name)} al carrito">Añadir al carrito</button>
      <button class="btn" type="button" data-detail-id="${esc(p.id)}" aria-expanded="false">Ver detalles</button>
      <button class="btn ai ai-redesign-btn" type="button" data-ai-id="${esc(p.id)}">✨ Rediseñar con el Estudio IA</button>
    </div>
  </article>`;

const arrow = (dir, label) => `<button class="cat-nav-btn cat-${dir}" type="button" aria-label="${esc(label)}" hidden>${iconSvg(dir === 'prev' ? 'chevron-l' : 'chevron-r', 20)}</button>`;

/** Una fila = título + pista con flechas + hueco para la vista expandida. */
const rowHtml = (items, i) => {
  const title = rowTitle(i);
  return `
  <section class="cat-row" data-row="${i}" aria-labelledby="rowt-${i}">
    <div class="cat-row-head"><h3 id="rowt-${i}">${esc(title)}</h3><span class="cat-row-count">${items.length} diseño${items.length === 1 ? '' : 's'}</span></div>
    <div class="row-wrap">
      ${arrow('prev', `Anteriores: ${title}`)}
      <div class="row-track" role="list" aria-label="${esc(title)}">${items.map(card).join('')}</div>
      ${arrow('next', `Siguientes: ${title}`)}
    </div>
    <div class="detail" id="detail-${i}" hidden></div>
  </section>`;
};

/** Fila de un bloque CMS (carrusel de productos destacados). Misma estructura que las del catálogo → mismo comportamiento. `tag` = etiqueta de micro-urgencia en cada tarjeta. */
export const blockRowHtml = (items, key, title, tag = '') => `
  <section class="cat-row" data-row="${esc(key)}" aria-labelledby="rowt-${esc(key)}">
    <div class="cat-row-head"><h3 id="rowt-${esc(key)}">${esc(title)}</h3></div>
    <div class="row-wrap">
      ${arrow('prev', `Anteriores: ${title}`)}
      <div class="row-track" role="list" aria-label="${esc(title)}">${items.map(p => card(p, tag)).join('')}</div>
      ${arrow('next', `Siguientes: ${title}`)}
    </div>
    <div class="detail" hidden></div>
  </section>`;

/** Título de la fila i: con filtros activos, el nombre del filtro; si no, los títulos que editas en /admin → Sitio. */
function rowTitle(i) {
  const q = $('#q')?.value.trim();
  if (q || activeSector !== 'all' || activeSub) {
    const base = q ? `Resultados para «${q}»` : activeSub ? SECTORS[activeSector].subs.find(s => s.id === activeSub)?.name : SECTORS[activeSector].name;
    return i === 0 ? base : `${base} · ${i + 1}`;
  }
  const titles = store.content?.catalog?.rows ?? DEFAULT_ROWS;
  return titles[i] || (i === 0 ? 'Diseños' : `Más diseños (${i + 1})`);
}

// ---- Orden: fijados primero (por prioridad) y el resto en aleatorio Fisher-Yates ----
const isPinned = p => p.pinned === true || Number.isFinite(p.pinOrder);
const pinRank = p => (Number.isFinite(p.pinOrder) ? p.pinOrder : Infinity);

/** Fisher-Yates sobre una copia: cada elemento sale exactamente una vez. */
export function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

let shuffled = new Map();   // id → posición aleatoria de esta vista (se reinicia al cambiar filtros/búsqueda; estable entre repintados)
function reshuffle() {
  shuffled = new Map(shuffle(store.products.filter(p => !isPinned(p))).map((p, i) => [p.id, i]));
}

function visibleProducts() {
  const q = $('#q') ? $('#q').value.trim().toLowerCase() : '';
  const list = store.products.filter(p => {
    if (p.hidden) return false;
    return (!q || p.name.toLowerCase().includes(q)) && (activeSector === 'all' || p.categoria === activeSector) && (!activeSub || p.subcategoria === activeSub);
  });
  const pins = list.filter(isPinned).sort((a, b) => pinRank(a) - pinRank(b) || store.products.indexOf(a) - store.products.indexOf(b));
  const rest = list.filter(p => !isPinned(p)).sort((a, b) => (shuffled.get(a.id) ?? 0) - (shuffled.get(b.id) ?? 0));
  return [...pins, ...rest];
}

// ---- Flechas: avanzan UNA "página" (= el ancho visible). Solo aparecen si hay algo que desplazar en esa dirección ----
function updateArrows(wrap) {
  const track = wrap?.querySelector('.row-track');
  if (!track) return;
  const max = track.scrollWidth - track.clientWidth;
  const prev = wrap.querySelector('.cat-prev'), next = wrap.querySelector('.cat-next');
  prev.hidden = max <= 2 || track.scrollLeft <= 2;
  next.hidden = max <= 2 || track.scrollLeft >= max - 2;
}
const ro = new ResizeObserver(entries => entries.forEach(en => updateArrows(en.target.closest('.row-wrap'))));
export const unobserveTracks = root => root.querySelectorAll('.row-track').forEach(t => ro.unobserve(t));
export const observeTracks = root => root.querySelectorAll('.row-track').forEach(t => { ro.observe(t); updateArrows(t.closest('.row-wrap')); });

function scrollRow(btn) {
  const track = btn.closest('.row-wrap').querySelector('.row-track');
  const gap = parseFloat(getComputedStyle(track).columnGap) || 14;
  track.scrollBy({ left: (btn.classList.contains('cat-next') ? 1 : -1) * (track.clientWidth + gap), behavior: reduceMotion() ? 'auto' : 'smooth' });
}

function renderRows() {
  const rows = $('#rows');
  if (!rows) return;
  if (open && rows.contains(open.row)) open = null;
  rows.querySelectorAll('.row-track').forEach(t => ro.unobserve(t));   // solo las pistas de ESTE contenedor (los bloques CMS tienen las suyas)
  const list = visibleProducts();
  if (!list.length) {
    rows.innerHTML = '<p class="spec-empty" style="text-align:center;padding:20px">No encontramos productos con esos filtros. Escríbenos y lo fabricamos a la medida.</p>';
    return;
  }
  const chunks = [];
  for (let i = 0; i < list.length; i += ROW_SIZE) chunks.push(list.slice(i, i + ROW_SIZE));   // >10 productos → fila nueva, sola
  rows.innerHTML = chunks.map((items, i) => rowHtml(items, i)).join('');
  observeTracks(rows);
}

// ---- Relacionados / "inspirados en tus búsquedas": puntaje por parecido + lo que escribiste en el buscador + lo que ya viste ----
function related(p) {
  const recent = ls('pc-recent'), queries = ls('pc-queries');
  const byId = Object.fromEntries(store.products.map(x => [x.id, x]));
  const seenCats = new Set(recent.map(id => byId[id]?.categoria).filter(Boolean));
  return store.products.filter(x => !x.hidden && x.id !== p.id)
    .map((x, i) => {
      let s = 0;
      if (p.subcategoria && x.subcategoria === p.subcategoria) s += 3;
      if (p.categoria && x.categoria === p.categoria) s += 2;
      if (p.tech?.some(t => x.tech?.includes(t))) s += 2;
      if (p.cat === x.cat) s += 1;
      const name = x.name.toLowerCase();
      if (queries.some(q => q.split(/\s+/).some(w => w.length > 2 && name.includes(w)))) s += 2;   // coincide con algo que buscaste
      if (x.categoria && seenCats.has(x.categoria)) s += 1;                                          // de una categoría que has visitado
      if (recent.includes(x.id)) s -= 1;                                                             // ya lo viste: sube lo nuevo
      return { x, s, i };
    })
    .sort((a, b) => b.s - a.s || a.i - b.i).slice(0, ROW_SIZE).map(o => o.x);
}
const touchRecent = id => lsSet('pc-recent', [id, ...ls('pc-recent').filter(x => x !== id)].slice(0, 8));
const rememberQuery = q => { q = q.trim().toLowerCase(); if (q.length >= 3) lsSet('pc-queries', [q, ...ls('pc-queries').filter(x => x !== q)].slice(0, 5)); };

// ---- Vista expandida inline ----
let open = null;   // { id, row, trigger }
let escBound = false;

function detailHtml(p) {
  const lines = (p.ficha || '').split('\n').filter(Boolean).map(l => {
    const i = l.indexOf(':');
    return i > 0 && i < 40 ? `<li><span class="k">${esc(l.slice(0, i))}</span><span class="v">${esc(l.slice(i + 1).trim())}</span></li>` : `<li class="plain">${esc(l)}</li>`;
  }).join('');
  const rel = related(p);
  return `
  <div class="detail-inner"><div class="detail-card" role="region" aria-labelledby="dt-${esc(p.id)}">
    <button class="icon-btn detail-close" type="button" data-detail-close aria-label="Cerrar el detalle">${iconSvg('close', 20)}</button>
    <div class="detail-media">${media(p)}</div>
    <div class="detail-info">
      <h3 id="dt-${esc(p.id)}" tabindex="-1">${esc(p.name)}</h3>
      ${ambitoBadge(p)}
      ${p.specs ? `<p class="detail-lead">${esc(p.specs)}</p>` : ''}
      ${geoNote(p)}
      <table class="price-table"><caption class="sr-only">Precios</caption>
        <tr><th scope="row">1 pieza</th><td>${fmt(p.price)}</td></tr>
        ${hasWholesale(p) ? `<tr class="ws"><th scope="row">Mayoreo (${p.minmay}+ piezas)</th><td>${fmt(p.pmayoreo)} <small>(-${discount(p)}%)</small></td></tr>` : ''}
      </table>
      ${p.tolerancia ? `<p class="tolerance"><b>Tolerancia:</b> ${esc(p.tolerancia)}</p>` : ''}
      ${lines ? `<ul class="spec-list" aria-label="Especificaciones técnicas">${lines}</ul>`
              : '<p class="spec-empty">Las especificaciones técnicas y tolerancias de este producto se confirman al cotizar (la revisión de archivo es gratis).</p>'}
      <div class="detail-actions">
        <button class="btn ai" type="button" data-ai-id="${esc(p.id)}">✨ Rediseñar con el Estudio IA</button>
        <button class="btn red" type="button" data-add="${esc(p.id)}" ${check(p).ok ? '' : 'disabled aria-disabled="true"'}>Comprar muestra directa</button>
        <a class="btn" target="_blank" rel="noopener" href="${wa(store.site.whatsapp, 'Hola PixelCraft, quiero cotizar: ' + p.name)}">Cotizar por WhatsApp</a>
      </div>
    </div>
    <div class="detail-related">
      <h4>Productos relacionados o inspirados en tus búsquedas</h4>
      <div class="row-wrap">${arrow('prev', 'Relacionados anteriores')}<div class="row-track" role="list" aria-label="Productos relacionados">${rel.map(card).join('')}</div>${arrow('next', 'Relacionados siguientes')}</div>
    </div>
  </div></div>`;
}

function closeDetail({ restoreFocus = true } = {}) {
  if (!open) return;
  const { row, trigger } = open;
  open = null;
  const d = row.querySelector('.detail');
  d.classList.remove('open');
  row.querySelectorAll('.pro-card[data-open="true"]').forEach(c => { c.dataset.open = 'false'; c.querySelector('[data-detail-id]')?.setAttribute('aria-expanded', 'false'); });
  const done = () => { if (!open || open.row !== row) { d.hidden = true; d.innerHTML = ''; } };
  reduceMotion() ? done() : setTimeout(done, 420);
  if (restoreFocus && trigger && document.contains(trigger)) trigger.focus({ preventScroll: true });
}

function openDetail(id, row, trigger) {
  const p = store.products.find(x => x.id === id);
  if (!p) return;
  if (open && open.row !== row) closeDetail({ restoreFocus: false });   // una sola vista abierta a la vez
  const d = row.querySelector('.detail');
  d.innerHTML = detailHtml(p);
  d.hidden = false;
  open = { id, row, trigger: trigger || open?.trigger };
  row.querySelectorAll(':scope > .row-wrap .pro-card').forEach(c => {
    const on = c.dataset.id === id;
    c.dataset.open = String(on);
    c.querySelector('[data-detail-id]')?.setAttribute('aria-expanded', String(on));
  });
  touchRecent(id);
  observeTracks(d);
  requestAnimationFrame(() => d.classList.add('open'));          // 2 pasos: primero existe (alto 0), luego crece
  d.querySelector('h3').focus({ preventScroll: true });
  setTimeout(() => d.scrollIntoView({ block: 'nearest', behavior: reduceMotion() ? 'auto' : 'smooth' }), 80);
}

/** "Rediseñar con el Estudio IA": manda imagen + concepto del producto a la burbuja (js/studio.js lo recibe). */
function redesign(id) {
  const p = store.products.find(x => x.id === id);
  if (!p) return;
  const techs = (p.tech || []).map(techOf).filter(Boolean).map(t => t.label);
  document.dispatchEvent(new CustomEvent('studio:open', { detail: {
    product: { id: p.id, name: p.name, techs, specs: p.specs || '', categoria: p.categoria || '' },
    image: p.img || '',
    prompt: `Rediseña «${p.name}»${techs.length ? ` (${techs.join(' / ')})` : ''}${p.specs ? `: ${p.specs}` : ''}. Mantén el tipo de producto y propón un diseño nuevo, moderno y comercial.`
  } }));
}

/**
 * Delegación de eventos para un contenedor de filas (el catálogo `#rows` y los bloques CMS `#blocks`).
 * Un solo listener por contenedor: sirve para tarjetas que se vuelven a crear en cada render.
 */
export function bindRows(rows) {
  if (!rows || rows.dataset.bound) return;
  rows.dataset.bound = '1';
  // El scroll NO burbujea: se escucha en fase de captura para actualizar las flechas de CUALQUIER pista (filas y relacionados).
  rows.addEventListener('scroll', e => { if (e.target.classList?.contains('row-track')) updateArrows(e.target.closest('.row-wrap')); }, { capture: true, passive: true });
  rows.addEventListener('click', e => {
    const t = e.target;
    const nav = t.closest('.cat-nav-btn');
    if (nav) return scrollRow(nav);
    const add = t.closest('[data-add]');
    if (add) {   // Solo viaja el id: el servidor recalcula el precio al cobrar.
      const p = store.products.find(x => x.id === add.dataset.add);
      // Desde la tarjeta el carrito se queda cerrado: se pueden ir sumando varios productos y comprar después.
      if (p && check(p).ok) { addItem({ id: p.id, name: p.name, price: p.price, img: p.img || '' }); if (add.dataset.cart !== 'stay') openCart(); }
      return;
    }
    const ai = t.closest('[data-ai-id]');
    if (ai) return redesign(ai.dataset.aiId);
    if (t.closest('[data-detail-close]')) return closeDetail();
    const btn = t.closest('[data-detail-id]');
    const cardEl = t.closest('.pro-card');
    if (btn || (cardEl && !t.closest('a, button'))) {         // clic en el botón O en cualquier parte "muerta" de la tarjeta
      const id = (btn || cardEl.querySelector('[data-detail-id]')).dataset.detailId;
      const trigger = btn || cardEl.querySelector('[data-detail-id]');
      const row = (btn || cardEl).closest('.cat-row');
      const inRelated = !!(btn || cardEl).closest('.detail');
      if (!inRelated && open && open.id === id && open.row === row) closeDetail();   // segundo clic = cerrar
      else openDetail(id, row, trigger);
    }
  });
  if (!escBound) { escBound = true; document.addEventListener('keydown', e => { if (e.key === 'Escape' && open && !document.body.classList.contains('no-scroll')) closeDetail(); }); }
}

/** Rotación inteligente (js/rotation.js): vuelve a barajar las filas. Se llama con el catálogo FUERA de pantalla; no toca nada si hay un detalle abierto. */
export function rotateCatalog() {
  if (open) return;
  reshuffle();
  renderRows();
}

// ---------------------------------------------------------------- arranque
export function initCatalog() {
  reshuffle();
  renderChips();
  renderRows();

  const box = $('#chips');
  if (box) {
    // Delegación de eventos: UN solo listener para todos los chips (incluidos los que se vuelven a crear en cada render).
    box.addEventListener('click', e => {
      const sec = e.target.closest('[data-sector]');
      const sub = e.target.closest('[data-sub]');
      if (sec) {
        activeSector = sec.dataset.sector;
        activeSub = '';
        renderChips({ animate: true });
        reshuffle();
        renderRows();
        $('#chips [data-sector]')?.focus({ preventScroll: true });   // el foco sigue al botón (ahora es el primero)
      } else if (sub) {
        activeSub = activeSub === sub.dataset.sub ? '' : sub.dataset.sub; // segundo clic = quitar el filtro
        box.querySelectorAll('.sub').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sub === activeSub)));
        reshuffle();
        renderRows();
      }
    });
    box.addEventListener('scroll', updateChipArrows, { passive: true });
    new ResizeObserver(updateChipArrows).observe(box);
    $('#chipsPrev')?.addEventListener('click', () => box.scrollBy({ left: -box.clientWidth * 0.7, behavior: 'smooth' }));
    $('#chipsNext')?.addEventListener('click', () => box.scrollBy({ left: box.clientWidth * 0.7, behavior: 'smooth' }));
  }

  bindRows($('#rows'));
  document.addEventListener('cart:change', syncCartButtons);
  document.addEventListener('cp:change', () => { if (!open) renderRows(); });   // con un detalle abierto no se repinta (se perdería); se actualiza al cerrarlo
  // Los títulos de las filas pueden llegar después (red): se actualizan sin repintar las tarjetas
  document.addEventListener('content:ready', () => document.querySelectorAll('.cat-row').forEach((r, i) => { r.querySelector('.cat-row-head h3').textContent = rowTitle(i); }));

  const search = $('#q');
  if (search) {
    let t;
    search.addEventListener('input', () => {
      if (!scrolled) { $('#catalogo')?.scrollIntoView(); scrolled = true; }
      renderRows();
      clearTimeout(t);
      t = setTimeout(() => rememberQuery(search.value), 900);   // lo que buscas alimenta los "relacionados"
    });
  }
}
