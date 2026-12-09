// lib/techs.js — Técnicas de fabricación para las insignias de las tarjetas. UNA lista, compartida por:
//   el servidor (valida lo que guardas), la tienda (pinta la insignia) y el admin (checkboxes).
// Para agregar una técnica: una línea aquí. `icon` es un nombre de lib/icons.js.
export const TECHS = [
  { id: 'serigrafia', label: 'Serigrafía', icon: 'layers' },
  { id: 'fdm', label: 'FDM', icon: 'cube' },
  { id: 'sla', label: 'SLA', icon: 'flame' },
  { id: 'laser', label: 'Láser', icon: 'bolt' },
  { id: 'dtf', label: 'DTF', icon: 'palette' },
  { id: 'sublimacion', label: 'Sublimación', icon: 'mug' },
  { id: 'vinil', label: 'Vinil', icon: 'scissors' },
  { id: 'bordado', label: 'Bordado', icon: 'tag' },
  { id: 'plotter', label: 'Plotter', icon: 'plotter' }
];
export const TECH_IDS = TECHS.map(t => t.id);
export const techOf = id => TECHS.find(t => t.id === id);
