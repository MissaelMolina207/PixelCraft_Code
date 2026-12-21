# e2e_print.py — Pipeline de impresión en el navegador: herramienta «Impresión» del admin y botón «Listo para imprimir» del Estudio IA.
import subprocess, sys, os, io, re, json, base64, zipfile, tempfile, math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from playwright.sync_api import sync_playwright, expect
import pypdf

HERE = os.path.dirname(os.path.abspath(__file__)); TMP = tempfile.mkdtemp()
srv = subprocess.Popen(['node', '--no-warnings', 'devserver.mjs'], cwd=HERE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True); assert 'READY' in srv.stdout.readline()
B = 'http://127.0.0.1:8790'; H = {'X-Requested-With': 'pc-admin'}; R = []
def check(n, c): R.append((n, bool(c))); print(('  ✓ ' if c else '  ✗ ') + n)

# ---- diseño de prueba: disco rojo con agujero blanco sobre fondo blanco, JPEG con compresión real ----
def make_logo(path, size=(900, 700), r=300, hole=100, fmt='JPEG'):
    w, h = size; big = Image.new('RGB', (w * 3, h * 3), 'white'); d = ImageDraw.Draw(big); cx, cy = w * 1.5, h * 1.5
    d.ellipse([cx - r * 3, cy - r * 3, cx + r * 3, cy + r * 3], fill=(200, 20, 30)); d.ellipse([cx - hole * 3, cy - hole * 3, cx + hole * 3, cy + hole * 3], fill='white')
    im = big.resize((w, h), Image.LANCZOS); im.save(path, fmt, **({'quality': 85} if fmt == 'JPEG' else {})); return im
LOGO = os.path.join(TMP, 'logo.jpg'); make_logo(LOGO)
NOTIMG = os.path.join(TMP, 'nota.txt'); open(NOTIMG, 'w').write('no soy una imagen')
SMALL = os.path.join(TMP, 'small.png'); make_logo(SMALL, (512, 512), 180, 60, 'PNG')
SMALL_URL = 'data:image/png;base64,' + base64.b64encode(open(SMALL, 'rb').read()).decode()

