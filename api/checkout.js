// POST /api/checkout {items:[id,...]} -> {url} de Stripe Checkout. Precios SIEMPRE del servidor.
// El servidor vuelve a aplicar las reglas del catálogo (no basta con ocultar botones: cualquiera puede llamar a la API): rechaza borrador, agotado y
// productos «local» si el visitante (país/ciudad por cabeceras de Vercel) está fuera de la cobertura.
import { loadCatalog, readData } from '../lib/catalog.js';
import { loadCoverage } from '../lib/coverage.js';
import { resolveVisitor } from '../lib/visitor.js';
import { allowedFor, estadoOf } from '../lib/geo.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return res.status(501).json({ error: 'Stripe no configurado' });

  const catalog = Object.fromEntries((await loadCatalog()).products.map(p => [p.id, p])); // precios editables en /admin
  const { currency } = readData('site.json');
  const counts = {};
  for (const id of Array.isArray(req.body?.items) ? req.body.items : []) if (catalog[id]) counts[id] = (counts[id] || 0) + 1;
  const ids = Object.keys(counts);
  if (!ids.length) return res.status(400).json({ error: 'Carrito vacío' });

  const cfg = await loadCoverage(), visitor = resolveVisitor(req), bucket = { borrador: [], agotado: [], fuera: [] };
  for (const id of ids) { const p = catalog[id], e = estadoOf(p); if (e === 'borrador') bucket.borrador.push(p.name); else if (e === 'agotado') bucket.agotado.push(p.name); else if (!allowedFor(p, visitor, cfg)) bucket.fuera.push(p.name); }
  if (bucket.borrador.length) return res.status(422).json({ code: 'no_disponible', error: 'Hay productos en tu carrito que ya no están disponibles. Actualiza la página.' });
  if (bucket.agotado.length) return res.status(422).json({ code: 'agotado', items: bucket.agotado, error: `Agotado: ${bucket.agotado.join(', ')}. Quítalo del carrito para continuar.` });
  if (bucket.fuera.length) return res.status(422).json({ code: 'fuera_de_cobertura', items: bucket.fuera, error: `Estos productos no están disponibles en tu zona: ${bucket.fuera.join(', ')}. Quítalos del carrito o escríbenos por WhatsApp.` });

  const origin = `${req.headers['x-forwarded-proto'] || 'https'}://${req.headers.host}`;
  const form = new URLSearchParams({ mode: 'payment', success_url: `${origin}/?pago=ok`, cancel_url: `${origin}/#catalogo` });
  form.set('shipping_address_collection[allowed_countries][0]', 'MX');
  form.set('phone_number_collection[enabled]', 'true');
  ids.forEach((id, i) => {
    form.set(`line_items[${i}][quantity]`, counts[id]);
    form.set(`line_items[${i}][price_data][currency]`, currency);
    form.set(`line_items[${i}][price_data][unit_amount]`, Math.round(catalog[id].price * 100));
    form.set(`line_items[${i}][price_data][product_data][name]`, catalog[id].name);
  });
  const r = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: form
  });
  const s = await r.json();
  if (!r.ok) return res.status(502).json({ error: 'Stripe rechazó la sesión' });
  res.status(200).json({ url: s.url });
}
