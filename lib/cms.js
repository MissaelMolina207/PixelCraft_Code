// lib/cms.js — Bloques CMS (carrusel / collage / banner) y Campañas de temporada. PURO (sin red): lo usan el servidor, el admin y los tests.
// Todo lo que se guarda aquí se PINTA en el sitio público: se valida, se acota y las URLs solo pueden ser img/… o https.
import { ValidationError } from './orders.js';
import { text, href, imageUrl, list } from './content.js';
import { THEMES } from './cms-core.js';
export * from './cms-core.js';   // quien ya importaba de cms.js sigue funcionando

export const BLOCK_TYPES = ['carousel', 'collage', 'banner'];
export const SPANS = ['1x1', '2x1', '1x2', '2x2'];                       // ancho × alto de cada tesela del collage

const rid = () => Math.random().toString(36).slice(2, 8);
const slugId = (v, prefix) => (/^[a-z0-9][a-z0-9-]{1,38}$/.test(String(v ?? '')) ? String(v) : `${prefix}-${rid()}`);
const optHref = label => v => (String(v ?? '').trim() ? href(label)(v) : '');
const needImage = label => v => { const s = imageUrl(v, label); if (!s) throw new ValidationError(`${label}: falta la imagen (ruta img/… o enlace https://)`); return s; };
const messages = label => arr => list(arr ?? [], [0, 40], label, m => text(160, label)(m)).filter(Boolean);
const date = label => v => {
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s)) || new Date(s).toISOString().slice(0, 10) !== s) throw new ValidationError(`${label}: fecha no válida (AAAA-MM-DD)`);
  return s;
};

// ---------------------------------------------------------------- BLOQUES
function cleanBlock(b, i) {
  const type = b?.type;
  if (!BLOCK_TYPES.includes(type)) throw new ValidationError(`Bloque ${i + 1}: tipo no válido`);
  const name = `Bloque ${i + 1}`;
  const out = {
    id: slugId(b?.id, 'b'), type, enabled: b?.enabled !== false,
    campaign: slugId(b?.campaign || 'x', 'c') === b?.campaign ? b.campaign : '',   // '' = siempre visible; si no, solo mientras esa campaña esté activa
    title: text(80, `${name}: título`)(b?.title), lead: text(200, `${name}: texto`)(b?.lead), tag: text(30, `${name}: etiqueta`)(b?.tag)
  };
  if (type === 'carousel') {
    const ids = list(b?.products ?? [], [0, 20], `${name}: productos`, p => String(p).trim()).filter(Boolean);
    if (ids.some(p => !/^[a-z0-9][a-z0-9._-]{0,59}$/.test(p))) throw new ValidationError(`${name}: producto no válido`);
    out.products = [...new Set(ids)];
    out.rotate = b?.rotate === true;   // true = rotación inteligente (Mejores del taller / Más vendidos / Tus clics); ignora la selección manual
  }
  if (type === 'collage') {
    out.tiles = list(b?.tiles ?? [], [1, 12], `${name}: teselas`, (t, k) => ({
      image: needImage(`${name}, tesela ${k + 1}`)(t?.image), alt: text(120, `${name}, tesela ${k + 1}: descripción`)(t?.alt),
      title: text(60, `${name}, tesela ${k + 1}: título`)(t?.title), text: text(120, `${name}, tesela ${k + 1}: texto`)(t?.text),
      href: optHref(`${name}, tesela ${k + 1}`)(t?.href), badge: text(24, `${name}, tesela ${k + 1}: insignia`)(t?.badge),
      span: SPANS.includes(t?.span) ? t.span : '1x1'
    }));
  }
  if (type === 'banner') {
    out.banner = {
      image: needImage(`${name}: banner`)(b?.banner?.image), alt: text(120, `${name}: descripción`)(b?.banner?.alt),
      title: text(80, `${name}: título del banner`)(b?.banner?.title), text: text(200, `${name}: texto del banner`)(b?.banner?.text),
      cta: text(30, `${name}: botón`)(b?.banner?.cta), href: optHref(`${name}: botón`)(b?.banner?.href), align: b?.banner?.align === 'center' ? 'center' : 'left'
    };
    if (out.banner.cta && !out.banner.href) throw new ValidationError(`${name}: el botón necesita un enlace`);
  }
  return out;
}
export const cleanBlocks = arr => {
  const out = list(arr, [0, 12], 'Bloques', cleanBlock), seen = new Set();
  out.forEach(b => { if (seen.has(b.id)) b.id = `b-${rid()}`; seen.add(b.id); });
  return out;
};

// ---------------------------------------------------------------- CAMPAÑAS
function cleanCampaign(c, i) {
  const name = `Campaña ${i + 1}`;
  const theme = String(c?.theme ?? '');
  if (!THEMES.includes(theme)) throw new ValidationError(`${name}: tema no válido`);
  const mode = ['auto', 'on', 'off'].includes(c?.mode) ? c.mode : 'off';
  const yearly = c?.yearly === true;
  const start = date(`${name}: inicio`)(c?.start), end = date(`${name}: fin`)(c?.end);
  if (mode === 'auto' && (!start || !end)) throw new ValidationError(`${name}: el modo automático necesita fecha de inicio y de fin`);
  if (start && end && !yearly && start > end) throw new ValidationError(`${name}: el fin no puede ser antes del inicio`);
  const total = parseInt(c?.capacity?.total ?? 0, 10) || 0;
  if (total < 0 || total > 500) throw new ValidationError(`${name}: cupos entre 0 y 500`);
  const ai = c?.ai ?? {};
  return {
    id: slugId(c?.id, 'c'), name: text(40, `${name}: nombre`, { min: 2 })(c?.name), theme, mode, yearly, start, end,
    announce: { text: text(140, `${name}: anuncio`)(c?.announce?.text), href: optHref(`${name}: enlace del anuncio`)(c?.announce?.href) },
    capacity: { label: text(90, `${name}: etiqueta de cupos`)(c?.capacity?.label), total },
    urgency: list(c?.urgency ?? [], [0, 4], `${name}: etiquetas de urgencia`, t => text(30, `${name}: etiqueta`)(t)).filter(Boolean),
    ai: { mode: ai.mode === 'only' ? 'only' : 'mix', tips: messages(`${name}: tips`)(ai.tips), ads: messages(`${name}: promociones`)(ai.ads), recs: messages(`${name}: recomendaciones`)(ai.recs), jokes: messages(`${name}: chistes`)(ai.jokes) }
  };
}
export const cleanCampaigns = arr => {
  const out = list(arr, [0, 8], 'Campañas', cleanCampaign), seen = new Set();
  out.forEach(c => { if (seen.has(c.id)) c.id = `c-${rid()}`; seen.add(c.id); });
  return out;
};

