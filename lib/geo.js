// lib/geo.js — COBERTURA geográfica de productos. PURO (sin red, sin DOM, sin node:): lo usan el servidor, el admin y las pruebas.
//
//   nacional      → se ve y se vende en todo México (es el valor por defecto: un producto sin `cobertura` es nacional)
//   local         → solo para visitantes de las CIUDADES PERMITIDAS (p. ej. Irapuato, Salamanca, Abasolo): pruebas físicas y tolerancias en taller
//   internacional → se ve y se vende en todo el mundo
// La ciudad del visitante la entrega Vercel por cabecera (sin pedirle nada al cliente); ver lib/coverage.js.
export const COBERTURAS = ['nacional', 'local', 'internacional'];
export const COBERTURA_LABEL = { nacional: 'Nacional', local: 'Local', internacional: 'Internacional' };
export const DEFAULT_COVERAGE = { enabled: true, cities: [] };

/** Nombre de ciudad comparable: sin acentos, minúsculas y espacios simples. «  León » = «leon» = «LEÓN». */
export const normCity = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// ---------------------------------------------------------------- estado del producto
export const ESTADOS = ['activo', 'borrador', 'agotado'];
export const ESTADO_LABEL = { activo: 'Activo', borrador: 'Borrador', agotado: 'Agotado' };
/** activo (default, no se guarda) | borrador (jamás sale al público) | agotado (se ve, pero no se puede comprar). */
export const estadoOf = p => (ESTADOS.includes(p?.estado) ? p.estado : 'activo');
export const coberturaOf = p => (COBERTURAS.includes(p?.cobertura) ? p.cobertura : 'nacional');

// ---------------------------------------------------------------- visitante y filtrado silencioso
const dec = v => { const s = String(Array.isArray(v) ? v[0] : v ?? ''); try { return decodeURIComponent(s); } catch { return s; } };   // Vercel manda la ciudad codificada: «Le%C3%B3n»

/**
 * Quién nos visita, según las cabeceras que Vercel pone en cada petición (el cliente no puede falsificarlas en producción).
 *   x-vercel-ip-country → «MX»      x-vercel-ip-city → «Irapuato» (URL-encoded)
 * Sin cabeceras (desarrollo local) → FALLBACK EXPLÍCITO: «México sin ciudad». Ve nacional e internacional y NUNCA local.
 */
export function visitorFromHeaders(h = {}) {
  const country = dec(h['x-vercel-ip-country']).trim().toUpperCase().slice(0, 2);
  if (!country) return { country: 'MX', city: '', source: 'fallback' };
  return { country, city: normCity(dec(h['x-vercel-ip-city'])), source: 'vercel' };
}
/** «Irapuato» → MX + ciudad · «US:Austin» → país + ciudad · «US» → solo país. Para simular visitantes en desarrollo y pruebas. */
export function parseSimulation(s) {
  const t = String(s ?? '').trim(), m = /^([A-Za-z]{2})(?::(.*))?$/.exec(t);
  return m ? { country: m[1].toUpperCase(), city: normCity(m[2] ?? '') } : { country: 'MX', city: normCity(t) };
}

/**
 * ¿Este visitante puede ver/comprar este producto?   nacional → país MX · internacional → todos · local → MX + ciudad de la lista.
 * Con el filtro APAGADO (cfg.enabled = false) todo se ve: la cobertura queda como simple etiqueta.
 */
export function allowedFor(p, visitor, cfg) {
  if (!cfg?.enabled) return true;
  const cob = coberturaOf(p);
  if (cob === 'internacional') return true;
  if (visitor?.country !== 'MX') return false;
  if (cob === 'nacional') return true;
  return !!visitor.city && (cfg.cities || []).some(c => normCity(c) === visitor.city);
}
