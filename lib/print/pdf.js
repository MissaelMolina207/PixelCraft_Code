// lib/print/pdf.js — Escritor de PDF 1.4 MÍNIMO y sin dependencias: texto (Helvetica), rectángulos, líneas, polígonos e IMÁGENES en DeviceCMYK / RGB / gris con máscara de transparencia.
// Coordenadas en MILÍMETROS con origen ARRIBA-IZQUIERDA (como una pantalla); aquí se convierten a puntos PDF (1 pt = 1/72 in) con origen abajo-izquierda.
// Un PDF es: cabecera, una lista de "objetos" numerados, una tabla xref con la posición (byte) de cada uno y un trailer. Aquí se arma exactamente eso.
import { concat, ascii, deflate } from './bytes.js';

const PT = 72 / 25.4;                                               // puntos por milímetro
const f = n => (Math.round(n * 1000) / 1000).toString();
const WINANSI = { '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, 'ˆ': 0x88, '‰': 0x89, 'Š': 0x8a, '‹': 0x8b, 'Œ': 0x8c, 'Ž': 0x8e, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '˜': 0x98, '™': 0x99, 'š': 0x9a, '›': 0x9b, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f };
const winAnsi = ch => { const c = ch.charCodeAt(0); return WINANSI[ch] ?? (c < 256 ? c : 63); };
const hex = s => '<' + [...String(s)].map(ch => winAnsi(ch).toString(16).padStart(2, '0')).join('') + '>';
const pdfText = s => '<FEFF' + [...String(s)].map(ch => ch.charCodeAt(0).toString(16).padStart(4, '0')).join('') + '>';   // cadena Unicode (UTF-16BE) para /Info

// Anchos Helvetica (AFM, por 1000 em) de 32 a 126. Se usan para centrar y para partir líneas.
const HW = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015,
  667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333,
  556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
/** Ancho del texto en mm. La negrita se aproxima ×1.06 (margen de seguridad para no desbordar). */
export function textWidth(str, size, bold = false) {
  let w = 0;
  for (const ch of String(str)) { let c = ch.charCodeAt(0); if (c > 126) c = ch.normalize('NFD').charCodeAt(0); w += c >= 32 && c <= 126 ? HW[c - 32] : 556; }
  return (w / 1000) * size * (bold ? 1.06 : 1) / PT;
}
/** Parte `str` en líneas de máximo `maxW` mm (por palabras; una palabra larguísima se corta). */
export function wrap(str, maxW, size, bold = false) {
  const lines = []; let cur = '';
  for (const word of String(str).replace(/\r/g, '').split(/(\s+)/)) {
    if (word === '\n' || /\n/.test(word)) { lines.push(cur.trimEnd()); cur = ''; continue; }
    if (textWidth(cur + word, size, bold) <= maxW) { cur += word; continue; }
    if (cur.trim()) { lines.push(cur.trimEnd()); cur = ''; }
    let w = word.trimStart();
    while (textWidth(w, size, bold) > maxW && w.length > 1) { let k = w.length - 1; while (k > 1 && textWidth(w.slice(0, k), size, bold) > maxW) k--; lines.push(w.slice(0, k)); w = w.slice(k); }
    cur = w;
  }
  if (cur.trim() || !lines.length) lines.push(cur.trimEnd());
  return lines;
}

/** Color → operadores PDF. Número = gris (0 negro … 1 blanco); {rgb:[0-1 ×3]}; {cmyk:[0-1 ×4]}. */
function color(c, stroke) {
  if (typeof c === 'number') return `${f(c)} ${stroke ? 'G' : 'g'}`;
  if (c.rgb) return `${c.rgb.map(f).join(' ')} ${stroke ? 'RG' : 'rg'}`;
  return `${c.cmyk.map(f).join(' ')} ${stroke ? 'K' : 'k'}`;
}

class Page {
  constructor(doc, wMm, hMm, opts) { this.doc = doc; this.w = wMm; this.h = hMm; this.ops = []; this.opts = opts || {}; this.used = new Set(); }
  X(x) { return f(x * PT); } Y(y) { return f((this.h - y) * PT); }
  rect(x, y, w, h, { fill, stroke, lw = 0.2 } = {}) {
    const op = fill != null && stroke != null ? 'B' : fill != null ? 'f' : 'S';
    this.ops.push(`q ${fill != null ? color(fill, false) : ''} ${stroke != null ? `${color(stroke, true)} ${f(lw * PT)} w` : ''} ${this.X(x)} ${this.Y(y + h)} ${f(w * PT)} ${f(h * PT)} re ${op} Q`);
  }
  line(x1, y1, x2, y2, { stroke = 0, lw = 0.2, dash = null } = {}) {
    this.ops.push(`q ${color(stroke, true)} ${f(lw * PT)} w ${dash ? `[${dash.map(d => f(d * PT)).join(' ')}] 0 d` : ''} ${this.X(x1)} ${this.Y(y1)} m ${this.X(x2)} ${this.Y(y2)} l S Q`);
  }
  poly(pts, { fill, stroke, lw = 0.3, close = true } = {}) {
    const path = pts.map(([x, y], i) => `${this.X(x)} ${this.Y(y)} ${i ? 'l' : 'm'}`).join(' ') + (close ? ' h' : '');
    const op = fill != null && stroke != null ? 'B' : fill != null ? 'f' : 'S';
    this.ops.push(`q ${fill != null ? color(fill, false) : ''} ${stroke != null ? `${color(stroke, true)} ${f(lw * PT)} w` : ''} ${path} ${op} Q`);
  }
  /** `y` = línea base. align: 'left' | 'center' | 'right' respecto a `x`. */
  text(str, x, y, { size = 10, bold = false, color: c = 0, align = 'left' } = {}) {
    str = String(str); const wd = textWidth(str, size, bold);
    const px = align === 'center' ? x - wd / 2 : align === 'right' ? x - wd : x;
    this.ops.push(`q BT ${color(c, false)} /${bold ? 'F2' : 'F1'} ${f(size)} Tf ${this.X(px)} ${this.Y(y)} Td ${hex(str)} Tj ET Q`);
  }
  image(img, x, y, w, h) { this.used.add(img); this.ops.push(`q ${f(w * PT)} 0 0 ${f(h * PT)} ${this.X(x)} ${this.Y(y + h)} cm /${img.key} Do Q`); }
}

export class PdfDoc {
  constructor({ title = '', author = '', subject = '', creator = 'PixelCraft print-ready' } = {}) {
    this.objs = [null]; this.meta = { title, author, subject, creator }; this.pages = []; this.images = [];
    this.catalog = this.alloc(); this.pagesId = this.alloc(); this.info = this.alloc();
    this.fonts = [['F1', 'Helvetica'], ['F2', 'Helvetica-Bold']].map(([key, base]) => { const id = this.alloc(); this.set(id, ascii(`<< /Type /Font /Subtype /Type1 /BaseFont /${base} /Encoding /WinAnsiEncoding >>`)); return { key, id }; });
  }
  alloc() { this.objs.push(null); return this.objs.length - 1; }
  set(id, body) { this.objs[id] = body; }
  stream(dict, data) { return concat([ascii(`<< ${dict} /Length ${data.length} >>\nstream\n`), data, ascii('\nendstream')]); }

  /** Registra una imagen. space: 'DeviceCMYK' | 'DeviceRGB' | 'DeviceGray'; `alpha` (Uint8Array w·h) = máscara de transparencia. */
  async addImage({ width, height, data, space = 'DeviceRGB', alpha = null }) {
    let smask = '';
    if (alpha) { const sid = this.alloc(); this.set(sid, this.stream(`/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode`, await deflate(alpha))); smask = ` /SMask ${sid} 0 R`; }
    const id = this.alloc(), key = `Im${this.images.length + 1}`;
    this.set(id, this.stream(`/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /${space} /BitsPerComponent 8 /Filter /FlateDecode${smask}`, await deflate(data)));
    const img = { key, id }; this.images.push(img); return img;
  }
  page(wMm, hMm, opts) { const p = new Page(this, wMm, hMm, opts); this.pages.push(p); return p; }

  async save() {
    const kids = [];
    for (const p of this.pages) {
      const content = this.alloc(), pid = this.alloc(), body = ascii(p.ops.join('\n'));
      this.set(content, this.stream('', body));
      const res = `/Font << ${this.fonts.map(x => `/${x.key} ${x.id} 0 R`).join(' ')} >>` + (p.used.size ? ` /XObject << ${[...p.used].map(x => `/${x.key} ${x.id} 0 R`).join(' ')} >>` : '');   // cada página declara SOLO las imágenes que dibuja
      const trim = p.opts.trim ? ` /TrimBox [${p.opts.trim.map(v => f(v * PT)).join(' ')}]` : '';
      this.set(pid, ascii(`<< /Type /Page /Parent ${this.pagesId} 0 R /MediaBox [0 0 ${f(p.w * PT)} ${f(p.h * PT)}]${trim} /Resources << ${res} >> /Contents ${content} 0 R >>`));
      kids.push(pid);
    }
    this.set(this.catalog, ascii(`<< /Type /Catalog /Pages ${this.pagesId} 0 R >>`));
    this.set(this.pagesId, ascii(`<< /Type /Pages /Kids [${kids.map(k => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`));
    const d = new Date(), pd = `D:${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}${String(d.getUTCHours()).padStart(2, '0')}${String(d.getUTCMinutes()).padStart(2, '0')}${String(d.getUTCSeconds()).padStart(2, '0')}Z`;
    this.set(this.info, ascii(`<< /Title ${pdfText(this.meta.title)} /Author ${pdfText(this.meta.author)} /Subject ${pdfText(this.meta.subject)} /Creator ${pdfText(this.meta.creator)} /CreationDate (${pd}) >>`));
    const parts = [concat([ascii('%PDF-1.4\n%'), new Uint8Array([0xe2, 0xe3, 0xcf, 0xd3]), ascii('\n')])], offsets = [0]; let pos = parts[0].length;
    for (let i = 1; i < this.objs.length; i++) {
      const head = ascii(`${i} 0 obj\n`), tail = ascii('\nendobj\n');
      offsets[i] = pos; parts.push(head, this.objs[i], tail); pos += head.length + this.objs[i].length + tail.length;
    }
    const xref = [`xref\n0 ${this.objs.length}\n0000000000 65535 f \n`, ...offsets.slice(1).map(o => `${String(o).padStart(10, '0')} 00000 n \n`)].join('');
    parts.push(ascii(xref + `trailer\n<< /Size ${this.objs.length} /Root ${this.catalog} 0 R /Info ${this.info} 0 R >>\nstartxref\n${pos}\n%%EOF\n`));
    return concat(parts);
  }
}
