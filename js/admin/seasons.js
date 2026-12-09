// js/admin/seasons.js — MOTOR DE TEMPORADAS: campañas que cambian la identidad gráfica, los bloques, los cupos y el humor de la IA.
// Una campaña puede ser Automática (por fechas, con repetición anual), Encendida o Apagada. Gana la PRIMERA de la lista que esté activa (prioridad = orden).
// Cada cambio se guarda de inmediato; el servidor valida todo (lib/cms.js). «Vista previa» abre la tienda con esa campaña aunque esté apagada (solo con tu sesión).
import { api } from './api.js';
import { el, field, select, modal, confirmBox, toast, badge } from './ui.js';
import { activeCampaign, inWindow, todayMX, THEMES, THEME_LABEL } from '../../lib/cms-core.js';

const SWATCH = { '': ['#cd0000'], muertos: ['#c2410c', '#fdba74'], halloween: ['#6d28d9', '#fb923c'], navidad: ['#b91c1c', '#166534', '#fcd34d'], 'nuevo-ano': ['#e0a81b', '#14110a'] };
const MODES = [['auto', 'Automática (por fechas)'], ['on', 'Encendida siempre'], ['off', 'Apagada']];
const rid = () => Math.random().toString(36).slice(2, 8);
const swatch = theme => el('span', { class: 'adm-swatch', 'aria-hidden': 'true' }, (SWATCH[theme] || SWATCH['']).map(c => el('i', { style: `background:${c}` })));
const lines = t => t.split('\n').map(s => s.trim()).filter(Boolean);

