import subprocess, sys
from playwright.sync_api import sync_playwright
import base64 as _b64, io as _io
from PIL import Image as _Im, ImageDraw as _Dr
_im = _Im.new('RGB', (900, 700), 'white'); _d = _Dr.Draw(_im); _d.ellipse([150, 50, 750, 650], fill=(200, 20, 30)); _d.ellipse([350, 250, 550, 450], fill='white'); _im.save('/tmp/pc-scan-logo.png')
_small = _im.resize((300, 233)); _buf = _io.BytesIO(); _small.save(_buf, 'PNG'); LOGO_URL = 'data:image/png;base64,' + _b64.b64encode(_buf.getvalue()).decode()

srv = subprocess.Popen(['node','--no-warnings','devserver.mjs'], cwd=__import__('os').path.dirname(__import__('os').path.abspath(__file__)), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True); srv.stdout.readline()
B='http://127.0.0.1:8790'; H={'X-Requested-With':'pc-admin','Content-Type':'application/json'}
OVER = r"""
() => {
  const W = document.documentElement.clientWidth, bad = [];
  const clipped = el => { for (let a = el.parentElement; a; a = a.parentElement) { const o = getComputedStyle(a).overflowX; if (['auto','scroll','hidden','clip'].includes(o)) { const r = a.getBoundingClientRect(); if (r.right <= W + 1 && r.left >= -1) return true; } } return false; };
  for (const el of document.body.querySelectorAll('*')) {
    if (el.closest('[inert]') || el.closest('[hidden]') || el.closest('[aria-hidden="true"]')) continue;
    const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue;
    if (cs.position === 'fixed' && (r.right <= 0 || r.left >= W)) continue;
    if ((r.right > W + 1 || r.left < -1) && !clipped(el)) bad.push({ t: el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/)[0] : ''), l: Math.round(r.left), r: Math.round(r.right), w: W });
  }
  return { docOverflow: document.documentElement.scrollWidth > W + 1, scrollW: document.documentElement.scrollWidth, W, bad: bad.slice(0, 6), n: bad.length };
}
"""
VPS_ALL=[('360x740',360,740),('390x844',390,844),('768x1024',768,1024),('1024x768',1024,768),('1440x900',1440,900)]
import os as _os
_ONLY=[x for x in _os.environ.get('AUDIT_ONLY','').split(',') if x]; _SCH=[x for x in _os.environ.get('AUDIT_SCHEMES','light,dark').split(',') if x]
VPS=[v for v in VPS_ALL if not _ONLY or v[0] in _ONLY]   # p. ej. AUDIT_ONLY=360x740,390x844 AUDIT_SCHEMES=dark → tandas cortas
fails=0; total=0
def chk(label, res):
    global fails,total
    total+=1
    if res['docOverflow'] or res['n']:
        fails+=1; print(f"  ✗ {label}: doc={res['scrollW']}>{res['W']}  elementos={res['n']}  {res['bad'][:4]}")
    else: print(f"  ✓ {label}")
