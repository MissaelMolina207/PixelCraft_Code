# e2e_ui.py — Rediseño: tema, header 2 filas, drawer, cupos reales, chips FLIP, burbuja (arrastre/límites/tips), panel, carrito, contenido editable.
import subprocess, sys, json, re, time
from playwright.sync_api import sync_playwright, expect

srv = subprocess.Popen(['node', '--no-warnings', 'devserver.mjs'], cwd=__import__('os').path.dirname(__import__('os').path.abspath(__file__)), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
assert 'READY' in srv.stdout.readline()
B = 'http://127.0.0.1:8790'; H = {'X-Requested-With': 'pc-admin'}
CAPS = '{"engine":"cloudflare","ready":true,"refs":true,"llm":true,"hd":false}'
R = []
def check(name, cond):
    R.append((name, bool(cond))); print(('  ✓ ' if cond else '  ✗ ') + name)
def bb(loc): return loc.bounding_box()
def bg(pg): return pg.evaluate("getComputedStyle(document.body).backgroundColor")
DARK, LIGHT = 'rgb(9, 9, 9)', 'rgb(242, 243, 245)'

def newpg(b, w=1360, h=860, scheme='dark', mobile=None, **kw):
    ctx = b.new_context(viewport={'width': w, 'height': h}, color_scheme=scheme, is_mobile=(w < 500) if mobile is None else mobile, has_touch=(w < 800), **kw)
    ctx.set_default_timeout(8000)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    pg.route('**/api/generate', lambda r: r.fulfill(status=200, content_type='application/json', body=CAPS) if r.request.method == 'GET' else r.continue_())
    return ctx, pg, errs
def load(pg, path='/index.html'):
    pg.goto(B + path); pg.add_style_tag(content='html{scroll-behavior:auto !important}'); pg.wait_for_selector('#heroActions .btn'); pg.wait_for_timeout(250)

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx0 = b.new_context(); api = ctx0.request
    api.post(B + '/api/admin?r=login', data={'password': 'taller-seguro-2026'}, headers=H); api.post(B + '/api/admin?r=init', headers=H)
    allerrs = []

    # ===================== A. TEMA =====================
    ctx, pg, errs = newpg(b, scheme='dark'); allerrs += errs; load(pg)
    check('tema: sin elección guardada = "Sistema": no hay data-theme y sigue al SO (oscuro)', pg.evaluate("document.documentElement.dataset.theme") is None and bg(pg) == DARK)
    check('tema: <meta color-scheme> y script anti-parpadeo presentes en el <head>', pg.locator('head meta[name=color-scheme]').count() == 1 and 'pc-theme' in pg.locator('head script').first.inner_text())
    pg.click('[data-theme-cycle]'); check('tema: botón cíclico Sistema → Claro (data-theme=light, fondo claro, se guarda)', pg.evaluate("document.documentElement.dataset.theme") == 'light' and bg(pg) == LIGHT and pg.evaluate("localStorage.getItem('pc-theme')") == 'light')
    check('tema: el botón anuncia el estado a lectores de pantalla ("Tema: Claro")', 'Claro' in pg.locator('[data-theme-cycle]').get_attribute('aria-label'))
    pg.reload(); pg.wait_for_selector('#heroActions .btn'); check('tema: la elección PERSISTE al recargar', pg.evaluate("document.documentElement.dataset.theme") == 'light' and bg(pg) == LIGHT)
    pg2 = ctx.new_page(); pg2.goto(B + '/rastreo.html'); pg2.wait_for_timeout(300); check('tema: rastreo.html hereda el mismo tema (misma preferencia)', bg(pg2) == LIGHT)
    pg2.close()
    pg.click('[data-theme-cycle]'); check('tema: Claro → Oscuro (forzado, aunque el SO sea claro)', pg.evaluate("document.documentElement.dataset.theme") == 'dark' and bg(pg) == DARK)
    pg.click('[data-theme-cycle]'); check('tema: Oscuro → Sistema (se quita el atributo y la clave guardada)', pg.evaluate("document.documentElement.dataset.theme") is None and pg.evaluate("localStorage.getItem('pc-theme')") is None)
    pg.emulate_media(color_scheme='light'); pg.wait_for_timeout(200); check('tema: en "Sistema", cambiar el modo del SO a claro actualiza la página SIN recargar', bg(pg) == LIGHT)
    pg.emulate_media(color_scheme='dark'); pg.wait_for_timeout(200); check('tema: y de vuelta a oscuro', bg(pg) == DARK)
    pg.click('[data-theme-cycle]')
    check('tema: el banner del hero se mantiene oscuro con tema claro (texto legible)', pg.evaluate("getComputedStyle(document.querySelector('.ml-hero-section')).backgroundColor") == 'rgb(10, 10, 12)')
    ctx.close()

    # ===================== B. HEADER ESCRITORIO =====================
    ctx, pg, errs = newpg(b); allerrs += errs; load(pg)
    logo, search, cart, nav = bb(pg.locator('.site-header .logo')), bb(pg.locator('#searchForm')), bb(pg.locator('#cartBtn')), bb(pg.locator('.hdr-nav'))
    check('header: fila 1 = logo, búsqueda y carrito a la MISMA altura (±14px)', abs(logo['y'] - search['y']) < 16 and abs(cart['y'] - search['y']) < 16 and search['width'] > 420)
    check('header: fila 2 (navegación) queda DEBAJO de la fila 1', nav['y'] >= search['y'] + search['height'] - 2)
    check('header: enlaces en orden Catálogo · Estudio IA · Proceso · Rastreo · Contacto · Ayuda', [t.strip() for t in pg.locator('.hdr-nav a').all_inner_texts()] == ['Catálogo', 'Estudio IA', 'Proceso', 'Rastreo', 'Contacto', 'Ayuda'])
    check('header: en escritorio NO hay hamburguesa ni selector de ubicación/envío (la cobertura se resuelve en silencio, sin preguntar)', not pg.locator('#burger').is_visible() and pg.locator('#loc, #locM, .hdr-loc').count() == 0 and 'Envío a todo México' not in pg.content())
    pg.evaluate('window.scrollTo(0, 1800)'); pg.wait_for_timeout(300); check('header: sticky (sigue arriba tras hacer scroll)', abs(bb(pg.locator('.site-header'))['y']) < 1)
    hh = pg.evaluate("parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h'))"); check(f'header: mide su alto real en --header-h ({hh}px) con ResizeObserver', abs(hh - bb(pg.locator('.site-header'))['height']) < 2)
    pg.evaluate('window.scrollTo(0,0)'); pg.click('.hdr-nav a[href="#catalogo"]'); pg.wait_for_timeout(1200); top = bb(pg.locator('#catalogo'))['y']; check(f'header: el ancla #catalogo aterriza justo debajo del header (top={top:.0f}px, header={hh:.0f}px)', hh - 2 <= top <= hh + 30)
    pg.evaluate("document.getElementById('proceso').scrollIntoView()"); pg.wait_for_timeout(900); check('header: scroll-spy marca "Proceso" como sección actual', pg.locator('.hdr-nav a[href="#proceso"]').get_attribute('aria-current') == 'true')
    ctx.close()

    # ===================== C. HEADER MÓVIL + DRAWER =====================
    ctx, pg, errs = newpg(b, 390, 844); allerrs += errs; load(pg)
    logo, search, burger = bb(pg.locator('.site-header .logo')), bb(pg.locator('#searchForm')), bb(pg.locator('#burger'))
    check('móvil: ☰ en la esquina SUPERIOR DERECHA y buscador a todo el ancho en la 2ª fila', burger['x'] + burger['width'] > 390 - 24 and burger['y'] < 70 and search['y'] > logo['y'] + logo['height'] and search['width'] > 390 - 48)
    check('móvil: la barra de navegación de escritorio está oculta', not pg.locator('.hdr-nav').is_visible())
    pg.click('#burger'); pg.wait_for_timeout(450); dr = bb(pg.locator('#drawer'))
    check('drawer: se despliega desde la derecha, ocupa ≤ 360px y marca aria-expanded', dr['x'] + dr['width'] <= 391 and dr['width'] <= 361 and pg.locator('#burger').get_attribute('aria-expanded') == 'true')
    check('drawer: abierto = el fondo no hace scroll, el panel no es inerte y el foco entra', pg.evaluate("document.body.classList.contains('no-scroll')") and not pg.evaluate("document.getElementById('drawer').inert") and pg.evaluate("!!document.activeElement.closest('#drawer')"))
    inside = True
    for _ in range(14):
        pg.keyboard.press('Tab'); inside &= pg.evaluate("!!document.activeElement.closest('#drawer')")
    check('drawer: trampa de foco — 14 Tab seguidos y el foco jamás sale del menú', inside)
    check('drawer: sin selector de ubicación y sin barra de código postal (Apariencia es la única sección de ajustes)', pg.locator('#drawer select, #drawer input[type=text], #drawer input[inputmode=numeric]').count() == 0 and pg.locator('#drawer .drawer-sec:not(.drawer-cta)').count() == 1)
    pg.click('#drawer [data-theme-set="dark"]'); check('drawer: control de 3 opciones fija el tema (aria-checked)', pg.evaluate("document.documentElement.dataset.theme") == 'dark' and pg.locator('#drawer [data-theme-set="dark"]').get_attribute('aria-checked') == 'true')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(450)
    check('drawer: Esc lo cierra, vuelve a ser inerte y el foco REGRESA al botón ☰', pg.evaluate("document.getElementById('drawer').inert") and pg.evaluate("document.activeElement.id") == 'burger' and pg.locator('#drawerScrim').is_hidden())
    pg.click('#burger'); pg.wait_for_timeout(400); pg.click('#drawer a[href="#proceso"]'); pg.wait_for_timeout(1400); check('drawer: tocar un enlace navega y cierra el menú', pg.evaluate("document.getElementById('drawer').inert") and bb(pg.locator('#proceso'))['y'] < 200)
    pg.click('#burger'); pg.wait_for_timeout(400); pg.click('#drawerScrim', position={'x': 10, 'y': 300}); pg.wait_for_timeout(400); check('drawer: clic en el fondo oscuro lo cierra', pg.evaluate("document.getElementById('drawer').inert"))
    pg.set_viewport_size({'width': 1200, 'height': 800}); pg.wait_for_timeout(200); check('drawer: al ensanchar a escritorio no queda abierto ni el body bloqueado', not pg.evaluate("document.body.classList.contains('no-scroll')"))
    ctx.close()

    # ===================== D. CUPOS REALES =====================
    def order(stage, title): return api.post(B + '/api/admin?r=orders', data={'customer_name': 'Cliente ' + title, 'phone': '4621234567', 'title': title, 'stage': stage, 'price': 100, 'cost': 50}, headers=H).json()['folio']
    def cap(pg): pg.reload(); pg.wait_for_selector('#capTxt:not(:empty)'); return pg.locator('#capTxt').inner_text(), pg.locator('#capBar').get_attribute('aria-valuenow'), pg.locator('#capacity').get_attribute('class')
    ctx, pg, errs = newpg(b); allerrs += errs; load(pg)
    t, v, c = cap(pg); check(f'cupos: sin órdenes → "{t}" (0% ocupado)', t == '20 de 20 disponibles' and v == '0')
    f1 = order('approved', 'orden a'); f2 = order('production', 'orden b'); f3 = order('quality', 'orden c'); order('quote', 'orden q'); order('shipping', 'orden s'); order('delivered', 'orden d')
    t, v, c = cap(pg); check(f'cupos: 3 órdenes en taller (Por asignar + En taller + Calidad) → "{t}"; cotizada, enviada y entregada NO ocupan cupo', t == '17 de 20 disponibles' and v == '15')
    api.put(B + f'/api/admin?r=orders&folio={f3}', data={'stage': 'shipping'}, headers=H); t, v, c = cap(pg); check(f'cupos: al pasar una orden a "Enviado" se LIBERA un cupo → "{t}"', t == '18 de 20 disponibles')
    api.put(B + f'/api/admin?r=orders&folio={f3}', data={'stage': 'approved'}, headers=H); order('approved', 'orden e')
    cur = api.get(B + '/api/admin?r=settings&key=site', headers=H).json()['value']
    def settotal(n):
        cur['capacity']['total'] = n; r = api.put(B + '/api/admin?r=settings&key=site', data={'value': cur}, headers=H); return r.status
    settotal(4); t, v, c = cap(pg); check(f'cupos: con total 4 y 4 activas → "{t}", estilo "hot"', t == 'Sin cupos esta semana' and 'hot' in c and v == '100')
    settotal(5); t, v, c = cap(pg); check(f'cupos: total 5 y 4 activas → "{t}", aviso de pocos cupos', t == '1 de 5 disponibles' and 'hot' in c and 'pocos cupos' in pg.locator('#capNote').inner_text())
    settotal(0); pg.reload(); pg.wait_for_selector('#heroActions .btn'); pg.wait_for_timeout(300); check('cupos: total 0 oculta la barra completa', pg.locator('#capacity').is_hidden())
    settotal(20); check('cupos: /api/site responde con caché de borde de 30 s', 's-maxage=30' in api.get(B + '/api/site').headers.get('cache-control', ''))
    ctx.close()

    # ===================== E. CHIPS =====================
    ctx, pg, errs = newpg(b); allerrs += errs; load(pg)
    pg.evaluate("document.getElementById('catalogo').scrollIntoView()")
    check('chips: "Todo el catálogo" muestra solo las 4 categorías principales en una línea', pg.locator('#chips .chip').count() == 4 and pg.locator('#chips .sub').count() == 0)
    pg.click('#chips [data-sector="textil"]'); n_anim = pg.evaluate("document.getAnimations().length"); pg.wait_for_timeout(600)
    kids = pg.locator('#chips').evaluate("el => [...el.children].map(c => c.className.includes('sub') ? 'sub' : c.className.includes('chips-sep') ? 'sep' : 'sector:' + c.dataset.sector)")
    check(f'chips: al elegir Textil → [Textil] [4 subcategorías] | [las demás] = {kids}', kids == ['sector:textil', 'sub', 'sub', 'sub', 'sub', 'sep', 'sector:all', 'sector:promocionales', 'sector:publicidad'])
    first = bb(pg.locator('#chips .sector').first); box = bb(pg.locator('#chips')); check('chips: la categoría elegida es el PRIMER elemento pegado a la izquierda', first['x'] - box['x'] < 14 and pg.locator('#chips .sector').first.get_attribute('aria-pressed') == 'true')
    check('chips: cada subcategoría lleva su icono SVG (no emoji)', pg.locator('#chips .sub svg').count() == 4)
    check(f'chips: la animación FLIP corre ({n_anim} animaciones activas justo tras el clic)', n_anim >= 3)
    pg.click('#chips .sub >> text=Playeras y camisas'); check('chips: elegir subcategoría filtra los productos y marca aria-pressed', pg.locator('.pro-card').count() == 1 and 'Playera' in pg.locator('.pro-card').inner_text() and pg.locator('#chips .sub[aria-pressed=true]').count() == 1)
    pg.click('#chips .sub >> text=Playeras y camisas'); check('chips: segundo clic en la misma subcategoría quita el filtro', pg.locator('#chips .sub[aria-pressed=true]').count() == 0)
    pg.click('#chips [data-sector="all"]'); pg.wait_for_timeout(500); check('chips: "Todo el catálogo" restablece la línea de 4 categorías y todos los productos', pg.locator('#chips .chip').count() == 4 and pg.locator('#chips .sub').count() == 0 and pg.locator('.pro-card').count() >= 8)
    ctx.close()
    ctx, pg, errs = newpg(b, reduced_motion='reduce'); allerrs += errs; load(pg); pg.click('#chips [data-sector="textil"]'); check('chips: con "reducir movimiento" NO hay animación (accesibilidad)', pg.evaluate("document.getAnimations().length") == 0); ctx.close()
    ctx, pg, errs = newpg(b, 390, 844); allerrs += errs; load(pg); pg.evaluate("document.getElementById('catalogo').scrollIntoView()")
    pg.click('#chips [data-sector="publicidad"]'); pg.wait_for_timeout(500)
    check('chips (móvil): 10 subcategorías → la línea se desplaza y la elegida queda visible a la izquierda', pg.evaluate("(() => { const c = document.getElementById('chips'); return c.scrollWidth > c.clientWidth && c.scrollLeft === 0; })()") and pg.locator('#chips .sector').first.inner_text().startswith('Impresión'))
    ctx.close()

    # ===================== F. BURBUJA =====================
    ctx, pg, errs = newpg(b); allerrs += errs; load(pg)
    bub, fab = bb(pg.locator('#studioBubble')), bb(pg.locator('#waFab'))
    check(f'burbuja: nace centrada justo ENCIMA del botón de WhatsApp (gap {fab["y"] - (bub["y"] + bub["height"]):.0f}px)', abs((bub['x'] + bub['width'] / 2) - (fab['x'] + fab['width'] / 2)) < 4 and 6 <= fab['y'] - (bub['y'] + bub['height']) <= 22)
    check('burbuja: hay espacio reservado para el logo (#bubbleLogo) con destello por defecto', pg.locator('#bubbleLogo svg').count() == 1)
    def drag(to, steps=10):
        s = bb(pg.locator('#studioBubble')); cx, cy = s['x'] + s['width'] / 2, s['y'] + s['height'] / 2
        pg.mouse.move(cx, cy); pg.mouse.down(); pg.mouse.move(to[0], to[1], steps=steps); pg.mouse.up(); pg.wait_for_timeout(450)
        return bb(pg.locator('#studioBubble'))
    r = drag((600, 300)); check(f'burbuja: se arrastra libremente con el mouse (centro en ~{r["x"] + 30:.0f},{r["y"] + 30:.0f})', abs(r['x'] + 30 - 600) < 6 and abs(r['y'] + 30 - 300) < 6)
    check('burbuja: arrastrar NO abre el chat', pg.locator('#studioPanel').is_hidden())
    pg.reload(); pg.wait_for_selector('#heroActions .btn'); pg.wait_for_timeout(300); r = bb(pg.locator('#studioBubble')); check('burbuja: la posición se recuerda tras recargar', abs(r['x'] + 30 - 600) < 8 and abs(r['y'] + 30 - 300) < 8)
    r = drag((1359, 859)); check(f'LÍMITES: empujada hacia la esquina inferior derecha no sale de la pantalla (right={r["x"] + r["width"]:.0f} ≤ 1360, bottom={r["y"] + r["height"]:.0f} ≤ 860)', r['x'] + r['width'] <= 1360 and r['y'] + r['height'] <= 860 and r['x'] >= 0 and r['y'] >= 0)
    r = drag((0, 0)); check(f'LÍMITES: empujada hacia la esquina superior izquierda tampoco (left={r["x"]:.0f}, top={r["y"]:.0f} ≥ 0)', r['x'] >= 0 and r['y'] >= 0)
    r = drag((1300, 400)); check('imán: soltada a menos de 96px del borde derecho se pega al borde (margen 8px)', abs((r['x'] + r['width']) - (1360 - 8)) < 3)
    pg.locator('#studioBubble').focus(); x0 = bb(pg.locator('#studioBubble'))['x']; pg.keyboard.press('ArrowLeft'); pg.wait_for_timeout(100); check('teclado: ← mueve la burbuja 16px (accesible sin mouse)', abs((x0 - bb(pg.locator('#studioBubble'))['x']) - 16) < 2)
    pg.set_viewport_size({'width': 360, 'height': 640}); pg.wait_for_timeout(300); r = bb(pg.locator('#studioBubble')); check('límites: al achicar la ventana a 360×640 la burbuja se re-acomoda DENTRO de la pantalla', r['x'] >= 0 and r['x'] + r['width'] <= 360 and r['y'] >= 0 and r['y'] + r['height'] <= 640)
    pg.set_viewport_size({'width': 1360, 'height': 860}); pg.evaluate("localStorage.removeItem('pc-bubble')"); pg.reload(); pg.wait_for_selector('#heroActions .btn'); pg.wait_for_timeout(300)
    pg.click('#studioBubble'); pg.wait_for_timeout(500)
    check('panel: un TOQUE abre el chat (visible, aria-expanded, el foco entra)', pg.locator('#studioPanel').is_visible() and 'open' in pg.locator('#studioPanel').get_attribute('class') and pg.locator('#studioBubble').get_attribute('aria-expanded') == 'true' and pg.evaluate("!!document.activeElement.closest('#studioPanel')"))
    check('panel: nace desde la burbuja (transform-origin calculado) y bloquea el scroll del fondo', pg.evaluate("document.getElementById('studioPanel').style.getPropertyValue('--ox')") != '' and pg.evaluate("document.body.classList.contains('no-scroll')"))
    inside = True
    for _ in range(12):
        pg.keyboard.press('Tab'); inside &= pg.evaluate("!!document.activeElement.closest('#studioPanel')")
    check('panel: trampa de foco — 12 Tab y el foco no se escapa del chat', inside)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(450); check('panel: Esc lo cierra y el foco vuelve a la burbuja', pg.locator('#studioPanel').is_hidden() and pg.evaluate("document.activeElement.id") == 'studioBubble')
    pg.click('.hdr-nav a[href="#estudio"]'); pg.wait_for_timeout(450); check('panel: el enlace "Estudio IA" del header lo abre', pg.locator('#studioPanel').is_visible()); pg.click('#studioClose'); pg.wait_for_timeout(450)
    pg.click('#heroActions [data-open-studio]'); pg.wait_for_timeout(450); check('panel: el botón "Diseñar con IA" del hero lo abre', pg.locator('#studioPanel').is_visible()); pg.click('#studioScrim', position={'x': 10, 'y': 10}); pg.wait_for_timeout(450); check('panel: clic fuera lo cierra', pg.locator('#studioPanel').is_hidden())
    pg.evaluate("document.getElementById('catalogo').scrollIntoView()"); pg.locator('#rows .ai-redesign-btn').first.click(); pg.wait_for_timeout(500); check('panel: "✨ Rediseñar con IA" de una tarjeta abre el chat con el producto ya escrito', pg.locator('#studioPanel').is_visible() and 'Llavero' in pg.locator('#chatInput').input_value()); pg.keyboard.press('Escape'); pg.wait_for_timeout(400)
    ctx.close()
    ctx, pg, errs = newpg(b); allerrs += errs; pg.goto(B + '/index.html#estudio'); pg.wait_for_selector('#studioPanel:not([hidden])'); check('panel: abrir /index.html#estudio lo despliega al cargar (enlaces profundos)', pg.locator('#studioPanel').is_visible()); ctx.close()
    ctx, pg, errs = newpg(b, 390, 844); allerrs += errs; load(pg); pg.click('#studioBubble'); pg.wait_for_timeout(600); pp = bb(pg.locator('#studioPanel'))
    check('panel (móvil): es una hoja a PANTALLA COMPLETA como Messenger', pp['x'] == 0 and pp['y'] == 0 and abs(pp['width'] - 390) < 1 and abs(pp['height'] - 844) < 2); ctx.close()
    ctx, pg, errs = newpg(b, 390, 844); allerrs += errs; load(pg)
    TOUCH = """(mode) => { const b = document.getElementById('studioBubble'), r = b.getBoundingClientRect(), cx = r.left + 30, cy = r.top + 30;
      const ev = (t, x, y) => b.dispatchEvent(new PointerEvent(t, { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0 }));
      ev('pointerdown', cx, cy); if (mode === 'drag') { ev('pointermove', cx - 120, cy - 200); ev('pointermove', cx - 200, cy - 320); ev('pointerup', cx - 200, cy - 320); } else ev('pointerup', cx, cy); }"""
    s0 = bb(pg.locator('#studioBubble')); pg.evaluate(TOUCH, 'drag'); pg.wait_for_timeout(450); s1 = bb(pg.locator('#studioBubble'))
    check('táctil: arrastre con el dedo mueve la burbuja y NO abre el chat', s1['x'] < s0['x'] - 100 and s1['y'] < s0['y'] - 150 and pg.locator('#studioPanel').is_hidden())
    pg.evaluate(TOUCH, 'tap'); pg.wait_for_timeout(500); check('táctil: un toque corto abre el chat', pg.locator('#studioPanel').is_visible())
    check('táctil: la burbuja declara touch-action:none (el navegador no convierte el gesto en scroll)', pg.evaluate("getComputedStyle(document.getElementById('studioBubble')).touchAction") == 'none'); ctx.close()

    # ===================== G. TIPS ALEATORIOS (reloj virtual) =====================
    content = api.get(B + '/api/site').json()['content']['bubble']; POOL = set(content['tips'] + content['ads'] + content['recs'] + content['jokes'])
    NUDGE = "document.addEventListener('DOMContentLoaded', () => { const b = document.getElementById('studioBubble'); new MutationObserver(() => { if (b.classList.contains('nudge')) window.__nudged = true; }).observe(b, { attributes: true, attributeFilter: ['class'] }); });"
    ctx, pg, errs = newpg(b); allerrs += errs; pg.add_init_script(NUDGE)
    pg.clock.install(); load(pg); pg.clock.run_for(13000); pg.wait_for_timeout(100)
    tip = pg.locator('#bubbleTip'); txt = pg.locator('#bubbleTipText').inner_text()
    check(f'tips: a los ~7-12 s aparece un globo con un mensaje del contenido editable («{txt[:44]}…»)', tip.is_visible() and txt in POOL)
    tb = bb(tip); check('tips: el globo queda DENTRO de la pantalla y apunta a la burbuja', tb['x'] >= 0 and tb['y'] >= 0 and tb['x'] + tb['width'] <= 1360 and tb['y'] + tb['height'] <= 860 and tip.get_attribute('data-side') in ('left', 'right', 'top', 'bottom'))
    check('tips: la burbuja hace su animación de aviso y muestra el punto de notificación', pg.evaluate("!!window.__nudged") and pg.locator('#bubbleDot').is_visible())
    pg.clock.run_for(9500); pg.wait_for_timeout(50); check('tips: el globo se oculta solo a los ~8.5 s', tip.is_hidden())
    pg.evaluate("window.__tips = []; new MutationObserver(() => window.__tips.push(document.getElementById('bubbleTipText').textContent)).observe(document.getElementById('bubbleTipText'), { childList: true });")
    for _ in range(8): pg.clock.run_for(40000)
    seq = pg.evaluate("window.__tips"); distinct = set(seq)
    check(f'tips: aparecen de forma aleatoria en el tiempo ({len(seq)} avisos, {len(distinct)} mensajes distintos), sin repetir el mismo dos veces seguidas y con tope por sesión', len(seq) >= 4 and len(distinct) >= 4 and all(a != c for a, c in zip(seq, seq[1:])) and len(seq) <= 12)
    ctx.close()
    ctx2, pg2, e2 = newpg(b); allerrs += e2; pg2.clock.install(); load(pg2); pg2.clock.run_for(13000); pg2.wait_for_timeout(50)
    pg2.click('#bubbleTipMute'); pg2.clock.run_for(600000); pg2.wait_for_timeout(50)
    check('tips: "No más tips" los silencia (se guarda 7 días) y no vuelven a aparecer', pg2.locator('#bubbleTip').is_hidden() and int(pg2.evaluate("localStorage.getItem('pc-tips-mute')")) > time.time() * 1000)
    ctx2.close()
    ctx3, pg3, e3 = newpg(b); allerrs += e3; pg3.clock.install(); load(pg3); pg3.clock.run_for(13000); pg3.wait_for_timeout(50)
    pg3.click('#bubbleTipOpen'); pg3.wait_for_timeout(450); check('tips: "Abrir Estudio IA" en el globo abre el chat', pg3.locator('#studioPanel').is_visible()); ctx3.close()
    ctx, pg, errs = newpg(b, reduced_motion='reduce'); allerrs += errs; pg.add_init_script(NUDGE)
    pg.clock.install(); load(pg); pg.clock.run_for(60000); check('tips: con "reducir movimiento" no hay animación de aviso (el globo sí puede verse)', not pg.evaluate("!!window.__nudged")); ctx.close()

    # ===================== H. CARRITO ACCESIBLE =====================
    ctx, pg, errs = newpg(b); allerrs += errs; load(pg)
    check('carrito: cerrado es inerte (sus botones no reciben foco con Tab)', pg.evaluate("document.getElementById('cart').inert"))
    leaked = False; pg.evaluate('document.body.focus()')
    for _ in range(45): pg.keyboard.press('Tab'); leaked |= pg.evaluate("!!document.activeElement.closest('#cart')")
    check('carrito: 45 Tab seguidos y el foco nunca cae dentro del carrito cerrado', not leaked)
    pg.click('#cartBtn'); pg.wait_for_timeout(350); check('carrito: abre (ya no inerte), foco en "cerrar", aria-expanded y scroll bloqueado', not pg.evaluate("document.getElementById('cart').inert") and pg.evaluate("document.activeElement.id") == 'closeCart' and pg.locator('#cartBtn').get_attribute('aria-expanded') == 'true' and pg.evaluate("document.body.classList.contains('no-scroll')"))
    pg.keyboard.press('Escape'); pg.wait_for_timeout(350); check('carrito: Esc lo cierra y el foco vuelve al botón del carrito', pg.evaluate("document.getElementById('cart').inert") and pg.evaluate("document.activeElement.id") == 'cartBtn')
    pg.evaluate("document.getElementById('catalogo').scrollIntoView()"); pg.locator('#rows [data-detail-id="playera-1t"]').click(); pg.wait_for_timeout(600); pg.locator('#rows .detail.open [data-add="playera-1t"]').click(); pg.wait_for_timeout(400)
    check('carrito: "Comprar muestra directa" (antes SIN manejador, botón muerto) agrega el producto y abre el carrito', pg.locator('#cart.open').count() == 1 and pg.locator('#count').inner_text() == '1' and 'Playera' in pg.locator('#items').inner_text())
    check('carrito: sus textos van escapados y con botón "Quitar <producto>" accesible', 'Quitar' in pg.locator('#items button').first.get_attribute('aria-label')); ctx.close()

    # ===================== I. CONTENIDO EDITABLE (admin → Sitio) =====================
    ctx, pg, errs = newpg(b); allerrs += errs
    pg.goto(B + '/admin.html'); pg.fill('#pw', 'taller-seguro-2026'); pg.click('#loginBtn'); pg.wait_for_selector('#app:not([hidden])'); pg.goto(B + '/admin.html#site'); pg.wait_for_selector('.adm-site-sec')
    sec = lambda t: pg.locator('section.adm-site-sec', has_text=t)
    check('admin/Sitio: editor con botones, insignias, cupos, carruseles, valor, proceso y burbuja', pg.locator('section.adm-site-sec').count() == 7)
    check('admin/Sitio: muestra el estado REAL de cupos ("Ahora mismo: N órdenes activas…")', 'Ahora mismo' in sec('Barra de cupos').inner_text())
    href = sec('Botones principales').locator('input[placeholder^="#contacto"]').first; href.fill('javascript:alert(1)'); pg.click('text=Guardar cambios'); expect(pg.locator('#view .adm-error')).to_contain_text('ancla')
    check('admin/Sitio: un enlace "javascript:" se rechaza con mensaje claro', True); href.fill('#contacto')
    sec('Barra de cupos').locator('input[type=number]').fill('999'); pg.click('text=Guardar cambios'); expect(pg.locator('#view .adm-error')).to_contain_text('0 y 500'); check('admin/Sitio: cupos fuera de rango (999) se rechazan', True); sec('Barra de cupos').locator('input[type=number]').fill('20')
    sec('Insignias').locator('input[type=text]').first.fill('Pago 100% cifrado'); sec('Propuesta de valor').locator('input[type=text]').first.fill('Taller de verdad v2')
    sec('Propuesta de valor').locator('textarea').first.fill('<img src=x onerror="window.__x=1">Texto con HTML'); sec('Burbuja').locator('textarea').nth(3).fill('Chiste nuevo desde el admin: WhatsApp sigue serio.\nSegundo chiste de prueba.')
    sec('Burbuja').locator('input[type=text]').first.fill('img/camisa.jpg'); sec('Proceso').locator('button:has-text("+ Paso")').click(); sec('Proceso').locator('.adm-rep-row').last.locator('input[type=text]').first.fill('Paso extra'); sec('Proceso').locator('.adm-rep-row').last.locator('textarea').fill('Texto del paso extra')
    pg.click('text=Guardar cambios'); expect(pg.locator('#toast')).to_contain_text('Guardado')
    sp = ctx.new_page(); sp.on('pageerror', lambda e: allerrs.append(str(e))); sp.route('**/api/generate', lambda r: r.fulfill(status=200, content_type='application/json', body=CAPS)); load(sp)
    check('sitio: la insignia y el título de valor editados aparecen en la tienda', 'Pago 100% cifrado' in sp.locator('#heroBadges').inner_text() and sp.locator('#valueTitle').inner_text() == 'Taller de verdad v2')
    check('sitio: HTML escrito en el admin se muestra como TEXTO y no se ejecuta (XSS)', sp.evaluate("window.__x") is None and 'Texto con HTML' in sp.locator('#valueGrid').inner_text() and sp.locator('#valueGrid img[src=x]').count() == 0)
    check('sitio: el paso extra del proceso se renderiza (5 pasos, numerados)', sp.locator('#processSteps li').count() == 5 and 'Paso extra' in sp.locator('#processSteps').inner_text())
    sp.wait_for_timeout(300); check('sitio: el logo de la burbuja (img/camisa.jpg) reemplaza al destello', sp.locator('#bubbleLogo img').count() == 1 and sp.evaluate("document.querySelector('#bubbleLogo img').naturalWidth") > 0)
    check('sitio: el chiste nuevo entra al contenido de la burbuja', 'Segundo chiste de prueba.' in api.get(B + '/api/site').json()['content']['bubble']['jokes'])
    sec('Burbuja').locator('input[type=text]').first.fill('javascript:alert(1)'); pg.click('text=Guardar cambios'); expect(pg.locator('#view .adm-error')).to_contain_text('Logo'); check('admin/Sitio: un logo "javascript:" se rechaza', True)
    ctx.close()

    b.close()
    bad = [e for e in allerrs if e]
    check('sin errores de JS ni de consola en ninguna prueba', not bad)
    if bad: print('   ', bad[:5])
srv.terminate()
bad = [n for n, ok in R if not ok]
print(f"\n{len(R)-len(bad)}/{len(R)} OK"); sys.exit(1 if bad else 0)
