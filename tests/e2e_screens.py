# e2e_screens.py — Punto 11: Cotización y Ayuda a pantalla completa al fondo, estimador, y MOTOR DE ROTACIÓN INTELIGENTE de galerías.
import subprocess, sys, os, json
from playwright.sync_api import sync_playwright, expect

HERE = os.path.dirname(os.path.abspath(__file__))
srv = subprocess.Popen(['node', '--no-warnings', 'devserver.mjs'], cwd=HERE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
assert 'READY' in srv.stdout.readline()
B = 'http://127.0.0.1:8790'; H = {'X-Requested-With': 'pc-admin'}
CAPS = '{"engine":"cloudflare","ready":true,"refs":true,"llm":true,"hd":false}'
R = []
def check(n, c): R.append((n, bool(c))); print(('  ✓ ' if c else '  ✗ ') + n)
BEST, SOLD, REC = 'Mejores productos del taller', 'Los más vendidos', 'Basado en tus clics recientes'

def newpg(b, w=1440, h=900, **kw):
    ctx = b.new_context(viewport={'width': w, 'height': h}, color_scheme='dark', is_mobile=w < 500, has_touch=w < 800, **kw); ctx.set_default_timeout(8000)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    pg.route('**/api/generate', lambda r: r.fulfill(status=200, content_type='application/json', body=CAPS) if r.request.method == 'GET' else r.continue_())
    return ctx, pg, errs
def load(pg, path='/index.html'):
    pg.goto(B + path); pg.add_style_tag(content='html{scroll-behavior:auto !important}'); pg.wait_for_selector('#heroActions .btn'); pg.wait_for_selector('#rotRow .pro-card'); pg.wait_for_timeout(350)
def top(pg): return pg.locator('#rotRow .rot-title span').inner_text()
def side(pg): return pg.locator('#quoteSide .rot-title').inner_text()
def pills(pg, sel): return pg.locator(f'{sel} .rot-pill').all_inner_texts()
def bb(loc): return loc.bounding_box()

with sync_playwright() as p:
    b = p.chromium.launch(); c0 = b.new_context(); api = c0.request; allerrs = []
    api.post(B + '/api/admin?r=login', data={'password': 'taller-seguro-2026'}, headers=H); api.post(B + '/api/admin?r=init', headers=H)
    for i in range(1, 6): assert api.post(B + '/api/admin?r=products', data={'name': f'Playera terror {i}', 'price': 250 + i, 'cat': 'screen', 'categoria': 'textil', 'subcategoria': 'playeras-camisas', 'tag': 'SCREEN', 'tech': ['serigrafia'], 'best': i <= 2}, headers=H).status < 400
    TEXTIL = {x['name'] for x in api.get(B + '/api/products').json() if x.get('categoria') == 'textil'}

    # ===================== A. FUENTES: sin ventas ni clics solo hay «Mejores» =====================
    ctx, pg, errs = newpg(b); allerrs += errs; load(pg)
    check(f'rotación sin datos: sin ventas ni clics solo existe la fuente «{BEST}» (las vacías se saltan solas) → pills {pills(pg, "#rotRow")}', pills(pg, '#rotRow') == [BEST] and top(pg) == BEST)
    ctx.close()
    for pid, qty in [('playera-1t', 30), ('llavero-3d', 12), ('tote-2t', 7), ('corte-laser', 3)]:
        assert api.post(B + '/api/admin?r=orders', data={'customer_name': 'C ' + pid, 'phone': '4621234567', 'title': 'Pedido ' + pid, 'stage': 'approved', 'price': 1000, 'cost': 400, 'items': [{'name': pid, 'qty': qty, 'sku': pid}]}, headers=H).status < 400
    ctx, pg, errs = newpg(b); allerrs += errs; load(pg)
    check(f'rotación con ventas reales: aparece «{SOLD}» (ventas netas del libro de inventario) → pills {pills(pg, "#rotRow")}', pills(pg, '#rotRow') == [BEST, SOLD] and api.get(B + '/api/site').json()['bestsellers'][:2] == ['playera-1t', 'llavero-3d'])

    # ===================== B. COTIZACIÓN: pantalla completa, 2 columnas =====================
    ids = pg.evaluate("[...document.querySelectorAll('main > section[id]')].map(s => s.id)")
    check(f'orden: Cotización y Ayuda están AL FONDO, debajo de «Cuatro pasos» y en ese orden → {ids}', ids[-3:] == ['proceso', 'contacto', 'ayuda'])
    h = pg.evaluate("[document.getElementById('contacto').getBoundingClientRect().height, getComputedStyle(document.getElementById('contacto')).minHeight, innerHeight]")
    check(f'Cotización ocupa el 100% de la altura de la pantalla (min-height de la sección = {h[1]}; alto real {h[0]:.0f}px ≥ {h[2]}px)', h[0] >= h[2] - 1 and float(h[1].replace('px', '')) >= h[2] - 1)
    pg.locator('#contacto').scroll_into_view_if_needed(); pg.wait_for_timeout(400)
    m, s = bb(pg.locator('.quote-main')), bb(pg.locator('#quoteSide'))
    check('Cotización (escritorio): 2 columnas — cotizador a la IZQUIERDA y recomendados a la DERECHA, en la misma fila', s['x'] >= m['x'] + m['width'] - 2 and abs(s['y'] - m['y']) < 200 and m['width'] > s['width'])
    check('columna izquierda: el estimador y el formulario viven en el cotizador', pg.locator('.quote-main #estimator').count() == 1 and pg.locator('.quote-main #lead').count() == 1)
    check(f'columna derecha: bloque dinámico de productos recomendados con la fuente visible → «{side(pg)}»', pg.locator('#quoteSide .rec-item').count() >= 3 and side(pg) in (BEST, SOLD, REC))
    check('los bloques de arriba y de cotización muestran fuentes DISTINTAS (slots consecutivos)', top(pg) != side(pg))
    # ---- estimador ----
    sel, qty, out = pg.locator('#estProduct'), pg.locator('#estQty'), pg.locator('#estOut')
    sel.select_option('llavero-3d'); qty.fill('12')
    check('estimador: Llavero × 12 → precio de MAYOREO $65 c/u = $780, ahorra $288 frente a pagar todo a $89', all(t in out.inner_text() for t in ['12 × $65 MXN', '$780 MXN', 'Precio de mayoreo', 'Ahorras $288 MXN']))
    check('estimador: no escribe la palabra «null» (bug de Element.append)', 'null' not in out.inner_text())
    qty.fill('8'); t = out.inner_text()
    check('estimador: × 8 → $712 a precio por pieza y el empujón honesto: con 10 pzs baja a $65 y pagarías MENOS ($650)', '$712 MXN' in t and 'Con 10 piezas baja a $65 MXN c/u ($650 MXN en total' in t and 'MENOS' in t)
    out.get_by_role('button', name='Usar 10 piezas').click(); check('estimador: «Usar 10 piezas» aplica la cantidad y recalcula ($650)', qty.input_value() == '10' and '$650 MXN' in out.inner_text())
    sel.select_option('playera-1t'); qty.fill('5'); check('estimador: Playera × 5 avisa que se produce desde 12 piezas y ofrece muestra desde 1', 'desde 12 piezas' in out.inner_text() and 'muestra desde 1 pieza' in out.inner_text())
    qty.fill('0'); check('estimador: cantidad 0 → mensaje claro', 'cantidad de 1 pieza o más' in out.inner_text()); qty.fill('250000'); check('estimador: más de 100,000 piezas → invita a cotizar directo', 'cotiza directo' in out.inner_text())
    sel.select_option('playera-1t'); qty.fill('24')
    # ---- el estimado viaja con el formulario ----
    sent = []
    pg.route('**/api/lead', lambda r: (sent.append(r.request.post_data), r.fulfill(status=200, content_type='application/json', body='{"ok":true}')))
    pg.fill('#lead [name=nombre]', 'Laura'); pg.fill('#lead [name=contacto]', '4771234567'); pg.fill('#lead [name=proyecto]', 'Playeras para mi equipo'); pg.click('#lead button[type=submit]'); pg.wait_for_timeout(700)
    body = json.loads(sent[-1]); check('formulario: el estimado se ANEXA al mensaje («Estimador: 24 × Playera… = $5,256 MXN (referencial…)») y el texto del cliente se conserva', 'Playeras para mi equipo' in body['proyecto'] and 'Estimador: 24 × Playera serigrafía 1 tinta' in body['proyecto'] and '$5,256 MXN' in body['proyecto'] and body['origen'] == 'landing')
    # ---- «Cotizar este» desde los recomendados ----
    pg.evaluate("window.scrollTo(0, 0)"); pg.wait_for_timeout(200); pg.locator('#contacto').scroll_into_view_if_needed()
    rec_id = pg.locator('#quoteSide .rec-item').nth(1).get_attribute('data-quote-id'); pg.locator('#quoteSide .rec-item').nth(1).click(); pg.wait_for_timeout(900)
    eb = bb(pg.locator('#estimator'))
    check('«Cotizar este» en un recomendado: elige ese producto en el estimador, lo resalta y lo lleva a pantalla', sel.input_value() == rec_id and 'flash' in pg.locator('#estimator').get_attribute('class') and 0 <= eb['y'] < 900 and 'pc-recent' in ''.join(pg.evaluate("Object.keys(localStorage)")))
    ctx.close()
    ctx, mp, e2 = newpg(b, 390, 844); allerrs += e2; load(mp); mp.locator('#contacto').scroll_into_view_if_needed(); mp.wait_for_timeout(300)
    m2, s2 = bb(mp.locator('.quote-main')), bb(mp.locator('#quoteSide')); hh = mp.evaluate("document.getElementById('contacto').getBoundingClientRect().height")
    check('Cotización (celular): las columnas se apilan (recomendados DEBAJO del cotizador) y la sección sigue ≥ 100% de la pantalla', s2['y'] >= m2['y'] + m2['height'] - 2 and hh >= 843 and not mp.evaluate('document.documentElement.scrollWidth > innerWidth + 1'))
    ctx.close()

    # ===================== C. AYUDA: plegada tras la palabra «Ayuda» =====================
    ctx, pg, errs = newpg(b); allerrs += errs; load(pg)
    pg.locator('#ayuda').scroll_into_view_if_needed(); sh = pg.evaluate("document.getElementById('ayuda').getBoundingClientRect().height")
    check(f'Ayuda: plegada por defecto — solo se ve la palabra «Ayuda» (sección de {sh:.0f}px), sin preguntas ni accesos visibles', pg.locator('#helpToggle').is_visible() and pg.locator('#helpToggle').get_attribute('aria-expanded') == 'false' and pg.locator('#helpPanel').is_hidden() and pg.locator('.quick-card').first.is_hidden() and sh < 140 and pg.locator('.help-toggle-word').inner_text() == 'Ayuda')
    pg.click('#helpToggle'); pg.wait_for_timeout(1000)
    hs = pg.evaluate("(() => { const s = document.querySelector('.help-screen').getBoundingClientRect(); return [s.height, innerHeight, getComputedStyle(document.querySelector('.help-screen')).minHeight]; })()")
    check(f'Ayuda desplegada: la pantalla de ayuda ocupa el 100% de la altura (min-height {hs[2]}; alto {hs[0]:.0f}px ≥ {hs[1]}px) y el botón anuncia aria-expanded=true', hs[0] >= hs[1] - 1 and pg.locator('#helpToggle').get_attribute('aria-expanded') == 'true' and pg.locator('#helpPanel').is_visible())
    c = pg.evaluate("(() => { const w = document.querySelector('.help-center').getBoundingClientRect(), s = document.querySelector('.help-screen').getBoundingClientRect(); return [(w.left + w.right) / 2, innerWidth / 2, w.top - s.top, s.bottom - w.bottom, getComputedStyle(document.querySelector('.help-center h2')).textAlign]; })()")
    check(f'Ayuda: contenido COMPLETAMENTE CENTRADO (horizontal {c[0]:.0f} vs {c[1]:.0f}; margen superior {c[2]:.0f}px = inferior {c[3]:.0f}px; títulos centrados)', abs(c[0] - c[1]) < 3 and abs(c[2] - c[3]) < 3 and c[4] == 'center')
    qc = [bb(x) for x in pg.locator('.quick-card').all()]
    rows = sorted({round(q['y']) for q in qc}); wid = {round(q['width']) for q in qc}
    check(f'Ayuda: retícula ergonómica de {len(qc)} accesos rápidos (filas alineadas: {len(rows)}; tarjetas del mismo ancho: {len(wid) <= 2})', len(qc) == 6 and len(rows) <= 2 and max(wid) - min(wid) <= 2)
    check('Ayuda: accesos rápidos con enlace a Rastreo, a Cotizar y al Estudio IA', pg.locator('.quick-card[href="rastreo.html"]').count() == 1 and pg.locator('.quick-card[href="#contacto"]').count() == 1 and pg.locator('.quick-card[data-open-studio]').count() == 1)
    pg.locator('.quick-card', has_text='Mínimos de producción').click(); pg.wait_for_timeout(500)
    check('acceso rápido «Mínimos de producción» abre ese tema de las preguntas frecuentes (con los mínimos reales del catálogo)', pg.locator('.help-tab[aria-selected=true]').inner_text() == 'Mínimos de producción' and pg.locator('.help-min li').count() >= 3)
    pg.locator('.help-tab', has_text='Tiempos').click(); pg.locator('.help-item summary').first.click(); check('preguntas frecuentes: acordeón nativo que abre y muestra la respuesta', pg.locator('.help-item[open] .help-a').count() == 1)
    check(f'Ayuda: tira de productos recomendados que también rota (fuente «{pg.locator("#helpRec .rot-title").inner_text()}»)', pg.locator('#helpRec .rec-item').count() >= 3 and pg.locator('#helpRec .rot-title').inner_text() in (BEST, SOLD, REC))
    pg.click('#helpToggle'); pg.wait_for_timeout(800); check('Ayuda: el botón «Ayuda» también la pliega de nuevo', pg.locator('#helpPanel').is_hidden() and pg.locator('#helpToggle').get_attribute('aria-expanded') == 'false')
    ctx.close()
    # cualquier botón «Ayuda» la despliega
    ctx, pg, errs = newpg(b); allerrs += errs; load(pg)
    pg.click('.hdr-nav a[href="#ayuda"]'); pg.wait_for_timeout(1100); tb = bb(pg.locator('#helpToggle'))
    check('botón «Ayuda» del menú (escritorio): despliega la sección y lleva hasta ella', pg.locator('#helpPanel').is_visible() and 0 <= tb['y'] < 220 and pg.locator('.hdr-nav a[href="#ayuda"]').get_attribute('aria-current') == 'true')
    ctx.close()
    ctx, pg, errs = newpg(b, 390, 844); allerrs += errs; load(pg)
    pg.click('#burger'); pg.wait_for_timeout(450); pg.click('#drawer a[href="#ayuda"]'); pg.wait_for_timeout(1100)
    check('botón «Ayuda» del menú lateral (celular): cierra el drawer, despliega la sección y la muestra', pg.locator('#helpPanel').is_visible() and pg.evaluate("document.getElementById('drawer').inert") and 0 <= bb(pg.locator('#helpToggle'))['y'] < 240)
    hs2 = pg.evaluate("document.querySelector('.help-screen').getBoundingClientRect().height"); check(f'Ayuda en celular: pantalla completa ({hs2:.0f}px ≥ 844) y sin scroll horizontal', hs2 >= 843 and not pg.evaluate('document.documentElement.scrollWidth > innerWidth + 1'))
    ctx.close()
    ctx, pg, errs = newpg(b); allerrs += errs; pg.goto(B + '/index.html#ayuda'); pg.wait_for_selector('#helpPanel:not([hidden])'); pg.wait_for_timeout(900)
    check('enlace directo /index.html#ayuda: la sección carga ya desplegada', pg.locator('.quick-card').count() == 6 and pg.locator('#helpToggle').get_attribute('aria-expanded') == 'true'); ctx.close()

    # ===================== D. ROTACIÓN INTELIGENTE =====================
    ctx, pg, errs = newpg(b); allerrs += errs; load(pg)
    seq = [top(pg)]
    for _ in range(3): pg.reload(); pg.wait_for_selector('#rotRow .pro-card'); pg.wait_for_timeout(300); seq.append(top(pg))
    check(f'sincronía al RECARGAR: cada recarga rota la fuente (con 2 fuentes alterna) → {[s[:12] for s in seq]}', seq == [SOLD, BEST, SOLD, BEST] and int(pg.evaluate("localStorage.getItem('pc-rot')")) == 4)
    pg.evaluate("window.scrollTo(0,0)"); pg.reload(); pg.wait_for_selector('#rotRow .pro-card'); pg.wait_for_timeout(300)
    t0, s0, tick0 = top(pg), side(pg), int(pg.evaluate("localStorage.getItem('pc-rot')"))
    pg.evaluate("document.getElementById('catalogo').scrollIntoView({block:'center'})"); pg.wait_for_timeout(700); mid = (top(pg), int(pg.evaluate("localStorage.getItem('pc-rot')")))
    pg.evaluate("document.getElementById('valor').scrollIntoView({block:'center'})"); pg.wait_for_timeout(1100)
    t1, s1, tick1 = top(pg), side(pg), int(pg.evaluate("localStorage.getItem('pc-rot')"))
    check(f'sincronía al CAMBIAR DE SECCIÓN: al pasar de Catálogo a Valor las galerías fuera de pantalla rotan (arriba «{t0[:12]}»→«{t1[:12]}», cotización «{s0[:12]}»→«{s1[:12]}», contador {tick0}→{tick1})', mid[0] == t0 and t1 != t0 and s1 != s0 and tick1 == tick0 + 1)
    pg.evaluate("document.getElementById('catalogo').scrollIntoView({block:'center'})"); pg.wait_for_timeout(300); vis_before = top(pg); pg.evaluate("window.scrollBy(0, 12)"); pg.wait_for_timeout(500)
    check('la galería que el cliente está MIRANDO nunca cambia en su cara (solo rotan las que están fuera de pantalla)', top(pg) == vis_before)
    # ---- pills manuales ----
    pg.evaluate("window.scrollTo(0,0)"); pg.locator('#rotRow .rot-pill', has_text=SOLD).click(); n_anim = pg.evaluate("document.getAnimations().length"); pg.wait_for_timeout(700)
    names = pg.locator('#rotRow .row-track > .pro-card h3').all_inner_texts()
    check(f'elección manual «{SOLD}»: muestra el ranking REAL de ventas (1.º Playera serigrafía 1 tinta, 2.º Llavero) con fundido ({n_anim} animaciones)', top(pg) == SOLD and names[:3] == ['Playera serigrafía 1 tinta', 'Llavero 3D personalizado', 'Tote bag 2 tintas'] and n_anim >= 1)
    pg.locator('#rotRow .rot-pill', has_text=BEST).click(); pg.wait_for_timeout(700); names = pg.locator('#rotRow .row-track > .pro-card h3').all_inner_texts()
    check(f'elección manual «{BEST}»: los productos marcados «Mejor del taller» salen primero → {names[:2]}', set(names[:2]) <= {'Playera terror 1', 'Playera terror 2'} and top(pg) == BEST)
    check('las tarjetas de la fila rotativa son las MISMAS del catálogo (vista expandida, IA, comprar) — se abre el detalle dentro de la fila', (pg.locator('#rotRow .pro-card h3').first.click(), pg.wait_for_timeout(700), pg.locator('#rotRow .detail.open').count() == 1)[2])
    pg.keyboard.press('Escape'); pg.wait_for_timeout(500)
    # ---- fuente «clics recientes» ----
    pg.evaluate("document.getElementById('catalogo').scrollIntoView()"); pg.locator('#rows h3', has_text='Playera terror 3').first.click(); pg.wait_for_timeout(700)
    check('cada clic/detalle del cliente se registra SOLO en su navegador (pc-recent)', 'playera-terror-3' in pg.evaluate("localStorage.getItem('pc-recent')"))
    pg.reload(); pg.wait_for_selector('#rotRow .pro-card'); pg.wait_for_timeout(300); pl = pills(pg, '#rotRow')
    check(f'con historial aparece la 3.ª fuente «{REC}» → pills {len(pl)}', pl == [BEST, SOLD, REC])
    pg.locator('#rotRow .rot-pill', has_text=REC).click(); pg.wait_for_timeout(700); names = pg.locator('#rotRow .row-track > .pro-card h3').all_inner_texts()
    check(f'«{REC}»: muestra productos PARECIDOS a lo que tocó (los más parecidos primero: textiles/serigrafía), sin repetir el mismo ({names[:3]})', len(names) >= 3 and all(n in TEXTIL for n in names[:3]) and 'Playera terror 3' not in names)
    # ---- filtros ocultan la fila rotativa ----
    pg.evaluate("document.getElementById('catalogo').scrollIntoView()"); pg.click('#chips [data-sector="textil"]'); pg.wait_for_timeout(500)
    check('con un filtro del catálogo la fila rotativa se oculta y no deja tarjetas fantasma en el DOM', pg.locator('#rotRow').is_hidden() and pg.locator('#rotRow .pro-card').count() == 0)
    pg.click('#chips [data-sector="all"]'); pg.wait_for_timeout(500); check('al quitar el filtro vuelve la fila rotativa', pg.locator('#rotRow').is_visible() and pg.locator('#rotRow .pro-card').count() >= 3)
    ctx.close()
    # ---- carrusel CMS rotativo ----
    bl = api.get(B + '/api/admin?r=settings&key=blocks', headers=H).json()['value']; bl.append({'id': 'rot', 'type': 'carousel', 'title': 'Para ti', 'tag': 'Edición Limitada', 'enabled': True, 'rotate': True, 'products': []})
    assert api.put(B + '/api/admin?r=settings&key=blocks', data={'value': bl}, headers=H).status == 200
    ctx, pg, errs = newpg(b); allerrs += errs; load(pg); pg.wait_for_selector('.cms-block[data-rotate] .pro-card')
    blk = pg.locator('.cms-block[data-rotate]')
    check(f'bloque CMS con «Rotación inteligente»: sin productos elegidos se llena solo con la fuente de turno ({blk.locator(".rot-title").inner_text()}), con etiqueta de urgencia en las tarjetas y pills', blk.locator('.row-track > .pro-card').count() >= 3 and blk.locator('.urgency-badge').count() == blk.locator('.row-track > .pro-card').count() and blk.locator('.rot-pill').count() >= 2)
    ctx.close()

    # ===================== E. ADMIN =====================
    ctx, pg, errs = newpg(b); allerrs += errs
    def F(scope, label, n=0): return scope.locator('label.fld').filter(has=pg.locator(f'xpath=./span[starts-with(normalize-space(), "{label}")]')).locator('input, select, textarea').nth(n)
    pg.goto(B + '/admin.html'); pg.fill('#pw', 'taller-seguro-2026'); pg.click('#loginBtn'); pg.wait_for_selector('#app:not([hidden])'); pg.goto(B + '/admin.html#products'); pg.wait_for_selector('.adm-table tbody tr')
    pg.locator('.adm-table tbody tr', has_text='Playera terror 5').locator('text=Editar').click(); d = pg.locator('.adm-dialog')
    chk = d.locator('label.check input').first; check('admin/producto: casilla «Mejor del taller» (rotación inteligente)', 'Mejor del taller' in d.locator('label.check').first.inner_text()); chk.check(); d.get_by_role('button', name='Guardar', exact=True).click(); expect(pg.locator('#toast')).to_contain_text('guardado')
    check('admin/producto: «Mejor del taller» se guarda y la API lo publica', any(x.get('best') for x in api.get(B + '/api/products').json() if x['name'] == 'Playera terror 5'))
    pg.goto(B + '/admin.html#blocks'); pg.wait_for_selector('.adm-block'); pg.locator('.adm-block').last.locator('text=Editar').click(); d = pg.locator('.adm-dialog')
    check('admin/bloque: casilla «Rotación inteligente» marcada en el carrusel rotativo', d.locator('label.adm-check', has_text='Rotación inteligente').locator('input').is_checked()); d.locator('.adm-x').first.click() if d.locator('.adm-x').count() else None
    pg.keyboard.press('Escape')
    pg.goto(B + '/admin.html#site'); pg.wait_for_selector('.adm-site-sec'); sec = pg.locator('section.adm-site-sec', has_text='Carruseles del catálogo'); tog = sec.locator('label.adm-check input')
    check('admin/Sitio: interruptor de la fila rotativa (activo por defecto)', tog.is_checked()); tog.uncheck(); pg.click('text=Guardar cambios'); expect(pg.locator('#toast')).to_contain_text('Guardado')
    sp = ctx.new_page(); sp.route('**/api/generate', lambda r: r.fulfill(status=200, content_type='application/json', body=CAPS)); sp.goto(B + '/index.html'); sp.wait_for_selector('#heroActions .btn'); sp.wait_for_timeout(600)
    check('apagar la fila rotativa en el admin la quita de la tienda (las demás galerías siguen)', sp.locator('#rotRow').is_hidden() and sp.locator('#rotRow .pro-card').count() == 0 and sp.locator('#quoteSide .rec-item').count() >= 3)
    ctx.close()

    b.close()
    bad = [e for e in allerrs if e]; check('sin errores de JS ni de consola en ninguna prueba', not bad)
    if bad: print('   ', bad[:5])
srv.terminate(); bad = [n for n, ok in R if not ok]; print(f'\n{len(R)-len(bad)}/{len(R)} OK'); sys.exit(1 if bad else 0)
