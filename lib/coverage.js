// lib/coverage.js — Ajuste de COBERTURA en el servidor: validación (lo que se guarda en /admin → Catálogo → Cobertura geográfica) y lectura desde la base.
// La lógica de qué productos ve cada visitante vive en lib/geo.js (pura).
import { ValidationError } from './orders.js';
import { normCity, DEFAULT_COVERAGE } from './geo.js';
import { dbReady, first } from './db.js';

const CITY = /^[\p{L}][\p{L}\p{M}\s.'’-]{1,59}$/u;      // letras, espacios, punto, apóstrofo y guion: «San Miguel de Allende», «Ciudad de México»

/** @param g { enabled, cities: string[] | string }  (el texto se separa por saltos de línea, comas o punto y coma) */
export function cleanCoverage(g) {
  const raw = Array.isArray(g?.cities) ? g.cities : String(g?.cities ?? '').split(/[\n,;]+/);
  const seen = new Set(), cities = [], bad = [];
  for (const c of raw) {
    const t = String(c ?? '').replace(/\s+/g, ' ').trim();
    if (!t) continue;
    if (!CITY.test(t)) { bad.push(t.slice(0, 24)); continue; }
    const k = normCity(t);
    if (!seen.has(k)) { seen.add(k); cities.push(t); }          // «León» y «leon» cuentan como la misma ciudad
  }
  if (bad.length) throw new ValidationError(`Ciudades no válidas: ${bad.slice(0, 4).join(' · ')}. Escribe solo el nombre (Irapuato, Salamanca…), una por línea.`);
  if (cities.length > 100) throw new ValidationError('Máximo 100 ciudades en la lista de cobertura local.');
  return { enabled: g?.enabled !== false, cities };
}

/** Configuración vigente (base de datos o la de fábrica). Nunca lanza: si la base falla, se usa la de fábrica. */
export async function loadCoverage() {
  try {
    if (dbReady()) { const row = await first(`SELECT v FROM settings WHERE k = 'coverage'`); if (row?.v) return cleanCoverage(JSON.parse(row.v)); }
  } catch (err) { console.error('[coverage] no se pudo leer, se usa la configuración de fábrica:', err.message); }
  return { ...DEFAULT_COVERAGE };
}