export async function renderSeasons(root) {
  let campaigns = (await api('settings', { query: { key: 'campaigns' } })).value;
  const today = todayMX();

  async function persist(next, okMsg = 'Guardado') {
    await api('settings', { method: 'PUT', query: { key: 'campaigns' }, body: { value: next } });
    campaigns = (await api('settings', { query: { key: 'campaigns' } })).value;
    toast(okMsg);
    draw();
  }
  const guarded = fn => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message); draw(); } };
  const move = guarded(async (i, d) => { const n = [...campaigns]; [n[i], n[i + d]] = [n[i + d], n[i]]; await persist(n, 'Prioridad guardada'); });
  const remove = guarded(async i => { if (await confirmBox(`¿Borrar la campaña «${campaigns[i].name}»? Los bloques ligados a ella quedarán siempre visibles.`, { ok: 'Borrar', danger: true })) await persist(campaigns.filter((_, k) => k !== i), 'Campaña borrada'); });
  const duplicate = guarded(async i => { const c = structuredClone(campaigns[i]); c.id = `c-${rid()}`; c.name = `${c.name} (copia)`.slice(0, 40); c.mode = 'off'; const n = [...campaigns]; n.splice(i + 1, 0, c); await persist(n, 'Campaña duplicada'); });
  const setMode = guarded(async (i, mode) => { const n = structuredClone(campaigns); n[i].mode = mode; await persist(n, 'Modo guardado'); });

  function status(c, active) {
    if (active && active.id === c.id) return badge('Activa ahora', 'ok');
    if (c.mode === 'off') return badge('Apagada', 'plain');
    if (c.mode === 'on') return badge('Encendida (hay otra con mayor prioridad)', 'warn');
    return inWindow(c, today) ? badge('En fechas (otra campaña tiene prioridad)', 'warn') : badge(`Programada ${c.start || '—'} → ${c.end || '—'}${c.yearly ? ' · cada año' : ''}`, 'info');
  }

  function edit(i) {
    const isNew = i < 0;
    const c = isNew ? { id: `c-${rid()}`, name: '', theme: '', mode: 'off', yearly: true, start: '', end: '', announce: { text: '', href: '' }, capacity: { label: '', total: 0 }, urgency: [], ai: { mode: 'mix', tips: [], ads: [], recs: [], jokes: [] } } : structuredClone(campaigns[i]);
    const m = modal(isNew ? 'Nueva campaña' : `Editar: ${c.name}`, { wide: true });
    const f = {
      name: el('input', { type: 'text', maxlength: '40', value: c.name, placeholder: 'Halloween, Navidad, Buen Fin…' }),
      theme: select(THEMES.map(t => [t, THEME_LABEL[t]]), c.theme), mode: select(MODES, c.mode),
      yearly: el('input', { type: 'checkbox', checked: !!c.yearly }), start: el('input', { type: 'date', value: c.start }), end: el('input', { type: 'date', value: c.end }),
      aText: el('input', { type: 'text', maxlength: '140', value: c.announce.text, placeholder: '🎃 Colección limitada de terror…' }), aHref: el('input', { type: 'text', maxlength: '300', value: c.announce.href, placeholder: '#catalogo · https://…' }),
      capLabel: el('input', { type: 'text', maxlength: '90', value: c.capacity.label, placeholder: 'Cupos para entregas antes de Halloween' }), capTotal: el('input', { type: 'number', min: '0', max: '500', value: c.capacity.total }),
      urgency: el('textarea', { rows: 3, value: c.urgency.join('\n'), placeholder: 'Una por línea (máx. 4)\nEdición Limitada\nEntregas pre-Navidad' }),
      aiMode: select([['mix', 'Mezclar con los avisos normales (≈60 % de temporada)'], ['only', 'Solo avisos de temporada']], c.ai.mode),
      tips: el('textarea', { rows: 5, value: c.ai.tips.join('\n') }), ads: el('textarea', { rows: 5, value: c.ai.ads.join('\n') }), recs: el('textarea', { rows: 5, value: c.ai.recs.join('\n') }), jokes: el('textarea', { rows: 5, value: c.ai.jokes.join('\n') })
    };
    const err = el('p', { class: 'adm-error', role: 'alert', hidden: true });
    const btn = el('button', { class: 'btn red', type: 'button' }, 'Guardar campaña');
    btn.addEventListener('click', async () => {
      btn.disabled = true; err.hidden = true;
      try {
        const next = { ...c, name: f.name.value, theme: f.theme.value, mode: f.mode.value, yearly: f.yearly.checked, start: f.start.value, end: f.end.value,
          announce: { text: f.aText.value, href: f.aHref.value }, capacity: { label: f.capLabel.value, total: f.capTotal.value }, urgency: lines(f.urgency.value),
          ai: { mode: f.aiMode.value, tips: lines(f.tips.value), ads: lines(f.ads.value), recs: lines(f.recs.value), jokes: lines(f.jokes.value) } };
        const list = structuredClone(campaigns); isNew ? list.push(next) : (list[i] = next);
        await persist(list, 'Campaña guardada'); m.close();
      } catch (e) { err.textContent = e.message; err.hidden = false; btn.disabled = false; }
    });
    const sec = (title, ...kids) => el('fieldset', { class: 'adm-fs' }, el('legend', {}, title), ...kids);
    m.body.append(
      sec('Identidad y fechas', el('div', { class: 'adm-grid' }, field('Nombre de la campaña', f.name), field('Identidad gráfica (tema)', f.theme), field('Modo', f.mode),
        el('label', { class: 'adm-check' }, f.yearly, el('span', {}, 'Repetir cada año (solo cuenta mes y día)')), field('Inicio', f.start), field('Fin', f.end))),
      sec('Anuncio y urgencia', el('div', { class: 'adm-grid' }, field('Texto de la barra de anuncio (arriba de todo)', f.aText, 'span2'), field('Enlace del anuncio', f.aHref, 'span2'),
        field('Cupos de la campaña (0 = usa el global)', f.capTotal), field('Etiqueta de la barra de cupos', f.capLabel), field('Etiquetas de micro-urgencia', f.urgency, 'span2')),
        el('p', { class: 'adm-hint' }, 'Los cupos se descuentan con tus órdenes REALES en el taller (Por asignar, En taller, Control de calidad): «Cupos para entregas antes de Halloween: 4 de 15 disponibles». Las etiquetas de urgencia se muestran en el anuncio y puedes usarlas también en los bloques de esta campaña.')),
      sec('Personalidad estacional de la IA', field('¿Cómo se usa?', f.aiMode), el('div', { class: 'adm-grid' }, field('Tips de uso', f.tips), field('Promociones', f.ads), field('Recomendaciones', f.recs), field('Chistes', f.jokes)),
        el('p', { class: 'adm-hint' }, 'Una frase por línea (160 caracteres máx.). La burbuja del Estudio IA las mezcla con sus avisos normales mientras la campaña esté activa.')),
      err, el('div', { class: 'adm-actions' }, btn));
  }

  const box = el('div', { class: 'adm-blocks' });
  function draw() {
    const active = activeCampaign(campaigns, today);
    banner.replaceChildren(active ? el('p', { class: 'adm-hint ok' }, `Hoy (${today}) la tienda usa la identidad «${THEME_LABEL[active.theme]}» de la campaña «${active.name}».`) : el('p', { class: 'adm-hint' }, `Hoy (${today}) no hay campaña activa: la tienda usa la identidad estándar de PixelCraft.`));
    box.replaceChildren(...(campaigns.length ? campaigns.map((c, i) => el('article', { class: `adm-panel adm-block${c.mode === 'off' ? ' off' : ''}` },
      el('div', { class: 'adm-block-head' }, swatch(c.theme), el('div', {}, el('strong', {}, c.name), el('small', {}, `${THEME_LABEL[c.theme]} · ${c.capacity.total ? `${c.capacity.total} cupos` : 'cupos globales'} · ${c.ai.tips.length + c.ai.ads.length + c.ai.recs.length + c.ai.jokes.length} frases de IA`)), el('span', { class: 'adm-block-chips' }, status(c, active))),
      el('div', { class: 'adm-actions adm-block-actions' },
        (() => { const s = select(MODES, c.mode, { 'aria-label': `Modo de ${c.name}` }); s.addEventListener('change', () => setMode(i, s.value)); return s; })(),
        el('button', { class: 'btn adm-mini', type: 'button', disabled: i === 0, 'aria-label': 'Más prioridad', onclick: () => move(i, -1) }, '↑'),
        el('button', { class: 'btn adm-mini', type: 'button', disabled: i === campaigns.length - 1, 'aria-label': 'Menos prioridad', onclick: () => move(i, 1) }, '↓'),
        el('button', { class: 'btn adm-mini', type: 'button', onclick: () => edit(i) }, 'Editar'),
        el('a', { class: 'btn adm-mini', href: `index.html?preview=${encodeURIComponent(c.id)}`, target: '_blank', rel: 'noopener' }, 'Vista previa'),
        el('button', { class: 'btn adm-mini', type: 'button', onclick: () => duplicate(i) }, 'Duplicar'),
        el('button', { class: 'btn adm-mini danger', type: 'button', onclick: () => remove(i) }, 'Borrar'))))
      : [el('p', { class: 'adm-empty' }, 'No hay campañas. Crea una para cambiar la identidad de la tienda en una temporada.')]));
  }
  const banner = el('div');
  root.replaceChildren(
    el('div', { class: 'adm-toolbar' }, el('h1', {}, 'Temporadas y campañas'), el('button', { class: 'btn red', type: 'button', onclick: () => edit(-1) }, '+ Campaña')),
    el('p', { class: 'adm-hint' }, 'Alterna la identidad gráfica, los carruseles exclusivos (en Bloques), la barra de cupos y el humor de la IA para Día de Muertos, Halloween, Navidad, Año Nuevo… Vienen 4 plantillas apagadas: edítalas y pasa el modo a «Automática». Si dos campañas coinciden en fechas, gana la primera de la lista.'),
    banner, box);
  draw();
}
