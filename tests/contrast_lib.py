# Escáner de contraste WCAG 2.x sobre el DOM renderizado. Compone el fondo real (alfa sobre ancestros) y compara con el color del texto.
SCAN_JS = r"""
() => {
  const parse = c => {
    let m = c.match(/^rgba?\(([^)]+)\)/);
    if (m) { const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; }
    m = c.match(/^color\(srgb ([^)]+)\)/);
    if (m) { const p = m[1].split(/[ \/]+/).filter(Boolean).map(Number); return { r: p[0]*255, g: p[1]*255, b: p[2]*255, a: p.length > 3 ? p[3] : 1 }; }
    return null;
  };
  const over = (fg, bg) => { const a = fg.a + bg.a * (1 - fg.a); return a === 0 ? {r:0,g:0,b:0,a:0} : { r: (fg.r*fg.a + bg.r*bg.a*(1-fg.a))/a, g: (fg.g*fg.a + bg.g*bg.a*(1-fg.a))/a, b: (fg.b*fg.a + bg.b*bg.a*(1-fg.a))/a, a }; };
  const lum = c => { const f = v => { v/=255; return v <= .03928 ? v/12.92 : Math.pow((v+.055)/1.055, 2.4); }; return .2126*f(c.r) + .7152*f(c.g) + .0722*f(c.b); };
  const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05); };
  const bgOf = el => {
    const chain = []; for (let e = el; e; e = e.parentElement) chain.push(e);
    let acc = null;
    for (const e of chain) {
      const cs = getComputedStyle(e);
      const bg = parse(cs.backgroundColor);
      if (cs.backgroundImage !== 'none' && !(bg && bg.a >= 0.999)) return null;   // degradado sin color base opaco: no medible
      if (bg && bg.a > 0) { acc = acc ? over(acc, bg) : bg; if (acc.a >= 0.999) return acc; }
    }
    const canvas = parse(getComputedStyle(document.documentElement).backgroundColor);
    const base = canvas && canvas.a > 0 ? canvas : (getComputedStyle(document.documentElement).colorScheme.includes('dark') ? {r:0,g:0,b:0,a:1} : {r:255,g:255,b:255,a:1});
    return acc ? over(acc, base) : base;
  };
  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let n; (n = walker.nextNode()); ) {
    const t = n.textContent.trim(); if (!t) continue;
    const el = n.parentElement; if (!el || seen.has(el)) continue;
    if (['SCRIPT','STYLE','NOSCRIPT'].includes(el.tagName)) continue;
    const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) continue;
    if (el.closest('[inert]') || el.closest('[hidden]') || el.closest('[disabled]') || el.disabled || el.closest('[aria-hidden="true"]')) continue;  // los controles deshabilitados están exentos en WCAG
    if (r.right < 0 || r.left > innerWidth || r.bottom < 0 || r.top > document.documentElement.scrollHeight) continue;
    seen.add(el);
    let fg = parse(cs.color); if (!fg) continue;
    const bg = bgOf(el); if (!bg) continue;
    let op = 1; for (let e = el; e; e = e.parentElement) op *= Number(getComputedStyle(e).opacity);
    const fgc = over({ ...fg, a: fg.a * op }, bg);
    const size = parseFloat(cs.fontSize), bold = parseInt(cs.fontWeight, 10) >= 700;
    const large = size >= 24 || (size >= 18.66 && bold);
    const need = large ? 3 : 4.5;
    const rt = ratio(fgc, bg);
    if (rt < need) out.push({ sel: el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''), text: t.slice(0, 40), ratio: Math.round(rt * 100) / 100, need });
  }
  return out;
}
"""
def scan(page):
    return page.evaluate(SCAN_JS)
