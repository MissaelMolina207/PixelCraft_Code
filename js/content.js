// js/content.js — Contenido dinámico de la tienda: botones y insignias del hero, barra de cupos, valor y proceso.
// Fuente: /api/site (editable en /admin → Sitio, con cupos reales). Si falla (p. ej. `npm run static`): data/content.json + data/site.json.
import { $, getJSON } from './utils.js';
import { store } from './store.js';
import { el } from './dom.js';
import { icon } from './icons.js';
import { renderBlocks } from './blocks.js';

export async function loadSite() {
  // ?preview=<id de campaña>: el admin ve una temporada apagada tal como se verá (el servidor solo lo concede con sesión de admin)
  const preview = new URLSearchParams(location.search).get('preview') || '';
  try {
    const r = await fetch('/api/site' + (preview ? `?preview=${encodeURIComponent(preview)}` : ''));
    if (!r.ok) throw new Error(String(r.status));
    return await r.json();
  } catch {
    const content = await getJSON('data/content.json');
    const total = content.capacity.total, used = store.site?.slots?.used ?? 0;
    return { content, capacity: { total, used, available: Math.max(0, total - used), pct: total ? Math.min(100, Math.round((used / total) * 100)) : 0, source: 'static' }, season: null, blocks: [], preview: false };
  }
}

function renderActions(actions) {
  $('#heroActions')?.replaceChildren(...actions.map((a, i) => {
    const cls = `btn ${a.style === 'ghost' ? 'ghost' : 'red'}${i === 0 && a.style !== 'ghost' ? ' pulse' : ''}`;
    if (a.kind === 'studio') return el('a', { class: cls, href: '#estudio', 'data-open-studio': '' }, a.label);
    const external = a.href.startsWith('https://');
    return el('a', { class: cls, href: a.href, ...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {}) }, a.label);
  }));
}

const renderBadges = badges => $('#heroBadges')?.replaceChildren(...badges.map(b => el('li', {}, icon(b.icon, 18), el('span', {}, b.text))));

/** Barra de cupos. Es un dato REAL: disponibles = total − órdenes activas del taller (ver api/site.js). */
function renderCapacity(label, cap) {
  const box = $('#capacity');
  if (box) {
    box.hidden = cap.total <= 0;
    if (cap.total > 0) {
      $('#capLabel').textContent = label;
      $('#capTxt').textContent = cap.available > 0 ? `${cap.available} de ${cap.total} disponibles` : 'Sin cupos esta semana';
      $('#capBar i').style.width = `${cap.pct}%`;
      $('#capBar').setAttribute('aria-valuenow', String(cap.pct));
      box.classList.toggle('hot', cap.pct >= 70);
      box.dataset.state = cap.available <= 0 ? 'none' : cap.pct >= 70 ? 'low' : 'ok';
      $('#capNote').textContent = cap.available <= 0 ? 'Cotiza y te decimos la siguiente fecha de producción disponible.'
        : cap.pct >= 70 ? 'Quedan pocos cupos: cotiza ahora para apartar el tuyo.' : 'Se actualiza con los pedidos reales del taller.';
    }
  }
  // Otros módulos (p. ej. el Estudio IA) se suscriben a este evento: se pintan solos cuando cambian los cupos.
  document.dispatchEvent(new CustomEvent('capacity:change', { detail: { label, ...cap } }));
}

/**
 * Cupos en vivo sin recargar: consulta /api/site cada minuto (y al volver a la pestaña) y repinta solo si algo cambió.
 * En modo estático (sin API) o con ?preview no hay nada que consultar.
 */
export function watchCapacity(every = 60_000) {
  if (new URLSearchParams(location.search).get('preview')) return;
  const tick = async () => {
    if (document.hidden || store.capacity?.source === 'static') return;
    try {
      const r = await fetch('/api/site');
      if (!r.ok) return;
      const { capacity, content } = await r.json();
      if (!capacity) return;
      const label = capacity.label || content?.capacity?.label || store.content?.capacity?.label;
      const prev = store.capacity || {};
      if (['total', 'used', 'available'].every(k => prev[k] === capacity[k]) && prev.label === capacity.label) return;
      store.capacity = capacity;
      renderCapacity(label, capacity);
    } catch { /* sin red: se conserva lo que ya se ve */ }
  };
  setInterval(tick, every);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
}

