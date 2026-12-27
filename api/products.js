// GET /api/products — Catálogo público. D1 (editable desde /admin) con respaldo en data/products.json.
// FILTRADO SILENCIOSO (sin pedirle nada al cliente):
//   • borrador  → nunca sale (ni siquiera en el JSON).
//   • cobertura → según país/ciudad del visitante (cabeceras de Vercel; ver lib/visitor.js): nacional = México · local = ciudades permitidas · internacional = todos.
//   • agotado   → sale (con su insignia) pero no se puede comprar; /api/checkout lo vuelve a validar.
// La respuesta VARÍA por visitante, así que NO se cachea en el CDN compartido (private).
import { loadCatalog } from '../lib/catalog.js';
import { loadCoverage } from '../lib/coverage.js';
import { resolveVisitor } from '../lib/visitor.js';
import { allowedFor, estadoOf } from '../lib/geo.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).end();
  const [{ products, source }, cfg] = await Promise.all([loadCatalog(), loadCoverage()]), visitor = resolveVisitor(req);
  res.setHeader('Cache-Control', 'private, max-age=30');
  res.setHeader('X-Catalog-Source', source);
  res.setHeader('X-Geo-Source', visitor.source);          // «vercel» | «simulado» | «fallback»: para depurar sin exponer la ciudad
  return res.status(200).json(products.filter(p => estadoOf(p) !== 'borrador' && allowedFor(p, visitor, cfg)));
}
