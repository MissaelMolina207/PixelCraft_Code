# e2e_catalog.py — Carruseles por filas, tarjetas (insignias + mayoreo), vista expandida inline, relacionados, traspaso al Estudio IA y editores del admin.
import subprocess, sys, json, os
from playwright.sync_api import sync_playwright, expect

HERE = os.path.dirname(os.path.abspath(__file__))
srv = subprocess.Popen(['node', '--no-warnings', 'devserver.mjs'], cwd=HERE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
assert 'READY' in srv.stdout.readline()
B = 'http://127.0.0.1:8790'; H = {'X-Requested-With': 'pc-admin'}
CAPS = '{"engine":"cloudflare","ready":true,"refs":true,"llm":true,"hd":false}'
R = []
def check(n, c): R.append((n, bool(c))); print(('  ✓ ' if c else '  ✗ ') + n)
CARDS = '#rows .cat-row > .row-wrap > .row-track > .pro-card'   # solo las tarjetas de las filas (no las de "relacionados")

def newpg(b, w=1440, h=900, **kw):
    ctx = b.new_context(viewport={'width': w, 'height': h}, color_scheme='dark', is_mobile=w < 500, has_touch=w < 800, **kw); ctx.set_default_timeout(8000)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    pg.route('**/api/generate', lambda r: r.fulfill(status=200, content_type='application/json', body=CAPS) if r.request.method == 'GET' else r.continue_())
    return ctx, pg, errs
def load(pg):
    pg.goto(B + '/index.html'); pg.add_style_tag(content='html{scroll-behavior:auto !important}'); pg.wait_for_selector(CARDS); pg.wait_for_selector('#heroActions .btn'); pg.wait_for_timeout(300)
def card_of(pg, name): return pg.locator(CARDS).filter(has=pg.get_by_role('heading', name=name, exact=True))
def swipe(ctx, pg, x1, y1, x2, y2, steps=12):   # swipe táctil real: eventos de toque de bajo nivel (CDP)
    c = ctx.new_cdp_session(pg); t = lambda ty, x, y: c.send('Input.dispatchTouchEvent', {'type': ty, 'touchPoints': [{'x': x, 'y': y}] if ty != 'touchEnd' else []})
    t('touchStart', x1, y1)
    for i in range(1, steps + 1): t('touchMove', x1 + (x2 - x1) * i / steps, y1 + (y2 - y1) * i / steps); pg.wait_for_timeout(16)
    t('touchEnd', x2, y2)
def visible_n(pg):   # cuántas tarjetas caben a la vez en la primera fila
    return pg.evaluate("(() => { const t = document.querySelector('#rows .row-track'), c = t.querySelector('.pro-card'), g = parseFloat(getComputedStyle(t).columnGap); return (t.clientWidth + g) / (c.getBoundingClientRect().width + g); })()")

with sync_playwright() as p:
    b = p.chromium.launch(); c0 = b.new_context(); api = c0.request; allerrs = []
    api.post(B + '/api/admin?r=login', data={'password': 'taller-seguro-2026'}, headers=H); api.post(B + '/api/admin?r=init', headers=H)
    def mk(i, **kw):
        d = {'name': f'Diseño extra {i}', 'price': 100 + i * 10, 'cat': 'promo', 'categoria': 'promocionales', 'subcategoria': 'cristaleria-tazas', 'tag': 'TAZA', 'tech': ['sublimacion'] if i % 2 else ['laser', 'vinil'], 'pmayoreo': 70 + i, 'minmay': 12, 'specs': 'Taza cerámica 11 oz, impresión a todo color.'}
        d.update(kw); r = api.post(B + '/api/admin?r=products', data=d, headers=H); assert r.status < 400, r.text(); return r.json()
    mk(1, tolerancia='±0.5 mm', ficha='Material: Cerámica\nCapacidad: 11 oz\nNota libre sin dos puntos', img='img/x.png')
    for i in range(2, 7): mk(i)
    cur = api.get(B + '/api/admin?r=settings&key=site', headers=H).json()['value']; cur['catalog'] = {'rows': ['Diseños 3D Propios', 'Nuevos Textiles']}
    assert api.put(B + '/api/admin?r=settings&key=site', data={'value': cur}, headers=H).status == 200

    # ===================== A. FILAS =====================
    ctx, pg, errs = newpg(b); allerrs += errs; load(pg)
    per = pg.evaluate("[...document.querySelectorAll('#rows .cat-row')].map(r => r.querySelectorAll(':scope > .row-wrap > .row-track > .pro-card').length)")
    check(f'filas: 14 productos visibles → 2 carruseles de {per} (máximo 10 cada uno)', per == [10, 4])
    check('filas: los títulos vienen del admin ("Diseños 3D Propios", "Nuevos Textiles")', pg.locator('#rows .cat-row-head h3').all_inner_texts() == ['Diseños 3D Propios', 'Nuevos Textiles'])
    check('filas: cada fila muestra su conteo ("10 diseños", "4 diseños")', pg.locator('.cat-row-count').all_inner_texts() == ['10 diseños', '4 diseños'])
    for i in range(7, 15): mk(i)
    pg.reload(); pg.wait_for_selector(CARDS); pg.wait_for_selector('#heroActions .btn'); pg.wait_for_timeout(200)
    per = pg.evaluate("[...document.querySelectorAll('#rows .cat-row')].map(r => r.querySelectorAll(':scope > .row-wrap > .row-track > .pro-card').length)")
    check(f'filas: al pasar de 20 se genera un 3.er carrusel automáticamente {per}, con título de respaldo "Más diseños (3)"', per == [10, 10, 2] and pg.locator('#rows .cat-row-head h3').all_inner_texts()[2] == 'Más diseños (3)')
    for w, h, esperado, etiqueta in [(1440, 900, 5, 'escritorio'), (1200, 800, 5, 'escritorio chico'), (1100, 800, 4, 'laptop'), (800, 900, 3, 'tablet'), (560, 900, 2, 'celular grande'), (390, 844, 1.5, 'celular')]:
        pg.set_viewport_size({'width': w, 'height': h}); pg.wait_for_timeout(250); n = visible_n(pg)
        check(f'visibles: {w}px ({etiqueta}) → {n:.2f} tarjetas (esperado {esperado})', abs(n - esperado) < 0.06)
    ctx.close()

    # ---- flechas con mouse ----
    ctx, pg, errs = newpg(b); allerrs += errs; load(pg)
    row = pg.locator('#rows .cat-row').first; prev, nxt = row.locator('.row-wrap > .cat-prev'), row.locator('.row-wrap > .cat-next')
    check('flechas (escritorio): al inicio solo se ve "siguiente" (cat-next) y no "anterior" (cat-prev)', nxt.is_visible() and not prev.is_visible())
    nxt.click(); pg.wait_for_timeout(900)
    first_vis = pg.evaluate("(() => { const t = document.querySelector('#rows .row-track'); const cards = [...t.querySelectorAll(':scope > .pro-card')]; return cards.findIndex(c => c.offsetLeft >= t.scrollLeft - 2); })()")
    check(f'flechas: "siguiente" avanza un bloque completo de 5 (la primera visible pasa a ser la n.º {first_vis + 1})', first_vis == 5)
    check('flechas: al llegar al final se oculta "siguiente" y aparece "anterior"', not nxt.is_visible() and prev.is_visible())
    prev.click(); pg.wait_for_timeout(900); check('flechas: "anterior" regresa al inicio', pg.evaluate("document.querySelector('#rows .row-track').scrollLeft") < 3 and nxt.is_visible())
    ctx.close()

    # ---- swipe táctil real ----
    ctx, pg, errs = newpg(b, 390, 844); allerrs += errs; load(pg); pg.add_style_tag(content='.row-track{scroll-behavior:auto !important}')
    check('táctil: las flechas NO aparecen en celular (se desliza con el dedo)', not pg.locator('#rows .cat-next').first.is_visible() and not pg.locator('#rows .cat-prev').first.is_visible())
    st = pg.evaluate("(() => { const c = getComputedStyle(document.querySelector('#rows .row-track')); return [c.overflowX, c.scrollSnapType]; })()")
    check(f'táctil: la pista es desplazable y con snap ({st})', st[0] == 'auto' and 'mandatory' in st[1])
    pg.locator('#rows .row-track').first.scroll_into_view_if_needed(); box = pg.locator('#rows .row-track').first.bounding_box()
    swipe(ctx, pg, box['x'] + 300, box['y'] + box['height'] / 2, box['x'] + 60, box['y'] + box['height'] / 2); pg.wait_for_timeout(1000)
    snap = pg.evaluate("(() => { const t = document.querySelector('#rows .row-track'); const offs = [...t.querySelectorAll(':scope > .pro-card')].map(c => c.offsetLeft); return [t.scrollLeft, offs.some(o => Math.abs(o - t.scrollLeft) < 3)]; })()")
    check(f'táctil: el swipe desplaza la pista ({snap[0]:.0f}px) y se acomoda justo al borde de una tarjeta (snap)', snap[0] > 100 and snap[1])
    ctx.close()

    # ===================== B. TARJETAS =====================
    ctx, pg, errs = newpg(b); allerrs += errs; load(pg)
    ll = pg.locator(CARDS + '[data-id="llavero-3d"]'); txt = ll.inner_text()
    check('tarjeta: mayoreo "$89 MXN (1 pza) | $65 MXN (mayoreo 10+)" con el ahorro (-27%)', all(s in txt for s in ['$89 MXN', '(1 pza)', '$65 MXN', '(mayoreo 10+)', '-27%']))
    check('tarjeta: insignias técnicas visibles (Serigrafía en la playera, SLA en la resina, Sublimación en la taza)', 'SERIGRAFÍA' in pg.locator(CARDS + '[data-id="playera-1t"]').inner_text().upper() and 'SLA' in pg.locator(CARDS + '[data-id="prototipo-resina"]').inner_text().upper() and 'SUBLIMACIÓN' in pg.locator('#rows').inner_text().upper())
    check('tarjeta: un producto sin mayoreo muestra solo su precio y unidad ("$219 MXN desde 12 pzs")', '$219 MXN' in pg.locator(CARDS + '[data-id="playera-1t"]').inner_text() and 'mayoreo' not in pg.locator(CARDS + '[data-id="playera-1t"]').inner_text())
    check('tarjeta: lleva el botón destacado "Rediseñar con el Estudio IA" y el título como disparador del detalle (sin "Ver detalles")', 'Rediseñar con el Estudio IA' in ll.locator('.btn.ai').inner_text() and ll.locator('[data-detail-id]').count() == 1)

    # ===================== C. VISTA EXPANDIDA =====================
    pg.locator(CARDS + '[data-id="llavero-3d"] h3').click(); pg.wait_for_timeout(700)
    d = pg.locator('#rows .cat-row').first.locator('.detail')
    check('detalle: clic en CUALQUIER parte de la tarjeta (el título) abre la vista expandida inline, bajo su fila', d.is_visible() and 'open' in d.get_attribute('class'))
    tb, db = pg.locator('#rows .cat-row').first.locator('.row-wrap').first.bounding_box(), d.bounding_box()
    check('detalle: queda DENTRO de la misma sección, debajo de la pista de tarjetas', db['y'] >= tb['y'] + tb['height'] - 2)
    check('detalle: la tarjeta activa se marca y su botón anuncia aria-expanded=true', ll.get_attribute('data-open') == 'true' and ll.locator('[data-detail-id]').get_attribute('aria-expanded') == 'true')
    check('detalle: el foco va al título y hay una región etiquetada', pg.evaluate("document.activeElement.tagName") == 'H3' and d.locator('[role=region]').count() == 1)
    dt = d.inner_text()
    check('detalle: tabla de precios 1 pza / mayoreo (10+ piezas) con ahorro', '1 pieza' in dt and '$89 MXN' in dt and 'Mayoreo (10+ piezas)' in dt and '$65 MXN' in dt and '-27%' in dt)
    check('detalle: sin ficha técnica muestra el aviso "se confirman al cotizar"', 'se confirman al cotizar' in dt)
    check('detalle: botón destacado "Rediseñar con el Estudio IA" + comprar muestra + cotizar por WhatsApp', d.locator('.detail-actions .btn.ai').count() == 1 and d.locator('[data-add="llavero-3d"]').count() == 1 and 'wa.me' in d.locator('.detail-actions a').get_attribute('href'))
    check('detalle: carrusel "Productos relacionados o inspirados en tus búsquedas" con ≤ 10 productos, sin el actual', d.locator('.detail-related h4').inner_text() == 'Productos relacionados o inspirados en tus búsquedas' and 0 < d.locator('.detail-related .pro-card').count() <= 10 and d.locator('.detail-related .pro-card[data-id="llavero-3d"]').count() == 0)
    pg.locator('#rows .cat-row').first.locator('.detail [data-detail-close]').click(); pg.wait_for_timeout(600)
    check('detalle: el botón ✕ lo cierra, devuelve el foco al TÍTULO de la tarjeta y lo oculta', d.is_hidden() and pg.evaluate("document.activeElement.dataset.detailId") == 'llavero-3d')
    pg.locator(CARDS + '[data-id="llavero-3d"] [data-detail-id]').click(); pg.wait_for_timeout(500); pg.locator(CARDS + '[data-id="llavero-3d"] [data-detail-id]').click(); pg.wait_for_timeout(600)
    check('detalle: un segundo clic en la misma tarjeta lo cierra (toggle)', d.is_hidden())
    pg.locator(CARDS + '[data-id="llavero-3d"] [data-detail-id]').click(); pg.wait_for_timeout(500); pg.keyboard.press('Escape'); pg.wait_for_timeout(600); check('detalle: Esc lo cierra', d.is_hidden())
    card_of(pg, 'Diseño extra 1').locator('h3').click(); pg.wait_for_timeout(700)
    d1 = pg.locator('.detail.open'); dt2 = d1.inner_text()
    check('detalle: tolerancia destacada ("Tolerancia: ±0.5 mm") y ficha técnica en pares dato/valor + línea libre', 'Tolerancia: ±0.5 mm' in dt2 and d1.locator('.spec-list li').count() == 3 and 'Material' in dt2 and 'Cerámica' in dt2 and 'Nota libre sin dos puntos' in dt2)
    card_of(pg, 'Diseño extra 5').locator('h3').click(); pg.wait_for_timeout(700); d2 = pg.locator('.detail.open')
    row_idx = pg.evaluate("[...document.querySelectorAll('#rows .cat-row')].findIndex(r => r.querySelector(':scope > .detail.open'))")
    check(f'detalle: una sola vista abierta a la vez (abrir otra en la fila {row_idx + 1} cierra la anterior)', pg.locator('.detail.open').count() == 1 and row_idx == 1)
    first_rel = d2.locator('.detail-related .pro-card h3').all_inner_texts()[:3]
    check(f'relacionados: lo más parecido primero (otras tazas, misma subcategoría) → {first_rel}', all('Diseño extra' in t for t in first_rel))
    d2.locator('.detail-related .pro-card h3').first.click(); pg.wait_for_timeout(500)
    check('relacionados: tocar uno cambia el detalle a ese producto sin cerrar la vista', d2.locator('.detail-info h3').inner_text() != 'Diseño extra 5' and d2.is_visible() and pg.locator('.detail.open').count() == 1)
    ctx.close()

    # ---- relacionados inspirados en búsquedas ----
    ctx, pg, errs = newpg(b); allerrs += errs
    pg.add_init_script("localStorage.setItem('pc-queries', JSON.stringify(['tote'])); localStorage.removeItem('pc-recent');")
    load(pg); pg.locator(CARDS + '[data-id="llavero-3d"] [data-detail-id]').click(); pg.wait_for_timeout(600)
    rel = pg.locator('#rows .detail .detail-related .pro-card h3').all_inner_texts()
    check(f'relacionados "inspirados en tus búsquedas": tras buscar "tote", «Tote bag» sube al top 3 → {rel[:3]}', any('Tote' in t for t in rel[:3]))
    ctx.close()
    ctx, pg, errs = newpg(b); allerrs += errs; load(pg); pg.fill('#q', 'tote'); pg.wait_for_timeout(1300)
    check('buscador: la búsqueda se recuerda (localStorage) para los relacionados', 'tote' in pg.evaluate("localStorage.getItem('pc-queries')"))
    check('buscador: con texto, el título de la fila pasa a "Resultados para «tote»" y solo hay 1 producto', pg.locator('#rows .cat-row-head h3').first.inner_text() == 'Resultados para «tote»' and pg.locator(CARDS).count() == 1)
    pg.fill('#q', ''); pg.wait_for_timeout(300); pg.click('#chips [data-sector="textil"]'); pg.wait_for_timeout(500)
    check('chips: filtrar por categoría pone el nombre de la categoría como título de la fila', pg.locator('#rows .cat-row-head h3').first.inner_text() == 'Sector Textil'); ctx.close()

    # ===================== D. TRASPASO AL ESTUDIO IA =====================
    sent = []
    ctx, pg, errs = newpg(b); allerrs += errs
    pg.route('**/api/generate', lambda r: (sent.append(r.request.post_data), r.fulfill(status=200, content_type='application/json', body='{"reply":"Listo","image":"data:image/png;base64,iVBORw0KGgo=","spec":{"product":"taza"}}')) if r.request.method == 'POST' else r.fulfill(status=200, content_type='application/json', body=CAPS))
    load(pg); pg.locator(CARDS + '[data-id="llavero-3d"] .ai-redesign-btn').click(); pg.wait_for_timeout(900)
    check('estudio: "Rediseñar con el Estudio IA" (tarjeta) abre la burbuja/panel con el producto como contexto', pg.locator('#studioPanel').is_visible() and 'Llavero 3D personalizado' in pg.locator('#chatLog').inner_text())
    check('estudio: producto SIN foto → el asistente lo dice y no adjunta nada', 'no tiene foto' in pg.locator('#chatLog').inner_text() and pg.locator('#chatTray img').count() == 0)
    check('estudio: el concepto queda escrito en el cuadro de mensaje y hay un chip "Generar propuestas ahora"', 'Rediseña «Llavero 3D personalizado»' in pg.locator('#chatInput').input_value() and pg.locator('#chatLog .chat-chip', has_text='Generar propuestas ahora').count() == 1)
    check('estudio: la conversación nace limpia (solo el mensaje de contexto, sin el saludo genérico)', pg.locator('#chatLog .chat-msg').count() == 1 and '¡Hola!' not in pg.locator('#chatLog').inner_text())
    pg.keyboard.press('Escape'); pg.wait_for_timeout(450)
    card_of(pg, 'Diseño extra 1').locator('h3').click(); pg.wait_for_timeout(600); pg.locator('#rows .detail.open .detail-actions .btn.ai').click(); pg.wait_for_timeout(1200)
    log = pg.locator('#chatLog').inner_text()
    check('estudio: desde la VISTA DETALLADA con producto CON foto → adjunta su imagen como referencia (miniatura en la bandeja)', pg.locator('#chatTray img').count() == 1 and 'Ya adjunté su foto' in log)
    check('estudio: el prompt prellenado lleva nombre, técnica y especificaciones', all(s in pg.locator('#chatInput').input_value() for s in ['Diseño extra 1', 'Sublimación', 'Taza cerámica 11 oz']))
    pg.locator('#chatLog .chat-chip', has_text='Generar propuestas ahora').click(); pg.wait_for_timeout(1500)
    body = json.loads(sent[-1]); check('estudio: "Generar propuestas ahora" envía el prompt del producto + 1 imagen de referencia al motor', 'Diseño extra 1' in body['prompt'] and len(body['images']) == 1 and body['images'][0].startswith('data:image'))
    check('estudio: tras generar, el cuadro de texto queda vacío (no se envía dos veces)', pg.locator('#chatInput').input_value() == '')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(450)
    pg.locator(CARDS + '[data-id="playera-1t"] .ai-redesign-btn').click(); pg.wait_for_timeout(900)
    check('estudio: rediseñar OTRO producto reinicia el contexto (ya no está la taza ni su imagen)', 'Diseño extra 1' not in pg.locator('#chatLog').inner_text() and 'Playera serigrafía 1 tinta' in pg.locator('#chatLog').inner_text() and pg.locator('#chatTray img').count() == 0 and 'Serigrafía' in pg.locator('#chatInput').input_value())
    ctx.close()

    # ===================== E. ADMIN =====================
    ctx, pg, errs = newpg(b); allerrs += errs
    def F(scope, label): return scope.locator('label.fld').filter(has=pg.locator(f'xpath=./span[starts-with(normalize-space(), "{label}")]')).locator('input, select, textarea').first
    pg.goto(B + '/admin.html'); pg.fill('#pw', 'taller-seguro-2026'); pg.click('#loginBtn'); pg.wait_for_selector('#app:not([hidden])'); pg.goto(B + '/admin.html#products'); pg.wait_for_selector('.adm-table tbody tr')
    check('admin/catálogo: columna de orden con posición y ↑ ↓ por producto', pg.locator('.adm-order-ctl').count() >= 20)
    pg.locator('.adm-table tbody tr', has_text='Playera serigrafía 1 tinta').locator('text=Editar').click(); d = pg.locator('.adm-dialog')
    check('admin/editor: casillas de técnicas, precio y mínimo de mayoreo, tolerancia y ficha técnica', d.locator('.adm-checks input').count() == 9 and F(d, 'Precio mayoreo').count() == 1 and F(d, 'Tolerancia').count() == 1 and F(d, 'Ficha técnica').count() == 1)
    boxes = d.locator('.adm-checks input'); boxes.nth(1).check(); boxes.nth(2).check(); boxes.nth(3).check()   # la playera ya traía Serigrafía: con 3 más son 4
    btn = d.get_by_role('button', name='Guardar', exact=True); btn.click(); expect(d.locator('.adm-error')).to_contain_text('Máximo 3 técnicas'); check('admin/editor: más de 3 técnicas se rechaza con mensaje claro', True)
    boxes.nth(2).uncheck(); boxes.nth(3).uncheck(); F(d, 'Precio mayoreo').fill('500'); btn.click(); expect(d.locator('.adm-error')).to_contain_text('no puede ser mayor'); check('admin/editor: mayoreo MAYOR al precio de 1 pieza se rechaza', True)
    F(d, 'Precio mayoreo').fill('180'); F(d, 'Mayoreo desde').fill('1'); btn.click(); expect(d.locator('.adm-error')).to_contain_text('2 o más'); check('admin/editor: mayoreo sin mínimo válido (<2) se rechaza', True)
    F(d, 'Mayoreo desde').fill('12'); F(d, 'Tolerancia').fill('±0.3 mm'); F(d, 'Ficha técnica').fill('Tela: Algodón 180 g\nTinta: Plastisol'); btn.click(); expect(pg.locator('#toast')).to_contain_text('guardado')
    sp = ctx.new_page(); sp.route('**/api/generate', lambda r: r.fulfill(status=200, content_type='application/json', body=CAPS)); load(sp)
    t = sp.locator(CARDS + '[data-id="playera-1t"]').inner_text()
    check('sitio: la playera editada muestra 2 insignias, mayoreo y -18% (180 vs 219)', t.upper().count('FDM') == 1 and 'SERIGRAFÍA' in t.upper() and '$180 MXN' in t and '(mayoreo 12+)' in t and '-18%' in t)
    sp.locator(CARDS + '[data-id="playera-1t"] [data-detail-id]').click(); sp.wait_for_timeout(600); dd = sp.locator('#rows .detail.open').inner_text()
    check('sitio: la vista expandida muestra la tolerancia y la ficha que editaste', 'Tolerancia: ±0.3 mm' in dd and 'Algodón 180 g' in dd and 'Plastisol' in dd)
    pg.reload(); pg.wait_for_selector('.adm-table tbody tr'); ids_before = pg.locator('.adm-table tbody tr strong').all_inner_texts()
    name_last = pg.locator('.adm-table tbody tr').last.locator('strong').inner_text()
    for _ in range(3):
        pg.locator('.adm-table tbody tr', has_text=name_last).locator('button[aria-label^="Subir"]').click(); pg.wait_for_timeout(400)
    ids_after = pg.locator('.adm-table tbody tr strong').all_inner_texts()
    check('admin/orden: ↑ sube el producto un lugar por clic y se guarda', ids_after.index(name_last) == ids_before.index(name_last) - 3)
    for _ in range(40):
        i = pg.locator('.adm-table tbody tr strong').all_inner_texts().index(name_last)
        if i == 0: break
        pg.locator('.adm-table tbody tr', has_text=name_last).locator('button[aria-label^="Subir"]').click(); pg.wait_for_timeout(120)
    sp.reload(); sp.wait_for_selector(CARDS); check(f'admin/orden: llevarlo al lugar 1 lo pone primero en el carrusel 1 del sitio («{name_last}»)', sp.locator(CARDS).first.locator('h3').inner_text() == name_last)
    pg.goto(B + '/admin.html#site'); pg.wait_for_selector('.adm-site-sec'); sec = pg.locator('section.adm-site-sec', has_text='Carruseles del catálogo')
    check('admin/Sitio: panel "Carruseles del catálogo" con los títulos actuales', 'Diseños 3D Propios' in sec.locator('textarea').input_value())
    sec.locator('textarea').fill('Lo más pedido\n'); pg.click('text=Guardar cambios'); expect(pg.locator('#toast')).to_contain_text('Guardado')
    sp.reload(); sp.wait_for_selector(CARDS); sp.wait_for_selector('#heroActions .btn'); sp.wait_for_timeout(300); ts = sp.locator('#rows .cat-row-head h3').all_inner_texts()
    check(f'admin/Sitio: editar los títulos se refleja en la tienda y las filas sin título usan el respaldo → {ts}', ts == ['Lo más pedido', 'Más diseños (2)', 'Más diseños (3)'])
    ctx.close()

    b.close()
    bad = [e for e in allerrs if e]; check('sin errores de JS ni de consola en ninguna prueba', not bad)
    if bad: print('   ', bad[:5])
srv.terminate(); bad = [n for n, ok in R if not ok]; print(f'\n{len(R)-len(bad)}/{len(R)} OK'); sys.exit(1 if bad else 0)
