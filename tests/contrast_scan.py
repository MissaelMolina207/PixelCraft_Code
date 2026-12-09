import subprocess, sys, json
from playwright.sync_api import sync_playwright
from contrast_lib import scan
srv = subprocess.Popen(['node','--no-warnings','devserver.mjs'], cwd=__import__('os').path.dirname(__import__('os').path.abspath(__file__)), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True); srv.stdout.readline()
B='http://127.0.0.1:8790'; H={'X-Requested-With':'pc-admin','Content-Type':'application/json'}
total=0; allfails={}
def report(label, fails):
    global total
    total+=1
    if fails:
        allfails[label]=fails; print(f'  ✗ {label}: {len(fails)} fallos'); seen=set()
        for f in fails:
            k=(f['sel'],f['text'])
            if k in seen: continue
            seen.add(k); print(f"      {f['ratio']}<{f['need']}  {f['sel']}  «{f['text']}»")
    else: print(f'  ✓ {label}')
with sync_playwright() as p:
    b=p.chromium.launch()
    ctx0=b.new_context(); pg0=ctx0.new_page(); pg0.goto(B+'/admin.html')
    pg0.evaluate("""async (H) => { const j=(r,o={})=>fetch('/api/admin?r='+r,{method:o.m||'GET',headers:H,body:o.b?JSON.stringify(o.b):undefined}).then(x=>x.json());
      await fetch('/api/admin?r=login',{method:'POST',headers:H,body:JSON.stringify({password:'taller-seguro-2026'})}); await j('init',{m:'POST'});
      await j('orders',{m:'POST',b:{customer_name:'Carlos Ruiz',phone:'4621234567',title:'15 playeras negras',price:3300,cost:1980,paid:1650,due_date:'2020-01-01',items:[{name:'Playera',qty:15}]}});
      await j('orders',{m:'POST',b:{customer_name:'Comprador ML',title:'3 playeras',channel:'Mercado Libre',ext_ref:'ML1',price:867,cost:450,fee:100}});
      await j('orders',{m:'POST',b:{customer_name:'Cot',phone:'4771112233',title:'50 playeras',stage:'quote',price:4940,cost:3800}});
      await j('employees',{m:'POST',b:{name:'Ana Pérez',area:'Serigrafía'}});
      for (let i=1;i<=12;i++) await j('products',{m:'POST',b:{name:'Diseño extra '+i+' con un nombre bastante largo para forzar el recorte',price:100+i,cat:'promo',categoria:'promocionales',subcategoria:'cristaleria-tazas',tag:'TAZA',tech:i%2?['sublimacion']:['laser','vinil','dtf'],pmayoreo:70,minmay:12,specs:'Taza cerámica 11 oz con impresión a todo color y acabado brillante.',tolerancia:'±0.5 mm',ficha:'Material: Cerámica\\nCapacidad: 11 oz\\nNota libre',img:i===1?'img/x.png':''}}); }""", H)
    caps='{"engine":"cloudflare","ready":true,"refs":true,"llm":true,"hd":false}'
    for scheme in ['light','dark']:
        for vpname,vp in [('desktop',{'width':1360,'height':860}),('mobile',{'width':390,'height':844})]:
            mobile = vpname=='mobile'
            ctx=b.new_context(viewport=vp,color_scheme=scheme,is_mobile=mobile,has_touch=mobile); ctx.set_default_timeout(8000)
            pg=ctx.new_page(); pg.route('**/api/generate', lambda r: r.fulfill(status=200, content_type='application/json', body=caps))
            tag=f'{scheme}/{vpname}'
            pg.goto(B+'/index.html'); pg.add_style_tag(content='html{scroll-behavior:auto !important}'); pg.wait_for_selector('#heroActions .btn'); pg.wait_for_timeout(600)
            h=pg.evaluate('document.documentElement.scrollHeight'); y=0; fails=[]
            while y<h:
                pg.evaluate(f'window.scrollTo(0,{y})'); pg.wait_for_timeout(120); fails+=scan(pg); y+=500
            report(f'{tag} · tienda completa', fails)
            pg.evaluate('window.scrollTo(0,0)'); pg.click('#chips [data-sector="textil"]'); pg.wait_for_timeout(500); pg.locator('#chips').scroll_into_view_if_needed(); report(f'{tag} · chips con subcategorías', scan(pg))
            pg.click('#chips [data-sector="all"]'); pg.wait_for_timeout(400); pg.locator('[data-detail-id="llavero-3d"]').scroll_into_view_if_needed(); pg.locator('[data-detail-id="llavero-3d"]').click(); pg.wait_for_timeout(900); report(f'{tag} · vista expandida + relacionados', scan(pg)); pg.keyboard.press('Escape'); pg.wait_for_timeout(500)
            pg.evaluate("document.getElementById('bubbleTipText').textContent='Tip de prueba: pega tu logo en el chat.'; document.getElementById('bubbleTip').hidden=false;"); pg.wait_for_timeout(200); report(f'{tag} · globo de tips', scan(pg)); pg.evaluate("document.getElementById('bubbleTip').hidden=true")
            if mobile:
                pg.click('#burger'); pg.wait_for_timeout(450); report(f'{tag} · drawer abierto', scan(pg)); pg.click('#drawerClose'); pg.wait_for_timeout(300)
            pg.click('#studioBubble'); pg.wait_for_timeout(600); report(f'{tag} · panel del chat', scan(pg)); pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
            pg.goto(B+'/rastreo.html'); pg.wait_for_timeout(300); report(f'{tag} · rastreo (formulario)', scan(pg))
            pg.fill('#folio','PC-1001'); pg.fill('#tel','4567'); pg.click('#trackBtn'); pg.wait_for_selector('.track-steps'); pg.wait_for_timeout(300); report(f'{tag} · rastreo (resultado)', scan(pg))
            pg.goto(B+'/index.html#ayuda'); pg.wait_for_selector('.help-tab'); pg.locator('.help-item summary').first.click(); pg.wait_for_timeout(300); report(f'{tag} · ayuda', scan(pg))
            pg.goto(B+'/admin.html'); pg.wait_for_selector('#login'); report(f'{tag} · admin login', scan(pg))
            pg.fill('#pw','taller-seguro-2026'); pg.click('#loginBtn'); pg.wait_for_selector('#app:not([hidden])')
            for view in ['panel','orders','board','calc','channels','site','team','products']:
                pg.goto(B+f'/admin.html#{view}'); pg.wait_for_timeout(700); report(f'{tag} · admin/{view}', scan(pg))
                if not mobile and view in ('orders','board','products','channels','panel'):
                    # estados :hover de filas, tarjetas y listas (el overlay de hover cambia el fondo bajo el texto)
                    hf=[]
                    for sel in ['tr.clickable','.adm-card','.adm-list li.clickable','.adm-table tbody tr','.adm-cellbtn']:
                        for i in range(min(pg.locator(sel).count(),3)):
                            bx=pg.locator(sel).nth(i).bounding_box()
                            if bx: pg.mouse.move(bx['x']+bx['width']/2, bx['y']+bx['height']/2); pg.wait_for_timeout(120); hf+=scan(pg)
                    pg.mouse.move(0,0); report(f'{tag} · admin/{view} (estados hover)', hf)
                if mobile and view=='orders':
                    hf=[]
                    for i in range(min(pg.locator('tr.clickable').count(),3)):
                        bx=pg.locator('tr.clickable').nth(i).bounding_box()
                        if bx: pg.mouse.move(bx['x']+bx['width']/2, bx['y']+20); pg.wait_for_timeout(120); hf+=scan(pg)
                    pg.mouse.move(0,0); report(f'{tag} · admin/orders (hover en tarjetas)', hf)
            ctx.close()
    b.close()
srv.terminate()
print(f'\n{total-len(allfails)}/{total} vistas sin fallos de contraste')
sys.exit(1 if allfails else 0)
