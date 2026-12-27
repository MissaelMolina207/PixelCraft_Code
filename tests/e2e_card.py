# e2e_card.py — Tarjeta del catálogo SIN «Ver detalles»: el detalle se abre con la IMAGEN y con el TÍTULO (teclado), el grid sigue limpio.
import subprocess, sys, os
from playwright.sync_api import sync_playwright, expect

HERE = os.path.dirname(os.path.abspath(__file__))
srv = subprocess.Popen(['node', '--no-warnings', 'devserver.mjs'], cwd=HERE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True); assert 'READY' in srv.stdout.readline()
B = 'http://127.0.0.1:8790'; H = {'X-Requested-With': 'pc-admin'}; R = []; CAPS = '{"engine":"cloudflare","ready":true,"refs":true,"llm":true,"hd":false}'
def check(n, c): R.append((n, bool(c))); print(('  ✓ ' if c else '  ✗ ') + n)
def gal_pos(card):
    # Un cliente real hace clic en cualquier parte de la imagen. Se elige la esquina inferior derecha de la galería: nunca la cubre una insignia.
    bx = card.locator('.card-gallery').first.bounding_box(); return {'x': bx['width'] - 12, 'y': bx['height'] - 12}
def open_img(card): card.locator('.card-gallery').first.click(position=gal_pos(card))
def tap_img(card): card.locator('.card-gallery').first.tap(position=gal_pos(card))
LONG = 'Playera conmemorativa edición aniversario con nombre larguísimo para probar el recorte a dos líneas sin romper la retícula'

