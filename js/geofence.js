// js/geofence.js — CP del cliente (localStorage 'pc-cp') + barra "Tu CP" del catálogo. Lógica pura en lib/geofence.js.
// Estados: sin CP → los productos locales piden el dato (no se pueden añadir); CP fuera de zona → "No disponible en tu CP".
import { $, toast } from './utils.js';
import { store } from './store.js';
import { availability, normCP } from '../lib/geofence.js';

const KEY = 'pc-cp';
export const getCP = () => { try { return normCP(localStorage.getItem(KEY)); } catch { return ''; } };
export const zones = () => store.site?.localZones || [];
/** Disponibilidad de un producto para el CP guardado. */
export const check = p => availability(p, getCP(), zones());
export const msgFor = r => r.reason === 'sin-cp' ? 'Producto local: indica tu CP para confirmar cobertura.'
  : r.reason === 'fuera-zona' ? 'No disponible en tu CP: requiere pruebas físicas en el taller.' : '';

export function setCP(v) {
  const cp = normCP(v);
  try { cp ? localStorage.setItem(KEY, cp) : localStorage.removeItem(KEY); } catch { /* sin storage: dura esta visita */ }
  document.dispatchEvent(new CustomEvent('cp:change', { detail: { cp } }));
  return cp;
}

export function initGeofence() {
  const form = $('#cpForm'), input = $('#cpInput'), state = $('#cpState');
  if (!form || !input) return;
  const paint = () => {
    const cp = getCP();
    input.value = cp;
    const local = cp && availability({ ambito: 'local' }, cp, zones()).ok;
    state.textContent = !cp ? 'Sin CP: los productos locales requieren confirmar cobertura.'
      : local ? `CP ${cp}: cobertura local activa ✔` : `CP ${cp}: fuera de zona local (solo productos nacionales).`;
  };
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (!input.value.trim()) setCP('');
    else if (normCP(input.value)) setCP(input.value);
    else return toast('El CP debe tener 5 dígitos.');
    paint();
  });
  document.addEventListener('cp:change', paint);
  paint();
}
