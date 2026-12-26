// js/admin/products.js — Editor del catálogo. Lo que guardas aquí lo ve el sitio (caché de borde ~1 min) y lo cobra Stripe.
import { api } from './api.js';
import { el, field, select, mobileTable, money, toast, modal, confirmBox, badge } from './ui.js';
import { COBERTURAS, COBERTURA_LABEL } from '../../lib/geo.js';
import { SECTORS } from '../catalog.js'; // una sola fuente de verdad para sectores y subsectores
import { TECHS, techOf } from '../../lib/techs.js'; // técnicas = insignias de las tarjetas (mismo registro que valida el servidor)

const CATS = [['promo', 'Promocional'], ['screen', 'Serigrafía'], ['3d', 'Impresión 3D'], ['cut', 'Corte láser'], ['ia', 'Diseño IA']];

/**
 * Cobertura geográfica: qué ciudades cuentan como «zona local». Cada producto elige su cobertura (nacional / local / internacional) en su editor;
 * la tienda filtra el catálogo EN SILENCIO según la ciudad del visitante (cabeceras de Vercel), sin preguntarle nada.
 */
function coveragePanel(cov) {
  const on = el('input', { type: 'checkbox', checked: cov.enabled !== false });
  const cities = el('textarea', { rows: 4, 'aria-label': 'Ciudades permitidas para productos locales', placeholder: 'Irapuato\nSalamanca\nAbasolo' }); cities.value = (cov.cities || []).join('\n');
  const err = el('p', { class: 'adm-error', role: 'alert', hidden: true }), summary = el('summary', {});
  const count = () => `Cobertura geográfica · ${(cov.cities || []).length} ciudad${(cov.cities || []).length === 1 ? '' : 'es'} para productos locales${cov.enabled === false ? ' · filtro APAGADO' : ''}`;
  summary.textContent = count();
  const save = el('button', { class: 'btn red', type: 'button' }, 'Guardar cobertura');
  save.addEventListener('click', async () => {
    save.disabled = true; err.hidden = true;
    try {
      await api('settings', { method: 'PUT', query: { key: 'coverage' }, body: { value: { enabled: on.checked, cities: cities.value } } });
      Object.assign(cov, (await api('settings', { query: { key: 'coverage' } })).value); cities.value = cov.cities.join('\n'); summary.textContent = count(); toast('Cobertura guardada');
    } catch (e) { err.textContent = e.message; err.hidden = false; } finally { save.disabled = false; }
  });
  return el('details', { class: 'adm-panel adm-cov' }, summary,
    el('div', { class: 'adm-cov-body' },
      el('p', { class: 'adm-hint' }, 'Cada producto se marca como Nacional (default: todo México), Local (solo las ciudades de abajo: pruebas físicas y tolerancias en taller) o Internacional (todo el mundo). El catálogo público se filtra solo por la ciudad del visitante; no se le pide nada. La ubicación por IP es aproximada (VPN, datos móviles): úsala para ordenar la oferta, no como candado.'),
      el('label', { class: 'adm-check' }, on, el('span', {}, 'Filtrar el catálogo público por ubicación del visitante')),
      field('Ciudades permitidas para productos locales (una por línea)', cities), err, el('div', { class: 'adm-actions' }, save)));
}

