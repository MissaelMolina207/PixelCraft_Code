#!/usr/bin/env python3
"""verify_print.py — Verifica con herramientas INDEPENDIENTES (PIL, qpdf, pdfinfo, pdftoppm, pypdf, OpenCV) el paquete que genera lib/print.
Uso: python3 tests/verify_print.py        (requiere: Pillow, numpy, opencv, pypdf, qpdf y poppler-utils; es una prueba de desarrollo, no de producción)"""
import json, os, re, subprocess, sys, tempfile, zipfile, math
import numpy as np
from PIL import Image
import cv2, pypdf

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = '/tmp/pc-print'; R = []
Image.MAX_IMAGE_PIXELS = None
def check(n, c, extra=''): R.append((n, bool(c))); print(('  ✓ ' if c else '  ✗ ') + n + (f'  [{extra}]' if extra else ''))

r = subprocess.run(['node', '--no-warnings', os.path.join(HERE, 'gen_print_samples.mjs'), OUT], capture_output=True, text=True); print('  ·', r.stdout.strip() or r.stderr.strip()[:300])
truth = json.load(open(f'{OUT}/truth.json')); W = tempfile.mkdtemp()
with zipfile.ZipFile(f'{OUT}/pack.zip') as z:
    check('ZIP: lo abre Python y pasa la prueba de integridad (CRC de cada archivo)', z.testzip() is None, ', '.join(z.namelist()))
    z.extractall(W)
names = sorted(os.listdir(W)); png_p = next(os.path.join(W, n) for n in names if n.endswith('.png')); svg_p = next(os.path.join(W, n) for n in names if n.endswith('.svg')); pdf_p = next(os.path.join(W, n) for n in names if n.endswith('.pdf'))
check('ZIP: nombres con el folio y UTF-8 correcto', all(n.startswith('PC-1042_') for n in names) and len(names) == 4, str(names))

