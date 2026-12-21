// lib/print/zip.js — Escritor ZIP "store" (sin compresión: los PNG/PDF ya vienen comprimidos). Sin dependencias.
import { concat, le16, le32, utf8, crc32 } from './bytes.js';
const dos = (d = new Date()) => ({ time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() });

/** @param files [{ name, data: Uint8Array }] */
export function zip(files, when = new Date()) {
  const { time, date } = dos(when), locals = [], central = []; let offset = 0;
  for (const f of files) {
    const name = utf8(f.name), crc = crc32(f.data), size = f.data.length;
    if (size >= 0xFFFFFFFF) throw new Error('ZIP: archivo demasiado grande');
    const head = concat([le32(0x04034b50), le16(20), le16(0x0800), le16(0), le16(time), le16(date), le32(crc), le32(size), le32(size), le16(name.length), le16(0), name]);   // 0x0800 = nombres UTF-8
    locals.push(head, f.data);
    central.push(concat([le32(0x02014b50), le16(20), le16(20), le16(0x0800), le16(0), le16(time), le16(date), le32(crc), le32(size), le32(size), le16(name.length), le16(0), le16(0), le16(0), le16(0), le32(0), le32(offset), name]));
    offset += head.length + size;
  }
  const cd = concat(central);
  return concat([...locals, cd, le32(0x06054b50), le16(0), le16(0), le16(files.length), le16(files.length), le32(cd.length), le32(offset), le16(0)]);
}
