// js/blocks.js — Bloques CMS intercalados entre "Taller de verdad…" y "Cuatro pasos…". Los editas en /admin → Bloques.
//   carousel → productos destacados (mismas tarjetas, flechas y vista expandida del catálogo), a ancho completo.
//   collage  → retícula CSS Grid de teselas (anuncios, trabajos entregados, banners temáticos).
//   banner   → un anuncio grande con texto y botón.
// TODO lo que llega de la base se escapa y las URLs de imagen se re-validan aquí (img/… o https): el servidor ya lo hizo, esto es defensa en profundidad.
import { $ } from './utils.js';
import { store } from './store.js';
import { blockRowHtml, bindRows, observeTracks, unobserveTracks } from './catalog.js';
import { mountRotator, unmountRotators } from './rotation.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const safeImg = u => (/^(https:\/\/[^\s"'<>]+|img\/[\w.\-\/]+)$/.test(u || '') ? u : '');
const safeHref = h => (/^(#[\w-]+|[a-z0-9._-]+\.html(#[\w-]+)?|https:\/\/[^\s"'<>]+)$/i.test(h || '') ? h : '');
const ext = h => (h.startsWith('https://') ? ' target="_blank" rel="noopener"' : '');

const head = (b, withTag = true) => (b.title || b.lead || (withTag && b.tag))
  ? `<div class="cms-head">${b.title ? `<h2>${esc(b.title)}</h2>` : ''}${withTag && b.tag ? `<span class="urgency-tag">${esc(b.tag)}</span>` : ''}${b.lead ? `<p>${esc(b.lead)}</p>` : ''}</div>` : '';

function carousel(b) {
  if (b.rotate) return `<section class="cms-block full" data-block="${esc(b.id)}" data-type="carousel" data-rotate="1" aria-label="${esc(b.title || 'Productos')}">${head(b, false)}<div class="rot-mount" data-title="${esc(b.title)}" data-tag="${esc(b.tag)}"></div></section>`;   // rotación inteligente: js/rotation.js llena el contenido
  const byId = Object.fromEntries(store.products.map(p => [p.id, p]));
  const items = b.products.map(id => byId[id]).filter(p => p && !p.hidden);   // un producto borrado u oculto simplemente no aparece
  if (!items.length) return '';
  return `<section class="cms-block full" data-block="${esc(b.id)}" data-type="carousel" aria-label="${esc(b.title || 'Productos destacados')}">${head(b)}${blockRowHtml(items, `blk-${b.id}`, b.title || 'Productos destacados', b.tag)}</section>`;
}

function collage(b) {
  const tiles = b.tiles.map(t => {
    const img = safeImg(t.image);
    if (!img) return '';
    const href = safeHref(t.href), tag = href ? 'a' : 'div';
    return `<${tag} class="tile" data-span="${esc(t.span)}"${href ? ` href="${esc(href)}"${ext(href)}` : ''}>
      ${t.badge ? `<span class="tile-badge">${esc(t.badge)}</span>` : ''}
      <img src="${esc(img)}" alt="${esc(t.alt || t.title)}" loading="lazy" decoding="async">
      ${t.title || t.text ? `<span class="tile-cap">${t.title ? `<b>${esc(t.title)}</b>` : ''}${t.text ? `<span>${esc(t.text)}</span>` : ''}</span>` : ''}
    </${tag}>`;
  }).join('');
  return tiles ? `<section class="cms-block full" data-block="${esc(b.id)}" data-type="collage" aria-label="${esc(b.title || 'Galería')}">${head(b)}<div class="collage">${tiles}</div></section>` : '';
}

function banner(b) {
  const x = b.banner, img = safeImg(x.image), href = safeHref(x.href);
  if (!img) return '';
  return `<section class="cms-block full" data-block="${esc(b.id)}" data-type="banner" aria-label="${esc(x.title || b.title || 'Anuncio')}">
    <div class="cms-banner" data-align="${esc(x.align)}"><img src="${esc(img)}" alt="${esc(x.alt)}" loading="lazy" decoding="async">
      <div class="cms-banner-body">${b.tag ? `<span class="urgency-tag">${esc(b.tag)}</span>` : ''}${x.title ? `<h2>${esc(x.title)}</h2>` : ''}${x.text ? `<p>${esc(x.text)}</p>` : ''}${x.cta && href ? `<a class="btn red" href="${esc(href)}"${ext(href)}>${esc(x.cta)}</a>` : ''}</div>
    </div></section>`;
}

const BUILD = { carousel, collage, banner };

/** Pinta los bloques visibles (el servidor ya filtró activos y de campaña vigente). Idempotente. */
export function renderBlocks(blocks) {
  const mount = $('#blocks');
  if (!mount) return;
  unobserveTracks(mount);
  unmountRotators(mount);
  mount.innerHTML = (blocks || []).map(b => BUILD[b.type]?.(b) ?? '').join('');
  mount.querySelectorAll('.rot-mount').forEach((m, i) => mountRotator(m, { slot: 3 + i, n: 10, variant: 'row', tag: m.dataset.tag }));
  bindRows(mount);                 // mismas tarjetas = mismo comportamiento (detalle inline, comprar, Estudio IA, flechas)
  observeTracks(mount);
}