with sync_playwright() as p:
    b = p.chromium.launch(); errs = []; c0 = b.new_context(); api = c0.request
    api.post(B + '/api/admin?r=login', data={'password': 'taller-seguro-2026'}, headers=H); api.post(B + '/api/admin?r=init', headers=H)
    for i in range(1, 8): api.post(B + '/api/admin?r=products', data={'name': LONG if i == 1 else f'Taza diseño {i}', 'price': 100 + i, 'cat': 'promo', 'categoria': 'promocionales', 'subcategoria': 'cristaleria-tazas', 'tag': 'TAZA', 'tech': ['sublimacion'], 'img': f'img/taza-{i}.jpg'}, headers=H)
    api.put(B + '/api/admin?r=settings&key=blocks', data={'value': [{'id': 'cms', 'type': 'carousel', 'title': 'Colección CMS', 'enabled': True, 'tag': 'Edición Limitada', 'products': [f'taza-diseno-{i}' for i in range(2, 8)]}]}, headers=H)
    def newpg(w=1440, h=900):
        ctx = b.new_context(viewport={'width': w, 'height': h}, color_scheme='dark', is_mobile=w < 500, has_touch=w < 800); ctx.set_default_timeout(8000); pg = ctx.new_page()
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
        pg.route('**/api/generate', lambda r: r.fulfill(status=200, content_type='application/json', body=CAPS) if r.request.method == 'GET' else r.continue_())
        pg.goto(B + '/index.html'); pg.add_style_tag(content='html{scroll-behavior:auto !important}'); pg.wait_for_selector('#rows .pro-card'); pg.wait_for_selector('.cms-block .pro-card'); pg.wait_for_timeout(500); return ctx, pg
    ctx, pg = newpg()

    # ===================== 1 · sin «Ver detalles» en ningún lado =====================
    check('no existe el texto «Ver detalles» en ninguna tarjeta (catálogo, fila rotativa, bloque CMS)', 'Ver detalles' not in pg.evaluate('document.body.innerText') and 'Ver detalles' not in pg.content())
    n_cards = pg.locator('.pro-card').count(); n_titles = pg.locator('.pro-card h3.card-title > button.card-title-btn[data-detail-id]').count()
    check(f'las {n_cards} tarjetas llevan el título como <button> dentro del <h3> con data-detail-id y aria-expanded', n_cards >= 20 and n_titles == n_cards and pg.locator('.pro-card .card-title-btn[aria-expanded="false"]').count() == n_cards)
    check('el nombre accesible del botón es el nombre del producto', pg.evaluate("[...document.querySelectorAll('#rows .pro-card')].slice(0, 12).every(c => c.querySelector('.card-title-btn').textContent.trim().length > 2)"))
    dup = pg.evaluate("Math.max(...[...document.querySelectorAll('.pro-card')].map(c => c.querySelectorAll('[data-add]').length))")
    check(f'GUARDA anti-duplicados: ninguna tarjeta tiene más de un botón de carrito ([data-add] máx. = {dup})', dup <= 1)
    check('la imagen NO es una parada de Tab (no es botón ni enlace): el teclado usa el título', pg.evaluate("[...document.querySelectorAll('#rows .pro-card .card-gallery img')].every(i => !i.closest('a, button') && i.tabIndex < 0)"))

    # ===================== 2 · clic en la imagen =====================
    card = pg.locator('#rows .pro-card').first; pid = card.get_attribute('data-id'); name = card.locator('.card-title-btn').inner_text()
    open_img(card); pg.wait_for_timeout(800); d = pg.locator('#rows .detail.open')
    check(f'clic en la IMAGEN abre el detalle inline de «{name[:30]}…» y el título anuncia aria-expanded=true', d.count() == 1 and name[:20] in d.inner_text() and card.locator('.card-title-btn').get_attribute('aria-expanded') == 'true' and card.get_attribute('data-open') == 'true')
    check('el detalle conserva sus acciones: «Rediseñar con el Estudio IA», «Comprar muestra directa» y «Cotizar por WhatsApp»', d.locator('.detail-actions .btn.ai').count() == 1 and d.locator('.detail-actions [data-add]').count() == 1 and d.locator('.detail-actions a[href*="wa.me"], .detail-actions a[href*="whatsapp"]').count() >= 1)
    open_img(card); pg.wait_for_timeout(700); check('segundo clic en la imagen cierra el detalle', pg.locator('#rows .detail.open').count() == 0 and card.locator('.card-title-btn').get_attribute('aria-expanded') == 'false')
    badged = pg.locator('#rows .pro-card:has(.tech-badges)').first; badged.scroll_into_view_if_needed(); badged.locator('.tech-badges').first.click(); pg.wait_for_timeout(700); check('clic en una insignia técnica (zona de la imagen) también abre el detalle', pg.locator('#rows .detail.open').count() == 1); pg.keyboard.press('Escape'); pg.wait_for_timeout(600)

    # ===================== 3 · teclado =====================
    tb = card.locator('.card-title-btn'); tb.focus(); pg.keyboard.press('Enter'); pg.wait_for_timeout(700)
    check('teclado: Enter sobre el título abre el detalle y mueve el foco a su encabezado', pg.locator('#rows .detail.open').count() == 1 and pg.evaluate("document.activeElement.closest('.detail') !== null"))
    pg.keyboard.press('Escape'); pg.wait_for_timeout(700); check('teclado: Esc cierra y devuelve el foco al TÍTULO de la tarjeta', pg.locator('#rows .detail.open').count() == 0 and pg.evaluate("document.activeElement.dataset.detailId") == pid)
    pg.keyboard.press('Space'); pg.wait_for_timeout(700); check('teclado: Espacio sobre el título también abre', pg.locator('#rows .detail.open').count() == 1); pg.keyboard.press('Escape'); pg.wait_for_timeout(600)
    tb.focus(); pg.keyboard.press('Tab'); check('orden de Tab: del título pasa al botón «Rediseñar con el Estudio IA» (nada entre medio)', pg.evaluate("document.activeElement.classList.contains('ai-redesign-btn')"))
    pg.keyboard.press('Shift+Tab'); ring = pg.evaluate("(() => { const s = getComputedStyle(document.activeElement); return [document.activeElement.classList.contains('card-title-btn'), s.outlineStyle, s.outlineWidth]; })()")
    check(f'foco por TECLADO: el título muestra anillo visible ({ring[1]} {ring[2]}) y el foco volvió a él', ring[0] and ring[1] == 'solid' and ring[2] == '3px')

    # ===================== 4 · relacionados dentro del detalle =====================
    open_img(card); pg.wait_for_timeout(800); rel = pg.locator('#rows .detail.open .pro-card').nth(1); rname = rel.locator('.card-title-btn').inner_text()
    open_img(rel); pg.wait_for_timeout(900)
    check(f'los relacionados del detalle también abren su propio detalle con la imagen (→ «{rname[:28]}…»)', rname[:18] in pg.locator('#rows .detail.open').first.inner_text()); pg.keyboard.press('Escape'); pg.wait_for_timeout(600)

    # ===================== 5 · Estudio IA desde la tarjeta =====================
    pg.locator('#rows .pro-card').nth(2).locator('.btn.ai').click(); pg.wait_for_timeout(900)
    check('el botón «Rediseñar con el Estudio IA» de la tarjeta sigue abriendo el Estudio con el producto', pg.locator('#studioPanel').is_visible() and len(pg.locator('#chatLog').inner_text()) > 20); pg.keyboard.press('Escape'); pg.wait_for_timeout(500)

    # ===================== 6 · filas rotativa y bloque CMS =====================
    for label, sel in [('fila rotativa', '#rotRow'), ('bloque CMS', '.cms-block')]:
        c = pg.locator(f'{sel} .pro-card').nth(1); c.scroll_into_view_if_needed(); open_img(c); pg.wait_for_timeout(800)
        check(f'{label}: clic en la imagen abre el detalle DENTRO de esa fila', pg.locator(f'{sel} .detail.open').count() == 1 and c.locator('.card-title-btn').get_attribute('aria-expanded') == 'true'); pg.keyboard.press('Escape'); pg.wait_for_timeout(600)
    ctx.close()

    # ===================== 7 · grid responsivo (5 / 4 / 3 / 2 / 1.5) =====================
    for w, h, expect_n in [(1440, 900, 5), (1280, 800, 5), (1024, 768, 4), (768, 1024, 3), (390, 844, 1.5)]:
        ctx, pg = newpg(w, h); m = pg.evaluate("""() => { const t = document.querySelector('#rows .row-track'), cs = [...t.querySelectorAll(':scope > .pro-card')], g = parseFloat(getComputedStyle(t).columnGap);
          const rects = cs.slice(0, 5).map(c => c.getBoundingClientRect()); return { n: (t.clientWidth + g) / (rects[0].width + g), h: rects.map(r => Math.round(r.height)), over: document.documentElement.scrollWidth > innerWidth + 1,
          clip: cs.slice(0, 5).some(c => c.scrollWidth > c.clientWidth + 1), titleOver: [...t.querySelectorAll('.card-title-btn')].some(b => b.scrollWidth > b.clientWidth + 1) }; }""")
        ok_n = abs(m['n'] - expect_n) < (0.06 if expect_n % 1 == 0 else 0.12); same_h = max(m['h'][:min(len(m['h']), int(expect_n) or 1)]) - min(m['h'][:min(len(m['h']), int(expect_n) or 1)]) <= 2
        check(f'{w}px: {m["n"]:.2f} tarjetas visibles (esperado {expect_n}), altura pareja {m["h"]}, sin desbordes ni textos cortados', ok_n and same_h and not m['over'] and not m['clip'] and not m['titleOver'])
        if w == 390:
            c = pg.locator('#rows .pro-card').first; c.scroll_into_view_if_needed(); tap_img(c); pg.wait_for_timeout(900)
            check('móvil: un TOQUE sobre la imagen abre el detalle (sin scroll horizontal)', pg.locator('#rows .detail.open').count() == 1 and not pg.evaluate('document.documentElement.scrollWidth > innerWidth + 1'))
        ctx.close()
    ctx, pg = newpg(1440, 900); long_t = pg.locator('#rows .card-title-btn', has_text='Playera conmemorativa').first
    lines = pg.evaluate("(b => { const cs = getComputedStyle(b); return Math.round(b.getBoundingClientRect().height / parseFloat(cs.lineHeight)); })", long_t.element_handle())
    check(f'un nombre larguísimo se recorta a 2 líneas ({lines}) sin romper la tarjeta', lines <= 2); ctx.close()
    b.close(); check('sin errores de JS ni de consola', not errs)
    if errs: print('   ', errs[:4])
srv.terminate(); bad = [n for n, ok in R if not ok]; print(f'\n{len(R)-len(bad)}/{len(R)} OK'); sys.exit(1 if bad else 0)
