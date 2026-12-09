// devserver.mjs — Mini Vercel local para pruebas E2E: estáticos + /api/* con los handlers REALES sobre SQLite (D1 simulado).
import http from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, extname, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installD1, ENV } from './d1mock.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(ROOT);
Object.assign(process.env, ENV, { INTAKE_TOKEN: 'n8n-token-super-secreto-123456' });
installD1();
const H = {};
for (const n of ['admin', 'track', 'products', 'checkout', 'generate', 'channels', 'site']) H[n] = (await import(`${ROOT}/api/${n}.js`)).default;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml' };
// Imagen mínima para las pruebas del logo de la burbuja (el repo real trae sus propias fotos)
const PNG1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/')) {
    const fn = H[url.pathname.slice(5)];
    if (!fn) { res.statusCode = 404; return res.end('{}'); }
    const chunks = []; for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString();
    req.body = raw && /json/.test(req.headers['content-type'] || '') ? JSON.parse(raw) : raw || undefined;
    res.status = c => { res.statusCode = c; return res; };
    res.json = b => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(b)); return res; };
    try { return await fn(req, res); } catch (e) { console.error('HANDLER CRASH', e); res.statusCode = 500; return res.end('{}'); }
  }
  let p = decodeURIComponent(url.pathname);
  if (p === '/admin') p = '/admin.html'; if (p === '/rastreo') p = '/rastreo.html'; if (p === '/') p = '/index.html';
  if (p.startsWith('/img/')) {
    // x.png = PNG real de 1×1 (lo usan las pruebas del Estudio IA). El resto: SVG de colores por nombre, para ver collages y banners con "fotos".
    if (p === '/img/x.png') { res.setHeader('Content-Type', 'image/png'); return res.end(PNG1); }
    let h = 0; for (const ch of p) h = (h * 31 + ch.charCodeAt(0)) % 360;
    res.setHeader('Content-Type', 'image/svg+xml');
    return res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${h},70%,45%)"/><stop offset="1" stop-color="hsl(${(h + 60) % 360},70%,25%)"/></linearGradient></defs><rect width="1200" height="800" fill="url(#g)"/><text x="60" y="130" font-family="sans-serif" font-size="64" fill="rgba(255,255,255,.35)">${p.slice(5)}</text></svg>`);
  }
  const file = join(ROOT, p);
  if (!existsSync(file) || !statSync(file).isFile()) { res.statusCode = 404; return res.end('not found'); }
  res.setHeader('Content-Type', MIME[extname(file)] || 'application/octet-stream');
  res.end(readFileSync(file));
}).listen(8790, '127.0.0.1', () => console.log('READY'));
