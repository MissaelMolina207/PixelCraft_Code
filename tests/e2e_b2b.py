# e2e_b2b.py — Proveedores B2B (catálogos, SKUs, costos base, importación CSV) y su conexión con las Calculadoras.
import subprocess, sys, os
from playwright.sync_api import sync_playwright, expect

HERE = os.path.dirname(os.path.abspath(__file__))
srv = subprocess.Popen(['node', '--no-warnings', 'devserver.mjs'], cwd=HERE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
assert 'READY' in srv.stdout.readline()
B = 'http://127.0.0.1:8790'; R = []
def check(n, c): R.append((n, bool(c))); print(('  ✓ ' if c else '  ✗ ') + n)

with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 1360, 'height': 900}); ctx.set_default_timeout(8000); pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load' not in m.text else None)
    def F(scope, label): return scope.locator('label.fld').filter(has=pg.locator(f'xpath=./span[starts-with(normalize-space(), "{label}")]')).locator('input, select, textarea').first
    pg.goto(B + '/admin.html'); pg.fill('#pw', 'taller-seguro-2026'); pg.click('#loginBtn'); expect(pg.locator('#app')).to_be_visible(); pg.click('text=Inicializar base de datos'); expect(pg.locator('.adm-kpis')).to_be_visible()
    check('admin: la barra incluye Proveedores, Bloques y Temporadas', all(t in pg.locator('#tabs').inner_text() for t in ['Proveedores', 'Bloques', 'Temporadas']))

    # ===================== PROVEEDORES =====================
    pg.click('#tabs a[href="#suppliers"]'); expect(pg.locator('.adm-sup-grid .adm-empty')).to_contain_text('Aún no hay proveedores'); check('proveedores: estado vacío con instrucciones', True)
    pg.click('text=+ Proveedor'); d = pg.locator('.adm-dialog'); btn = d.get_by_role('button', name='Guardar', exact=True)
    F(d, 'Nombre').fill('Textiles del Bajío'); F(d, 'Correo').fill('no-es-correo'); btn.click(); expect(d.locator('.adm-error')).to_contain_text('Correo'); check('proveedor: correo inválido se rechaza y el botón vuelve a habilitarse', btn.is_enabled())
    F(d, 'Correo').fill('ventas@textiles.mx'); F(d, 'Contacto').fill('Laura'); F(d, 'Teléfono').fill('4771234567'); F(d, 'Tiempo de entrega').fill('5'); F(d, 'Pedido mínimo').fill('2000'); btn.click()
    expect(pg.locator('.adm-toolbar h1')).to_contain_text('Textiles del Bajío'); check('proveedor: se crea y abre su ficha con contacto, entrega (5 días) y pedido mínimo ($2,000)', all(s in pg.locator('.adm-sup-info').inner_text() for s in ['Laura', '5 días', '$2,000']))
    check('ficha: teléfono y correo son enlaces tel: / mailto:', pg.locator('.adm-sup-info a[href^="tel:"]').count() == 1 and pg.locator('.adm-sup-info a[href^="mailto:"]').count() == 1)
    expect(pg.locator('.adm-table-wrap .adm-empty')).to_contain_text('aún no tiene insumos')

    # ---- insumos ----
    def add_item(sku, name, unit, cost, cat=''):
        pg.click('text=+ Insumo'); d = pg.locator('.adm-dialog'); F(d, 'SKU').fill(sku); F(d, 'Insumo').fill(name); F(d, 'Categoría').fill(cat); F(d, 'Unidad').fill(unit); F(d, 'Costo base').fill(str(cost)); d.get_by_role('button', name='Guardar', exact=True).click()
    add_item('CAM-NEG-M', 'Camiseta negra cuello redondo M', 'pza', 58.5, 'textil'); expect(pg.locator('.adm-table tbody tr')).to_have_count(1)
    check('insumo: se agrega con SKU, unidad y costo base ($58.50)', 'CAM-NEG-M' in pg.locator('.adm-table tbody tr').inner_text() and '$58.50' in pg.locator('.adm-table tbody tr').inner_text())
    pg.click('text=+ Insumo'); d = pg.locator('.adm-dialog'); F(d, 'SKU').fill('cam-neg-m'); F(d, 'Insumo').fill('Duplicado'); F(d, 'Costo base').fill('1'); d.get_by_role('button', name='Guardar', exact=True).click(); expect(d.locator('.adm-error')).to_contain_text('Ya existe el SKU'); check('insumo: SKU repetido en el mismo proveedor se rechaza (sin distinguir mayúsculas)', True)
    d.locator('.adm-x').click()
    # ---- importación CSV (todo o nada) ----
    pg.click('text=Importar CSV'); d = pg.locator('.adm-dialog'); ta = d.locator('textarea')
    ta.fill('SKU,Nombre,Unidad,Costo,Categoría\nTINTA-BL,Tinta plastisol blanca,kg,185.5,tintas\nPANT-ALU,Pantalla aluminio,pza,abc,herramienta'); d.get_by_role('button', name='Importar').click()
    expect(d.locator('.adm-error')).to_contain_text('No se importó nada'); expect(d.locator('.adm-error')).to_contain_text('Línea 3'); d.locator('.adm-x').click(); expect(pg.locator('.adm-table tbody tr')).to_have_count(1)
    check('CSV: una línea inválida cancela TODO, indica la línea y el catálogo no cambia (sigue con 1 insumo)', True)
    pg.click('text=Importar CSV'); d = pg.locator('.adm-dialog'); d.locator('textarea').fill('SKU,Nombre,Unidad,Costo,Categoría\nTINTA-BL,Tinta plastisol blanca,kg,185.5,tintas\nTINTA-NG,Tinta plastisol negra,kg,172,tintas'); d.get_by_role('button', name='Importar').click()
    expect(pg.locator('#toast')).to_contain_text('2 nuevos, 0 actualizados'); expect(pg.locator('.adm-table tbody tr')).to_have_count(3); check('CSV: importa 2 insumos nuevos (con encabezado y categoría)', True)
    pg.click('text=Importar CSV'); d = pg.locator('.adm-dialog'); d.locator('textarea').fill('TINTA-BL,Tinta plastisol blanca,kg,199,tintas\nTINTA-NG,Tinta plastisol negra,kg,172,tintas'); d.get_by_role('button', name='Importar').click()
    expect(pg.locator('#toast')).to_contain_text('0 nuevos, 2 actualizados'); expect(pg.locator('.adm-table tbody tr')).to_have_count(3)
    fila = pg.locator('.adm-table tbody tr', has_text='TINTA-BL'); check('CSV: re-importar ACTUALIZA por SKU (no duplica) y muestra el cambio de precio ▲ 7.3% vs. el anterior', '$199' in fila.inner_text() and '▲' in fila.inner_text() and '7.3%' in fila.inner_text())
    pg.fill('input[aria-label="Buscar insumo"]', 'negra'); expect(pg.locator('.adm-table tbody tr')).to_have_count(2); check('catálogo: el buscador filtra por SKU, nombre o categoría', True); pg.fill('input[aria-label="Buscar insumo"]', '')
    pg.locator('.adm-table tbody tr', has_text='CAM-NEG-M').locator('text=Editar').click(); d = pg.locator('.adm-dialog'); F(d, 'Costo base').fill('61'); d.get_by_role('button', name='Guardar', exact=True).click()
    fila = pg.locator('.adm-table tbody tr', has_text='CAM-NEG-M'); expect(fila).to_contain_text('▲'); check('editar el costo ($58.50 → $61) marca ▲ 4.3% respecto al anterior', '$61' in fila.inner_text() and '$58.50' not in fila.inner_text() and '4.3%' in fila.inner_text())
    pg.click('text=← Proveedores'); card = pg.locator('.adm-sup-card'); expect(card).to_have_count(1)
    check('lista: la tarjeta del proveedor resume entrega, pedido mínimo, # de insumos y última actualización', all(s in card.inner_text() for s in ['Textiles del Bajío', '5 días', '$2,000', '3 insumos', 'hoy']))

    # ===================== CALCULADORAS ↔ PROVEEDORES =====================
    pg.click('#tabs a[href="#calc"]'); expect(pg.locator('.adm-calc-big')).to_be_visible()
    P = lambda l: pg.locator('#view label.fld').filter(has=pg.locator(f'xpath=./span[normalize-space()="{l}"]'))
    garment = P('Costo base de la prenda (por pieza)'); gsel, gin = garment.locator('select'), garment.locator('input')
    check('calculadora A: los costos clave tienen selector «vincular a un insumo del proveedor»', gsel.count() == 1 and P('Revelado (costo por pantalla)').locator('select').count() == 1 and P('Impresión (costo por tinta por pieza)').locator('select').count() == 1)
    check('calculadora A: los campos que NO son de proveedor no lo tienen (cantidad, margen)', P('Cantidad de prendas').locator('select').count() == 0)
    gsel.select_option(value=gsel.locator('option', has_text='CAM-NEG-M').get_attribute('value'))
    check('vincular la prenda: el costo toma el del proveedor ($61), queda en solo lectura y la nota cita proveedor, SKU y fecha', gin.input_value() == '61' and gin.evaluate('e => e.readOnly') and all(s in garment.locator('.adm-link-note').inner_text() for s in ['Textiles del Bajío', 'CAM-NEG-M', 'hoy']))
    pg.locator('#view label.fld').filter(has=pg.locator('xpath=./span[normalize-space()="Cantidad de prendas"]')).locator('input').fill('50'); pg.locator('#view label.fld').filter(has=pg.locator('xpath=./span[normalize-space()="Colores / tintas"]')).locator('input').fill('2')
    check('el resultado usa el costo vinculado: 50 prendas × $61 = $3,050 en prendas', '$3,050' in pg.locator('.adm-calc-out').inner_text())
    psel = P('Impresión (costo por tinta por pieza)').locator('select'); psel.select_option(value=psel.locator('option', has_text='TINTA-BL').get_attribute('value'))
    check('guardia de unidades: vincular una tinta en «kg» a un costo POR PIEZA muestra una advertencia ⚠', 'kg' in P('Impresión (costo por tinta por pieza)').locator('.adm-link-note').inner_text() and 'warn' in P('Impresión (costo por tinta por pieza)').locator('.adm-link-note').get_attribute('class'))
    psel.select_option(value=''); check('desvincular devuelve el campo a manual (editable)', not P('Impresión (costo por tinta por pieza)').locator('input').evaluate('e => e.readOnly'))
    pg.click('text=Guardar como mi configuración'); expect(pg.locator('#toast')).to_contain_text('Configuración guardada'); check('guardar configuración guarda también los vínculos', True)
    pg.reload(); expect(pg.locator('.adm-calc-big')).to_be_visible(); garment = P('Costo base de la prenda (por pieza)')
    check('tras recargar, el vínculo persiste (prenda = CAM-NEG-M, solo lectura)', garment.locator('input').evaluate('e => e.readOnly') and garment.locator('input').input_value() == '61')
    # el proveedor sube el precio → la calculadora lo ve sin reconfigurar
    pg.click('#tabs a[href="#suppliers"]'); pg.locator('.adm-sup-card').click(); pg.locator('.adm-table tbody tr', has_text='CAM-NEG-M').locator('text=Editar').click(); d = pg.locator('.adm-dialog'); F(d, 'Costo base').fill('70'); d.get_by_role('button', name='Guardar', exact=True).click(); expect(pg.locator('.adm-table tbody tr', has_text='CAM-NEG-M')).to_contain_text('$70')
    pg.click('#tabs a[href="#calc"]'); expect(pg.locator('.adm-calc-big')).to_be_visible(); garment = P('Costo base de la prenda (por pieza)')
    check('si el proveedor sube el precio ($61 → $70), la calculadora usa el costo NUEVO sin reconfigurar', garment.locator('input').input_value() == '70')
    # cotización con foto de insumos
    pg.locator('#view label.fld').filter(has=pg.locator('xpath=./span[normalize-space()="Cantidad de prendas"]')).locator('input').fill('50'); pg.locator('input[placeholder^="Ej. Playera"]').fill('Playera negra'); pg.click('text=Guardar como cotización (genera folio)'); d = pg.locator('.adm-dialog')
    ficha = F(d, 'Ficha técnica INTERNA').input_value()
    check('cotización: la ficha interna guarda una FOTO de los insumos usados (proveedor, SKU y costo del momento)', 'Insumos de proveedor' in ficha and 'CAM-NEG-M' in ficha and 'Textiles del Bajío' in ficha and '$70/pza' in ficha)
    d.locator('.adm-x').first.click()
    # borrar el insumo → vínculo roto
    pg.click('#tabs a[href="#suppliers"]'); pg.locator('.adm-sup-card').click(); pg.locator('.adm-table tbody tr', has_text='CAM-NEG-M').locator('text=Borrar').click(); pg.locator('.adm-dialog').get_by_role('button', name='Borrar').click(); expect(pg.locator('#toast')).to_contain_text('Insumo borrado')
    pg.click('#tabs a[href="#calc"]'); expect(pg.locator('.adm-calc-big')).to_be_visible(); garment = P('Costo base de la prenda (por pieza)')
    check('si borras el insumo vinculado, la calculadora avisa «ya no existe» y deja el costo manual editable', 'ya no existe' in garment.locator('.adm-link-note').inner_text() and not garment.locator('input').evaluate('e => e.readOnly'))
    # restablecer suelta vínculos
    pg.click('#tabs a[href="#suppliers"]'); pg.locator('.adm-sup-card').click(); add_item('CAM-BLA-L', 'Camiseta blanca L', 'pza', 55); expect(pg.locator('.adm-table tbody tr', has_text='CAM-BLA-L')).to_have_count(1)
    pg.click('#tabs a[href="#calc"]'); expect(pg.locator('.adm-calc-big')).to_be_visible(); garment = P('Costo base de la prenda (por pieza)'); garment.locator('select').select_option(value=garment.locator('select option', has_text='CAM-BLA-L').get_attribute('value')); pg.click('text=Restablecer ejemplo')
    check('«Restablecer ejemplo» también suelta los vínculos de ese grupo', not garment.locator('input').evaluate('e => e.readOnly') and garment.locator('select').input_value() == '')
    # inactivos no aparecen
    pg.click('#tabs a[href="#suppliers"]'); pg.locator('.adm-sup-card').click(); pg.click('text=Editar ficha'); d = pg.locator('.adm-dialog'); d.locator('label.adm-check input').uncheck(); d.get_by_role('button', name='Guardar', exact=True).click(); expect(pg.locator('.adm-toolbar h1')).to_contain_text('Inactivo')
    pg.click('#tabs a[href="#calc"]'); expect(pg.locator('.adm-calc-big')).to_be_visible(); check('un proveedor INACTIVO ya no ofrece sus insumos en las calculadoras', P('Costo base de la prenda (por pieza)').locator('select').count() == 0 or 'CAM-BLA-L' not in P('Costo base de la prenda (por pieza)').locator('select').inner_text())

    # ===================== MÓVIL =====================
    m = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True); mp = m.new_page(); mp.goto(B + '/admin.html'); mp.fill('#pw', 'taller-seguro-2026'); mp.click('#loginBtn'); mp.wait_for_selector('#app:not([hidden])')
    mp.goto(B + '/admin.html#suppliers'); mp.wait_for_selector('.adm-sup-card'); mp.locator('.adm-sup-card').click(); mp.wait_for_selector('.adm-table tbody tr')
    check('móvil: el catálogo del proveedor se vuelve tarjetas (thead oculto, celdas con etiqueta) y no hay scroll horizontal', mp.evaluate("getComputedStyle(document.querySelector('.adm-table thead')).display") == 'none' and mp.evaluate("getComputedStyle(document.querySelector('.adm-table td')).display") == 'flex' and not mp.evaluate('document.documentElement.scrollWidth > innerWidth + 1'))
    mp.click('text=+ Insumo'); check('móvil: el modal de insumo ocupa toda la pantalla', mp.evaluate("document.querySelector('.adm-dialog').getBoundingClientRect().width") >= 389)
    b.close()
    check('sin errores de JS', not errs)
    if errs: print('   ', errs[:4])
srv.terminate(); bad = [n for n, ok in R if not ok]; print(f'\n{len(R)-len(bad)}/{len(R)} OK'); sys.exit(1 if bad else 0)
