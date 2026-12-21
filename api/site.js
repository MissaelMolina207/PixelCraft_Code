// GET /api/site — Contenido público del sitio + CUPOS REALES + bloques CMS + temporada activa.
//   content  = lo que editaste en /admin → Sitio (D1) mezclado con data/content.json (valores por defecto)
//   capacity = { total, used, available, pct, label? }
//     used = órdenes ACTIVAS EN EL TALLER: "Por asignar", "En taller" y "Control de calidad" (cualquier canal). Cotizaciones/enviadas/entregadas no ocupan cupo.
//     Si hay una campaña activa con cupos propios, su total y su etiqueta reemplazan a los globales ("Cupos para entregas antes de Halloween").
//   season   = campaña activa (tema visual, anuncio, urgencia, pack de frases de la IA) o null
//   bestsellers = ids de los productos MÁS VENDIDOS (ventas netas de los últimos 90 días, del libro de inventario; alimenta la rotación inteligente)
//   blocks   = bloques CMS visibles ahora (los ligados a una campaña solo mientras está activa)
// Caché de borde de 30 s. La VISTA PREVIA (?preview=<id>, solo con sesión de admin) nunca se cachea.
import { dbReady, first, all, DbError } from '../lib/db.js';
import { readData } from '../lib/catalog.js';
import { mergeContent, capacityOf } from '../lib/content.js';
import { activeCampaign, publicCampaign, resolveBlocks, todayMX, cleanCampaigns } from '../lib/cms.js';
import { isAuthed } from '../lib/auth.js';

const parse = s => { try { return JSON.parse(s); } catch { return null; } };

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).end();
  const defaults = readData('content.json');
  let saved = null, used = null, source = 'json', blocks = [], campaigns = null, bestsellers = [];

  if (dbReady()) {
    try {
      const since = new Date(Date.now() - 90 * 864e5).toISOString();
      const [row, act, rb, rc, sold] = await Promise.all([
        first(`SELECT v FROM settings WHERE k = 'site'`),
        first(`SELECT COUNT(*) AS n FROM orders WHERE stage IN ('approved', 'production', 'quality')`),
        first(`SELECT v FROM settings WHERE k = 'blocks'`),
        first(`SELECT v FROM settings WHERE k = 'campaigns'`),
        // Ventas NETAS: lo que descuentan las órdenes aprobadas menos lo que se devuelve al cancelarlas (las cotizaciones no mueven inventario)
        all(`SELECT product_id, -SUM(delta) AS n FROM stock_moves WHERE reason = 'order' AND at >= ? GROUP BY product_id HAVING n > 0 ORDER BY n DESC, product_id LIMIT 12`, [since])
      ]);
      bestsellers = sold.map(r => r.product_id);
      saved = parse(row?.v); used = act?.n ?? 0; source = 'd1';
      const b = parse(rb?.v); if (Array.isArray(b)) blocks = b;
      const c = parse(rc?.v); if (Array.isArray(c)) campaigns = c;
    } catch (err) {
      console.error('[site] D1 no respondió, uso archivos estáticos:', err instanceof DbError ? err.detail : err.message);
    }
  }
  if (!campaigns) { try { campaigns = cleanCampaigns(readData('campaigns.json')); } catch { campaigns = []; } }   // plantillas (todas apagadas)
  const content = mergeContent(defaults, saved);
  if (used == null) used = readData('site.json').slots?.used ?? 0; // sin base: el número estático de data/site.json

  const url = new URL(req.url || '/', 'http://x');
  const preview = url.searchParams.get('preview') || '';
  const previewOk = !!preview && isAuthed(req);                      // la vista previa de una campaña apagada es SOLO para el admin
  const camp = activeCampaign(campaigns, todayMX(), previewOk ? preview : '');

  const cap = camp?.capacity?.total > 0 ? { ...capacityOf(camp.capacity.total, used), label: camp.capacity.label || content.capacity.label } : { ...capacityOf(content.capacity.total, used), label: content.capacity.label };
  res.setHeader('Cache-Control', previewOk ? 'no-store' : 'public, s-maxage=30, stale-while-revalidate=120');
  res.setHeader('X-Site-Source', source);
  return res.status(200).json({ content, capacity: { ...cap, source }, season: publicCampaign(camp), blocks: resolveBlocks(blocks, camp?.id || ''), bestsellers, preview: previewOk });
}
