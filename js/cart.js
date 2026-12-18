// js/cart.js — Carrito lateral. Accesible: cerrado = `inert` (nada dentro se puede enfocar con Tab), Esc y clic en el fondo
// lo cierran, el foco entra al abrir y vuelve al botón al cerrar. Los textos se ESCAPAN (los nombres vienen del catálogo editable).
import { $, fmt, toast, post } from './utils.js';
import { store } from './store.js';
import { check, getCP } from './geofence.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** Solo imágenes conocidas: miniatura del Estudio (data URL), rutas del sitio o https. */
const safeImg = s => (/^(data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+|img\/[\w.\-\/]+|https:\/\/[^\s"'<>]+)$/.test(s || '') ? s : '');

const CART_KEY = 'pc-cart';
let lastFocus = null;
const isOpen = () => $('#cart').classList.contains('open');

/** El carrito sobrevive a recargar o cerrar la pestaña: es lo que el cliente quiere comprar después. */
function loadCart() {
  try {
    const raw = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
    if (!Array.isArray(raw)) return;
    store.cart = raw.filter(i => i && typeof i.id === 'string' && i.id && typeof i.name === 'string' && Number.isFinite(+i.price))
      .slice(0, 40)
      .map(i => {
        const live = store.products.find(p => p.id === i.id);
        return {
          id: i.id,
          name: (live?.name || i.name).slice(0, 200),
          price: live ? +live.price : +i.price,
          img: live?.img || (typeof i.img === 'string' && !i.img.startsWith('data:') ? i.img : '')
        };
      });
  } catch { /* sin storage o JSON roto: el carrito arranca vacío */ }
}

/** Quita del carrito los productos locales que el CP actual no cubre. true = se quitó algo (se avisa al cliente). */
function pruneRestricted() {
  const out = store.cart.filter(i => { const p = store.products.find(x => x.id === i.id); return p && !check(p).ok; });
  if (!out.length) return false;
  store.cart = store.cart.filter(i => !out.includes(i));
  changed();
  toast(`Quitamos ${out.length} producto(s) local(es): no hay cobertura para tu CP.`);
  return true;
}

function saveCart() {
  const slim = store.cart.map(i => ({ id: i.id, name: i.name, price: i.price, img: (i.img || '').startsWith('data:') ? '' : (i.img || '') }));
  try { localStorage.setItem(CART_KEY, JSON.stringify(slim)); } catch { /* modo privado: dura solo esta visita */ }
}

function changed() {
  saveCart();
  draw();
  document.dispatchEvent(new CustomEvent('cart:change'));
}

function setOpen(open) {
  const cart = $('#cart'), scrim = $('#cartScrim'), btn = $('#cartBtn');
  if (open === isOpen()) return;
  cart.classList.toggle('open', open);
  cart.inert = !open;
  btn?.setAttribute('aria-expanded', String(open));
  if (open) {
    lastFocus = document.activeElement;
    scrim.hidden = false;
    requestAnimationFrame(() => scrim.classList.add('show'));
    document.body.classList.add('no-scroll');
    $('#closeCart').focus();
  } else {
    scrim.classList.remove('show');
    setTimeout(() => { if (!isOpen()) scrim.hidden = true; }, 260);
    if (!document.body.classList.contains('studio-open')) document.body.classList.remove('no-scroll');
    (lastFocus && document.contains(lastFocus) ? lastFocus : btn)?.focus?.({ preventScroll: true });
  }
}

export function addItem(item) {
  store.cart.push({ id: item.id, name: item.name, price: item.price, img: item.img || '' });
  changed();
  toast('Agregado: ' + item.name);
}
export const openCart = () => setOpen(true);

function draw() {
  const c = store.cart;
  $('#count').textContent = c.length;
  $('#items').innerHTML = c.length
    ? c.map((i, k) => `<div class="item">${safeImg(i.img) ? `<img src="${safeImg(i.img)}" alt="">` : ''}<span>${esc(i.name)}<br><small>${fmt(i.price)}</small></span><button class="btn" data-rm="${k}" aria-label="Quitar ${esc(i.name)}">✕</button></div>`).join('')
    : '<p style="color:var(--muted)">Vacío. Como tu bandeja antes de lanzar la campaña.</p>';
  $('#total').textContent = 'Total: ' + fmt(c.reduce((s, i) => s + i.price, 0));
}

export function initCart() {
  loadCart();
  draw();
  document.addEventListener('cp:change', pruneRestricted);
  const btn = $('#cartBtn');
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-controls', 'cart');
  btn.onclick = () => setOpen(!isOpen());
  $('#closeCart').onclick = () => setOpen(false);
  $('#cartScrim').addEventListener('click', () => setOpen(false));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && isOpen()) setOpen(false); });
  $('#items').onclick = e => { const b = e.target.closest('[data-rm]'); if (b) { store.cart.splice(+b.dataset.rm, 1); changed(); } };
  $('#pay').onclick = async () => {
    if (!store.cart.length) return toast('Agrega algo primero.');
    if (pruneRestricted()) return;
    try {
      // Solo viajan IDs: el servidor recalcula precios. El cliente nunca decide cuánto pagas.
      const { url } = await post('/api/checkout', { items: store.cart.map(i => i.id), cp: getCP() });
      location.href = url;
    } catch { toast('Pagos aún no configurados. Cotiza por WhatsApp mientras tanto.'); }
  };
}