export async function renderProducts(root) {
  const holder = el('div', { class: 'adm-table-wrap' });
  const cov = await api('settings', { query: { key: 'coverage' } }).then(r => r.value).catch(() => ({ enabled: true, cities: [] }));
  root.replaceChildren(el('div', { class: 'adm-toolbar' }, el('h1', {}, 'Catálogo'),
    el('span', { class: 'adm-hint' }, 'Los cambios se ven en el sitio en ~1 minuto.'),
    el('button', { class: 'btn red', type: 'button', onclick: () => edit(null) }, '+ Nuevo producto')), coveragePanel(cov), holder);

  /** Posición en el catálogo + ↑ ↓. Cada 10 productos el sitio abre un carrusel nuevo: aquí decides cuáles caen en cuál. */
  const position = (p, idx, total) => el('span', { class: 'adm-order-ctl' },
    el('b', { class: 'mono', title: `Carrusel ${Math.floor(idx / 10) + 1}` }, `${idx + 1}`),
    el('button', { class: 'adm-x', type: 'button', disabled: idx === 0, 'aria-label': `Subir ${p.name}`, onclick: () => move(p, 'up') }, '↑'),
    el('button', { class: 'adm-x', type: 'button', disabled: idx === total - 1, 'aria-label': `Bajar ${p.name}`, onclick: () => move(p, 'down') }, '↓'));
  async function move(p, dir) {
    try { await api('products', { method: 'PUT', query: { id: p.id, move: dir } }); await load(); } catch (e) { toast(e.message); }
  }

  async function load() {
    const { products } = await api('products');
    holder.replaceChildren(products.length ? mobileTable(el('table', { class: 'adm-table' },
      el('thead', {}, el('tr', {}, ['Orden', '', 'Producto', 'Precio', 'Sector', 'Estado', ''].map(h => el('th', {}, h)))),
      el('tbody', {}, products.map((p, idx) => el('tr', {},
        el('td', { class: 'adm-order' }, position(p, idx, products.length)),
        el('td', {}, p.img ? el('img', { class: 'adm-thumb', src: p.img, alt: '', loading: 'lazy' }) : el('span', { class: 'adm-thumb tag' }, p.tag || '📦')),
        el('td', {}, el('strong', {}, p.name), p.cobertura ? badge(`Cobertura: ${COBERTURA_LABEL[p.cobertura]}`, 'info') : null, el('small', {}, [(p.tech || []).map(t => techOf(t)?.label).filter(Boolean).join(' · '), p.specs || p.id].filter(Boolean).join(' — '))),
        el('td', {}, money(p.price), el('small', {}, p.pmayoreo ? `mayoreo ${money(p.pmayoreo)} desde ${p.minmay}` : (p.unit || 'pieza'))),
        el('td', {}, p.categoria ? `${SECTORS[p.categoria]?.name || p.categoria}` : '—', el('small', {}, SECTORS[p.categoria]?.subs.find(s => s.id === p.subcategoria)?.name || '')),
        el('td', {}, p.hidden ? badge('Oculto', 'low') : badge('Visible', 'good')),
        el('td', { class: 'adm-row-actions' },
          el('button', { class: 'btn', type: 'button', onclick: () => edit(p) }, 'Editar'),
          el('button', { class: 'btn danger', type: 'button', onclick: async () => {
            if (!(await confirmBox(`¿Eliminar «${p.name}» del catálogo?`, { ok: 'Eliminar', danger: true }))) return;
            try { await api('products', { method: 'DELETE', query: { id: p.id } }); toast('Producto eliminado'); await load(); } catch (e) { toast(e.message); }
          } }, 'Eliminar')))))))
      : el('p', { class: 'adm-empty' }, 'El catálogo está vacío (el sitio mostrará data/products.json). Crea un producto.'));
  }

  function edit(p) {
    const isNew = !p;
    p = p || { name: '', price: 0, cat: 'promo', categoria: '', subcategoria: '', tag: '', unit: '', img: '', specs: '', hidden: false, tech: [], pmayoreo: '', minmay: '', tolerancia: '', ficha: '' };
    const m = modal(isNew ? 'Nuevo producto' : `Editar: ${p.name}`);
    const name = el('input', { type: 'text', value: p.name, maxlength: '80' });
    const price = el('input', { type: 'number', min: '0', step: '0.01', value: p.price });
    const cat = select(CATS, p.cat);
    const sector = select([['', '— Ninguno —'], ...Object.entries(SECTORS).filter(([k]) => k !== 'all').map(([k, v]) => [k, v.name])], p.categoria || '');
    const sub = select([['', '—']], '');
    const fillSubs = () => { sub.replaceChildren(el('option', { value: '' }, '—'), ...(SECTORS[sector.value]?.subs || []).map(s => el('option', { value: s.id, selected: s.id === p.subcategoria }, s.name))); };
    sector.addEventListener('change', () => { p = { ...p, subcategoria: '' }; fillSubs(); });
    fillSubs();
    const tag = el('input', { type: 'text', value: p.tag || '', maxlength: '12', placeholder: '3D, SLA, TOTE…' });
    const unit = el('input', { type: 'text', value: p.unit || '', maxlength: '30', placeholder: 'desde 10 pzs' });
    const img = el('input', { type: 'text', value: p.img || '', placeholder: 'img/producto.jpg  ó  https://…' });
    const specs = el('textarea', { rows: 3, maxlength: '400', value: p.specs || '', placeholder: 'Material, medidas, técnica de impresión… (se muestra en la tarjeta)' });
    const hidden = el('input', { type: 'checkbox', checked: !!p.hidden });
    const best = el('input', { type: 'checkbox', checked: !!p.best });
    const cobertura = select(COBERTURAS.map(c => [c, { nacional: 'Nacional · todo México (default)', local: 'Local · solo ciudades permitidas', internacional: 'Internacional · todo el mundo' }[c]]), p.cobertura || 'nacional');
    // Técnicas (máx. 3): casillas del registro lib/techs.js → insignias en la tarjeta
    const techBoxes = TECHS.map(t => ({ id: t.id, box: el('input', { type: 'checkbox', checked: (p.tech || []).includes(t.id) }), label: t.label }));
    const techGroup = el('div', { class: 'adm-checks' }, techBoxes.map(t => el('label', { class: 'adm-check' }, t.box, el('span', {}, t.label))));
    const pmayoreo = el('input', { type: 'number', min: '0', step: '0.01', value: p.pmayoreo ?? '', placeholder: 'Vacío = sin mayoreo' });
    const minmay = el('input', { type: 'number', min: '2', step: '1', value: p.minmay ?? '', placeholder: 'Ej. 10' });
    const tolerancia = el('input', { type: 'text', maxlength: '60', value: p.tolerancia || '', placeholder: 'Ej. ±0.2 mm' });
    const ficha = el('textarea', { rows: 5, maxlength: '1600', value: p.ficha || '', placeholder: 'Una por línea, formato «Dato: valor»\nMaterial: PLA+\nMedidas: 40 × 25 mm\nAcabado: mate' });
    const err = el('p', { class: 'adm-error', role: 'alert', hidden: true });
    m.body.append(
      el('div', { class: 'adm-grid' },
        field('Nombre', name, 'span2'), field('Precio (MXN)', price), field('Unidad', unit),
        field('Categoría interna', cat), field('Etiqueta de la tarjeta', tag),
        field('Sector del catálogo', sector), field('Subsector', sub),
        field('Imagen', img, 'span2'), field('Especificaciones (resumen de la tarjeta)', specs, 'span2'),
        field('Cobertura (quién ve y compra este producto)', cobertura, 'span2'),
        field('Técnicas (insignias, máx. 3)', techGroup, 'span2'),
        field('Precio mayoreo (MXN por pieza)', pmayoreo), field('Mayoreo desde (piezas)', minmay),
        field('Tolerancia', tolerancia, 'span2'), field('Ficha técnica (vista expandida)', ficha, 'span2'),
        el('label', { class: 'fld span2 check' }, best, el('span', {}, 'Mejor del taller (sale primero en «Mejores productos del taller», la rotación inteligente de la tienda)')),
        el('label', { class: 'fld span2 check' }, hidden, el('span', {}, 'Oculto en el catálogo (sigue disponible para el carrito, como "Muestra IA")'))),
      err,
      el('div', { class: 'adm-actions' }, el('button', { class: 'btn red', type: 'button', onclick: async (ev) => {
        const btn = ev.currentTarget; // currentTarget es null después de un await: se captura ANTES
        btn.disabled = true; err.hidden = true;
        const body = { cobertura: cobertura.value, best: best.checked, name: name.value, price: price.value, cat: cat.value, categoria: sector.value, subcategoria: sub.value, tag: tag.value, unit: unit.value, img: img.value, tech: techBoxes.filter(t => t.box.checked).map(t => t.id), pmayoreo: pmayoreo.value, minmay: minmay.value, tolerancia: tolerancia.value, ficha: ficha.value, specs: specs.value, hidden: hidden.checked };
        try {
          if (isNew) await api('products', { method: 'POST', body });
          else await api('products', { method: 'PUT', query: { id: p.id }, body });
          m.close(); toast('Producto guardado'); await load();
        } catch (e) { err.textContent = e.message; err.hidden = false; btn.disabled = false; }
      } }, 'Guardar')));
  }
  await load();
}
