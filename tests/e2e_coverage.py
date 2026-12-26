# e2e_coverage.py — Cobertura geográfica: header sin selector de envío ni CP (pasos 5-6) y cobertura por producto + ciudades en el admin (paso 7).
import subprocess, sys, os
from playwright.sync_api import sync_playwright, expect

HERE = os.path.dirname(os.path.abspath(__file__))
srv = subprocess.Popen(['node', '--no-warnings', 'devserver.mjs'], cwd=HERE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True); assert 'READY' in srv.stdout.readline()
B = 'http://127.0.0.1:8790'; H = {'X-Requested-With': 'pc-admin'}; R = []; CAPS = '{"engine":"cloudflare","ready":true,"refs":true,"llm":true,"hd":false}'
def check(n, c): R.append((n, bool(c))); print(('  ✓ ' if c else '  ✗ ') + n)

with sync_playwright() as p:
    b = p.chromium.launch(); errs = []
    def newpg(w=1440, h=900):
        ctx = b.new_context(viewport={'width': w, 'height': h}, color_scheme='dark', is_mobile=w < 500, has_touch=w < 800); ctx.set_default_timeout(8000); pg = ctx.new_page()
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
        pg.route('**/api/generate', lambda r: r.fulfill(status=200, content_type='application/json', body=CAPS) if r.request.method == 'GET' else r.continue_()); return ctx, pg
    c0 = b.new_context(); api = c0.request; api.post(B + '/api/admin?r=login', data={'password': 'taller-seguro-2026'}, headers=H); api.post(B + '/api/admin?r=init', headers=H)

    # ===================== 5-6 · header limpio (escritorio y móvil) =====================
    for label, w in [('escritorio', 1440), ('celular', 390)]:
        ctx, pg = newpg(w); pg.goto(B + '/index.html'); pg.wait_for_selector('#heroActions .btn'); pg.wait_for_timeout(400)
        nav = pg.evaluate("[...document.querySelectorAll('header a[href^=\"#\"], header a[href$=\".html\"]')].map(a => a.textContent.trim()).filter(Boolean)")
        if w < 500: pg.click('#burger'); pg.wait_for_timeout(450)
        links = pg.evaluate("[...document.querySelectorAll(w => w)].length", None) if False else pg.evaluate("[...document.querySelectorAll('#drawer a, header .hdr-nav a')].map(a => a.textContent.trim()).filter(Boolean)")
        check(f'{label}: el menú NO tiene «Cotización» (queda Contacto): {sorted(set(links))}', not any('otizaci' in l for l in links) and any(l == 'Contacto' for l in links))
        check(f'{label}: no existe el selector de envío/ubicación (#loc, #locM, .hdr-loc) ni el texto «Envío a todo México», «Recoger en taller» o «Internacional»', pg.locator('#loc, #locM, .hdr-loc').count() == 0 and not any(t in pg.content() for t in ['Envío a todo México', 'Recoger en taller', 'Ubicación de entrega']))
        check(f'{label}: ninguna barra/input de «código postal» en el frontend público', pg.locator('[placeholder*="postal" i], [aria-label*="postal" i], [name="cp"], [id*="postal" i], input[inputmode="numeric"][maxlength="5"]').count() == 0 and 'Tu código postal' not in pg.content())
        check(f'{label}: sin scroll horizontal tras quitar el selector', not pg.evaluate('document.documentElement.scrollWidth > innerWidth + 1'))
        if w < 500: pg.keyboard.press('Escape')
        ctx.close()

    # ===================== 7 · admin: ciudades permitidas =====================
    ctx, pg = newpg(); pg.goto(B + '/admin.html'); pg.fill('#pw', 'taller-seguro-2026'); pg.click('#loginBtn'); pg.wait_for_selector('#app:not([hidden])'); pg.goto(B + '/admin.html#products'); pg.wait_for_selector('.adm-cov')
    check('admin/Catálogo: panel plegable «Cobertura geográfica» (0 ciudades de fábrica, filtro encendido)', '0 ciudades' in pg.locator('.adm-cov summary').inner_text() and 'APAGADO' not in pg.locator('.adm-cov summary').inner_text())
    pg.locator('.adm-cov summary').click(); ta = pg.locator('.adm-cov textarea')
    ta.fill('Irapuato\nSalamanca\nAbasolo\nleón\nLeón\n  IRAPUATO '); pg.get_by_role('button', name='Guardar cobertura').click(); expect(pg.locator('#toast')).to_contain_text('Cobertura guardada')
    check('guardar: «León»/«leon» e «Irapuato»/«IRAPUATO» se deduplican → 4 ciudades, y el texto se normaliza', '4 ciudades' in pg.locator('.adm-cov summary').inner_text() and ta.input_value() == 'Irapuato\nSalamanca\nAbasolo\nleón')
    ta.fill('Irapuato\n<b>x</b>'); pg.get_by_role('button', name='Guardar cobertura').click(); expect(pg.locator('.adm-cov .adm-error')).to_contain_text('Ciudades no válidas'); check('una ciudad con HTML se rechaza con mensaje claro y NO pisa lo guardado', '4 ciudades' in pg.locator('.adm-cov summary').inner_text() and api.get(B + '/api/admin?r=settings&key=coverage', headers=H).json()['value']['cities'] == ['Irapuato', 'Salamanca', 'Abasolo', 'león'])
    ta.fill('Irapuato\nSalamanca'); pg.locator('.adm-cov label.adm-check input').uncheck(); pg.get_by_role('button', name='Guardar cobertura').click(); expect(pg.locator('.adm-cov summary')).to_contain_text('APAGADO')   # se espera el CAMBIO real, no el toast (el anterior sigue en pantalla)
    check('apagar el filtro se refleja en el título del panel («filtro APAGADO») y se guarda', 'APAGADO' in pg.locator('.adm-cov summary').inner_text() and api.get(B + '/api/admin?r=settings&key=coverage', headers=H).json()['value'] == {'enabled': False, 'cities': ['Irapuato', 'Salamanca']})
    pg.locator('.adm-cov label.adm-check input').check(); pg.get_by_role('button', name='Guardar cobertura').click(); expect(pg.locator('.adm-cov summary')).not_to_contain_text('APAGADO')
    pg.reload(); pg.wait_for_selector('.adm-cov'); check('tras recargar, las ciudades y el filtro persisten (2 ciudades, encendido)', '2 ciudades' in pg.locator('.adm-cov summary').inner_text() and 'APAGADO' not in pg.locator('.adm-cov summary').inner_text())

    # ===================== 7 · admin: cobertura por producto =====================
    pg.wait_for_selector('.adm-table tbody tr'); row = pg.locator('.adm-table tbody tr', has_text='Llavero 3D personalizado'); row.locator('text=Editar').click(); d = pg.locator('.adm-dialog')
    sel = d.locator('label.fld').filter(has=pg.locator('xpath=./span[starts-with(normalize-space(), "Cobertura")]')).locator('select')
    check('editor: «Cobertura» existe, el default es Nacional y ofrece Nacional / Local / Internacional', sel.input_value() == 'nacional' and sel.locator('option').all_inner_texts() == ['Nacional · todo México (default)', 'Local · solo ciudades permitidas', 'Internacional · todo el mundo'])
    sel.select_option('local'); d.get_by_role('button', name='Guardar', exact=True).click(); expect(pg.locator('.adm-table tbody tr', has_text='Llavero 3D personalizado')).to_contain_text('Cobertura: Local')
    row = pg.locator('.adm-table tbody tr', has_text='Llavero 3D personalizado'); check('la lista marca el producto con la insignia «Cobertura: Local» y la API guarda `cobertura: local`', 'Cobertura: Local' in row.inner_text() and next(x for x in api.get(B + '/api/products').json() if x['id'] == 'llavero-3d').get('cobertura') == 'local')
    other = pg.locator('.adm-table tbody tr', has_text='Playera serigrafía'); check('los demás productos no llevan insignia (nacional = default, no se marca)', 'Cobertura:' not in other.first.inner_text())
    row.locator('text=Editar').click(); d = pg.locator('.adm-dialog'); sel = d.locator('label.fld').filter(has=pg.locator('xpath=./span[starts-with(normalize-space(), "Cobertura")]')).locator('select'); check('al reabrir el editor se conserva «Local»', sel.input_value() == 'local')
    sel.select_option('internacional'); d.get_by_role('button', name='Guardar', exact=True).click(); expect(pg.locator('.adm-table tbody tr', has_text='Llavero 3D personalizado')).to_contain_text('Cobertura: Internacional'); check('cambiar a «Internacional» actualiza la insignia', 'Cobertura: Internacional' in pg.locator('.adm-table tbody tr', has_text='Llavero 3D personalizado').inner_text())
    pg.locator('.adm-table tbody tr', has_text='Llavero 3D personalizado').locator('text=Editar').click(); d = pg.locator('.adm-dialog'); d.locator('label.fld').filter(has=pg.locator('xpath=./span[starts-with(normalize-space(), "Cobertura")]')).locator('select').select_option('nacional'); d.get_by_role('button', name='Guardar', exact=True).click(); expect(pg.locator('.adm-table tbody tr', has_text='Llavero 3D personalizado')).not_to_contain_text('Cobertura:')
    check('volver a «Nacional» quita la insignia y el campo (vuelve al default)', 'Cobertura:' not in pg.locator('.adm-table tbody tr', has_text='Llavero 3D personalizado').inner_text() and 'cobertura' not in next(x for x in api.get(B + '/api/products').json() if x['id'] == 'llavero-3d'))
    ctx.close()
    # móvil
    ctx, mp = newpg(390, 844); mp.goto(B + '/admin.html'); mp.fill('#pw', 'taller-seguro-2026'); mp.click('#loginBtn'); mp.wait_for_selector('#app:not([hidden])'); mp.goto(B + '/admin.html#products'); mp.wait_for_selector('.adm-cov'); mp.locator('.adm-cov summary').click(); mp.wait_for_timeout(300)
    check('móvil: el panel de cobertura cabe en pantalla, sin scroll horizontal', mp.locator('.adm-cov textarea').is_visible() and not mp.evaluate('document.documentElement.scrollWidth > innerWidth + 1'))
    b.close(); check('sin errores de JS ni de consola', not errs)
    if errs: print('   ', errs[:4])
srv.terminate(); bad = [n for n, ok in R if not ok]; print(f'\n{len(R)-len(bad)}/{len(R)} OK'); sys.exit(1 if bad else 0)
