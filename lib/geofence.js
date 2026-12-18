// lib/geofence.js — Clasificación logística + restricción por código postal. UNA sola lógica, compartida por
// el navegador (catálogo, carrito, cotizador) y el servidor (checkout valida de nuevo: el cliente puede saltarse el JS).
// Sin dependencias ni APIs externas: solo compara el CP contra los PREFIJOS de data/site.json → localZones.
//   "nacional" (default) = envío a todo el país.   "local" = requiere taller/pruebas físicas; solo dentro de localZones.
export const AMBITOS = [
  { id: 'nacional', label: 'Nacional', hint: 'Envío a todo el país' },
  { id: 'local', label: 'Local · taller', hint: 'Requiere pruebas físicas: solo ciertas zonas' }
];
export const AMBITO_IDS = AMBITOS.map(a => a.id);

export const ambitoOf = p => (p?.ambito === 'local' ? 'local' : 'nacional');
export const normCP = v => { const s = String(v ?? '').replace(/\D/g, ''); return s.length === 5 ? s : ''; };
export const isLocalCP = (cp, zones) => { const c = normCP(cp); return !!c && (Array.isArray(zones) ? zones : []).some(z => c.startsWith(String(z).replace(/\D/g, '')) && String(z).replace(/\D/g, '')); };

/** { ok, reason } — reason: '' | 'sin-cp' | 'fuera-zona'. Nacional siempre ok; local necesita CP dentro de zona. */
export function availability(p, cp, zones) {
  if (ambitoOf(p) === 'nacional') return { ok: true, reason: '' };
  if (!normCP(cp)) return { ok: false, reason: 'sin-cp' };
  return isLocalCP(cp, zones) ? { ok: true, reason: '' } : { ok: false, reason: 'fuera-zona' };
}
