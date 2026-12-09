// js/admin/suppliers.js — Proveedores mayoristas (B2B): ficha + catálogo de insumos (SKU, unidad, costo base).
// Estos costos se CONECTAN con las Calculadoras: allí cada costo (prenda, revelado, tinta, filamento) se vincula a un insumo de aquí.
import { api } from './api.js';
import { el, field, select, modal, confirmBox, toast, money, fdate, badge, mobileTable } from './ui.js';

const ago = iso => {
  if (!iso) return '—';
  const d = Math.floor((Date.now() - Date.parse(iso)) / 864e5);
  return d <= 0 ? 'hoy' : d === 1 ? 'ayer' : d < 31 ? `hace ${d} días` : fdate(iso);
};
/** ▲ sube (malo para tu margen) / ▼ baja (bueno) respecto al costo anterior. */
const change = it => {
  if (!it.prev_cost || it.prev_cost === it.cost) return el('span', { class: 'adm-chg' }, '—');
  const pct = ((it.cost - it.prev_cost) / it.prev_cost) * 100;
  return el('span', { class: `adm-chg ${pct > 0 ? 'up' : 'down'}`, title: `Antes ${money(it.prev_cost)}` }, `${pct > 0 ? '▲' : '▼'} ${Math.abs(pct).toFixed(1)}%`);
};

