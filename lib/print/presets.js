// lib/print/presets.js — Ubicaciones de estampado y técnicas. Edita esta lista para agregar tus medidas habituales.
// w/h = área máxima de impresión en mm. `kind` decide el dibujo de la ficha (prenda con el arte colocado, o un recuadro genérico).
export const PLACEMENTS = [
  { id: 'pecho', label: 'Frente · pecho centrado (28 × 35 cm)', w: 280, h: 350, kind: 'prenda', cx: 50, top: 24 },
  { id: 'espalda', label: 'Espalda completa (30 × 40 cm)', w: 300, h: 400, kind: 'prenda', cx: 50, top: 20, back: true },
  { id: 'pecho-izq', label: 'Pecho izquierdo (9 × 9 cm)', w: 90, h: 90, kind: 'prenda', cx: 65, top: 26 },
  { id: 'manga', label: 'Manga (8 × 8 cm)', w: 80, h: 80, kind: 'prenda', cx: 91, top: 30 },
  { id: 'tote', label: 'Tote bag (25 × 30 cm)', w: 250, h: 300, kind: 'generico' },
  { id: 'taza', label: 'Taza · sublimación (20 × 9 cm)', w: 200, h: 90, kind: 'generico' },
  { id: 'a4', label: 'Hoja A4 (21 × 29.7 cm)', w: 210, h: 297, kind: 'generico' },
  { id: 'custom', label: 'Medida personalizada', w: 200, h: 200, kind: 'generico' }
];
export const TECHNIQUES = ['Serigrafía', 'DTF', 'Sublimación', 'Vinil textil', 'Bordado', 'Impresión 3D (referencia)', 'Corte láser (referencia)'];
export const placementOf = id => PLACEMENTS.find(p => p.id === id) || PLACEMENTS[PLACEMENTS.length - 1];