with sync_playwright() as p:
    b=p.chromium.launch()
    c0=b.new_context(); p0=c0.new_page(); p0.goto(B+'/admin.html')
    p0.evaluate("""async (H) => { const j=(r,o={})=>fetch('/api/admin?r='+r,{method:o.m||'GET',headers:H,body:o.b?JSON.stringify(o.b):undefined}).then(x=>x.json());
      await fetch('/api/admin?r=login',{method:'POST',headers:H,body:JSON.stringify({password:'taller-seguro-2026'})}); await j('init',{m:'POST'});
      await j('orders',{m:'POST',b:{customer_name:'Carlos Ruiz con un nombre bastante largo para probar',phone:'4621234567',title:'15 playeras negras serigrafía frente con título larguísimo para forzar desbordes',price:3300,cost:1980,paid:1650,due_date:'2020-01-01',items:[{name:'Playera',qty:15}],stage:'shipping',carrier:'DHL',guide:'1234567890'}});
      await j('orders',{m:'POST',b:{customer_name:'Comprador ML',title:'3 playeras',channel:'Mercado Libre',ext_ref:'ML-2000111222333',price:867,cost:450,fee:100}});
      await j('employees',{m:'POST',b:{name:'Ana Pérez',area:'Serigrafía'}});
      for (let i=1;i<=12;i++) await j('products',{m:'POST',b:{name:'Diseño extra '+i+' con un nombre larguísimo para forzar desbordes y recortes en la tarjeta',price:100+i,cat:'promo',categoria:'promocionales',subcategoria:'cristaleria-tazas',tag:'TAZA',tech:i%2?['sublimacion']:['laser','vinil','dtf'],pmayoreo:70,minmay:12,specs:'Taza cerámica 11 oz con impresión a todo color y acabado brillante.',tolerancia:'±0.5 mm',ficha:'Material: Cerámica esmaltada de alta resistencia\\nCapacidad: 11 oz\\nNota libre muy larga que debe ajustarse sin desbordar el contenedor',img:i===1?'img/x.png':''}}); }""", H)

    # ---- datos del módulo B2B y del CMS (para escanear sus vistas con contenido real) ----
    api = c0.request; HH = {'X-Requested-With': 'pc-admin'}
    sup = api.post(B+'/api/admin?r=suppliers', data={'name':'Textiles del Bajío con un nombre larguísimo para forzar desbordes y recortes en la tarjeta del proveedor','contact':'Laura Méndez','phone':'4771234567','email':'ventas@textiles.mx','lead_days':5,'min_order':2000,'notes':'Pago a 15 días. Descuento por volumen desde 100 piezas, con entrega en sucursal.'}, headers=HH).json()['id']
    for sku,name,unit,cost,cat in [('CAM-NEG-M','Camiseta negra cuello redondo M','pza',58.5,'textil'),('TINTA-BL','Tinta plastisol blanca','kg',185.5,'tintas'),('PANT-ALU','Pantalla de aluminio 40x50','pantalla',250,'herramienta')]:
        api.post(B+'/api/admin?r=supplier-items&supplier='+sup, data={'sku':sku,'name':name,'unit':unit,'cost':cost,'category':cat}, headers=HH)
    api.post(B+'/api/admin?r=supplier-items&supplier='+sup+'&import=1', data={'csv':'CAM-NEG-M,Camiseta negra cuello redondo M,pza,64,textil'}, headers=HH)   # sube el precio: se ve ▲
    its = {i['sku']: i['id'] for i in api.get(B+'/api/admin?r=supplier-items&all=1', headers=HH).json()['items']}
    api.put(B+'/api/admin?r=settings&key=calc_links', data={'value': {'screen.garmentCost': its['CAM-NEG-M'], 'screen.printCost': its['TINTA-BL']}}, headers=HH)   # uno correcto y uno con ⚠ de unidad
    for i in range(1,9): api.post(B+'/api/admin?r=products', data={'name':f'Colección terror {i}','price':120+i,'cat':'promo','categoria':'promocionales','subcategoria':'cristaleria-tazas','tag':'TAZA','tech':['sublimacion'],'img':f'img/terror-{i}.jpg'}, headers=HH)
    api.put(B+'/api/admin?r=settings&key=blocks', data={'value':[
      {'id':'terror','type':'carousel','title':'Colección Limitada de Terror','lead':'Solo mientras dure Halloween','tag':'Edición Limitada','products':[f'coleccion-terror-{i}' for i in range(1,9)]},
      {'id':'entregados','type':'collage','title':'Trabajos entregados','lead':'Lo que ya salió del taller','tiles':[{'image':'img/entrega-1.jpg','title':'Uniformes Taquería','text':'120 piezas','span':'2x2','badge':'Entregado'},{'image':'img/entrega-2.jpg','title':'Tazas boda','span':'1x1'},{'image':'img/entrega-3.jpg','title':'Letrero 3D','span':'1x2','href':'#catalogo'},{'image':'img/entrega-4.jpg','title':'Stickers','span':'2x1'}]},
      {'id':'promo','type':'banner','tag':'Entregas pre-Halloween','banner':{'image':'img/banner-terror.jpg','title':'Terror coordinado para todo el grupo','text':'Playeras iguales con tu diseño. Cupos limitados.','cta':'Cotizar ahora','href':'#contacto','align':'left'}}]}, headers=HH)
    def campaign_on(cid):
        cs = api.get(B+'/api/admin?r=settings&key=campaigns', headers=HH).json()['value']
        for c in cs: c['mode'] = 'on' if c['id'] == cid else 'off'
        api.put(B+'/api/admin?r=settings&key=campaigns', data={'value': cs}, headers=HH)
    campaign_on('halloween')
    caps='{"engine":"cloudflare","ready":true,"refs":true,"llm":true,"hd":false}'
    for scheme in _SCH:
      for name,w,h in VPS:
        ctx=b.new_context(viewport={'width':w,'height':h},color_scheme=scheme,is_mobile=w<500,has_touch=w<800); ctx.set_default_timeout(8000)
        pg=ctx.new_page(); pg.route('**/api/generate', lambda r: r.fulfill(status=200, content_type='application/json', body=caps))
        tag=f'{scheme}/{name}'
        pg.goto(B+'/index.html'); pg.wait_for_selector('#heroActions .btn'); pg.wait_for_timeout(500)
        pg.click('#chips [data-sector="publicidad"]'); pg.wait_for_timeout(500)
        chk(f'{tag} tienda (chips con subcategorías)', pg.evaluate(OVER))
        pg.click('#chips [data-sector="all"]'); pg.wait_for_timeout(400); chk(f'{tag} filas de carruseles', pg.evaluate(OVER))
        pg.wait_for_selector('.cms-block'); chk(f'{tag} bloques CMS (carrusel ancho completo, collage, banner) + anuncio de temporada', pg.evaluate(OVER))
        pg.locator('#contacto').scroll_into_view_if_needed(); pg.locator('#estQty').fill('8'); pg.locator('#estProduct').select_option('llavero-3d'); pg.wait_for_timeout(300); chk(f'{tag} cotización (estimador, formulario y recomendados)', pg.evaluate(OVER))
        pg.click('#helpToggle'); pg.wait_for_timeout(1000); chk(f'{tag} ayuda desplegada (pantalla completa)', pg.evaluate(OVER)); pg.click('#helpToggle'); pg.wait_for_timeout(600)
        pg.evaluate("u => document.dispatchEvent(new CustomEvent('print:open', {detail: {image: u}}))", LOGO_URL); pg.wait_for_selector('dialog.print-dlg[open] canvas'); pg.wait_for_function("document.querySelector('.print-info').textContent.includes('300 DPI')"); chk(f'{tag} diálogo «Listo para imprimir»', pg.evaluate(OVER)); pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
        pg.add_style_tag(content='html{scroll-behavior:auto !important}'); pg.locator('#rows [data-detail-id="llavero-3d"]').scroll_into_view_if_needed(); pg.locator('#rows [data-detail-id="llavero-3d"]').click(); pg.wait_for_timeout(900); chk(f'{tag} vista expandida + relacionados', pg.evaluate(OVER)); pg.keyboard.press('Escape'); pg.wait_for_timeout(500)
        if w<900:
            pg.click('#burger'); pg.wait_for_timeout(450); chk(f'{tag} drawer abierto', pg.evaluate(OVER)); pg.click('#drawerClose'); pg.wait_for_timeout(300)
        pg.click('#studioBubble'); pg.wait_for_timeout(600); chk(f'{tag} panel del chat', pg.evaluate(OVER)); pg.keyboard.press('Escape'); pg.wait_for_timeout(350)
        pg.evaluate("document.getElementById('bubbleTipText').textContent='Tip largo de prueba para medir el globo: pega tu logo directo en el chat y te lo pongo en una playera.'; document.getElementById('bubbleTip').hidden=false;"); pg.wait_for_timeout(150); chk(f'{tag} globo de tips', pg.evaluate(OVER)); pg.evaluate("document.getElementById('bubbleTip').hidden=true")
        pg.goto(B+'/rastreo.html'); pg.fill('#folio','PC-1001'); pg.fill('#tel','4567'); pg.click('#trackBtn'); pg.wait_for_selector('.track-steps'); pg.wait_for_timeout(250); chk(f'{tag} rastreo', pg.evaluate(OVER))
        pg.goto(B+'/index.html#ayuda'); pg.wait_for_selector('.help-tab'); chk(f'{tag} ayuda', pg.evaluate(OVER))
        pg.goto(B+'/admin.html'); chk(f'{tag} admin login', pg.evaluate(OVER))
        pg.fill('#pw','taller-seguro-2026'); pg.click('#loginBtn'); pg.wait_for_selector('#app:not([hidden])')
        for view in ['panel','orders','board','calc','channels','suppliers','print','blocks','seasons','site','team','products']:
            pg.goto(B+f'/admin.html#{view}'); pg.wait_for_timeout(600); chk(f'{tag} admin/{view}', pg.evaluate(OVER))
            if view == 'suppliers':
                pg.locator('.adm-sup-card').first.click(); pg.wait_for_selector('.adm-table tbody tr'); chk(f'{tag} admin/proveedor (catálogo)', pg.evaluate(OVER))
                pg.click('text=+ Insumo'); pg.wait_for_selector('.adm-dialog'); chk(f'{tag} modal de insumo', pg.evaluate(OVER)); pg.keyboard.press('Escape')
                pg.click('text=Editar ficha'); pg.wait_for_selector('.adm-dialog'); chk(f'{tag} modal de proveedor', pg.evaluate(OVER)); pg.keyboard.press('Escape')
            if view == 'print':
                pg.set_input_files('input[type=file]', '/tmp/pc-scan-logo.png'); pg.wait_for_selector('.adm-compare:not([hidden])'); pg.wait_for_function("document.querySelector('.adm-hint[aria-live]').textContent.includes('Salida')", timeout=30000); pg.wait_for_timeout(300); chk(f'{tag} admin/impresión con diseño cargado', pg.evaluate(OVER))
                pg.wait_for_function("!document.querySelector('#toast').classList.contains('show')", timeout=8000); pg.wait_for_timeout(500)   # que termine el aviso antes de pasar a otra vista
            if view == 'blocks':
                pg.locator('.adm-block').nth(1).locator('text=Editar').click(); pg.wait_for_selector('.adm-dialog'); chk(f'{tag} editor de collage', pg.evaluate(OVER)); pg.keyboard.press('Escape')
            if view == 'seasons':
                pg.locator('.adm-block').first.locator('text=Editar').click(); pg.wait_for_selector('.adm-dialog'); chk(f'{tag} editor de campaña', pg.evaluate(OVER)); pg.keyboard.press('Escape')
        pg.goto(B+'/admin.html#orders'); pg.wait_for_selector('.adm-table tbody tr'); pg.locator('.adm-table tbody tr').first.click(); pg.wait_for_selector('.adm-dialog'); pg.wait_for_timeout(300); chk(f'{tag} admin modal de orden', pg.evaluate(OVER))
        ctx.close()
    b.close()
srv.terminate()
print(f'\n{total-fails}/{total} sin desbordamientos')
sys.exit(1 if fails else 0)
