// js/help.js — «Ayuda y autoservicio»: sección PLEGABLE al fondo de la página (debajo de Cotización), escondida tras la palabra «Ayuda».
//  • Cualquier botón de ayuda (menú, drawer, accesos rápidos, #ayuda en la URL) la DESPLIEGA a pantalla completa y lleva hasta ella.
//  • Dentro: accesos rápidos (retícula), preguntas frecuentes por tema (acordeón nativo <details>) y una tira de productos rotativa.
// El contenido vive en data/help.json. Todo texto entra con textContent. Los mínimos salen del catálogo (siempre al día).
import { $, getJSON, wa } from './utils.js';
import { store } from './store.js';
import { iconSvg } from './icons.js';

const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) n.append(kid);
  return n;
};
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Párrafos separados por \n. */
const paragraphs = text => String(text).split('\n').map(t => el('p', {}, t));

/** Productos visibles cuya unidad empieza con «desde»: «Playera serigrafía 1 tinta — desde 12 pzs». */
function minimumsFromCatalog() {
  const rows = (store.products || []).filter(p => !p.hidden && /^desde/i.test(p.unit || ''));
  return el('div', { class: 'help-a' },
    rows.length ? el('ul', { class: 'help-min' }, rows.map(p => el('li', {}, el('span', {}, p.name), el('b', {}, p.unit))))
      : el('p', {}, 'Los mínimos dependen de cada producto: te los confirmamos al cotizar.'),
    el('p', {}, 'Para probar antes de producir hay muestra desde 1 pieza. Si necesitas menos del mínimo, escríbenos: a veces se puede.'));
}

// ---------------------------------------------------------------- plegar / desplegar
let isOpen = false;

/**
 * Despliega (o pliega) la sección. Idempotente.
 *  • `scroll`: además lleva al cliente hasta ella. Un SOLO desplazamiento, calculado con el layout ya final
 *    (dos scrollIntoView seguidos se pisan: el «smooth» conserva el destino que calculó cuando el panel aún era corto).
 *  • `jump`: acceso externo (menú, drawer, #ayuda): el panel se abre SIN animación mientras está fuera de vista y luego se desliza hasta él.
 *    Sin `jump` (clic en la barra «Ayuda»): se anima el despliegue y después se centra.
 */
export function setHelpOpen(want, { scroll = false, jump = false } = {}) {
  const panel = $('#helpPanel'), btn = $('#helpToggle');
  if (!panel || !btn) return;
  const go = () => $('#ayuda')?.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
  if (want !== isOpen) {
    isOpen = want;
    btn.setAttribute('aria-expanded', String(want));
    if (want) {
      panel.hidden = false;
      if (jump || reduceMotion()) { panel.style.transition = 'none'; panel.classList.add('open'); void panel.offsetHeight; requestAnimationFrame(() => { panel.style.transition = ''; }); }
      else requestAnimationFrame(() => panel.classList.add('open'));      // 2 pasos: primero existe (alto 0), luego crece
    } else { panel.classList.remove('open'); setTimeout(() => { if (!isOpen) panel.hidden = true; }, reduceMotion() ? 0 : 430); }
  }
  if (want && scroll) (jump || reduceMotion()) ? requestAnimationFrame(go) : setTimeout(go, 440);
}

export async function initHelp() {
  const tabs = $('#helpTabs'), body = $('#helpBody');
  if (!tabs || !body) return;
  const { groups, quick = [] } = await getJSON('data/help.json');

  const show = id => {
    [...tabs.children].forEach(b => b.setAttribute('aria-selected', String(b.dataset.id === id)));
    body.replaceChildren(...groups.filter(g => g.id === id).map(g => el('div', { class: 'help-group', role: 'tabpanel' },
      g.items.map(it => it.auto === 'minimums'
        ? el('div', { class: 'help-item' }, el('div', { class: 'help-q static' }, 'Mínimos por producto'), minimumsFromCatalog())
        : el('details', { class: 'help-item', name: `help-${id}` }, el('summary', { class: 'help-q' }, it.q), el('div', { class: 'help-a' }, paragraphs(it.a)))))));
  };
  tabs.replaceChildren(...groups.map(g => el('button', { class: 'help-tab', type: 'button', role: 'tab', 'data-id': g.id }, g.title)));
  [...tabs.children].forEach((b, i) => b.addEventListener('click', () => show(groups[i].id)));
  show(groups[0].id);

  // ---- accesos rápidos: retícula de tarjetas (enlace, tema de ayuda o abrir el Estudio IA) ----
  const grid = $('#quickGrid');
  grid?.replaceChildren(...quick.map(q => {
    const inner = [el('span', { class: 'quick-ico', innerHTML: iconSvg(q.icon || 'question', 22) }), el('b', {}, q.title), el('small', {}, q.text || '')];
    const kids = inner.map(n => (n.className === 'quick-ico' ? Object.assign(el('span', { class: 'quick-ico', 'aria-hidden': 'true' }), { innerHTML: iconSvg(q.icon || 'question', 22) }) : n));
    if (q.tab && groups.some(g => g.id === q.tab)) return el('button', { class: 'quick-card', type: 'button', onclick: () => { show(q.tab); tabs.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' }); } }, kids);
    if (q.action === 'studio') return el('a', { class: 'quick-card', href: '#estudio', 'data-open-studio': '' }, kids);
    return el('a', { class: 'quick-card', href: q.href || '#contacto' }, kids);
  }));

  const w = $('#helpWa');
  if (w && store.site?.whatsapp) w.href = wa(store.site.whatsapp, 'Hola PixelCraft, tengo una duda: ');
}

/** Cableado global (no depende del JSON): cualquier botón «Ayuda» despliega la sección. */
export function initHelpToggle() {
  $('#helpToggle')?.addEventListener('click', () => setHelpOpen(!isOpen, { scroll: !isOpen }));        // clic en la barra: despliegue animado y luego se centra
  document.addEventListener('click', e => {
    const t = e.target.closest('a[href="#ayuda"], [data-open-help]');
    if (!t) return;
    e.preventDefault();
    setHelpOpen(true, { scroll: true, jump: true });
  });
  const fromHash = () => { if (location.hash === '#ayuda') setHelpOpen(true, { scroll: true, jump: true }); };
  fromHash();
  addEventListener('hashchange', fromHash);
}
