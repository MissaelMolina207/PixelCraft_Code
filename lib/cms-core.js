// lib/cms-core.js — Lógica PURA de temporadas (sin dependencias): temas, ventanas de fechas y qué campaña/bloques están activos.
// Vive aparte de lib/cms.js (que valida y por eso importa código de servidor) para que el NAVEGADOR (admin y tienda) pueda importarla.
export const THEMES = ['', 'muertos', 'halloween', 'navidad', 'nuevo-ano']; // '' = identidad estándar de PixelCraft
export const THEME_LABEL = { '': 'Estándar PixelCraft', muertos: 'Día de Muertos (cempasúchil)', halloween: 'Halloween (terror)', navidad: 'Navidad (nieve y dorados)', 'nuevo-ano': 'Año Nuevo (dorado y negro)' };

// ---------------------------------------------------------------- ACTIVACIÓN
/** Hoy en México (AAAA-MM-DD): una campaña de "hasta el 31" no debe cortarse a las 6 pm por usar UTC. */
export const todayMX = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(now);

/** ¿La ventana de fechas incluye hoy? Con `yearly` solo cuenta mes-día y soporta cruzar el año (15-dic → 06-ene). */
export function inWindow(c, today) {
  if (!c.start || !c.end) return false;
  if (!c.yearly) return today >= c.start && today <= c.end;
  const md = today.slice(5), s = c.start.slice(5), e = c.end.slice(5);
  return s <= e ? md >= s && md <= e : md >= s || md <= e;
}

/** Campaña activa: la PRIMERA de la lista (= prioridad) que esté en "on" o en "auto" dentro de su ventana. `previewId` fuerza una (solo admin). */
export function activeCampaign(campaigns, today = todayMX(), previewId = '') {
  if (previewId) { const p = campaigns.find(c => c.id === previewId); if (p) return p; }
  return campaigns.find(c => c.mode === 'on' || (c.mode === 'auto' && inWindow(c, today))) || null;
}

/** Lo que ve el público de una campaña (nada de fechas internas ni modo). */
export const publicCampaign = c => c && ({ id: c.id, name: c.name, theme: c.theme, announce: c.announce, capacity: c.capacity, urgency: c.urgency, ai: c.ai });

/** Bloques visibles: activos, y los ligados a una campaña SOLO mientras esa campaña es la activa. */
export const resolveBlocks = (blocks, activeId) => blocks.filter(b => b.enabled && (!b.campaign || b.campaign === activeId));
