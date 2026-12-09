# e2e_admin.py — Humo del panel admin sobre el código reconstruido: init, órdenes, productos (botón Guardar), calculadoras, canales, tablero, tablas-tarjeta.
import subprocess, sys
from playwright.sync_api import sync_playwright, expect
srv = subprocess.Popen(['node','--no-warnings','devserver.mjs'], cwd=__import__('os').path.dirname(__import__('os').path.abspath(__file__)), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True); assert 'READY' in srv.stdout.readline()
B='http://127.0.0.1:8790'; R=[]
def check(n,c): R.append((n,bool(c))); print(('  ✓ ' if c else '  ✗ ')+n)
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':1360,'height':900}); ctx.set_default_timeout(8000); pg=ctx.new_page(); errs=[]
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type=='error' and 'Failed to load' not in m.text else None)
    def F(scope,label): return scope.locator('label.fld').filter(has=pg.locator(f'xpath=./span[normalize-space()="{label}"]')).locator('input, select, textarea').first
    pg.goto(B+'/admin.html'); pg.fill('#pw','taller-seguro-2026'); pg.click('#loginBtn'); expect(pg.locator('#app')).to_be_visible()
    expect(pg.locator('.adm-setup h2')).to_have_text('Falta crear las tablas'); pg.click('text=Inicializar base de datos'); expect(pg.locator('.adm-kpis')).to_be_visible(); check('init: crea tablas y siembra el catálogo',True)
    check('admin: las pestañas incluyen Calculadoras, Canales y Sitio', all(t in pg.locator('#tabs').inner_text() for t in ['Calculadoras','Canales','Sitio']))
    # órdenes
    pg.click('#tabs a[href="#orders"]'); pg.click('text=+ Nueva orden'); d=pg.locator('.adm-dialog')
    F(d,'Nombre').fill('Carlos Ruiz'); d.locator('input[type=tel]').fill('4621234567'); F(d,'Resumen visible para el cliente').fill('15 playeras negras'); F(d,'Precio de venta').fill('3300'); F(d,'Costo (proveedor + insumos)').fill('1980')
    check('órdenes: margen en vivo = $1,320 · 40%', '$1,320 · 40%' in d.locator('.adm-margin').inner_text())
    d.locator('text=Crear orden').click(); expect(pg.locator('#toast')).to_contain_text('PC-1001'); expect(pg.locator('.adm-table tbody tr')).to_have_count(1)
    check('órdenes: las celdas llevan data-label (para el modo tarjeta en móvil)', pg.locator('td[data-label="Folio"]').count()==1 and pg.locator('td[data-label="Utilidad"]').count()==1)
    # productos: el botón Guardar NO queda bloqueado tras un error de validación
    pg.click('#tabs a[href="#products"]'); expect(pg.locator('.adm-table tbody tr')).to_have_count(10); pg.locator('.adm-table tbody tr', has_text='Playera serigrafía 1 tinta').locator('text=Editar').click(); d=pg.locator('.adm-dialog')
    F(d,'Imagen').fill('javascript:alert(1)'); btn=d.get_by_role('button',name='Guardar',exact=True); btn.click(); expect(d.locator('.adm-error')).to_contain_text('Imagen no válida')
    check('productos: tras un error de validación el botón Guardar vuelve a habilitarse (bug de currentTarget corregido)', btn.is_enabled())
    F(d,'Imagen').fill(''); F(d,'Precio (MXN)').fill('300'); btn.click(); expect(pg.locator('#toast')).to_contain_text('guardado'); check('productos: guardar el precio editado',True)
    # calculadoras → cotización
    pg.click('#tabs a[href="#calc"]'); expect(pg.locator('.adm-calc-big')).to_be_visible()
    P=lambda l: pg.locator('#view label.fld').filter(has=pg.locator(f'xpath=./span[normalize-space()="{l}"]')).locator('input, select').first
    P('Cantidad de prendas').fill('50'); P('Colores / tintas').fill('2')
    out=pg.locator('.adm-calc-out').inner_text(); check('calculadora A: proveedor $3,800 · precio $4,940 · comisión $1,140', all(s in out for s in ['$3,800','$4,940','$1,140']))
    pg.locator('input[placeholder^="Ej. Playera"]').fill('Playera blanca'); pg.click('text=Guardar como cotización (genera folio)'); d=pg.locator('.adm-dialog')
    F(d,'Nombre').fill('Taller Aguirre'); d.locator('input[type=tel]').fill('4771112233'); d.locator('text=Guardar cotización y generar folio').click(); expect(pg.locator('#toast')).to_contain_text('Cotización PC-1002 guardada'); check('cotización → folio PC-1002',True)
    pg.click('#tabs a[href="#calc"]'); pg.click('text=B · Impresión 3D (producción propia)'); out=pg.locator('.adm-calc-out').inner_text(); check('calculadora B: costo $22.05/pz · precio $66.15/pz · utilidad $441', all(s in out for s in ['$22.05','$66.15','$441']))
    # canales
    pg.click('#tabs a[href="#channels"]'); row=lambda: pg.locator('.adm-table tbody tr', has_text='Playera serigrafía 1 tinta'); row().locator('text=Iniciar').click(); pg.locator('.adm-dialog input[type=number]').fill('100'); pg.locator('.adm-dialog').get_by_role('button',name='Guardar',exact=True).click(); expect(row().locator('td').nth(1)).to_contain_text('100')
    row().locator('td').nth(3).locator('text=+ Mapear').click(); d=pg.locator('.adm-dialog'); d.locator('input[placeholder^="MLM"]').fill('MLM123'); d.locator('input[type=number]').nth(1).fill('10'); d.get_by_role('button',name='Guardar',exact=True).click(); expect(row().locator('td').nth(3)).to_contain_text('publica 90'); check('canales: stock 100 + mapeo a Mercado Libre con reserva → publica 90',True)
    # tablero
    pg.click('#tabs a[href="#board"]'); expect(pg.locator('.adm-col')).to_have_count(6); card=pg.locator('.adm-col.st-approved .adm-card'); expect(card).to_have_count(1); card.locator('[aria-label="Etapa siguiente"]').click(); expect(pg.locator('.adm-col.st-production .adm-card')).to_have_count(1); check('tablero: 6 columnas y ▶ mueve la orden a "En taller"',True)
    # modo tarjeta en móvil
    m=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True); mp=m.new_page(); mp.goto(B+'/admin.html'); mp.fill('#pw','taller-seguro-2026'); mp.click('#loginBtn'); mp.wait_for_selector('#app:not([hidden])'); mp.goto(B+'/admin.html#orders'); mp.wait_for_selector('.adm-table tbody tr')
    check('móvil: la tabla de órdenes se convierte en tarjetas (thead oculto, celdas en flex con su etiqueta)', mp.evaluate("getComputedStyle(document.querySelector('.adm-table thead')).display")=='none' and mp.evaluate("getComputedStyle(document.querySelector('.adm-table td')).display")=='flex')
    check('móvil: sin scroll horizontal de página', not mp.evaluate('document.documentElement.scrollWidth > innerWidth + 1'))
    b.close()
    check('sin errores de JS', not errs)
    if errs: print('   ',errs[:4])
srv.terminate(); bad=[n for n,ok in R if not ok]; print(f'\n{len(R)-len(bad)}/{len(R)} OK'); sys.exit(1 if bad else 0)