export async function renderSuppliers(root) {
  // El router monta la vista MOVIENDO los hijos de `root`: por eso se re-renderiza un nodo anfitrión estable, no `root`.
  const host = el('div');
  root.replaceChildren(host);
  let current = '';   // '' = lista de proveedores; si no, id del proveedor abierto

  async function list() {
    const { suppliers } = await api('suppliers');
    const q = el('input', { type: 'search', placeholder: 'Buscar proveedor…', 'aria-label': 'Buscar proveedor' });
    const grid = el('div', { class: 'adm-sup-grid' });
    const draw = () => {
      const t = q.value.trim().toLowerCase();
      const shown = suppliers.filter(s => !t || `${s.name} ${s.contact} ${s.email}`.toLowerCase().includes(t));
      grid.replaceChildren(...(shown.length ? shown.map(s => el('button', { class: `adm-sup-card${s.active ? '' : ' off'}`, type: 'button', onclick: () => { current = s.id; render(); } },
        el('strong', {}, s.name, s.active ? null : badge('Inactivo', 'warn')),
        el('small', {}, [s.contact, s.phone].filter(Boolean).join(' · ') || 'Sin contacto'),
        el('small', {}, `Entrega ~${s.lead_days} día${s.lead_days === 1 ? '' : 's'} · Pedido mín. ${money(s.min_order)}`),
        el('span', { class: 'adm-sup-meta' }, el('b', {}, `${s.items} insumo${s.items === 1 ? '' : 's'}`), ` · precios ${ago(s.items_updated)}`)))
        : [el('p', { class: 'adm-empty' }, suppliers.length ? 'Ningún proveedor coincide.' : 'Aún no hay proveedores. Agrega el primero: guarda su catálogo y conecta los costos a tus calculadoras.')]));
    };
    q.addEventListener('input', draw);
    draw();
    host.replaceChildren(
      el('div', { class: 'adm-toolbar' }, el('h1', {}, 'Proveedores B2B'), q, el('button', { class: 'btn red', type: 'button', onclick: () => editSupplier() }, '+ Proveedor')),
      el('p', { class: 'adm-hint' }, 'Guarda el catálogo de cada proveedor mayorista (SKU, unidad y costo base). En Calculadoras vinculas cada costo a un insumo: si el proveedor sube el precio, tus cotizaciones se actualizan solas.'),
      grid);
  }

  async function detail() {
    const { supplier: s, items } = await api('suppliers', { query: { id: current } });
    const q = el('input', { type: 'search', placeholder: 'Buscar SKU o insumo…', 'aria-label': 'Buscar insumo' });
    const holder = el('div', { class: 'adm-table-wrap' });
    const removeItem = async i => {
      if (!(await confirmBox(`¿Borrar «${i.name}»? Si alguna calculadora lo usa, su vínculo quedará roto.`, { ok: 'Borrar', danger: true }))) return;
      await api('supplier-items', { method: 'DELETE', query: { id: i.id } });
      toast('Insumo borrado');
      render();
    };
    const rowOf = i => el('tr', {},
      el('td', { class: 'mono' }, i.sku),
      el('td', {}, el('strong', {}, i.name), i.notes ? el('small', {}, i.notes) : null),
      el('td', {}, i.category || '—'), el('td', {}, i.unit),
      el('td', { class: 'mono' }, money(i.cost)), el('td', {}, change(i)), el('td', {}, ago(i.updated_at)),
      el('td', { class: 'adm-row-actions' },
        el('button', { class: 'btn adm-mini', type: 'button', onclick: () => editItem(i) }, 'Editar'),
        el('button', { class: 'btn adm-mini danger', type: 'button', onclick: () => removeItem(i) }, 'Borrar')));
    const draw = () => {
      const t = q.value.trim().toLowerCase();
      const shown = items.filter(i => !t || `${i.sku} ${i.name} ${i.category}`.toLowerCase().includes(t));
      const table = el('table', { class: 'adm-table' },
        el('thead', {}, el('tr', {}, ['SKU', 'Insumo', 'Categoría', 'Unidad', 'Costo base', 'Cambio', 'Actualizado', ''].map(h => el('th', {}, h)))),
        el('tbody', {}, shown.map(rowOf)));
      holder.replaceChildren(shown.length ? mobileTable(table)
        : el('p', { class: 'adm-empty' }, items.length ? 'Ningún insumo coincide.' : 'Este proveedor aún no tiene insumos. Agrégalos uno por uno o importa su catálogo pegando un CSV.'));
    };
    q.addEventListener('input', draw);
    draw();
    const link = (href, text) => (text ? el('a', { href, ...(href.startsWith('https') ? { target: '_blank', rel: 'noopener' } : {}) }, text) : '—');
    host.replaceChildren(
      el('div', { class: 'adm-toolbar' }, el('button', { class: 'btn', type: 'button', onclick: () => { current = ''; render(); } }, '← Proveedores'), el('h1', {}, s.name, s.active ? null : badge('Inactivo', 'warn')),
        el('button', { class: 'btn', type: 'button', onclick: () => editSupplier(s) }, 'Editar ficha'),
        el('button', { class: 'btn danger', type: 'button', onclick: async () => { if (await confirmBox(`¿Borrar a «${s.name}» y TODO su catálogo (${items.length} insumos)?`, { ok: 'Borrar todo', danger: true })) { await api('suppliers', { method: 'DELETE', query: { id: s.id } }); toast('Proveedor borrado'); current = ''; render(); } } }, 'Borrar')),
      el('section', { class: 'adm-panel adm-sup-info' },
        el('dl', {}, el('dt', {}, 'Contacto'), el('dd', {}, s.contact || '—'), el('dt', {}, 'Teléfono'), el('dd', {}, link(`tel:${s.phone}`, s.phone)), el('dt', {}, 'Correo'), el('dd', {}, link(`mailto:${s.email}`, s.email)),
          el('dt', {}, 'Sitio'), el('dd', {}, link(s.website, s.website)), el('dt', {}, 'Entrega típica'), el('dd', {}, `${s.lead_days} días`), el('dt', {}, 'Pedido mínimo'), el('dd', {}, money(s.min_order))),
        s.notes ? el('p', { class: 'adm-hint' }, s.notes) : null),
      el('div', { class: 'adm-toolbar' }, el('h2', {}, `Catálogo de insumos (${items.length})`), q,
        el('button', { class: 'btn', type: 'button', onclick: () => importCsv() }, 'Importar CSV'), el('button', { class: 'btn red', type: 'button', onclick: () => editItem() }, '+ Insumo')),
      holder);
  }

  function editSupplier(s) {
    const isNew = !s;
    s = s || { name: '', contact: '', phone: '', email: '', website: '', lead_days: 0, min_order: 0, notes: '', active: 1 };
    const m = modal(isNew ? 'Nuevo proveedor' : `Editar: ${s.name}`);
    const f = {
      name: el('input', { type: 'text', maxlength: '80', value: s.name }), contact: el('input', { type: 'text', maxlength: '80', value: s.contact }),
      phone: el('input', { type: 'tel', maxlength: '30', value: s.phone }), email: el('input', { type: 'email', maxlength: '120', value: s.email }),
      website: el('input', { type: 'text', maxlength: '200', value: s.website, placeholder: 'https://…' }),
      lead_days: el('input', { type: 'number', min: '0', max: '365', value: s.lead_days }), min_order: el('input', { type: 'number', min: '0', step: '0.01', value: s.min_order }),
      notes: el('textarea', { rows: 3, maxlength: '600', value: s.notes, placeholder: 'Condiciones de pago, descuentos por volumen, horarios…' }), active: el('input', { type: 'checkbox', checked: !!s.active })
    };
    const err = el('p', { class: 'adm-error', role: 'alert', hidden: true });
    const btn = el('button', { class: 'btn red', type: 'button' }, 'Guardar');
    btn.addEventListener('click', async () => {
      btn.disabled = true; err.hidden = true;
      try {
        const body = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, k === 'active' ? v.checked : v.value]));
        const r = isNew ? await api('suppliers', { method: 'POST', body }) : await api('suppliers', { method: 'PUT', query: { id: s.id }, body });
        m.close(); toast('Proveedor guardado');
        if (isNew) current = r.id;
        render();
      } catch (e) { err.textContent = e.message; err.hidden = false; btn.disabled = false; }
    });
    m.body.append(el('div', { class: 'adm-grid' },
      field('Nombre', f.name, 'span2'), field('Contacto', f.contact), field('Teléfono', f.phone), field('Correo', f.email), field('Sitio web', f.website),
      field('Tiempo de entrega (días)', f.lead_days), field('Pedido mínimo (MXN)', f.min_order), field('Notas', f.notes, 'span2'),
      el('label', { class: 'adm-check span2' }, f.active, el('span', {}, 'Activo (los inactivos no aparecen en las calculadoras)'))), err, el('div', { class: 'adm-actions' }, btn));
  }

  function editItem(it) {
    const isNew = !it;
    it = it || { sku: '', name: '', category: '', unit: 'pza', cost: '', notes: '' };
    const m = modal(isNew ? 'Nuevo insumo' : `Editar: ${it.name}`);
    const f = {
      sku: el('input', { type: 'text', maxlength: '40', value: it.sku, placeholder: 'CAM-NEG-M' }), name: el('input', { type: 'text', maxlength: '120', value: it.name, placeholder: 'Camiseta negra cuello redondo M' }),
      category: el('input', { type: 'text', maxlength: '30', value: it.category, placeholder: 'textil, tintas, filamento…', list: 'cats' }), unit: el('input', { type: 'text', maxlength: '20', value: it.unit, placeholder: 'pza, kg, pantalla…' }),
      cost: el('input', { type: 'number', min: '0', step: '0.01', value: it.cost, placeholder: '0.00' }), notes: el('input', { type: 'text', maxlength: '300', value: it.notes })
    };
    const err = el('p', { class: 'adm-error', role: 'alert', hidden: true });
    const btn = el('button', { class: 'btn red', type: 'button' }, 'Guardar');
    btn.addEventListener('click', async () => {
      btn.disabled = true; err.hidden = true;
      try {
        const body = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.value]));
        if (isNew) await api('supplier-items', { method: 'POST', query: { supplier: current }, body });
        else await api('supplier-items', { method: 'PUT', query: { id: it.id }, body });
        m.close(); toast('Insumo guardado'); render();
      } catch (e) { err.textContent = e.message; err.hidden = false; btn.disabled = false; }
    });
    m.body.append(el('div', { class: 'adm-grid' }, field('SKU', f.sku), field('Insumo', f.name), field('Categoría', f.category), field('Unidad del costo', f.unit),
      field('Costo base (MXN por unidad, sin IVA)', f.cost, 'span2'), field('Notas', f.notes, 'span2')),
      el('datalist', { id: 'cats' }, ['textil', 'tintas', 'herramienta', 'filamento', 'resina', 'empaque', 'vinil', 'acrílico'].map(c => el('option', { value: c }))), err, el('div', { class: 'adm-actions' }, btn));
  }

  function importCsv() {
    const m = modal('Importar catálogo (CSV)', { wide: true });
    const ta = el('textarea', { rows: 10, class: 'mono', placeholder: 'SKU,Nombre,Unidad,Costo,Categoría\nCAM-NEG-M,Camiseta negra M,pza,58.50,textil\nTINTA-BL,Tinta plastisol blanca,kg,185.00,tintas', 'aria-label': 'CSV' });
    const err = el('p', { class: 'adm-error', role: 'alert', hidden: true });
    const btn = el('button', { class: 'btn red', type: 'button' }, 'Importar');
    btn.addEventListener('click', async () => {
      btn.disabled = true; err.hidden = true;
      try {
        const r = await api('supplier-items', { method: 'POST', query: { supplier: current, import: '1' }, body: { csv: ta.value } });
        m.close(); toast(`Importado: ${r.created} nuevo${r.created === 1 ? '' : 's'}, ${r.updated} actualizado${r.updated === 1 ? '' : 's'}`); render();
      } catch (e) { err.textContent = e.message; err.hidden = false; btn.disabled = false; }
    });
    m.body.append(el('p', { class: 'adm-hint' }, 'Pega desde Excel o Google Sheets. Columnas: SKU, Nombre, Unidad, Costo y (opcional) Categoría. Separador: coma, punto y coma o tabulador. Si un SKU ya existe se ACTUALIZA (y se guarda el costo anterior). Si una sola línea falla, no se importa nada: así tu catálogo nunca queda a medias.'), ta, err, el('div', { class: 'adm-actions' }, btn));
  }

  async function render() {
    try { await (current ? detail() : list()); }
    catch (e) { host.replaceChildren(el('p', { class: 'adm-error' }, e.message)); }
  }
  await render();
}
