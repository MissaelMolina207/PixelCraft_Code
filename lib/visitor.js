// lib/visitor.js — Resuelve quién es el visitante de ESTA petición (país y ciudad) para el filtrado silencioso de cobertura.
//
// Orden de prioridad:
//   1) Simulación explícita: `?geo=Irapuato` o cabecera `x-geo-simulate: US:Austin`.
//        Solo en desarrollo/preview (VERCEL_ENV ≠ production) o con SESIÓN DE ADMIN (para ver tu tienda como la ve otra ciudad). El público en producción NO puede.
//   2) Cabeceras reales de Vercel (x-vercel-ip-country / x-vercel-ip-city).
//   3) Variable de entorno GEO_SIMULATE («Irapuato», «US:Austin»): para `vercel dev`/servidor local, donde no hay cabeceras. Nunca pisa a las reales.
//   4) Fallback explícito: «México sin ciudad» → nacional + internacional, jamás local.
import { visitorFromHeaders, parseSimulation } from './geo.js';
import { isAuthed } from './auth.js';

export function resolveVisitor(req) {
  const prod = process.env.VERCEL_ENV === 'production';
  let asked = '';
  try { asked = new URL(req.url || '/', 'http://x').searchParams.get('geo') || ''; } catch { /* url rara: se ignora */ }
  asked = asked || String(req.headers?.['x-geo-simulate'] || '');
  if (asked && (!prod || isAuthed(req))) return { ...parseSimulation(asked), source: 'simulado' };
  const real = visitorFromHeaders(req.headers || {});
  if (real.source === 'vercel') return real;
  if (process.env.GEO_SIMULATE) return { ...parseSimulation(process.env.GEO_SIMULATE), source: 'simulado' };
  return real;
}
