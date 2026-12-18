// lib/admin/settings.js — Configuración guardada del panel (valores por defecto de las calculadoras). Whitelist estricta.
import { first, run } from '../db.js';
import { DEFAULTS } from '../calc.js';
import { readData } from '../catalog.js';
import { cleanContent, mergeContent } from '../content.js';
import { cleanBlocks, cleanCampaigns } from '../cms.js';
import { bad, parseJSON } from './http.js';
import { LINK_FIELDS, resolveLinks } from './suppliers.js';

const KEYS = { calc: DEFAULTS, site: null, calc_links: null, blocks: null, campaigns: null, printprep: null }; // site = contenido del sitio (valida lib/content.js) · calc_links = vínculos costo ↔ insumo de proveedor

/** Mezcla lo guardado con los defaults: si falta una llave (versión nueva), cae al default. */
export async function settingsHandler({ method, query, body }) {
  const key = query.get('key') || '';
  if (!(key in KEYS)) throw bad('Configuración desconocida');

  // ---- Contenido del sitio (hero, insignias, cupos, valor, proceso, burbuja) ----
  if (key === 'site') {
    const defaults = readData('content.json');
    if (method === 'GET') {
      const row = await first('SELECT v FROM settings WHERE k = ?', [key]);
      return { value: mergeContent(defaults, parseJSON(row?.v, null)), defaults };
    }
    if (method === 'PUT') {
      const clean = cleanContent(body?.value); // lanza ValidationError → 400 con mensaje claro
      await run('INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', [key, JSON.stringify(clean)]);
      return { ok: true };
    }
    throw bad('Método no permitido');
  }
  // ---- CMS: bloques intermedios y campañas de temporada (listas completas; lo valida lib/cms.js) ----
  if (key === 'blocks' || key === 'campaigns') {
    const clean = key === 'blocks' ? cleanBlocks : cleanCampaigns;
    if (method === 'GET') {
      const row = await first('SELECT v FROM settings WHERE k = ?', [key]);
      const saved = parseJSON(row?.v, null);
      return { value: Array.isArray(saved) ? saved : (key === 'campaigns' ? clean(readData('campaigns.json')) : []) };   // sin nada guardado: las 4 plantillas de temporada (apagadas)
    }
    if (method === 'PUT') {
      const value = clean(body?.value);   // lanza ValidationError → 400 con mensaje claro
      await run('INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', [key, JSON.stringify(value)]);
      return { ok: true };
    }
    throw bad('Método no permitido');
  }
  // ---- Ficha técnica de producción: textos editables que se repiten en cada PDF ----
  if (key === 'printprep') {
    const t = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, n);
    if (method === 'GET') {
      const saved = parseJSON((await first('SELECT v FROM settings WHERE k = ?', [key]))?.v, {});
      return { value: { company: saved.company || 'Pixel Craft', contact: saved.contact || '', notes: saved.notes || '' } };
    }
    if (method === 'PUT') {
      const v = { company: t(body?.value?.company, 60), contact: t(body?.value?.contact, 80), notes: t(body?.value?.notes, 600) };
      await run('INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', [key, JSON.stringify(v)]);
      return { ok: true };
    }
    throw bad('Método no permitido');
  }
  // ---- Vínculos calculadora ↔ insumos de proveedores: { 'screen.garmentCost': <id de insumo> } ----
  if (key === 'calc_links') {
    if (method === 'GET') {
      const row = await first('SELECT v FROM settings WHERE k = ?', [key]);
      const saved = parseJSON(row?.v, {});
      const { linked, broken } = await resolveLinks(saved);
      return { value: saved, linked, broken, fields: LINK_FIELDS };
    }
    if (method === 'PUT') {
      const clean = {};
      for (const [field, id] of Object.entries(body?.value || {})) {
        if (!(field in LINK_FIELDS)) throw bad('Campo de calculadora no válido');
        if (id === '' || id == null || Number(id) === 0) continue;               // vacío = sin vínculo
        if (!(await first('SELECT id FROM supplier_items WHERE id = ?', [String(Number(id))]))) throw bad('El insumo elegido ya no existe');
        clean[field] = Number(id);
      }
      await run('INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', [key, JSON.stringify(clean)]);
      return { ok: true };
    }
    throw bad('Método no permitido');
  }
  if (method === 'GET') {
    const row = await first('SELECT v FROM settings WHERE k = ?', [key]);
    const saved = parseJSON(row?.v, {});
    const out = {};
    for (const [group, defs] of Object.entries(KEYS[key])) out[group] = { ...defs, ...(saved[group] || {}) };
    return { value: out, defaults: KEYS[key] };
  }
  if (method === 'PUT') {
    const clean = {};
    for (const [group, defs] of Object.entries(KEYS[key])) {
      clean[group] = {};
      for (const [k, def] of Object.entries(defs)) {
        const v = body?.value?.[group]?.[k];
        if (typeof def === 'number') {
          const n = Number(v);
          if (!Number.isFinite(n) || n < 0 || n > 1e7) throw bad(`Valor no válido: ${group}.${k}`);
          clean[group][k] = n;
        } else {
          if (!['markup', 'price'].includes(v)) throw bad(`Valor no válido: ${group}.${k}`);
          clean[group][k] = v;
        }
      }
    }
    await run('INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', [key, JSON.stringify(clean)]);
    return { ok: true };
  }
  throw bad('Método no permitido');
}
