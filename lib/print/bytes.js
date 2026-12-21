// lib/print/bytes.js — Utilidades binarias SIN dependencias (navegador y Node): CRC32, concatenar, enteros, deflate/inflate.
// `CompressionStream` existe en navegadores modernos y en Node 18+, así que el mismo código corre en los dos sitios.
const TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();

/** CRC-32 (el de PNG y ZIP). `prev` permite calcularlo por partes. */
export function crc32(buf, prev = 0) {
  let c = (prev ^ 0xFFFFFFFF) >>> 0;
  for (let i = 0; i < buf.length; i++) c = TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

export function concat(parts) {
  let n = 0; for (const p of parts) n += p.length;
  const out = new Uint8Array(n); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
export const be32 = n => new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
export const le16 = n => new Uint8Array([n & 255, (n >>> 8) & 255]);
export const le32 = n => new Uint8Array([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]);
export const ascii = s => Uint8Array.from(String(s), ch => ch.charCodeAt(0) & 127);
export const utf8 = s => new TextEncoder().encode(String(s));

async function pipe(bytes, stream) {
  const w = stream.writable.getWriter();
  w.write(bytes); w.close();
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}
/** zlib (RFC 1950): el formato que exigen PNG y PDF (FlateDecode). */
export const deflate = bytes => pipe(bytes, new CompressionStream('deflate'));
export const inflate = bytes => pipe(bytes, new DecompressionStream('deflate'));

/** Cede el hilo para que la interfaz pueda repintar entre fases pesadas. */
export const tick = () => new Promise(r => setTimeout(r, 0));
