// lib/admin/printprep.js — Pipeline de impresión, parte de SERVIDOR: solo lo que necesita un modelo externo (quitar fondo).
// DPI, vectores, CMYK y PDF se hacen en el navegador (js/printprep/*): cero dependencias y sin gastar crédito.
import { getToken, runModel, toDataUrl, ReplicateError } from '../replicate.js';
import { HttpError, bad } from './http.js';

const MODEL = () => (process.env.REMOVEBG_MODEL || 'bria/remove-background').trim();
const DATA_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_CHARS = 4_200_000; // ≈3 MB de imagen: el límite de cuerpo de Vercel es 4.5 MB

/** POST { image: dataURL } → { image: dataURL (PNG con transparencia) | null, url } */
export async function printprepHandler({ method, body }) {
  if (method !== 'POST') throw bad('Método no permitido');
  const image = String(body?.image || '');
  if (!DATA_URL.test(image)) throw bad('Envía una imagen PNG, JPG o WebP');
  if (image.length > MAX_CHARS) throw bad('La imagen pesa demasiado: reduce su tamaño (máx. ≈3 MB)');
  const token = getToken();
  if (!token) throw new HttpError(503, 'Falta REPLICATE_API_TOKEN en Vercel: es lo que quita el fondo.');
  try {
    const url = await runModel(MODEL(), { image }, { token, waitSeconds: 30, deadlineMs: 55_000 });
    return { image: await toDataUrl(url), url };
  } catch (e) {
    if (!(e instanceof ReplicateError)) throw e;
    console.error('[printprep]', e.status, e.detail || e.message);
    const msg = e.status === 402 ? 'Replicate sin crédito' : e.status === 401 ? 'Token de Replicate no válido' : e.status === 504 ? 'Replicate tardó demasiado, intenta de nuevo' : 'No se pudo quitar el fondo';
    throw new HttpError(502, msg);
  }
}