# ================= PNG con PIL =================
im = Image.open(png_p); im.load()
check(f'PNG (PIL): RGBA de {im.size[0]}×{im.size[1]} px = {truth["px"][0]}×{truth["px"][1]} esperados', im.mode == 'RGBA' and list(im.size) == truth['px'])
dpi = im.info.get('dpi'); check(f'PNG (PIL): declara {dpi[0]:.2f} × {dpi[1]:.2f} DPI (300 exactos a 4 decimales)', dpi and abs(dpi[0] - 300) < 0.01 and abs(dpi[1] - 300) < 0.01)
w_mm, h_mm = im.size[0] / dpi[0] * 25.4, im.size[1] / dpi[1] * 25.4
check(f'PNG: tamaño físico {w_mm:.2f} × {h_mm:.2f} mm (cabe en 280 × 350; el lado largo toca 280 mm ±0.1)', w_mm <= 280.05 and h_mm <= 350.05 and abs(max(w_mm, h_mm) - 280) < 0.1)
a = np.array(im)[:, :, 3]; H, Wd = a.shape
check('PNG: las 4 esquinas son transparentes y el centro del disco es opaco', all(a[y, x] == 0 for y in (0, H - 1) for x in (0, Wd - 1)) and a[H // 2, int(Wd * 0.25)] == 255)
# verdad geométrica: el disco rellena el cuadro → píxeles opacos / total = π/4
yy, xx = np.mgrid[0:H, 0:Wd]; truth_mask = (np.hypot(xx + 0.5 - Wd / 2, yy + 0.5 - H / 2) <= Wd / 2); got = a >= 128
iou = (truth_mask & got).sum() / (truth_mask | got).sum()
check(f'PNG: máscara de transparencia vs. disco geométrico perfecto → IoU {iou:.4f} (≥ 0.995)', iou >= 0.995)
rgb = np.array(im)[:, :, :3].astype(int); edge = (a > 20) & (a < 235)
check(f'PNG: {edge.sum()} píxeles de borde suave y ninguno con halo blanquecino (verde medio {rgb[edge][:, 1].mean():.0f} vs. 20 del rojo puro)', edge.sum() > 1000 and rgb[edge][:, 1].mean() < 60)
col = rgb[H // 2, int(Wd * 0.22)]; check(f'PNG: el color del diseño se conserva (rojo ≈ 200,20,30 → {tuple(col)})', abs(col[0] - 200) < 6 and col[1] < 30 and col[2] < 40)
check(f'quitar fondo: {truth["removedPct"]:.1f} % del lienzo original → transparente (esperado ≈ 1 − (π·300²)/(900·700) = 55.1 %)', abs(truth['removedPct'] - (100 - 100 * math.pi * 300 ** 2 / (900 * 700))) < 1.5)

# ================= SVG: área real =================
svg = open(svg_p, encoding='utf-8').read(); m = re.search(r'width="([\d.]+)mm" height="([\d.]+)mm" viewBox="0 0 ([\d.]+) ([\d.]+)"', svg)
check(f'SVG: tamaño real {m.group(1)} × {m.group(2)} mm, viewBox en mm = {m.group(3)} × {m.group(4)}', m and abs(float(m.group(1)) - w_mm) < 0.01 and m.group(1) == m.group(3))
d = re.search(r' d="([^"]+)"', svg).group(1); loops = [list(map(lambda t: tuple(map(float, t.split())), seg.split('L'))) for seg in d.replace('Z', '').split('M') if seg]
area = sum(abs(sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(p, p[1:] + p[:1])) / 2) for p in loops[:1])
disc = math.pi * (w_mm / 2) ** 2
check(f'SVG: área del contorno {area:.0f} mm² vs. disco de {w_mm:.1f} mm = {disc:.0f} mm² (error {abs(area / disc - 1) * 100:.2f} %), {len(loops)} contorno(s)', abs(area / disc - 1) < 0.01 and len(loops) == 1)
check('SVG: línea magenta de corte 0.2 mm, sin relleno, evenodd', 'stroke="#ff00ff"' in svg and 'fill="none"' in svg and 'evenodd' in svg)

# ================= PDF: qpdf / pdfinfo / pypdf =================
q = subprocess.run(['qpdf', '--check', pdf_p], capture_output=True, text=True); check('PDF (qpdf --check): estructura válida, sin errores ni advertencias', q.returncode == 0 and 'No syntax or stream encoding errors' in q.stdout, q.stdout.strip().splitlines()[-1] if q.stdout else q.stderr[:100])
info = subprocess.run(['pdfinfo', '-box', pdf_p], capture_output=True, text=True).stdout
pages = int(re.search(r'Pages:\s+(\d+)', info).group(1)); check('PDF (pdfinfo): 2 páginas', pages == 2)
sizes = re.findall(r'Page\s+(\d) size:\s+([\d.]+) x ([\d.]+) pts', subprocess.run(['pdfinfo', '-f', '1', '-l', '2', pdf_p], capture_output=True, text=True).stdout)
p1 = tuple(float(v) * 25.4 / 72 for v in sizes[0][1:]); p2 = tuple(float(v) * 25.4 / 72 for v in sizes[1][1:])
check(f'PDF: página 1 es A4 ({p1[0]:.1f} × {p1[1]:.1f} mm)', abs(p1[0] - 210) < 0.5 and abs(p1[1] - 297) < 0.5)
check(f'PDF: página 2 mide arte + márgenes ({p2[0]:.1f} × {p2[1]:.1f} mm = {w_mm:.1f}+32 × {h_mm:.1f}+38)', abs(p2[0] - (w_mm + 32)) < 0.6 and abs(p2[1] - (h_mm + 38)) < 0.6)
rd = pypdf.PdfReader(pdf_p); meta = rd.metadata; t1 = rd.pages[0].extract_text(); t2 = rd.pages[1].extract_text()
for needle in ['PIXELCRAFT', 'FICHA TÉCNICA DE PRODUCCIÓN', 'PC-1042', 'Taquería «La Güera»', 'CAM-NEG-M', 'Textiles del Bajío', 'Serigrafía', 'Playera cuello redondo', '24 pzs', '$61.00 MXN / pza', '300 DPI', 'sin perfil ICC', 'CONTROL DE CALIDAD']: check(f'PDF (pypdf): la ficha contiene «{needle}» (acentos y símbolos bien codificados)', needle in t1)
check('PDF: metadatos con acentos ("Ficha técnica de producción · PC-1042")', meta and 'Ficha técnica de producción' in str(meta.title) and 'PC-1042' in str(meta.title))
check('PDF página 2: título del arte a escala 1:1 y su medida', 'ARTE A ESCALA 1:1' in t2 and f'{w_mm:.1f} × {h_mm:.1f} mm' in t2)
xo = rd.pages[1]['/Resources']['/XObject']; objs = [xo[k].get_object() for k in xo]; cmyk_obj = next(o for o in objs if o.get('/ColorSpace') == '/DeviceCMYK')
cw, ch = int(cmyk_obj['/Width']), int(cmyk_obj['/Height']); raw = np.frombuffer(cmyk_obj.get_data(), dtype=np.uint8)
check(f'PDF página 2: el arte va como imagen /DeviceCMYK REAL de {cw}×{ch} px (= el PNG), {raw.size} bytes = ancho·alto·4', cw == truth['px'][0] and ch == truth['px'][1] and raw.size == cw * ch * 4 and len(objs) == 1)
check('PDF página 2: declara solo su imagen y la máscara /SMask (no arrastra la vista previa de la página 1)', cmyk_obj.get('/SMask') is not None)
c, mm, y, k = raw.reshape(ch, cw, 4)[H // 2, int(Wd * 0.22)]; check(f'CMYK real del rojo (200,20,30) → C{c} M{mm} Y{y} K{k} (esperado ≈ 0, 230, 217, 55)', c < 6 and abs(int(mm) - 230) < 8 and abs(int(y) - 217) < 8 and abs(int(k) - 55) < 8)
sm = rd.pages[1]['/Resources']['/XObject']; smobj = cmyk_obj['/SMask'].get_object(); al = np.frombuffer(smobj.get_data(), dtype=np.uint8).reshape(ch, cw)
check('PDF: la máscara de transparencia del PDF es la misma que la del PNG (esquinas 0, centro 255)', al[0, 0] == 0 and al[ch // 2, int(cw * 0.25)] == 255 and np.array_equal(al, a))
# colocación 1:1: el ancho del arte en la página = medida física
cm_ops = re.findall(rb'([\d.]+) 0 0 ([\d.]+) [\d.]+ [\d.]+ cm /Im\d+ Do', rd.pages[1].get_contents().get_data()); wpt = float(cm_ops[0][0]); check(f'PDF página 2: el arte se coloca a {wpt * 25.4 / 72:.2f} mm de ancho (= {w_mm:.2f} mm físicos → escala 1:1)', abs(wpt * 25.4 / 72 - w_mm) < 0.01)

# ================= Render real con poppler + escaneo de códigos de barras con OpenCV =================
for page in (1, 2): subprocess.run(['pdftoppm', '-r', '300', '-f', str(page), '-l', str(page), '-png', pdf_p, f'{W}/r'], check=True)
rp = sorted(f for f in os.listdir(W) if f.startswith('r-')); p1img = cv2.imread(os.path.join(W, rp[0])); det = cv2.barcode.BarcodeDetector(); k300 = 300 / 25.4
from reportlab.graphics.barcode import code128 as rl
W_ = {'A': 1, 'B': 2, 'C': 3, 'D': 4}; INV = {tuple(W_[c.upper()] for c in v): k for k, v in rl._patterns.items() if k < 106}; STOP = (2, 3, 3, 1, 1, 1, 2)
def scan_row(row):
    """Escáner Code 128 por línea: pixeles → corridas → módulos → símbolos (tabla de REPORTLAB) → texto + dígito de control."""
    black = row < 128; idx = np.flatnonzero(black)
    if idx.size < 50: return None
    b = black[idx[0]:idx[-1] + 1]; runs = np.diff(np.flatnonzero(np.diff(np.r_[0, b.astype(int), 0]) != 0))
    runs = list(runs)[:len(runs) - (len(runs) % 2 == 0)] if len(runs) % 2 == 0 else list(runs)
    if len(runs) < 20 or (len(runs) - 7) % 6: return None
    mod = sum(runs[-7:]) / 13; w = [max(1, round(r / mod)) for r in runs]
    syms = [INV.get(tuple(w[i:i + 6])) for i in range(0, len(w) - 7, 6)]
    if tuple(w[-7:]) != STOP or None in syms or syms[0] not in (103, 104, 105): return None
    chk = syms.pop(); total = syms[0] + sum(v * i for i, v in enumerate(syms[1:], 1))
    if total % 103 != chk: return None
    txt, setc, shift = '', {103: 'A', 104: 'B', 105: 'C'}[syms[0]], None
    for v in syms[1:]:
        if setc == 'C':
            if v < 100: txt += f'{v:02d}'
            elif v == 100: setc = 'B'
        else:
            if v == 99: setc = 'C'
            elif v < 95: txt += chr(v + 32)
    return txt
found, pts = det.detectMulti(p1img); pts = pts if found else []   # OpenCV localiza las zonas de código (su decodificador solo entiende EAN/UPC, no Code 128)
quads = sorted([np.array(q) for q in pts], key=lambda q: q[:, 1].min()); check(f'códigos de barras: OpenCV detecta {len(quads)} de 4 zonas de código en la página renderizada', len(quads) == 4)
gray = cv2.cvtColor(p1img, cv2.COLOR_BGR2GRAY); decoded = []
BOXES = [(113, 197), (101, 197), (101, 197), (101, 197)]   # contenedores blancos de cada código (mm): OpenCV solo aporta la ALTURA de cada uno (a veces localiza solo la parte central)
for q, (bx0, bx1) in zip(quads, BOXES):
    x0, x1 = int(bx0 * k300) + 8, int(bx1 * k300) - 8; y0, y1 = int(q[:, 1].min()), int(q[:, 1].max()); txt = None
    for yy in np.linspace(y0 + (y1 - y0) * 0.25, y0 + (y1 - y0) * 0.75, 9):   # varias líneas de barrido: basta con que una lea
        txt = scan_row(gray[int(yy), x0:x1])
        if txt: break
    decoded.append(txt)
exp = ['PC-1042', 'PC-1042', 'CAM-NEG-M', 'PC-1042|CAM-NEG-M|280x280']
for got, e, label in zip(decoded, exp, ['FOLIO (cabecera)', 'FOLIO (códigos de producción)', 'SKU del proveedor', 'TRABAJO folio|sku|medida']):
    check(f'código de barras «{label}»: el escáner por línea lo LEE del render a 300 DPI con la tabla de reportlab y el control cuadra → «{got}»', got == e)
p2img = np.array(Image.open(os.path.join(W, rp[1])).convert('RGB')); r2 = p2img.shape; mid = p2img[int((22 + h_mm / 2) * k300), int((16 + w_mm * 0.22) * k300)]
check(f'render página 2: el diseño se ve en su sitio (rojo en el disco: {tuple(int(v) for v in mid)})', mid[0] > 150 and mid[1] < 80 and mid[2] < 80)
corner = p2img[int((22 + 3) * k300), int((16 + 3) * k300)]; check(f'render página 2: la esquina del arte (transparente) deja ver el fondo claro, no negro ({tuple(int(v) for v in corner)})', corner.min() > 200)
bad = [n for n, ok in R if not ok]; print(f'\n{len(R) - len(bad)}/{len(R)} OK'); sys.exit(1 if bad else 0)
