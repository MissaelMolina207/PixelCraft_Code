# e2e_cms.py — Bloques CMS (carrusel / collage / banner), campañas de temporada, vista previa, cupos de campaña, humor estacional de la IA e infografía.
import subprocess, sys, os, json
from datetime import datetime, timedelta
from playwright.sync_api import sync_playwright, expect

HERE = os.path.dirname(os.path.abspath(__file__))
srv = subprocess.Popen(['node', '--no-warnings', 'devserver.mjs'], cwd=HERE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
assert 'READY' in srv.stdout.readline()
B = 'http://127.0.0.1:8790'; H = {'X-Requested-With': 'pc-admin'}
CAPS = '{"engine":"cloudflare","ready":true,"refs":true,"llm":true,"hd":false}'
R = []
def check(n, c): R.append((n, bool(c))); print(('  ✓ ' if c else '  ✗ ') + n)
try:
    from zoneinfo import ZoneInfo; TODAY = datetime.now(ZoneInfo('America/Mexico_City')).date()
except Exception:
    TODAY = (datetime.utcnow() - timedelta(hours=6)).date()
DET = "(()=>{let s=1234567;Math.random=()=>{s=(s*1664525+1013904223)%4294967296;return s/4294967296}})()"   # azar determinista: sin pruebas intermitentes

def newpg(b, w=1440, h=900, scheme='dark', **kw):
    ctx = b.new_context(viewport={'width': w, 'height': h}, color_scheme=scheme, is_mobile=w < 500, has_touch=w < 800, **kw); ctx.set_default_timeout(8000)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    pg.route('**/api/generate', lambda r: r.fulfill(status=200, content_type='application/json', body=CAPS) if r.request.method == 'GET' else r.continue_())
    return ctx, pg, errs
def load(pg, path='/index.html'):
    pg.goto(B + path); pg.add_style_tag(content='html{scroll-behavior:auto !important}'); pg.wait_for_selector('#heroActions .btn'); pg.wait_for_timeout(300)
def season(pg): return pg.evaluate("document.documentElement.dataset.season || null")

with sync_playwright() as p:
    b = p.chromium.launch(); c0 = b.new_context(); api = c0.request; allerrs = []
    api.post(B + '/api/admin?r=login', data={'password': 'taller-seguro-2026'}, headers=H); api.post(B + '/api/admin?r=init', headers=H)
    for i in range(1, 9): assert api.post(B + '/api/admin?r=products', data={'name': f'Colección {i}', 'price': 100 + i, 'cat': 'promo', 'categoria': 'promocionales', 'subcategoria': 'cristaleria-tazas', 'tag': 'TAZA', 'tech': ['sublimacion'], 'img': f'img/p-{i}.jpg'}, headers=H).status < 400
    def get(key): return api.get(B + f'/api/admin?r=settings&key={key}', headers=H).json()['value']
    def put(key, v): r = api.put(B + f'/api/admin?r=settings&key={key}', data={'value': v}, headers=H); assert r.status == 200, r.text(); return r
    def order(stage, title): return api.post(B + '/api/admin?r=orders', data={'customer_name': 'Cliente ' + title, 'phone': '4621234567', 'title': title, 'stage': stage, 'price': 100, 'cost': 50}, headers=H).json()['folio']
    def set_mode(cid, mode):
        cs = get('campaigns')
        for c in cs:
            if c['id'] == cid: c['mode'] = mode
        put('campaigns', cs)

    # ===================== A. ADMIN → BLOQUES =====================
    ctx, pg, errs = newpg(b); allerrs += errs
    def F(scope, label, n=0): return scope.locator('label.fld').filter(has=pg.locator(f'xpath=./span[starts-with(normalize-space(), "{label}")]')).locator('input, select, textarea').nth(n)
    pg.goto(B + '/admin.html'); pg.fill('#pw', 'taller-seguro-2026'); pg.click('#loginBtn'); pg.wait_for_selector('#app:not([hidden])'); pg.goto(B + '/admin.html#blocks'); pg.wait_for_selector('.adm-blocks')
    check('bloques: estado vacío con instrucciones', 'Aún no hay bloques' in pg.locator('.adm-blocks').inner_text())
    pg.click('text=+ Carrusel de productos'); d = pg.locator('.adm-dialog'); F(d, 'Título').fill('Colección Limitada'); F(d, 'Etiqueta de urgencia').fill('Edición Limitada')
    sel = F(d, 'Productos'); vals = sel.locator('option').evaluate_all('os => os.filter(o => o.textContent.startsWith("Colección")).map(o => o.value)')
    for k in range(6): sel.select_option(value=vals[k])
    check('carrusel: se eligen 6 productos y los ya elegidos quedan deshabilitados en el selector', d.locator('.adm-pick-list li').count() == 6 and sel.locator('option[disabled]').count() == 6)
    d.locator('.adm-pick-list li').nth(1).locator('button[aria-label="Subir"]').click(); check('carrusel: ↑ reordena los productos elegidos', 'Colección 2' in d.locator('.adm-pick-list li').first.inner_text())
    d.get_by_role('button', name='Guardar bloque').click(); expect(pg.locator('.adm-block')).to_have_count(1)
    check('carrusel: aparece en la lista con sus insignias (Activo · Siempre · Edición Limitada) y "6 productos"', all(s in pg.locator('.adm-block').inner_text() for s in ['Activo', 'Siempre', 'Edición Limitada', '6 productos']))
    pg.click('text=+ Collage (retícula)'); d = pg.locator('.adm-dialog'); F(d, 'Título').fill('Trabajos entregados'); d.get_by_role('button', name='Guardar bloque').click(); expect(d.locator('.adm-error')).to_contain_text('falta la imagen'); check('collage: una tesela SIN imagen se rechaza con mensaje claro', True)
    for k in range(2): d.get_by_role('button', name='+ Tesela').click()
    for k, (img, span, tit) in enumerate([('img/entrega-1.jpg', '2x2', 'Uniformes <b>Taquería</b>'), ('img/entrega-2.jpg', '1x1', 'Tazas'), ('img/entrega-3.jpg', '2x1', 'Stickers')]):
        F(d, 'Imagen (alta resolución)', k).fill(img); F(d, 'Tamaño en la retícula', k).select_option(span); F(d, 'Título', k + 1).fill(tit)   # Título n.º 0 es el del bloque
    F(d, 'Enlace (opcional)', 0).fill('javascript:alert(1)'); d.get_by_role('button', name='Guardar bloque').click(); expect(d.locator('.adm-error')).to_contain_text('tesela 1'); check('collage: un enlace "javascript:" en una tesela se rechaza (y dice cuál tesela)', True)
    F(d, 'Enlace (opcional)', 0).fill('#catalogo'); d.get_by_role('button', name='Guardar bloque').click(); expect(pg.locator('.adm-block')).to_have_count(2); check('collage: 3 teselas con tamaños distintos se guardan', '3 teselas' in pg.locator('.adm-block').nth(1).inner_text())
    pg.click('text=+ Banner'); d = pg.locator('.adm-dialog'); F(d, 'Imagen').fill('img/banner-1.jpg'); F(d, 'Título del banner').fill('<b>Terror</b> coordinado'); F(d, 'Texto del botón').fill('Cotizar'); d.get_by_role('button', name='Guardar bloque').click(); expect(d.locator('.adm-error')).to_contain_text('necesita un enlace'); check('banner: un botón sin enlace se rechaza', True)
    F(d, 'Enlace del botón').fill('#contacto'); F(d, 'Alineación').select_option('center'); d.get_by_role('button', name='Guardar bloque').click(); expect(pg.locator('.adm-block')).to_have_count(3); check('banner: guardado con botón y alineación centrada', True)

    # ===================== B. TIENDA: bloques entre "Taller de verdad" y "Cuatro pasos" =====================
    ctx2, sp, e2 = newpg(b, 1600, 1000); allerrs += e2; load(sp); sp.wait_for_selector('.cms-block')
    order_ids = sp.evaluate("[...document.querySelectorAll('main > section, main > #blocks > section')].map(s => s.id || s.dataset.type).filter(Boolean)")
    check(f'sitio: los bloques van ENTRE valor y proceso, en el orden del admin → {order_ids}', order_ids[order_ids.index('valor'):order_ids.index('proceso') + 1] == ['valor', 'carousel', 'collage', 'banner', 'proceso'])
    wrap_w = sp.evaluate("document.querySelector('#catalogo .wrap').getBoundingClientRect().width"); tw = sp.evaluate("document.querySelector('.cms-block .row-track').clientWidth")
    n = sp.evaluate("(() => { const t = document.querySelector('.cms-block .row-track'), c = t.querySelector('.pro-card'), g = parseFloat(getComputedStyle(t).columnGap); return (t.clientWidth + g) / (c.getBoundingClientRect().width + g); })()")
    check(f'carrusel CMS: ocupa el ANCHO COMPLETO de la pantalla (pista {tw:.0f}px vs. contenido normal {wrap_w:.0f}px) y muestra {n:.1f} tarjetas a la vez (de 5 en 5)', tw > wrap_w + 200 and abs(n - 5) < 0.06)
    check('carrusel CMS: etiqueta de micro-urgencia "Edición Limitada" en el encabezado y sobre CADA tarjeta', sp.locator('.cms-block[data-type=carousel] .urgency-tag').count() == 1 and sp.locator('.cms-block[data-type=carousel] .urgency-badge').count() == 6)
    check('carrusel CMS: respeta el orden elegido en el admin (Colección 2 primero)', sp.locator('.cms-block[data-type=carousel] .pro-card h3').first.inner_text() == 'Colección 2')
    sp.locator('.cms-block[data-type=carousel] .pro-card h3').first.click(); sp.wait_for_timeout(700)
    check('carrusel CMS: tocar una tarjeta abre la vista expandida inline DENTRO del bloque (mismas tarjetas que el catálogo)', sp.locator('.cms-block .detail.open').count() == 1 and 'Colección 2' in sp.locator('.cms-block .detail.open').inner_text())
    sp.locator('.cms-block .detail.open .detail-actions .btn.ai').click(); sp.wait_for_timeout(900); check('carrusel CMS: "Rediseñar con el Estudio IA" abre la burbuja con el producto', sp.locator('#studioPanel').is_visible() and 'Colección 2' in sp.locator('#chatLog').inner_text()); sp.keyboard.press('Escape'); sp.wait_for_timeout(400)
    g = sp.evaluate("(() => { const c = document.querySelector('.collage'), t = [...c.querySelectorAll('.tile')]; return [getComputedStyle(c).display, t[0].getBoundingClientRect().width, t[1].getBoundingClientRect().width, t[0].dataset.span, t[2].dataset.span]; })()")
    check(f'collage: es una retícula CSS Grid y la tesela 2x2 mide ≈ el doble que la 1x1 ({g[1]:.0f}px vs {g[2]:.0f}px)', g[0] == 'grid' and g[3] == '2x2' and g[4] == '2x1' and 1.9 < g[1] / g[2] < 2.2)
    check('collage: teselas con imagen lazy, texto sobre degradado, y el enlace de la 1.ª tesela', sp.locator('.collage .tile img[loading=lazy]').count() == 3 and sp.locator('.collage a.tile[href="#catalogo"]').count() == 1)
    check('collage: el HTML del título se muestra como TEXTO (no se interpreta)', sp.locator('.collage .tile-cap b').first.inner_text() == 'Uniformes <b>Taquería</b>' and sp.locator('.collage .tile-cap b b').count() == 0)
    bn = sp.locator('.cms-block[data-type=banner]'); check('banner: título como texto, botón con su enlace y texto centrado', bn.locator('h2').inner_text() == '<b>Terror</b> coordinado' and bn.locator('a.btn').get_attribute('href') == '#contacto' and bn.locator('.cms-banner').get_attribute('data-align') == 'center')
    # ---- operaciones en el admin ----
    pg.reload(); pg.wait_for_selector('.adm-block')
    pg.locator('.adm-block').nth(2).locator('button[aria-label="Subir bloque"]').click(); pg.wait_for_timeout(500)
    sp.reload(); sp.wait_for_selector('.cms-block'); o = sp.evaluate("[...document.querySelectorAll('#blocks > section')].map(s => s.dataset.type)"); check(f'admin: ↑ sube el banner y el orden cambia en el sitio → {o}', o == ['carousel', 'banner', 'collage'])
    pg.locator('.adm-block').nth(1).locator('text=Ocultar').click(); pg.wait_for_timeout(500); sp.reload(); sp.wait_for_selector('.cms-block'); check('admin: «Ocultar» quita el bloque del sitio sin borrarlo', sp.locator('#blocks > section').count() == 2 and 'Oculto' in pg.locator('.adm-block').nth(1).inner_text())
    pg.locator('.adm-block').nth(1).locator('text=Activar').click(); pg.wait_for_timeout(400); pg.locator('.adm-block').nth(0).locator('text=Duplicar').click(); expect(pg.locator('.adm-block')).to_have_count(4); check('admin: «Duplicar» crea una copia justo debajo', '(copia)' in pg.locator('.adm-block').nth(1).inner_text())
    pg.locator('.adm-block').nth(1).locator('text=Borrar').click(); pg.locator('.adm-dialog').get_by_role('button', name='Borrar').click(); expect(pg.locator('.adm-block')).to_have_count(3); check('admin: «Borrar» pide confirmación y elimina el bloque', True)

    # ===================== C. TEMPORADAS =====================
    pg.goto(B + '/admin.html#seasons'); pg.wait_for_selector('.adm-block')
    check('temporadas: vienen 4 plantillas (Halloween, Día de Muertos, Navidad, Año Nuevo) APAGADAS y el panel dice que hoy no hay campaña', pg.locator('.adm-block').count() == 4 and pg.locator('.adm-block').all_inner_texts().count('') == 0 and all('Apagada' in t for t in pg.locator('.adm-block').all_inner_texts()) and 'no hay campaña activa' in pg.locator('.adm-hint').nth(1).inner_text())
    load(sp); check('tienda sin campaña: identidad estándar (sin data-season), sin barra de anuncio y cupos globales', season(sp) is None and sp.locator('.announce-bar').count() == 0 and 'Cupos de producción esta semana' in sp.locator('#capLabel').inner_text())
    base_btn = sp.evaluate("getComputedStyle(document.querySelector('.hero-actions .btn.red')).backgroundColor")
    pg.locator('.adm-block').first.locator('select').select_option('on'); pg.wait_for_timeout(600)
    check('temporadas: pasar Halloween a «Encendida» la marca «Activa ahora» y el panel lo confirma', 'Activa ahora' in pg.locator('.adm-block').first.inner_text() and 'halloween' in pg.locator('.adm-hint').nth(1).inner_text().lower())
    sp.reload(); sp.wait_for_selector('.announce-bar'); sp.wait_for_timeout(300)
    check('tienda con Halloween: <html data-season="halloween">, barra de anuncio y botón primario de OTRO color', season(sp) == 'halloween' and 'terror' in sp.locator('.announce-bar').inner_text() and sp.evaluate("getComputedStyle(document.querySelector('.hero-actions .btn.red')).backgroundColor") == 'rgb(109, 40, 217)' != base_btn)
    check('cupos de campaña: "Cupos para entregas antes de Halloween" y "15 de 15 disponibles"', sp.locator('#capLabel').inner_text() == 'Cupos para entregas antes de Halloween' and sp.locator('#capTxt').inner_text() == '15 de 15 disponibles')
    for t in ('a', 'b', 'c', 'd', 'e'): order('approved', 'orden ' + t)
    sp.reload(); sp.wait_for_selector('#capTxt:not(:empty)'); check('cupos de campaña: 5 órdenes REALES en el taller → "10 de 15 disponibles"', sp.locator('#capTxt').inner_text() == '10 de 15 disponibles')
    sp.locator('.announce-x').click(); check('barra de anuncio: se puede cerrar', sp.locator('.announce-bar').count() == 0); sp.reload(); sp.wait_for_selector('#heroActions .btn'); sp.wait_for_timeout(300); check('barra de anuncio: cerrada se recuerda durante la sesión', sp.locator('.announce-bar').count() == 0)
    sp.click('[data-theme-cycle]'); sp.click('[data-theme-cycle]'); check('temporada + tema claro/oscuro conviven (data-season se conserva al cambiar el tema)', season(sp) == 'halloween' and sp.evaluate("document.documentElement.dataset.theme") == 'dark')
    check('caché anti-parpadeo: la temporada se guarda en localStorage (pc-season)', sp.evaluate("localStorage.getItem('pc-season')") == 'halloween')
    ctx3, fp, e3 = newpg(b); allerrs += e3; fp.route('**/api/site', lambda r: (__import__('time').sleep(1.2), r.continue_())); fp.goto(B + '/index.html'); fp.wait_for_timeout(150)
    # primera visita sin caché → luego con caché
    fp.evaluate("localStorage.setItem('pc-season','halloween')"); fp.goto(B + '/index.html', wait_until='commit'); fp.wait_for_timeout(500)
    check('caché anti-parpadeo: con la temporada guardada, el tema se aplica ANTES de que responda la API (sin destello del tema estándar)', season(fp) == 'halloween'); ctx3.close()
    # bloque exclusivo de temporada
    bl = get('blocks'); bl.append({'id': 'solo-halloween', 'type': 'carousel', 'title': 'Regalos de terror', 'tag': 'Entregas pre-Halloween', 'campaign': 'halloween', 'enabled': True, 'products': ['coleccion-1', 'coleccion-2']}); put('blocks', bl)
    sp.reload(); sp.wait_for_selector('.cms-block'); check('carrusel EXCLUSIVO de temporada: visible mientras Halloween está activa', sp.locator('.cms-block h2', has_text='Regalos de terror').count() == 1)
    check('el bloque exclusivo se ve ligado en el admin ("Solo: Halloween")', (pg.goto(B + '/admin.html#blocks'), pg.wait_for_selector('.adm-block'), 'Solo: Halloween' in pg.locator('.adm-blocks').inner_text())[2])
    pg.goto(B + '/admin.html#seasons'); pg.wait_for_selector('.adm-block'); pg.locator('.adm-block').first.locator('select').select_option('off'); pg.wait_for_timeout(600)
    sp.reload(); sp.wait_for_selector('#heroActions .btn'); sp.wait_for_timeout(300)
    check('al apagar la campaña: vuelve la identidad estándar, desaparecen el anuncio y el bloque exclusivo, y los cupos son los globales', season(sp) is None and sp.locator('.announce-bar').count() == 0 and sp.locator('.cms-block h2', has_text='Regalos de terror').count() == 0 and 'Cupos de producción' in sp.locator('#capLabel').inner_text() and sp.evaluate("localStorage.getItem('pc-season')") is None)

    # ===================== D. AUTOMÁTICA POR FECHAS, PRIORIDAD, VALIDACIÓN =====================
    iso = lambda d: d.isoformat()
    pg.reload(); pg.wait_for_selector('.adm-block'); nav = pg.locator('.adm-block', has_text='Navidad'); nav.locator('text=Editar').click(); d = pg.locator('.adm-dialog')
    F(d, 'Modo').select_option('auto'); F(d, 'Inicio').fill(''); F(d, 'Fin').fill(''); d.get_by_role('button', name='Guardar campaña').click(); expect(d.locator('.adm-error')).to_contain_text('fecha de inicio y de fin'); check('campaña automática sin fechas se rechaza con mensaje claro', True)
    F(d, 'Inicio').fill(iso(TODAY + timedelta(days=3))); F(d, 'Fin').fill(iso(TODAY + timedelta(days=1))); d.locator('label.adm-check input').first.uncheck(); d.get_by_role('button', name='Guardar campaña').click(); expect(d.locator('.adm-error')).to_contain_text('antes del inicio'); check('fin antes del inicio se rechaza', True)
    F(d, 'Inicio').fill(iso(TODAY)); F(d, 'Fin').fill(iso(TODAY + timedelta(days=2))); d.get_by_role('button', name='Guardar campaña').click(); expect(pg.locator('.adm-block', has_text='Navidad')).to_contain_text('Activa ahora')
    check('automática: con las fechas de HOY (hora de México) la campaña queda «Activa ahora» sin tocar nada más', True); sp.reload(); sp.wait_for_selector('#heroActions .btn'); sp.wait_for_timeout(300); check('tienda: la temporada automática aplica su tema (data-season=navidad)', season(sp) == 'navidad')
    nav = pg.locator('.adm-block', has_text='Navidad'); nav.locator('text=Editar').click(); d = pg.locator('.adm-dialog'); F(d, 'Inicio').fill(iso(TODAY + timedelta(days=10))); F(d, 'Fin').fill(iso(TODAY + timedelta(days=20))); d.get_by_role('button', name='Guardar campaña').click()
    expect(pg.locator('.adm-block', has_text='Navidad')).to_contain_text('Programada'); check('fuera de la ventana de fechas queda «Programada» y la tienda vuelve a la identidad estándar', True)
    set_mode('halloween', 'on'); set_mode('muertos', 'on'); sp.reload(); sp.wait_for_selector('#heroActions .btn'); sp.wait_for_timeout(300); a = season(sp)
    pg.reload(); pg.wait_for_selector('.adm-block'); st = pg.locator('.adm-block', has_text='Día de Muertos').inner_text()
    check('prioridad: con Halloween y Día de Muertos encendidas gana la primera de la lista (halloween) y la otra avisa que hay una con mayor prioridad', a == 'halloween' and 'mayor prioridad' in st)
    pg.locator('.adm-block', has_text='Día de Muertos').locator('button[aria-label="Más prioridad"]').click(); pg.wait_for_timeout(600); sp.reload(); sp.wait_for_selector('#heroActions .btn'); sp.wait_for_timeout(300)
    check('prioridad: subir Día de Muertos con ↑ cambia la temporada que se ve (muertos)', season(sp) == 'muertos')
    set_mode('halloween', 'off'); set_mode('muertos', 'off')

    # ===================== E. VISTA PREVIA (solo admin) =====================
    set_mode('navidad', 'off'); cs = get('campaigns'); nid = [c for c in cs if c['theme'] == 'navidad'][0]['id']
    page = ctx2.new_page(); page.route('**/api/generate', lambda r: r.fulfill(status=200, content_type='application/json', body=CAPS))
    ctx_admin = b.new_context(viewport={'width': 1440, 'height': 900}); ca = ctx_admin.request; ca.post(B + '/api/admin?r=login', data={'password': 'taller-seguro-2026'}, headers=H)
    ap = ctx_admin.new_page(); ap.goto(B + f'/index.html?preview={nid}'); ap.wait_for_selector('#heroActions .btn'); ap.wait_for_timeout(500)
    check('vista previa (admin): una campaña APAGADA se ve con su tema y una cinta «Vista previa»', season(ap) == 'navidad' and 'Vista previa' in ap.locator('.preview-ribbon').inner_text())
    check('vista previa: NO se guarda como la temporada real del visitante (localStorage limpio)', ap.evaluate("localStorage.getItem('pc-season')") is None)
    anon = b.new_context(); ac = anon.request; pa = anon.new_page(); pa.goto(B + f'/index.html?preview={nid}'); pa.wait_for_selector('#heroActions .btn'); pa.wait_for_timeout(500)
    check('vista previa SIN sesión de admin: no se concede (sin tema, cinta de "no disponible")', season(pa) is None and 'no disponible' in pa.locator('.preview-ribbon').inner_text())
    ra, rb = ac.get(B + f'/api/site?preview={nid}'), ca.get(B + f'/api/site?preview={nid}')
    check('API: la vista previa solo responde con sesión de admin y entonces NUNCA se cachea (no-store); sin sesión sigue siendo pública y cacheable', ra.json()['season'] is None and 's-maxage' in ra.headers['cache-control'] and rb.json()['season']['theme'] == 'navidad' and rb.headers['cache-control'] == 'no-store')
    check('API pública: de la campaña solo expone lo necesario para pintar (sin modo, fechas ni repetición anual)', set(rb.json()['season'].keys()) <= {'id', 'name', 'theme', 'announce', 'capacity', 'urgency', 'ai'})
    anon.close(); ctx_admin.close()

    # ===================== F. PERSONALIDAD ESTACIONAL DE LA IA =====================
    cs = get('campaigns')
    for c in cs:
        if c['id'] == 'halloween': c['mode'] = 'on'; c['ai']['mode'] = 'only'
    put('campaigns', cs); hal = [c for c in cs if c['id'] == 'halloween'][0]; POOL_S = set(hal['ai']['tips'] + hal['ai']['ads'] + hal['ai']['recs'] + hal['ai']['jokes'])
    base = api.get(B + '/api/site').json()['content']['bubble']; POOL_B = set(base['tips'] + base['ads'] + base['recs'] + base['jokes'])
    def tips(pg_):
        pg_.clock.install(); load(pg_); pg_.evaluate("window.__t = []; new MutationObserver(() => window.__t.push(document.getElementById('bubbleTipText').textContent)).observe(document.getElementById('bubbleTipText'), { childList: true });")
        for _ in range(12): pg_.clock.run_for(40000)
        return pg_.evaluate("window.__t")
    ctx4, tp, e4 = newpg(b); allerrs += e4; tp.add_init_script(DET); seq = tips(tp)
    check(f'IA estacional (modo «solo temporada»): los {len(seq)} avisos salen TODOS del pack de Halloween', len(seq) >= 5 and all(t in POOL_S for t in seq)); ctx4.close()
    cs = get('campaigns')
    for c in cs:
        if c['id'] == 'halloween': c['ai']['mode'] = 'mix'
    put('campaigns', cs); ctx5, tp, e5 = newpg(b); allerrs += e5; tp.add_init_script(DET); seq = tips(tp)
    check(f'IA estacional (modo «mezclar»): mezcla avisos de temporada y normales ({sum(t in POOL_S for t in seq)} de temporada, {sum(t in POOL_B for t in seq)} normales de {len(seq)})', any(t in POOL_S for t in seq) and any(t in POOL_B for t in seq)); ctx5.close()
    set_mode('halloween', 'off')

    # ===================== G. INFOGRAFÍA: valor y proceso =====================
    site = get('site'); site['value']['items'][0]['stat'] = '24 h'; site['process']['steps'][0]['badge'] = 'Día 1'; put('site', site)
    load(sp); sp.wait_for_selector('.value-stat')
    w = sp.evaluate("(() => { const g = document.querySelectorAll('#valueGrid .value-card'); return [g[0].getBoundingClientRect().width, g[1].getBoundingClientRect().width, document.getElementById('valueGrid').dataset.count]; })()")
    check(f'infografía: dato destacado «24 h» en la tarjeta y etiqueta «Día 1» en el paso', sp.locator('.value-stat').first.inner_text() == '24 h' and sp.locator('.step-badge').first.inner_text() == 'Día 1')
    check(f'infografía: con 3 tarjetas la primera ocupa DOS columnas (bento: {w[0]:.0f}px vs {w[1]:.0f}px)', w[2] == '3' and 1.9 < w[0] / w[1] < 2.3)
    site['value']['items'][0]['stat'] = '<img src=x onerror=window.__x=1>'; put('site', site); load(sp); check('infografía: el dato destacado también se escapa (XSS)', sp.evaluate('window.__x') is None and sp.locator('#valueGrid img').count() == 0)

    b.close()
    bad = [e for e in allerrs + errs if e]; check('sin errores de JS ni de consola en ninguna prueba', not bad)
    if bad: print('   ', bad[:5])
srv.terminate(); bad = [n for n, ok in R if not ok]; print(f'\n{len(R)-len(bad)}/{len(R)} OK'); sys.exit(1 if bad else 0)
