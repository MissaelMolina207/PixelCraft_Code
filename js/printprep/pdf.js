// js/printprep/pdf.js — Escritor de PDF mínimo (sin dependencias): páginas, texto Helvetica, rectángulos e imágenes (con Flate si el navegador lo soporta).
const enc = new TextEncoder();
const latin1 = s => Uint8Array.from(String(s), c => (c.charCodeAt(0) < 256 ? c.charCodeAt(0) : 63)); // WinAnsi ≈ Latin-1: acentos y ñ funcionan
export const pdfStr = s => '(' + String(s).replace(/[\\()]/g, '\\$&').replace(/[\r\n]+/g, ' ') + ')';
export const num = n => (Math.round(n * 1000) / 1000).toString();

export async function deflate(u8) {
  if (typeof CompressionStream === 'undefined') return null;
  const s = new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

export class Pdf {
  constructor() { this.objs = [null, null, null]; this.pages = []; this.fonts = { F1: 'Helvetica', F2: 'Helvetica-Bold' }; } // ids 1 catálogo · 2 páginas · 3.. reservado
  add(dict, stream = null) { this.objs.push({ dict, stream }); return this.objs.length; } // devuelve el id (1-based: objs[0] sin usar)
  /** Imagen XObject. Devuelve su id. */
  async image({ w, h, cs, data, smask = null }) {
    const z = await deflate(data);
    return this.add(`/Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /${cs} /BitsPerComponent 8${z ? ' /Filter /FlateDecode' : ''}${smask ? ` /SMask ${smask} 0 R` : ''}`, z || data);
  }
  /** content = string de operadores; images = { Im1: id } */
  page(wPt, hPt, content, images = {}) {
    const cid = this.add('', latin1(content));
    this.pages.push({ wPt, hPt, cid, images });
  }
  build() {
    const fontIds = {};
    for (const [k, base] of Object.entries(this.fonts)) fontIds[k] = this.add(`/Type /Font /Subtype /Type1 /BaseFont /${base} /Encoding /WinAnsiEncoding`);
    const kids = this.pages.map(p => {
      const xo = Object.entries(p.images).map(([k, id]) => `/${k} ${id} 0 R`).join(' ');
      const fo = Object.entries(fontIds).map(([k, id]) => `/${k} ${id} 0 R`).join(' ');
      return this.add(`/Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(p.wPt)} ${num(p.hPt)}] /Contents ${p.cid} 0 R /Resources << /Font << ${fo} >> /XObject << ${xo} >> >>`);
    });
    this.objs[1] = { dict: '/Type /Catalog /Pages 2 0 R', stream: null };
    this.objs[2] = { dict: `/Type /Pages /Count ${kids.length} /Kids [${kids.map(k => `${k} 0 R`).join(' ')}]`, stream: null };
    const parts = [enc.encode('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')]; let off = parts[0].length; const offsets = [];
    const push = u8 => { parts.push(u8); off += u8.length; };
    this.objs.forEach((o, i) => {
      if (!o) return;
      offsets[i] = off;
      push(enc.encode(`${i} 0 obj\n<< ${o.dict}${o.stream ? ` /Length ${o.stream.length}` : ''} >>\n`));
      if (o.stream) { push(enc.encode('stream\n')); push(o.stream); push(enc.encode('\nendstream\n')); }
      push(enc.encode('endobj\n'));
    });
    const xref = off, n = this.objs.length;
    let x = `xref\n0 ${n}\n0000000000 65535 f \n`;
    for (let i = 1; i < n; i++) x += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    push(enc.encode(`${x}trailer\n<< /Size ${n} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
    return new Blob(parts, { type: 'application/pdf' });
  }
}

/** Ayudantes de contenido (coordenadas PDF: origen abajo-izquierda, unidades pt). */
export const C = {
  text: (x, y, s, size = 10, bold = false, gray = 0) => `BT /${bold ? 'F2' : 'F1'} ${size} Tf ${num(gray)} g ${num(x)} ${num(y)} Td ${pdfStr(s)} Tj ET\n`,
  rect: (x, y, w, h, gray = 0) => `${num(gray)} g ${num(x)} ${num(y)} ${num(w)} ${num(h)} re f\n`,
  line: (x1, y1, x2, y2, wd = 0.5, gray = 0) => `${num(wd)} w ${num(gray)} G ${num(x1)} ${num(y1)} m ${num(x2)} ${num(y2)} l S\n`,
  image: (name, x, y, w, h) => `q ${num(w)} 0 0 ${num(h)} ${num(x)} ${num(y)} cm /${name} Do Q\n`
};
