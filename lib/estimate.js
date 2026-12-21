// lib/estimate.js — Estimador rápido del cotizador público. PURO (sin red, sin DOM): lo usan la tienda y los tests.
// Usa los datos REALES del catálogo: precio de 1 pieza, precio de mayoreo (pmayoreo desde minmay piezas) y el mínimo de producción ("desde N pzs").
// Es un ESTIMADO referencial: sin IVA ni envío. El precio final se confirma al revisar el archivo.
const r2 = n => Math.round(n * 100) / 100;

/** Mínimo de producción del producto, leído de su unidad ("desde 12 pzs" → 12). Sin dato = 1 (se vende desde 1 pieza). */
export const minQtyOf = p => { const m = /desde\s+(\d+)/i.exec(String(p?.unit ?? '')); return m ? parseInt(m[1], 10) : 1; };

export function estimate(p, qty) {
  qty = Math.floor(Number(qty));
  if (!p || !Number.isFinite(qty) || qty < 1) return { ok: false, reason: 'Indica una cantidad de 1 pieza o más.' };
  if (qty > 100000) return { ok: false, reason: 'Para más de 100,000 piezas cotiza directo con nosotros.' };
  const price = Number(p.price) || 0;
  const hasWs = Number(p.pmayoreo) > 0 && Number(p.minmay) >= 2;
  const useWs = hasWs && qty >= Number(p.minmay);
  const unit = useWs ? Number(p.pmayoreo) : price;
  const total = r2(unit * qty);
  const minQty = minQtyOf(p);
  const out = { ok: true, qty, unit, total, tier: useWs ? 'mayoreo' : 'pieza', minQty, belowMin: qty < minQty };
  if (useWs) out.saving = r2((price - Number(p.pmayoreo)) * qty);                 // cuánto ahorras vs. pagar todo a precio de 1 pieza
  if (hasWs && !useWs) {                                                          // empujón HONESTO: lo que pasaría al llegar al mayoreo
    const at = r2(Number(p.pmayoreo) * Number(p.minmay));
    out.nudge = { qty: Number(p.minmay), unit: Number(p.pmayoreo), total: at, cheaper: at < total };   // cheaper: pedir el mínimo cuesta MENOS que pedir lo actual
  }
  return out;
}
