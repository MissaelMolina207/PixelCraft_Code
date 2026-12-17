// js/studio.js — Orquestador del Estudio IA (chat): estado, red y reglas de negocio.
// El DOM vive en studio-ui.js; el procesamiento de imágenes en studio-images.js; los prompts en el servidor (lib/prompts.js).
import { toast, wa, post } from './utils.js';
import { store } from './store.js';
import { prepareImage, MAX_IMAGES } from './studio-images.js';
import { createChatUI } from './studio-ui.js';

/** Ideas rápidas que rotan en el saludo (4 visibles a la vez). */
const IDEA_CHIPS = [
  'Llavero 3D con mi mascota', 'Llavero 3D con el logo de mi negocio', 'Llaveros 3D para recuerdos de boda',
  'Una playera con un hot dog retro', 'Playera con frase divertida para papá', 'Playeras del equipo de la oficina',
  'Grabado láser en madera con mi nombre', 'Grabado láser en termo personalizado', 'Placa grabada con láser para mi negocio',
  'Stickers troquelados de mi marca', 'Taza para regalo de cumpleaños', 'Diseño personalizado para un regalo único'
];
const FOLLOW_CHIPS = ['Hazlo en otros colores', 'Más minimalista', 'Estilo retro', 'Ponlo en una sudadera'];
const WAIT = [[0, 'Entendiendo tu idea…'], [1800, 'Mejorando el prompt…'], [4500, 'Dibujando tu diseño…'], [14000, 'Esto toma unos segundos más…']];
const ERR = {
  404: 'El API no responde aquí. En local usa "vercel dev"; en producción revisa el deploy.',
  413: 'Las imágenes pesan demasiado. Prueba con una más ligera.',
  504: 'Tardó demasiado. Intenta de nuevo.'
};

const S = {
  refs: [],        // imágenes de referencia: persisten toda la conversación
  fresh: [],       // adjuntadas desde el último envío (solo para pintarlas en la burbuja)
  prev: null,      // último brief {product, color, artwork…}: viaja al servidor para iterar ("hazlo rojo")
  designs: [],     // todos los diseños generados en la conversación {id, n, image, spec, asks}
  picked: new Set(), // ids marcados para cotizar juntos
  asks: [],        // lo que pidió el cliente (para la cotización)
  busy: false,
  caps: { ready: true, refs: true, hd: false }
};
let ui;

// El WhatsApp de site.json sigue en placeholder (5210000000000): cada lead se iría al vacío.
const waIsPlaceholder = n => !/^\d{10,15}$/.test(n || '') || /0{7,}$/.test(n);

const designLines = d => {
  const asks = d.asks.map(a => `"${a}"`).join(' → ');
  return [
    `• Producto: ${d.spec.label}`,
    d.spec.summary ? `• Idea: ${d.spec.summary}` : null,
    asks ? `• Lo que pedí: ${asks}` : null,
    d.usedOwnArt ? '• Usé mi propio arte (lo adjunto en este chat)' : null
  ].filter(Boolean);
};

/** Mensaje de WhatsApp para 1 o varios diseños del historial. */
function quoteMessage(designs) {
  if (designs.length === 1) {
    return ['Hola PixelCraft, quiero cotizar esta pieza que diseñé en el Estudio IA:', ...designLines(designs[0]),
      'Te mando la imagen del diseño aquí mismo. ¿Me ayudas con precio, cantidades y tiempos?'].join('\n');
  }
  return [`Hola PixelCraft, quiero cotizar ${designs.length} diseños que hice en el Estudio IA:`,
    ...designs.flatMap(d => ['', `Diseño ${d.n}`, ...designLines(d)]),
    '', 'Te mando las imágenes aquí mismo. ¿Me ayudas con precio, cantidades y tiempos?'].join('\n');
}

function openQuote(designs) {
  if (!designs.length) return;
  if (waIsPlaceholder(store.site.whatsapp)) return toast('Falta configurar el WhatsApp del taller en data/site.json.');
  window.open(wa(store.site.whatsapp, quoteMessage(designs)), '_blank', 'noopener');
}

const picked = () => S.designs.filter(d => S.picked.has(d.id));

/** Registra un diseño generado y devuelve lo que la UI necesita para sus controles (Cotizar + selección múltiple). */
function addDesign(image, spec) {
  const d = { id: S.designs.length + 1, n: S.designs.length + 1, image, spec, asks: S.asks.slice(-3), usedOwnArt: S.refs.length > 0 };
  S.designs.push(d);
  return {
    tag: `Diseño ${d.n}`,
    onQuote: () => openQuote([d]),
    onPick: on => { on ? S.picked.add(d.id) : S.picked.delete(d.id); ui.setSelection(S.picked.size); }
  };
}

/** Envuelve una llamada al servidor con el estado "ocupado" y el indicador de escritura. */
async function withTyping(first, fn) {
  if (S.busy) return;
  S.busy = true;
  ui.setBusy(true);
  const typing = ui.typing(first[0][1]);
  const timers = first.slice(1).map(([ms, msg]) => setTimeout(() => typing.set(msg), ms));
  try {
    await fn();
  } catch (e) {
    console.error('Estudio IA:', e);
    ui.addBot({ error: true, text: e.status ? (ERR[e.status] ?? e.message) : 'No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.' });
  } finally {
    timers.forEach(clearTimeout);
    typing.stop();
    S.busy = false;
    ui.setBusy(false);
    ui.focus();
  }
}

