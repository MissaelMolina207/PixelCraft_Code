// js/admin/blocks.js — Editor de BLOQUES CMS: carruseles de productos destacados, collages y banners.
// Se muestran en la tienda entre "Taller de verdad…" y "Cuatro pasos…". Cada cambio se guarda de inmediato: el SERVIDOR valida todo (lib/cms.js).
import { api } from './api.js';
import { el, field, select, modal, confirmBox, toast, badge } from './ui.js';

const TYPES = { carousel: 'Carrusel de productos', collage: 'Collage (retícula)', banner: 'Banner' };
const SPAN_LABEL = [['1x1', 'Cuadrada (1×1)'], ['2x1', 'Ancha (2×1)'], ['1x2', 'Alta (1×2)'], ['2x2', 'Grande (2×2)']];
const rid = () => Math.random().toString(36).slice(2, 8);

/** Vista previa de una imagen (ruta img/… o https). Si no carga, se oculta sin romper nada. */
const thumb = src => el('img', { class: 'adm-thumb', src: src || '', alt: '', loading: 'lazy', onerror: e => { e.target.style.visibility = 'hidden'; }, onload: e => { e.target.style.visibility = 'visible'; } });

export async function renderBlocks(root) {
  const [{ value: blocksSaved }, { value: campaigns }, { products }] = await Promise.all([api('settings', { query: { key: 'blocks' } }), api('settings', { query: { key: 'campaigns' } }), api('products')]);
  let blocks = blocksSaved;
  const campName = id => campaigns.find(c => c.id === id)?.name || id;
  const prodName = id => products.find(p => p.id === id)?.name || `${id} (ya no existe)`;

  async function persist(next, okMsg = 'Guardado') {
    await api('settings', { method: 'PUT', query: { key: 'blocks' }, body: { value: next } });
    blocks = (await api('settings', { query: { key: 'blocks' } })).value;   // lo que el servidor normalizó (ids, recortes…)
    toast(okMsg);
    draw();
  }
  const guarded = fn => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message); } };

  const move = guarded(async (i, d) => { const n = [...blocks]; [n[i], n[i + d]] = [n[i + d], n[i]]; await persist(n, 'Orden guardado'); });
  const toggle = guarded(async (i) => { const n = structuredClone(blocks); n[i].enabled = !n[i].enabled; await persist(n, n[i].enabled ? 'Bloque activado' : 'Bloque oculto'); });
  const remove = guarded(async (i) => { if (await confirmBox(`¿Borrar el bloque «${blocks[i].title || TYPES[blocks[i].type]}»?`, { ok: 'Borrar', danger: true })) await persist(blocks.filter((_, k) => k !== i), 'Bloque borrado'); });
  const duplicate = guarded(async (i) => { const c = structuredClone(blocks[i]); c.id = `b-${rid()}`; c.title = `${c.title || TYPES[c.type]} (copia)`; const n = [...blocks]; n.splice(i + 1, 0, c); await persist(n, 'Bloque duplicado'); });

  // ---------------------------------------------------------------- editor de un bloque
  function edit(i) {
    const isNew = i < 0;
    const type = isNew ? edit.newType : blocks[i].type;
    const b = isNew ? { id: `b-${rid()}`, type, enabled: true, campaign: '', title: '', lead: '', tag: '', products: [], tiles: [{ image: '', alt: '', title: '', text: '', href: '', badge: '', span: '1x1' }], banner: { image: '', alt: '', title: '', text: '', cta: '', href: '', align: 'left' } } : structuredClone(blocks[i]);
    b.products ||= []; b.tiles ||= []; b.banner ||= { image: '', alt: '', title: '', text: '', cta: '', href: '', align: 'left' };
    const m = modal(`${isNew ? 'Nuevo' : 'Editar'}: ${TYPES[type]}`, { wide: true });
    const f = {
      title: el('input', { type: 'text', maxlength: '80', value: b.title }), lead: el('input', { type: 'text', maxlength: '200', value: b.lead }),
      tag: el('input', { type: 'text', maxlength: '30', value: b.tag, placeholder: 'Edición Limitada · Entregas pre-Navidad…' }),
      campaign: select([['', 'Siempre visible'], ...campaigns.map(c => [c.id, `Solo cuando «${c.name}» esté activa`])], b.campaign),
      enabled: el('input', { type: 'checkbox', checked: b.enabled })
    };
    const err = el('p', { class: 'adm-error', role: 'alert', hidden: true });
    let collect;
    const typed = el('div', { class: 'adm-block-edit' });

    if (type === 'carousel') {
      const chosen = [...b.products];
      const list = el('ol', { class: 'adm-pick-list' });
      const add = select([['', 'Agregar producto…'], ...products.filter(p => !p.hidden).map(p => [p.id, `${p.name} — $${p.price}`])], '');
      const draw = () => {
        list.replaceChildren(...chosen.map((id, k) => el('li', {}, el('span', {}, prodName(id)),
          el('span', { class: 'adm-rep-btns' },
            el('button', { class: 'adm-x', type: 'button', disabled: k === 0, 'aria-label': 'Subir', onclick: () => { [chosen[k - 1], chosen[k]] = [chosen[k], chosen[k - 1]]; draw(); } }, '↑'),
            el('button', { class: 'adm-x', type: 'button', disabled: k === chosen.length - 1, 'aria-label': 'Bajar', onclick: () => { [chosen[k + 1], chosen[k]] = [chosen[k], chosen[k + 1]]; draw(); } }, '↓'),
            el('button', { class: 'adm-x', type: 'button', 'aria-label': 'Quitar', onclick: () => { chosen.splice(k, 1); draw(); } }, '✕')))));
        if (!chosen.length) list.append(el('li', { class: 'adm-empty' }, 'Sin productos: el bloque no se mostrará.'));
        [...add.options].forEach(o => { if (o.value) o.disabled = chosen.includes(o.value); });
      };
      add.addEventListener('change', () => { if (add.value && chosen.length < 20) { chosen.push(add.value); draw(); } add.value = ''; });
      draw();
      typed.append(el('p', { class: 'adm-hint' }, 'Productos destacados (máx. 20). Se muestran de 5 en 5 a ancho completo, con las mismas tarjetas del catálogo (vista expandida y botón del Estudio IA incluidos). La etiqueta de urgencia aparece sobre cada tarjeta.'), field('Productos', add), list);
      const rot = el('input', { type: 'checkbox', checked: !!b.rotate });
      typed.prepend(el('label', { class: 'adm-check span2' }, rot, el('span', {}, 'Rotación inteligente: el carrusel alterna solo entre «Mejores productos del taller», «Los más vendidos» y «Basado en los clics del cliente» (ignora la selección manual de abajo)')));
      collect = () => ({ products: chosen, rotate: rot.checked });
    }

    if (type === 'collage') {
      const tiles = b.tiles.map(t => ({ image: '', alt: '', title: '', text: '', href: '', badge: '', span: '1x1', ...t }));
      const box = el('div', { class: 'adm-tiles' });
      const draw = () => {
        box.replaceChildren(...tiles.map((t, k) => {
          const img = el('input', { type: 'text', maxlength: '300', value: t.image, placeholder: 'img/entrega-1.jpg  ó  https://…' }), pv = thumb(t.image);
          img.addEventListener('input', () => { t.image = img.value; pv.src = img.value; });
          const bind = (key, input) => { input.addEventListener('input', () => { t[key] = input.value; }); return input; };
          return el('div', { class: 'adm-rep-row adm-tile-row' }, pv,
            el('div', { class: 'adm-rep-fields' },
              field('Imagen (alta resolución)', img, 'span2'), field('Título', bind('title', el('input', { type: 'text', maxlength: '60', value: t.title }))), field('Texto', bind('text', el('input', { type: 'text', maxlength: '120', value: t.text }))),
              field('Descripción (accesibilidad)', bind('alt', el('input', { type: 'text', maxlength: '120', value: t.alt }))), field('Insignia', bind('badge', el('input', { type: 'text', maxlength: '24', value: t.badge, placeholder: 'Nuevo, -20%…' }))),
              field('Enlace (opcional)', bind('href', el('input', { type: 'text', maxlength: '300', value: t.href, placeholder: '#catalogo · https://…' }))),
              field('Tamaño en la retícula', (() => { const s = select(SPAN_LABEL, t.span); s.addEventListener('change', () => { t.span = s.value; }); return s; })())),
            el('div', { class: 'adm-rep-btns' },
              el('button', { class: 'adm-x', type: 'button', disabled: k === 0, 'aria-label': 'Subir', onclick: () => { [tiles[k - 1], tiles[k]] = [tiles[k], tiles[k - 1]]; draw(); } }, '↑'),
              el('button', { class: 'adm-x', type: 'button', disabled: k === tiles.length - 1, 'aria-label': 'Bajar', onclick: () => { [tiles[k + 1], tiles[k]] = [tiles[k], tiles[k + 1]]; draw(); } }, '↓'),
              el('button', { class: 'adm-x', type: 'button', disabled: tiles.length <= 1, 'aria-label': 'Quitar', onclick: () => { tiles.splice(k, 1); draw(); } }, '✕')));
        }), el('button', { class: 'btn', type: 'button', disabled: tiles.length >= 12, onclick: () => { tiles.push({ image: '', alt: '', title: '', text: '', href: '', badge: '', span: '1x1' }); draw(); } }, '+ Tesela'));
      };
      draw();
      typed.append(el('p', { class: 'adm-hint' }, 'Hasta 12 teselas en una retícula CSS Grid: úsala para anuncios, trabajos entregados o banners temáticos. Las imágenes se pegan como ruta del proyecto (img/…, súbelas a tu repositorio) o como enlace https://. Usa fotos grandes: se recortan para llenar la tesela.'), box);
      collect = () => ({ tiles });
    }

    if (type === 'banner') {
      const bn = { ...b.banner };
      const img = el('input', { type: 'text', maxlength: '300', value: bn.image, placeholder: 'img/banner.jpg  ó  https://…' }), pv = thumb(bn.image);
      img.addEventListener('input', () => { pv.src = img.value; });
      const fb = { alt: el('input', { type: 'text', maxlength: '120', value: bn.alt }), title: el('input', { type: 'text', maxlength: '80', value: bn.title }), text: el('textarea', { rows: 2, maxlength: '200', value: bn.text }), cta: el('input', { type: 'text', maxlength: '30', value: bn.cta, placeholder: 'Cotizar ahora' }), href: el('input', { type: 'text', maxlength: '300', value: bn.href, placeholder: '#contacto · https://…' }), align: select([['left', 'Texto a la izquierda'], ['center', 'Texto centrado']], bn.align) };
      typed.append(el('p', { class: 'adm-hint' }, 'Un anuncio grande a todo lo ancho, con texto sobre la imagen y un botón. Usa una imagen horizontal de alta resolución.'),
        el('div', { class: 'adm-tile-row' }, pv, el('div', { class: 'adm-rep-fields' }, field('Imagen', img, 'span2'), field('Descripción (accesibilidad)', fb.alt, 'span2'), field('Título del banner', fb.title), field('Alineación', fb.align), field('Texto', fb.text, 'span2'), field('Texto del botón', fb.cta), field('Enlace del botón', fb.href))));
      collect = () => ({ banner: { image: img.value, alt: fb.alt.value, title: fb.title.value, text: fb.text.value, cta: fb.cta.value, href: fb.href.value, align: fb.align.value } });
    }

    const btn = el('button', { class: 'btn red', type: 'button' }, 'Guardar bloque');
    btn.addEventListener('click', async () => {
      btn.disabled = true; err.hidden = true;
      try {
        const next = { ...b, title: f.title.value, lead: f.lead.value, tag: f.tag.value, campaign: f.campaign.value, enabled: f.enabled.checked, ...collect() };
        const list = structuredClone(blocks); isNew ? list.push(next) : (list[i] = next);
        await persist(list, 'Bloque guardado'); m.close();
      } catch (e) { err.textContent = e.message; err.hidden = false; btn.disabled = false; }
    });
    m.body.append(el('div', { class: 'adm-grid' }, field('Título', f.title), field('Etiqueta de urgencia', f.tag), field('Texto de apoyo', f.lead, 'span2'), field('¿Cuándo se muestra?', f.campaign, 'span2'),
      el('label', { class: 'adm-check span2' }, f.enabled, el('span', {}, 'Activo (si lo desmarcas, se oculta sin borrarlo)'))), typed, err, el('div', { class: 'adm-actions' }, btn));
  }

  // ---------------------------------------------------------------- lista
  const listBox = el('div', { class: 'adm-blocks' });
  function draw() {
    listBox.replaceChildren(...(blocks.length ? blocks.map((b, i) => el('article', { class: `adm-panel adm-block${b.enabled ? '' : ' off'}` },
      el('div', { class: 'adm-block-head' },
        el('span', { class: 'adm-block-n mono' }, String(i + 1)),
        el('div', {}, el('strong', {}, b.title || b.banner?.title || TYPES[b.type]),
          el('small', {}, [TYPES[b.type], b.type === 'carousel' ? `${b.products.length} producto${b.products.length === 1 ? '' : 's'}` : b.type === 'collage' ? `${b.tiles.length} tesela${b.tiles.length === 1 ? '' : 's'}` : null].filter(Boolean).join(' · '))),
        el('span', { class: 'adm-block-chips' }, b.enabled ? badge('Activo', 'ok') : badge('Oculto', 'warn'), b.campaign ? badge(`Solo: ${campName(b.campaign)}`, 'info') : badge('Siempre', 'plain'), b.tag ? badge(b.tag, 'plain') : null)),
      el('div', { class: 'adm-actions adm-block-actions' },
        el('button', { class: 'btn adm-mini', type: 'button', disabled: i === 0, 'aria-label': 'Subir bloque', onclick: () => move(i, -1) }, '↑'),
        el('button', { class: 'btn adm-mini', type: 'button', disabled: i === blocks.length - 1, 'aria-label': 'Bajar bloque', onclick: () => move(i, 1) }, '↓'),
        el('button', { class: 'btn adm-mini', type: 'button', onclick: () => edit(i) }, 'Editar'),
        el('button', { class: 'btn adm-mini', type: 'button', onclick: () => toggle(i) }, b.enabled ? 'Ocultar' : 'Activar'),
        el('button', { class: 'btn adm-mini', type: 'button', onclick: () => duplicate(i) }, 'Duplicar'),
        el('button', { class: 'btn adm-mini danger', type: 'button', onclick: () => remove(i) }, 'Borrar'))))
      : [el('p', { class: 'adm-empty' }, 'Aún no hay bloques. Crea uno: aparecerá entre «Taller de verdad…» y «Cuatro pasos…».')]));
  }
  const newBtn = type => el('button', { class: 'btn red', type: 'button', onclick: () => { edit.newType = type; edit(-1); } }, `+ ${TYPES[type]}`);
  root.replaceChildren(
    el('div', { class: 'adm-toolbar' }, el('h1', {}, 'Bloques del sitio (CMS)'), newBtn('carousel'), newBtn('collage'), newBtn('banner'), el('a', { class: 'btn', href: 'index.html#valor', target: '_blank', rel: 'noopener' }, 'Ver el sitio')),
    el('p', { class: 'adm-hint' }, 'Galerías y secciones intermedias entre «Taller de verdad…» y «Cuatro pasos…», en el orden de esta lista. Un bloque ligado a una temporada solo aparece mientras esa campaña está activa (ver Temporadas).'), listBox);
  draw();
}
