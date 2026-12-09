// lib/admin/suppliers.js — Proveedores mayoristas (B2B): ficha del proveedor + su catálogo de insumos (SKU y costo base).
// Estos costos alimentan las Calculadoras: en /admin → Calculadoras cada costo puede VINCULARSE a un insumo (ver settings.js, `calc_links`).
import { all, first, run, batch } from '../db.js';
import { bad, notFound, conflict } from './http.js';
import { round2 } from '../orders.js';

const txt = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);
const slug = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
const money = (v, label) => {
  const n = Number(String(v ?? '').replace(/[$\s]/g, ''));
  if (v === '' || v == null || !Number.isFinite(n) || n < 0 || n > 10_000_000) throw bad(`${label}: escribe un monto válido (0 o más)`);
  return round2(n);
};

export function cleanSupplier(b) {
  const name = txt(b?.name, 80);
  if (name.length < 2) throw bad('Nombre del proveedor: escribe al menos 2 caracteres');
  const email = txt(b?.email, 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('Correo no válido');
  const website = txt(b?.website, 200);
  if (website && !/^https:\/\/[^\s"'<>]+$/.test(website)) throw bad('Sitio web: usa un enlace https://');
  const lead = b?.lead_days === '' || b?.lead_days == null ? 0 : parseInt(b.lead_days, 10);
  if (!Number.isInteger(lead) || lead < 0 || lead > 365) throw bad('Tiempo de entrega: de 0 a 365 días');
  return {
    name, contact: txt(b?.contact, 80), phone: txt(b?.phone, 30), email, website, lead_days: lead,
    min_order: b?.min_order === '' || b?.min_order == null ? 0 : money(b.min_order, 'Pedido mínimo'),
    notes: txt(b?.notes, 600), active: b?.active === false || b?.active === 0 || b?.active === '0' ? 0 : 1
  };
}

const SKU = /^[A-Za-z0-9][A-Za-z0-9._\-\/ ]{0,39}$/;
export function cleanItem(b) {
  const sku = txt(b?.sku, 40);
  if (!SKU.test(sku)) throw bad('SKU: 1 a 40 caracteres (letras, números, . _ - /)');
  const name = txt(b?.name, 120);
  if (name.length < 2) throw bad('Nombre del insumo: escribe al menos 2 caracteres');
  return { sku, name, category: txt(b?.category, 30), unit: txt(b?.unit, 20) || 'pza', cost: money(b?.cost, 'Costo base'), notes: txt(b?.notes, 300) };
}

/**
 * CSV pegado desde Excel/Sheets: SKU, Nombre, Unidad, Costo [, Categoría]. Separador coma, punto y coma o tabulador.
 * TODO O NADA: si una sola línea es inválida no se importa nada y se listan los errores (así el catálogo nunca queda a medias).
 */
export function parseCsv(text) {
  const lines = String(text ?? '').replace(/\r/g, '').split('\n').map(l => l.trim()).filter(Boolean);
  if (!lines.length) throw bad('Pega al menos una línea: SKU, Nombre, Unidad, Costo');
  if (lines.length > 500) throw bad('Máximo 500 líneas por importación');
  const delim = ['\t', ';', ','].find(d => lines[0].includes(d)) || ',';
  const rows = [], errors = [];
  lines.forEach((line, i) => {
    const cols = line.split(delim).map(c => c.trim().replace(/^"|"$/g, ''));
    if (i === 0 && /^sku$/i.test(cols[0])) return;               // encabezado
    try {
      const raw = delim === ',' ? cols[3] : String(cols[3] ?? '').replace(',', '.');
      rows.push(cleanItem({ sku: cols[0], name: cols[1], unit: cols[2], cost: raw, category: cols[4] }));
    } catch (e) { errors.push(`Línea ${i + 1}: ${e.message}`); }
  });
  const seen = new Set();
  rows.forEach(r => { if (seen.has(r.sku.toLowerCase())) errors.push(`SKU repetido en el archivo: ${r.sku}`); seen.add(r.sku.toLowerCase()); });
  if (errors.length) throw bad(`No se importó nada. ${errors.length} error(es): ${errors.slice(0, 8).join(' · ')}${errors.length > 8 ? ' …' : ''}`);
  return rows;
}

export async function suppliersHandler({ method, query, body }) {
  const id = query.get('id') || '';
  const now = new Date().toISOString();
  if (method === 'GET') {
    if (id) {
      const s = await first('SELECT * FROM suppliers WHERE id = ?', [id]);
      if (!s) throw notFound('Proveedor no encontrado');
      return { supplier: s, items: await all('SELECT * FROM supplier_items WHERE supplier_id = ? ORDER BY name COLLATE NOCASE', [id]) };
    }
    return { suppliers: await all(`SELECT s.*, (SELECT COUNT(*) FROM supplier_items i WHERE i.supplier_id = s.id) AS items,
      (SELECT MAX(updated_at) FROM supplier_items i WHERE i.supplier_id = s.id) AS items_updated FROM suppliers s ORDER BY s.active DESC, s.name COLLATE NOCASE`) };
  }
  if (method === 'POST') {
    const c = cleanSupplier(body);
    let sid = slug(c.name) || 'proveedor', n = 1;
    while (await first('SELECT id FROM suppliers WHERE id = ?', [sid])) sid = `${slug(c.name) || 'proveedor'}-${++n}`;
    await run(`INSERT INTO suppliers (id, name, contact, phone, email, website, lead_days, min_order, notes, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [sid, c.name, c.contact, c.phone, c.email, c.website, c.lead_days, c.min_order, c.notes, c.active, now, now]);
    return { ok: true, id: sid };
  }
  if (!id) throw bad('Falta el id');
  if (!(await first('SELECT id FROM suppliers WHERE id = ?', [id]))) throw notFound('Proveedor no encontrado');
  if (method === 'PUT') {
    const c = cleanSupplier(body);
    await run(`UPDATE suppliers SET name=?, contact=?, phone=?, email=?, website=?, lead_days=?, min_order=?, notes=?, active=?, updated_at=? WHERE id=?`,
      [c.name, c.contact, c.phone, c.email, c.website, c.lead_days, c.min_order, c.notes, c.active, now, id]);
    return { ok: true };
  }
  if (method === 'DELETE') {
    await batch([{ sql: 'DELETE FROM supplier_items WHERE supplier_id = ?', params: [id] }, { sql: 'DELETE FROM suppliers WHERE id = ?', params: [id] }]);
    return { ok: true };
  }
  throw bad('Método no permitido');
}

export async function supplierItemsHandler({ method, query, body }) {
  const sid = query.get('supplier') || '', id = query.get('id') || '';
  const now = new Date().toISOString();
  if (method === 'GET') {
    // all=1 → todos los insumos (con el nombre del proveedor): lo usan las calculadoras para vincular costos
    if (query.get('all')) return { items: await all(`SELECT i.*, s.name AS supplier FROM supplier_items i JOIN suppliers s ON s.id = i.supplier_id WHERE s.active = 1 ORDER BY s.name COLLATE NOCASE, i.name COLLATE NOCASE`) };
    if (!sid) throw bad('Falta el proveedor');
    return { items: await all('SELECT * FROM supplier_items WHERE supplier_id = ? ORDER BY name COLLATE NOCASE', [sid]) };
  }
  if (method === 'POST') {
    if (!sid || !(await first('SELECT id FROM suppliers WHERE id = ?', [sid]))) throw notFound('Proveedor no encontrado');
    if (query.get('import')) {
      const rows = parseCsv(body?.csv);
      const have = new Set((await all('SELECT sku FROM supplier_items WHERE supplier_id = ?', [sid])).map(r => r.sku.toLowerCase()));
      await batch(rows.map(r => ({
        sql: `INSERT INTO supplier_items (supplier_id, sku, name, category, unit, cost, prev_cost, notes, updated_at) VALUES (?,?,?,?,?,?,?,?,?)
              ON CONFLICT(supplier_id, sku) DO UPDATE SET name = excluded.name, unit = excluded.unit,
                category = CASE WHEN excluded.category != '' THEN excluded.category ELSE supplier_items.category END,
                prev_cost = CASE WHEN supplier_items.cost != excluded.cost THEN supplier_items.cost ELSE supplier_items.prev_cost END,
                cost = excluded.cost, updated_at = excluded.updated_at`,
        params: [sid, r.sku, r.name, r.category, r.unit, r.cost, r.cost, '', now]
      })));
      const updated = rows.filter(r => have.has(r.sku.toLowerCase())).length;
      return { ok: true, created: rows.length - updated, updated };
    }
    const c = cleanItem(body);
    if (await first('SELECT id FROM supplier_items WHERE supplier_id = ? AND sku = ? COLLATE NOCASE', [sid, c.sku])) throw conflict(`Ya existe el SKU ${c.sku} en este proveedor`);
    await run(`INSERT INTO supplier_items (supplier_id, sku, name, category, unit, cost, prev_cost, notes, updated_at) VALUES (?,?,?,?,?,?,?,?,?)`,
      [sid, c.sku, c.name, c.category, c.unit, c.cost, c.cost, c.notes, now]);
    return { ok: true };
  }
  if (!id) throw bad('Falta el id');
  const cur = await first('SELECT * FROM supplier_items WHERE id = ?', [id]);
  if (!cur) throw notFound('Insumo no encontrado');
  if (method === 'PUT') {
    const c = cleanItem(body);
    const dup = await first('SELECT id FROM supplier_items WHERE supplier_id = ? AND sku = ? COLLATE NOCASE AND id != ?', [cur.supplier_id, c.sku, id]);
    if (dup) throw conflict(`Ya existe el SKU ${c.sku} en este proveedor`);
    await run(`UPDATE supplier_items SET sku=?, name=?, category=?, unit=?, cost=?, prev_cost=?, notes=?, updated_at=? WHERE id=?`,
      [c.sku, c.name, c.category, c.unit, c.cost, c.cost !== cur.cost ? cur.cost : cur.prev_cost, c.notes, now, id]);
    return { ok: true };
  }
  if (method === 'DELETE') { await run('DELETE FROM supplier_items WHERE id = ?', [id]); return { ok: true }; }
  throw bad('Método no permitido');
}

/** Campos de las calculadoras que se pueden vincular a un insumo del proveedor (misma unidad: el costo del insumo ES el valor del campo). */
export const LINK_FIELDS = {
  'screen.garmentCost': 'Costo de la prenda (por pieza)',
  'screen.screenCost': 'Revelado (costo por pantalla)',
  'screen.printCost': 'Impresión (costo por tinta por pieza)',
  'print3d.materialPerKg': 'Filamento / resina (costo por kilo)'
};

/** Resuelve { campo: id } → { campo: insumo con su costo ACTUAL }. Los vínculos rotos (insumo borrado) se reportan, no explotan. */
export async function resolveLinks(links) {
  const ids = [...new Set(Object.values(links).map(Number).filter(Boolean))];
  const rows = ids.length ? await all(`SELECT i.*, s.name AS supplier FROM supplier_items i JOIN suppliers s ON s.id = i.supplier_id WHERE i.id IN (${ids.map(() => '?').join(',')})`, ids.map(String)) : [];
  const byId = Object.fromEntries(rows.map(r => [String(r.id), r]));
  const linked = {}, broken = [];
  for (const [field, id] of Object.entries(links)) { if (byId[String(id)]) linked[field] = byId[String(id)]; else broken.push(field); }
  return { linked, broken };
}