function ask(text) {
  const shown = S.fresh;
  S.fresh = [];
  if (S.busy) return;
  ui.addUser(text, shown);
  return withTyping(WAIT, async () => {
    const res = await post('/api/generate', { prompt: text, images: S.refs, prev: S.prev });
    const image = res.image || res.imageUrl;
    S.prev = res.spec;
    if (text) S.asks.push(text);
    ui.addBot({ text: res.reply, image, ...addDesign(image, res.spec), chips: FOLLOW_CHIPS, onChip: ask });
  });
}

async function onFiles(files) {
  if (!S.caps.refs) return toast('Por ahora el Estudio no acepta imágenes. Describe tu idea con texto.');
  const imgs = files.filter(f => f.type.startsWith('image/'));
  if (!imgs.length) return;
  const room = MAX_IMAGES - S.refs.length;
  if (imgs.length > room) toast(`Máximo ${MAX_IMAGES} imágenes.`);
  for (const f of imgs.slice(0, Math.max(room, 0))) {
    try {
      const data = await prepareImage(f);
      S.refs.push(data);
      S.fresh.push(data);
    } catch (e) { toast(e.message); }
  }
  ui.setTray(S.refs);
  ui.focus();
}

function welcome() {
  ui.addBot({
    text: '¡Hola! Cuéntame qué quieres mandar a hacer: playeras, llaveros 3D, stickers, tazas, letreros… Escribe tu idea o adjunta tu arte y te muestro cómo se vería. Cuando te guste, lo cotizamos por WhatsApp.',
    chips: IDEA_CHIPS, rotate: true, onChip: ask
  });
}

function reset({ quiet = false } = {}) {
  if (S.busy) return;
  Object.assign(S, { refs: [], fresh: [], prev: null, designs: [], picked: new Set(), asks: [] });
  ui.clear();
  ui.setTray([]);
  ui.setSelection(0);
  if (!quiet) welcome();   // quiet: la conversación arranca con otro mensaje (ver seed)
}

/**
 * "Rediseñar con el Estudio IA" desde el catálogo: el chat empieza LIMPIO con el producto como contexto inicial.
 *   1) Adjunta la foto del producto como referencia (si tiene y el servidor acepta imágenes).
 *   2) El asistente confirma el contexto y ofrece generar de inmediato con un toque (no gastamos una generación sin que el cliente lo pida).
 *   3) El prompt queda escrito en el cuadro por si prefiere editarlo antes de enviar.
 */
async function seed({ product, image, prompt }) {
  if (S.busy || S.caps.ready === false || !product) return;
  reset({ quiet: true });
  let attached = false;
  if (image && S.caps.refs !== false) {
    try {
      const blob = await (await fetch(image)).blob();
      const data = await prepareImage(new File([blob], 'producto', { type: blob.type }));
      S.refs.push(data);
      S.fresh.push(data);
      attached = true;
      ui.setTray(S.refs);
    } catch { /* otro origen sin CORS, SVG u otro formato: se sigue solo con el concepto */ }
  }
  const input = document.getElementById('chatInput');
  const setInput = v => { if (input) { input.value = v; input.dispatchEvent(new Event('input')); } };
  const techs = product.techs?.length ? ` (${product.techs.join(' / ')})` : '';
  const GO = 'Generar propuestas ahora';
  ui.addBot({
    text: `Tomé «${product.name}»${techs} como punto de partida. ${attached ? 'Ya adjunté su foto como referencia.' : 'Este producto no tiene foto en el catálogo, así que trabajo con el concepto.'} ¿Lo genero tal cual o quieres cambiar algo (colores, texto, estilo)?`,
    chips: [GO, 'Otros colores', 'Más minimalista', 'Estilo retro'],
    onChip: c => { if (c === GO) { setInput(''); ask(prompt); } else ask(`${c}: ${product.name}`); }
  });
  setInput(prompt);
  ui.focus();
}

export function initStudio() {
  ui = createChatUI({
    onSend: text => ask(text),
    onFiles,
    onRemoveRef: i => {
      const [gone] = S.refs.splice(i, 1);
      S.fresh = S.fresh.filter(f => f !== gone);
      ui.setTray(S.refs);
    },
    onReset: reset,
    onQuoteSelected: () => openQuote(picked()),
    onClearSelection: () => { S.picked.clear(); ui.setSelection(0); }
  });
  // Cupos de la semana: mismo dato que #capacity de la página; se repinta solo cuando cambia (evento capacity:change)
  if (store.capacity) ui.setCapacity(store.capacity);
  document.addEventListener('capacity:change', e => ui.setCapacity(e.detail));
  welcome();
  document.addEventListener('studio:seed', e => seed(e.detail));   // lo dispara js/float.js al abrir con un producto

  // Capacidades del servidor: decide qué botones existen. Si falla, se asume todo disponible y el error real sale al enviar.
  fetch('/api/generate').then(r => (r.ok ? r.json() : Promise.reject())).then(c => {
    Object.assign(S.caps, c);
    ui.setAttachEnabled(c.refs !== false);
    if (c.ready === false) {
      ui.disable('Estudio en mantenimiento. Cotiza por WhatsApp.');
      ui.addBot({ error: true, text: 'El Estudio IA está en mantenimiento. Cuéntanos tu idea por WhatsApp y la hacemos a mano.' });
    }
  }).catch(() => {});
}