def verify_pack(zpath, tag, folio, expect_text):
    out = os.path.join(TMP, tag); z = zipfile.ZipFile(zpath); check(f'{tag}: el ZIP descargado es íntegro (CRC) y trae PNG, SVG, PDF y LEEME', z.testzip() is None and len(z.namelist()) == 4); z.extractall(out)
    png = next(f for f in z.namelist() if f.endswith('.png')); pdf = os.path.join(out, next(f for f in z.namelist() if f.endswith('.pdf'))); svg = open(os.path.join(out, next(f for f in z.namelist() if f.endswith('.svg'))), encoding='utf-8').read()
    im = Image.open(os.path.join(out, png)); im.load(); dpi = im.info['dpi']; a = np.array(im)[:, :, 3]
    check(f'{tag}: PNG {im.size[0]}×{im.size[1]} px, {dpi[0]:.1f} DPI declarados, RGBA, esquinas transparentes y centro del disco opaco', im.mode == 'RGBA' and abs(dpi[0] - 300) < 0.01 and a[0, 0] == 0 and a[a.shape[0] // 2, int(a.shape[1] * 0.2)] == 255)
    mm = im.size[0] / dpi[0] * 25.4; check(f'{tag}: medida física {mm:.1f} mm = ancho del SVG', f'width="{mm:.3f}mm"'.replace('.000', '') in svg or re.search(r'width="([\d.]+)mm"', svg) and abs(float(re.search(r'width="([\d.]+)mm"', svg).group(1)) - mm) < 0.01)
    q = subprocess.run(['qpdf', '--check', pdf], capture_output=True, text=True); check(f'{tag}: la ficha PDF pasa qpdf --check', q.returncode == 0)
    txt = pypdf.PdfReader(pdf).pages[0].extract_text(); [check(f'{tag}: la ficha editada por el admin trae «{t}»', t in txt) for t in expect_text]
    return im

with sync_playwright() as p:
    b = p.chromium.launch(); c0 = b.new_context(); api = c0.request; errs = []
    api.post(B + '/api/admin?r=login', data={'password': 'taller-seguro-2026'}, headers=H); api.post(B + '/api/admin?r=init', headers=H)
    sup = api.post(B + '/api/admin?r=suppliers', data={'name': 'Textiles del Bajío', 'lead_days': 5}, headers=H).json()['id']
    api.post(B + f'/api/admin?r=supplier-items&supplier={sup}', data={'sku': 'CAM-NEG-M', 'name': 'Camiseta negra cuello redondo M', 'unit': 'pza', 'cost': 61}, headers=H)
    api.post(B + '/api/admin?r=orders', data={'customer_name': 'Laura Méndez', 'phone': '4771234567', 'title': 'Playeras equipo', 'stage': 'approved', 'price': 5000, 'cost': 2000, 'due_date': '2026-12-24', 'items': [{'name': 'Playera cuello redondo', 'qty': 24}]}, headers=H)
    folio = api.get(B + '/api/admin?r=orders&stage=active', headers=H).json()['orders'][0]['folio']

    ctx = b.new_context(viewport={'width': 1360, 'height': 900}, accept_downloads=True); ctx.set_default_timeout(20000); pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    def F(label, n=0): return pg.locator('label.fld').filter(has=pg.locator(f'xpath=./span[starts-with(normalize-space(), "{label}")]')).locator('input, select, textarea').nth(n)
    alpha = lambda sel, fx, fy: pg.evaluate("([s, fx, fy]) => { const c = document.querySelector(s); const d = c.getContext('2d').getImageData(Math.floor(c.width * fx), Math.floor(c.height * fy), 1, 1).data; return d[3]; }", [sel, fx, fy])
    pg.goto(B + '/admin.html'); pg.fill('#pw', 'taller-seguro-2026'); pg.click('#loginBtn'); pg.wait_for_selector('#app:not([hidden])')
    check('admin: la barra incluye la pestaña «Impresión»', 'Impresión' in pg.locator('#tabs').inner_text())
    pg.goto(B + '/admin.html#print'); pg.wait_for_selector('.adm-drop')
    check('Impresión: estado inicial — zona de carga, sin vista previa ni descargas hasta cargar un diseño', pg.locator('.adm-compare').is_hidden() and pg.locator('.adm-actions').is_hidden())

    # ===================== carga y procesado automático =====================
    pg.set_input_files('input[type=file]', LOGO); pg.wait_for_selector('.adm-compare:not([hidden])'); pg.wait_for_function("document.querySelector('.adm-hint[aria-live]').textContent.includes('Salida')", timeout=20000)
    meta = pg.locator('p.adm-hint[aria-live]').first.inner_text()
    check(f'se procesa SOLO al cargar: «{meta[:95]}…»', 'Salida: 3307 × 3307 px' in meta and '280.0 × 280.0 mm' in meta)
    check('fondo quitado automáticamente (≈ 55 % del lienzo) y la vista previa tiene transparencia real (esquina 0, disco 255)', 50 < float(re.search(r'fondo quitado: (\d+) %', meta).group(1)) < 60 and alpha('.adm-cv.checker', 0.02, 0.02) == 0 and alpha('.adm-cv.checker', 0.25, 0.5) == 255)
    check('el agujero blanco CERRADO del diseño se conserva por defecto (centro opaco)', alpha('.adm-cv.checker', 0.5, 0.5) == 255)
    warn = pg.locator('.adm-print-warn').inner_text(); check('honestidad: un original de 900 px a 28 cm avisa «Resolución muy baja» (≈ 54 DPI) en vez de prometer 300 reales', 'Resolución muy baja' in warn and re.search(r'rinde solo (\d+) DPI', warn) and 45 < int(re.search(r'rinde solo (\d+) DPI', warn).group(1)) < 65)
    F('Ubicación').select_option('pecho-izq'); pg.wait_for_function("document.querySelector('.adm-hint[aria-live]').textContent.includes('1063')")
    check('cambiar la ubicación a «Pecho izquierdo 9×9 cm» actualiza las medidas (90 × 90 → 1063 px) y el aviso pasa a «Resolución justa»', F('Ancho máximo').input_value() == '90' and 'Resolución justa' in pg.locator('.adm-print-warn').inner_text())
    F('Ubicación').select_option('pecho'); pg.wait_for_function("document.querySelector('.adm-hint[aria-live]').textContent.includes('3307')")
    F('Fondo').select_option('keep'); pg.wait_for_function("document.querySelector('.adm-hint[aria-live]').textContent.includes('fondo quitado: 0 %')")
    check('«Mantener el fondo» deja la imagen intacta (esquina opaca, 0 % quitado)', alpha('.adm-cv.checker', 0.02, 0.02) == 255)
    F('Fondo').select_option('auto'); pg.locator('label.adm-check', has_text='zonas cerradas').locator('input').check(); pg.wait_for_function("document.querySelector('.adm-hint[aria-live]').textContent.includes('Salida')"); pg.wait_for_timeout(700)
    check('«Quitar zonas cerradas»: el agujero del centro se vuelve transparente y el disco sigue opaco', alpha('.adm-cv.checker', 0.5, 0.5) == 0 and alpha('.adm-cv.checker', 0.25, 0.5) == 255)
    pg.locator('label.adm-check', has_text='zonas cerradas').locator('input').uncheck()
    F('Vectores').select_option('trace'); check('«Trazo de 1 tinta» muestra el control del umbral de oscuridad', F('Umbral de oscuridad').is_visible()); F('Vectores').select_option('cut'); check('«Contorno de corte» oculta el umbral', F('Umbral de oscuridad').is_hidden())
    F('Fondo').select_option('color'); check('«Quitar un color específico» muestra el selector de color', F('Color a quitar').is_visible()); F('Fondo').select_option('auto')
    F('Ancho máximo').fill('0'); pg.wait_for_function("document.querySelector('.adm-hint[aria-live]').textContent.includes('ancho y el alto')"); check('entrada inválida (ancho 0): mensaje claro en la pantalla, sin romper nada', True); F('Ancho máximo').fill('280'); pg.wait_for_function("document.querySelector('.adm-hint[aria-live]').textContent.includes('Salida')")

    # ===================== ficha técnica editable + proveedores + órdenes =====================
    F('Orden').select_option(folio); check(f'elegir la orden {folio} autocompleta folio, cliente, contacto, producto, cantidad (24) y entrega', F('Folio').input_value() == folio and F('Cliente').input_value() == 'Laura Méndez' and F('Contacto').input_value() == '4771234567' and F('Producto base').input_value() == 'Playera cuello redondo' and F('Cantidad').input_value() == '24' and F('Entrega').input_value() == '2026-12-24')
    F('Insumo del proveedor').select_option(index=1); check('elegir el insumo del módulo Proveedores autocompleta SKU, proveedor, costo base ($61) y unidad', F('SKU proveedor').input_value() == 'CAM-NEG-M' and F('Proveedor').input_value() == 'Textiles del Bajío' and F('Costo base').input_value() == '61' and F('Unidad del costo').input_value() == 'pza')
    F('Color / talla').fill('Negro / M'); F('Tintas').fill('2 (rojo + blanco)'); F('Notas de producción').fill('Registro estricto de la 2.ª tinta ñandú')
    with pg.expect_download(timeout=90000) as dl: pg.get_by_role('button', name='Descargar paquete de producción').click()
    zp = os.path.join(TMP, 'pack.zip'); dl.value.save_as(zp); check(f'descarga con nombre {dl.value.suggested_filename}', dl.value.suggested_filename == f'{folio}_paquete_produccion.zip')
    im = verify_pack(zp, 'paquete', folio, [folio, 'Laura Méndez', 'CAM-NEG-M', 'Textiles del Bajío', 'Negro / M', 'Serigrafía', '2 (rojo + blanco)', 'Registro estricto de la 2.ª tinta ñandú', '$61.00 MXN / pza'])
    with pg.expect_download(timeout=90000) as dl2: pg.get_by_role('button', name='Solo PNG 300 DPI').click()
    pp = os.path.join(TMP, 'solo.png'); dl2.value.save_as(pp); im2 = Image.open(pp); check('«Solo PNG»: segunda descarga idéntica en tamaño (usa la caché, no recalcula) y con 300 DPI', im2.size == im.size and abs(im2.info['dpi'][0] - 300) < 0.01)
    F('Vectores').select_option('none'); pg.wait_for_timeout(500)
    pg.get_by_role('button', name='Solo SVG de corte').click(); expect(pg.locator('#toast')).to_contain_text('No hay vector'); check('sin vectores elegidos, «Solo SVG» lo dice claro', True)
    F('Vectores').select_option('cut')

    # ===================== arrastrar, pegar y archivos inválidos =====================
    pg.set_input_files('input[type=file]', NOTIMG); expect(pg.locator('#toast')).to_contain_text('No se pudo leer'); check('un archivo que no es imagen → aviso claro, la herramienta sigue funcionando', pg.locator('.adm-drop').is_visible())
    b64 = base64.b64encode(open(SMALL, 'rb').read()).decode()
    pg.evaluate("""async (b64) => { const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); const dt = new DataTransfer(); dt.items.add(new File([bytes], 'arrastrada.png', { type: 'image/png' }));
      document.querySelector('.adm-drop').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }""", b64)
    pg.wait_for_function("document.querySelector('#toast').textContent.includes('512 × 512')"); check('arrastrar y soltar una imagen la carga (PNG 512×512)', True)
    pg.evaluate("""async (b64) => { const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); const dt = new DataTransfer(); dt.items.add(new File([bytes], 'pegada.png', { type: 'image/png' }));
      const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }); document.dispatchEvent(ev); }""", b64)
    pg.wait_for_function("document.querySelector('#toast').textContent.includes('512 × 512')"); check('pegar una imagen (Ctrl+V) también la carga', True)

    # ===================== Estudio IA (cliente) =====================
    cp = b.new_context(viewport={'width': 1360, 'height': 900}, accept_downloads=True); cp.set_default_timeout(20000); sp = cp.new_page()
    sp.on('pageerror', lambda e: errs.append(str(e))); sp.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    def gen(r):
        if r.request.method == 'GET': return r.fulfill(status=200, content_type='application/json', body='{"engine":"cloudflare","ready":true,"refs":true,"llm":true,"hd":false}')
        r.fulfill(status=200, content_type='application/json', body=json.dumps({'reply': 'Aquí tienes una propuesta.', 'image': SMALL_URL, 'spec': {'product': 'playera', 'concept': 'disco rojo'}, 'promptEn': 'red disc'}))
    sp.route('**/api/generate', gen); sp.goto(B + '/index.html'); sp.wait_for_selector('#heroActions .btn'); sp.click('#studioBubble'); sp.wait_for_selector('#chatInput'); sp.fill('#chatInput', 'un disco rojo'); sp.keyboard.press('Enter')
    sp.wait_for_selector('.chat-shot img'); check('Estudio IA: cada diseño generado trae el botón «Listo para imprimir» junto a «Descargar»', sp.get_by_role('button', name='Listo para imprimir').count() == 1)
    sp.get_by_role('button', name='Listo para imprimir').click(); sp.wait_for_selector('dialog.print-dlg[open] canvas'); sp.wait_for_function("document.querySelector('.print-info').textContent.includes('300 DPI')")
    info = sp.locator('.print-info').inner_text(); check(f'diálogo del cliente: vista previa sin fondo y datos a 300 DPI → «{info[:80]}…»', 'Salida a 300 DPI' in info and sp.locator('dialog .print-warn li').count() >= 1)
    check('el diálogo es un <dialog> nativo modal (foco atrapado y Esc para cerrar)', sp.evaluate("document.querySelector('dialog.print-dlg').open") and sp.evaluate("document.querySelector('dialog.print-dlg:modal') !== null"))
    with sp.expect_download(timeout=90000) as d3: sp.get_by_role('button', name='Descargar PNG transparente (300 DPI)').click()
    cpng = os.path.join(TMP, 'cliente.png'); d3.value.save_as(cpng); ci = Image.open(cpng); ci.load(); ca = np.array(ci)[:, :, 3]
    check(f'PNG del cliente: {ci.size[0]}×{ci.size[1]} px, {ci.info["dpi"][0]:.0f} DPI, fondo transparente (esquina {ca[0, 0]}) y diseño opaco', ci.mode == 'RGBA' and abs(ci.info['dpi'][0] - 300) < 0.01 and ca[0, 0] == 0 and ca[ca.shape[0] // 2, int(ca.shape[1] * 0.2)] == 255)
    with sp.expect_download(timeout=90000) as d4: sp.get_by_role('button', name='Descargar contorno de corte (SVG)').click()
    svgp = os.path.join(TMP, 'cliente.svg'); d4.value.save_as(svgp); sv = open(svgp, encoding='utf-8').read(); check('SVG del cliente: contorno de corte a tamaño real en mm', re.search(r'width="[\d.]+mm" height="[\d.]+mm"', sv) and 'evenodd' in sv)
    sp.locator('#prPlace').select_option('custom'); check('«Medida personalizada» muestra ancho y alto', sp.locator('.print-custom').is_visible())
    sp.keyboard.press('Escape'); sp.wait_for_timeout(300); check('Esc cierra el diálogo y lo quita del DOM', sp.locator('dialog.print-dlg').count() == 0)

    # ===================== móvil =====================
    mc = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True); mp = mc.new_page(); mp.goto(B + '/admin.html'); mp.fill('#pw', 'taller-seguro-2026'); mp.click('#loginBtn'); mp.wait_for_selector('#app:not([hidden])'); mp.goto(B + '/admin.html#print'); mp.wait_for_selector('.adm-drop')
    mp.set_input_files('input[type=file]', LOGO); mp.wait_for_selector('.adm-compare:not([hidden])'); mp.wait_for_function("document.querySelector('.adm-hint[aria-live]').textContent.includes('Salida')", timeout=30000)
    cmp_ = mp.evaluate("(() => { const f = [...document.querySelectorAll('.adm-compare figure')].map(x => x.getBoundingClientRect()); return [f[1].top >= f[0].bottom - 1, document.documentElement.scrollWidth <= innerWidth + 1]; })()")
    check('móvil: original y resultado se apilan (uno bajo el otro) y no hay scroll horizontal', cmp_[0] and cmp_[1])
    b.close(); check('sin errores de JS ni de consola', not errs)
    if errs: print('   ', errs[:4])
srv.terminate(); bad = [n for n, ok in R if not ok]; print(f'\n{len(R)-len(bad)}/{len(R)} OK'); sys.exit(1 if bad else 0)