function renderValue(v) {
  $('#valueTitle').textContent = v.title;
  const lead = $('#valueLead'); lead.textContent = v.lead; lead.hidden = !v.lead;
  const grid = $('#valueGrid');
  grid.dataset.count = String(v.items.length);
  grid.replaceChildren(...v.items.map(it => el('article', { class: 'value-card' },
    it.stat ? el('span', { class: 'value-stat' }, it.stat) : null,
    el('span', { class: 'icon-tile' }, icon(it.icon, 24)), el('h3', {}, it.title), el('p', {}, it.text))));
}

function renderProcess(p) {
  $('#processTitle').textContent = p.title;
  const lead = $('#processLead'); lead.textContent = p.lead; lead.hidden = !p.lead;
  $('#processSteps').replaceChildren(...p.steps.map(s => el('li', { class: 'process-step' },
    el('span', { class: 'step-num', 'aria-hidden': 'true' }), el('h3', {}, s.title), s.badge ? el('span', { class: 'step-badge' }, s.badge) : null, el('span', { class: 'icon-tile' }, icon(s.icon, 20)), el('p', {}, s.text))));
}

/** Identidad gráfica de la temporada: <html data-season="…"> (css/seasons.css) + caché para que la próxima visita no parpadee. */
function applySeason(season, preview) {
  const root = document.documentElement;
  if (season?.theme) root.dataset.season = season.theme; else delete root.dataset.season;
  if (preview) return;                                        // una vista previa NUNCA se guarda como la temporada "real" del visitante
  try { season?.theme ? localStorage.setItem('pc-season', season.theme) : localStorage.removeItem('pc-season'); } catch { /* sin storage */ }
}

/** Barra de anuncio de la campaña (se puede cerrar; se recuerda por sesión). */
function renderAnnounce(season) {
  const box = $('#announce');
  if (!box) return;
  const a = season?.announce;
  let closed = false;
  try { closed = sessionStorage.getItem('pc-announce-x') === season?.id; } catch { /* idem */ }
  if (!a?.text || closed) return box.replaceChildren();
  const link = /^(#[\w-]+|[a-z0-9._-]+\.html(#[\w-]+)?|https:\/\/[^\s"'<>]+)$/i.test(a.href || '') ? a.href : '';
  const text = link ? el('a', { href: link, ...(link.startsWith('https://') ? { target: '_blank', rel: 'noopener' } : {}) }, a.text) : el('span', {}, a.text);
  box.replaceChildren(el('div', { class: 'announce-bar', role: 'region', 'aria-label': `Aviso: ${season.name}` }, text,
    el('button', { class: 'announce-x', type: 'button', 'aria-label': 'Cerrar el aviso', onclick: () => { try { sessionStorage.setItem('pc-announce-x', season.id); } catch { /* idem */ } box.replaceChildren(); } }, icon('close', 16))));
}

function renderPreview(season, preview) {
  document.querySelector('.preview-ribbon')?.remove();
  const wanted = new URLSearchParams(location.search).get('preview');
  if (!wanted) return;
  document.body.append(el('div', { class: 'preview-ribbon', role: 'status' }, preview && season ? `Vista previa: ${season.name}. Solo la ves tú (sesión de admin).` : 'Vista previa no disponible: inicia sesión en /admin y vuelve a abrir el enlace.'));
}

export function renderSite({ content, capacity, season = null, blocks = [], preview = false }) {
  store.content = content;
  store.capacity = capacity;
  renderActions(content.hero.actions);
  renderBadges(content.badges);
  applySeason(season, preview);
  renderAnnounce(season);
  renderPreview(season, preview);
  renderCapacity(capacity.label || content.capacity.label, capacity);
  renderValue(content.value);
  renderProcess(content.process);
  renderBlocks(blocks);
  document.dispatchEvent(new CustomEvent('content:ready', { detail: { ...content, season } }));
}
