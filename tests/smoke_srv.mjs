import assert from 'node:assert/strict';
import { installD1, ENV } from './d1mock.mjs';
process.chdir(new URL('..', import.meta.url).pathname); Object.assign(process.env, ENV); installD1();
const { initDatabase } = await import('../lib/schema.js');
const { settingsHandler } = await import('../lib/admin/settings.js');
const { cleanContent, mergeContent, capacityOf } = await import('../lib/content.js');
const { readData } = await import('../lib/catalog.js');
const { DEFAULTS } = await import('../lib/calc.js');
await initDatabase();
const Q = o => new URLSearchParams(o); let n = 0; const ok = s => console.log(`  ✓ ${++n}. ${s}`);
let r = await settingsHandler({ method: 'GET', query: Q({ key: 'calc' }), body: {} }); assert.equal(r.value.screen.marginPct, DEFAULTS.screen.marginPct); ok('settings calc: GET devuelve los defaults (la clave "site" no rompió "calc")');
const mine = structuredClone(r.value); mine.screen.garmentCost = 85; await settingsHandler({ method: 'PUT', query: Q({ key: 'calc' }), body: { value: mine } });
r = await settingsHandler({ method: 'GET', query: Q({ key: 'calc' }), body: {} }); assert.equal(r.value.screen.garmentCost, 85); ok('settings calc: PUT persiste');
await assert.rejects(settingsHandler({ method: 'GET', query: Q({ key: 'hack' }), body: {} }), /desconocida/); ok('settings: clave desconocida → rechazada');
const defaults = readData('content.json'); const c = cleanContent(structuredClone(defaults)); assert.deepEqual(c.badges, defaults.badges); ok('cleanContent acepta el contenido por defecto sin alterarlo');
const bad = (mut, re) => { const x = structuredClone(defaults); mut(x); assert.throws(() => cleanContent(x), re); };
bad(x => x.hero.actions[0].href = 'javascript:alert(1)', /ancla/); bad(x => x.hero.actions[0].href = 'http://inseguro.com', /ancla/); bad(x => x.badges[0].icon = 'no-existe', /icono/);
bad(x => x.capacity.total = -1, /0 y 500`?|entero/); bad(x => x.bubble.logo = 'data:image/png;base64,AAAA', /Logo/); bad(x => x.bubble.logo = 'img/../etc/passwd', /Logo/);
bad(x => x.value.items = [], /al menos/); bad(x => x.bubble.tips = Array(41).fill('x'.repeat(5)), /máximo/); bad(x => x.process.steps = Array(7).fill(x.process.steps[0]), /máximo/);
ok('cleanContent rechaza: javascript:, http://, icono inexistente, cupos negativos, logo data:/con "..", listas vacías o excedidas');
const x = structuredClone(defaults); x.value.items[0].text = '<script>alert(1)</script>'; assert.equal(cleanContent(x).value.items[0].text, '<script>alert(1)</script>'); ok('el HTML se guarda como TEXTO (se escapa al pintar); nunca se interpreta');
assert.deepEqual(capacityOf(20, 13), { total: 20, used: 13, available: 7, pct: 65 }); assert.deepEqual(capacityOf(5, 9), { total: 5, used: 9, available: 0, pct: 100 }); assert.deepEqual(capacityOf(0, 3), { total: 0, used: 3, available: 0, pct: 0 }); assert.equal(capacityOf('x', -4).available, 0); ok('capacityOf: 20−13=7 (65%); sobreocupado = 0 disponibles (100%); total 0 = sin barra; entradas basura = 0');
const m = mergeContent(defaults, { value: { title: 'Mi título' } }); assert.equal(m.value.title, 'Mi título'); assert.equal(m.value.items.length, 3); assert.equal(m.hero.actions.length, 2); ok('mergeContent: lo guardado manda y lo que falta se completa con los defaults');

// ---- Carruseles del catálogo y datos nuevos de producto ----
const rowsOk = structuredClone(defaults); rowsOk.catalog.rows = ['  Diseños 3D Propios  ', '', 'Nuevos Textiles']; assert.deepEqual(cleanContent(rowsOk).catalog.rows, ['Diseños 3D Propios', 'Nuevos Textiles']); ok('catalog.rows: recorta espacios y descarta líneas vacías');
bad(x => x.catalog.rows = Array(13).fill('Fila'), /máximo/); bad(x => x.catalog.rows = 'texto', /formato/); ok('catalog.rows: más de 12 títulos o un formato que no es lista se rechazan');
const noCat = structuredClone(defaults); delete noCat.catalog; assert.deepEqual(cleanContent(noCat).catalog.rows, []); ok('catalog.rows ausente = lista vacía (la tienda usa sus títulos de respaldo)');
const { productsHandler } = await import('../lib/admin/products.js');
const mkp = o => productsHandler({ method: 'POST', query: Q({}), body: { name: 'Taza de prueba', price: 100, cat: 'promo', ...o } });
let pr = await mkp({ tech: ['sublimacion', 'laser'], pmayoreo: 70, minmay: 12, tolerancia: '±0.5 mm', ficha: 'Material: Cerámica\r\n\r\nNota libre' }); assert.ok(pr.id); ok('producto: acepta técnicas, mayoreo, tolerancia y ficha (se normalizan líneas vacías y retornos de carro)');
const listAll = async () => (await productsHandler({ method: 'GET', query: Q({}), body: {} })).products;
const saved = (await listAll()).find(x => x.id === pr.id); assert.deepEqual(saved.tech, ['sublimacion', 'laser']); assert.equal(saved.pmayoreo, 70); assert.equal(saved.minmay, 12); assert.equal(saved.ficha, 'Material: Cerámica\nNota libre'); ok('producto: lo guardado se lee igual (tech, pmayoreo, minmay, ficha)');
await assert.rejects(mkp({ name: 'Otra taza', tech: ['no-existe'] }), /Técnica no válida/); await assert.rejects(mkp({ name: 'Otra taza', tech: ['fdm', 'sla', 'laser', 'dtf'] }), /Máximo 3/); await assert.rejects(mkp({ name: 'Otra taza', pmayoreo: 150, minmay: 10 }), /no puede ser mayor/); await assert.rejects(mkp({ name: 'Otra taza', pmayoreo: 50, minmay: 1 }), /2 o más/); await assert.rejects(mkp({ name: 'Otra taza', pmayoreo: -5, minmay: 10 }), /no válido/); ok('producto: técnica inexistente, >3 técnicas, mayoreo > precio, mínimo < 2 y mayoreo negativo se rechazan');
const wo = await mkp({ name: 'Taza sin mayoreo', pmayoreo: '', minmay: '' }); const s2 = (await listAll()).find(x => x.id === wo.id); assert.equal(s2.pmayoreo, undefined); assert.equal(s2.minmay, undefined); ok('producto: mayoreo vacío = sin mayoreo (no se guardan campos fantasma)');
const order = async () => (await listAll()).map(x => x.id);
const before = await order(); const last = before.at(-1); await productsHandler({ method: 'PUT', query: Q({ id: last, move: 'up' }), body: {} }); const after = await order(); assert.equal(after.at(-2), last); assert.equal(after.length, before.length); ok('orden: "up" intercambia con el vecino y conserva todos los productos');
assert.deepEqual(await productsHandler({ method: 'PUT', query: Q({ id: after[0], move: 'up' }), body: {} }), { ok: true, moved: false }); ok('orden: subir el primero no hace nada (sin error)');
await assert.rejects(productsHandler({ method: 'PUT', query: Q({ id: last, move: 'sideways' }), body: {} }), /Movimiento/); await assert.rejects(productsHandler({ method: 'PUT', query: Q({ id: 'no-existe', move: 'up' }), body: {} }), /no encontrado/); ok('orden: movimiento inválido y producto inexistente se rechazan');

// ================= PROVEEDORES (B2B) =================
const { suppliersHandler, supplierItemsHandler } = await import('../lib/admin/suppliers.js');
const S = (method, o = {}, body = {}) => suppliersHandler({ method, query: Q(o), body });
const I = (method, o = {}, body = {}) => supplierItemsHandler({ method, query: Q(o), body });
const s1 = await S('POST', {}, { name: 'Textiles del Bajío', contact: 'Laura', phone: '4771234567', email: 'ventas@textiles.mx', lead_days: 5, min_order: 2000 }); assert.equal(s1.id, 'textiles-del-bajio');
const s1b = await S('POST', {}, { name: 'Textiles del Bajío' }); assert.equal(s1b.id, 'textiles-del-bajio-2'); ok('proveedor: se crea con id (slug) único; un nombre repetido obtiene sufijo');
await assert.rejects(S('POST', {}, { name: 'X' }), /al menos 2/); await assert.rejects(S('POST', {}, { name: 'Prov', email: 'no-es-correo' }), /Correo/); await assert.rejects(S('POST', {}, { name: 'Prov', website: 'http://inseguro.com' }), /https/); await assert.rejects(S('POST', {}, { name: 'Prov', lead_days: 999 }), /0 a 365/); await assert.rejects(S('POST', {}, { name: 'Prov', min_order: -5 }), /monto/); ok('proveedor: nombre corto, correo inválido, http://, entrega > 365 días y pedido mínimo negativo se rechazan');
await I('POST', { supplier: s1.id }, { sku: 'CAM-NEG-M', name: 'Camiseta negra M', unit: 'pza', cost: 58.5, category: 'textil' });
await assert.rejects(I('POST', { supplier: s1.id }, { sku: 'cam-neg-m', name: 'Duplicado', cost: 1 }), /Ya existe el SKU/); ok('insumo: SKU repetido en el mismo proveedor → conflicto (sin distinguir mayúsculas)');
await assert.rejects(I('POST', { supplier: s1.id }, { sku: '#malo!', name: 'Algo', cost: 1 }), /SKU/); await assert.rejects(I('POST', { supplier: s1.id }, { sku: 'OK1', name: 'Algo', cost: -1 }), /monto/); await assert.rejects(I('POST', { supplier: s1.id }, { sku: 'OK1', name: 'Algo', cost: '' }), /monto/); await assert.rejects(I('POST', { supplier: 'no-existe' }, { sku: 'A', name: 'Algo', cost: 1 }), /no encontrado/); ok('insumo: SKU con símbolos, costo negativo o vacío y proveedor inexistente se rechazan');
let items = (await I('GET', { supplier: s1.id })).items; const camId = items[0].id; assert.equal(items[0].cost, 58.5); assert.equal(items[0].prev_cost, 58.5);
await I('PUT', { id: camId }, { sku: 'CAM-NEG-M', name: 'Camiseta negra M', unit: 'pza', cost: 61, category: 'textil' }); items = (await I('GET', { supplier: s1.id })).items; assert.equal(items[0].cost, 61); assert.equal(items[0].prev_cost, 58.5); ok('insumo: al cambiar el costo se guarda el anterior (prev_cost) para ver si sube o baja');
await I('PUT', { id: camId }, { sku: 'CAM-NEG-M', name: 'Camiseta negra M (nombre nuevo)', unit: 'pza', cost: 61 }); items = (await I('GET', { supplier: s1.id })).items; assert.equal(items[0].prev_cost, 58.5); ok('insumo: editar sin cambiar el costo conserva el prev_cost');
const csv = 'SKU,Nombre,Unidad,Costo,Categoría\nTINTA-BL,Tinta plastisol blanca,kg,185.5,tintas\nTINTA-NG,Tinta plastisol negra,kg,172,tintas\nPANT-ALU,Pantalla aluminio 40x50,pza,250,herramienta';
let r1 = await I('POST', { supplier: s1.id, import: '1' }, { csv }); assert.deepEqual([r1.created, r1.updated], [3, 0]); ok('CSV: importa 3 insumos nuevos (con encabezado) → creados 3, actualizados 0');
r1 = await I('POST', { supplier: s1.id, import: '1' }, { csv: csv.replace('185.5', '199') }); assert.deepEqual([r1.created, r1.updated], [0, 3]); const blanca = (await I('GET', { supplier: s1.id })).items.find(x => x.sku === 'TINTA-BL'); assert.equal(blanca.cost, 199); assert.equal(blanca.prev_cost, 185.5); ok('CSV: re-importar actualiza por SKU (no duplica) y guarda el costo anterior');
const total = (await I('GET', { supplier: s1.id })).items.length;
await assert.rejects(I('POST', { supplier: s1.id, import: '1' }, { csv: 'NUEVO-1,Bueno,pza,10\nMALO,,pza,abc\nNUEVO-2,Otro,pza,5' }), /No se importó nada.*Línea 2/); assert.equal((await I('GET', { supplier: s1.id })).items.length, total); ok('CSV: TODO O NADA — una línea inválida cancela la importación completa y reporta la línea');
await assert.rejects(I('POST', { supplier: s1.id, import: '1' }, { csv: 'DUP,Uno,pza,1\ndup,Dos,pza,2' }), /SKU repetido/); await assert.rejects(I('POST', { supplier: s1.id, import: '1' }, { csv: '' }), /al menos una línea/); await assert.rejects(I('POST', { supplier: s1.id, import: '1' }, { csv: Array(501).fill('A1,x,pza,1').join('\n') }), /500/); ok('CSV: SKU repetido dentro del archivo, archivo vacío y >500 líneas se rechazan');
r1 = await I('POST', { supplier: s1.id, import: '1' }, { csv: 'SKU;Nombre;Unidad;Costo\nHILO-1;Hilo poliéster;pza;12,50' }); assert.equal((await I('GET', { supplier: s1.id })).items.find(x => x.sku === 'HILO-1').cost, 12.5); ok('CSV: acepta punto y coma con coma decimal (Excel en español)');
await S('PUT', { id: s1b.id }, { name: 'Proveedor inactivo', active: false }); await I('POST', { supplier: s1b.id }, { sku: 'X-1', name: 'Item de inactivo', cost: 9 });
const allItems = (await I('GET', { all: '1' })).items; assert.ok(allItems.every(x => x.supplier) && !allItems.some(x => x.sku === 'X-1')); ok('lista global de insumos (para calculadoras): incluye el nombre del proveedor y omite proveedores inactivos');
const detail = await S('GET', { id: s1.id }); assert.equal(detail.supplier.name, 'Textiles del Bajío'); const lst = (await S('GET')).suppliers.find(x => x.id === s1.id); assert.equal(lst.items, total + 1); ok('proveedores: el listado trae el conteo de insumos y la fecha de su última actualización');

// ---- vínculos calculadora ↔ insumo ----
const L = (method, body) => settingsHandler({ method, query: Q({ key: 'calc_links' }), body });
const cam = (await I('GET', { supplier: s1.id })).items.find(x => x.sku === 'CAM-NEG-M'), tinta = (await I('GET', { supplier: s1.id })).items.find(x => x.sku === 'TINTA-BL');
await L('PUT', { value: { 'screen.garmentCost': cam.id, 'screen.printCost': tinta.id, 'print3d.materialPerKg': '' } });
let lk = await L('GET', {}); assert.equal(lk.linked['screen.garmentCost'].cost, 61); assert.equal(lk.linked['screen.garmentCost'].supplier, 'Textiles del Bajío'); assert.equal(lk.linked['print3d.materialPerKg'], undefined); assert.deepEqual(Object.keys(lk.value).sort(), ['screen.garmentCost', 'screen.printCost']); ok('vínculos: se guardan solo los campos con insumo y se resuelven con el costo y el proveedor');
await I('PUT', { id: cam.id }, { sku: 'CAM-NEG-M', name: 'Camiseta negra M', unit: 'pza', cost: 70 }); lk = await L('GET', {}); assert.equal(lk.linked['screen.garmentCost'].cost, 70); ok('vínculos: si el proveedor sube el precio, la calculadora ve el costo NUEVO sin reconfigurar');
await I('DELETE', { id: tinta.id }); lk = await L('GET', {}); assert.deepEqual(lk.broken, ['screen.printCost']); assert.equal(lk.linked['screen.printCost'], undefined); ok('vínculos: si borras el insumo, el vínculo se reporta como "roto" (no truena)');
await assert.rejects(L('PUT', { value: { 'screen.hack': cam.id } }), /Campo/); await assert.rejects(L('PUT', { value: { 'screen.garmentCost': 99999 } }), /ya no existe/); ok('vínculos: un campo inventado o un insumo inexistente se rechazan');
await S('DELETE', { id: s1.id }); assert.equal((await I('GET', { supplier: s1.id })).items.length, 0); ok('borrar un proveedor borra su catálogo');

// ================= CMS: BLOQUES, CAMPAÑAS, TEMPORADAS =================
const { cleanBlocks, cleanCampaigns, activeCampaign, resolveBlocks, inWindow, todayMX, publicCampaign } = await import('../lib/cms.js');
const car = cleanBlocks([{ id: 'destacados', type: 'carousel', title: 'Más pedidos', tag: 'Edición Limitada', products: ['llavero-3d', 'llavero-3d', 'playera-1t'] }]); assert.deepEqual(car[0].products, ['llavero-3d', 'playera-1t']); assert.equal(car[0].enabled, true); ok('bloque carrusel: dedupe de productos y etiqueta de urgencia');
const col = cleanBlocks([{ type: 'collage', title: 'Entregados', tiles: [{ image: 'img/a.jpg', title: 'Uno', span: '2x2' }, { image: 'https://cdn.x.com/b.jpg', span: '9x9', href: 'https://pixelcraft.mx' }] }]); assert.equal(col[0].tiles[0].span, '2x2'); assert.equal(col[0].tiles[1].span, '1x1'); ok('bloque collage: span válido se respeta; uno inventado cae a 1x1');
for (const [mut, re] of [
  [{ type: 'collage', tiles: [{ title: 'sin imagen' }] }, /falta la imagen/], [{ type: 'collage', tiles: [{ image: 'javascript:alert(1)' }] }, /Bloque 1, tesela 1: usa una ruta/], [{ type: 'collage', tiles: [{ image: 'img/a.jpg', href: 'javascript:x' }] }, /enlace|ancla/],
  [{ type: 'collage', tiles: [] }, /al menos/], [{ type: 'collage', tiles: Array(13).fill({ image: 'img/a.jpg' }) }, /máximo/], [{ type: 'banner', banner: { image: 'img/b.jpg', cta: 'Comprar' } }, /necesita un enlace/],
  [{ type: 'carousel', products: ['../../etc'] }, /producto no válido/], [{ type: 'video' }, /tipo no válido/], [{ type: 'carousel', products: Array(21).fill('a').map((x, i) => 'p' + i) }, /máximo/]
]) assert.throws(() => cleanBlocks([mut]), re);
ok('bloques: teselas sin imagen, javascript: (imagen o enlace), 0 o >12 teselas, botón sin enlace, producto con "../", tipo inventado y >20 productos se rechazan');
assert.throws(() => cleanBlocks(Array(13).fill({ type: 'banner', banner: { image: 'img/b.jpg' } })), /máximo/); const dups = cleanBlocks([{ id: 'igual', type: 'banner', banner: { image: 'img/b.jpg' } }, { id: 'igual', type: 'banner', banner: { image: 'img/b.jpg' } }]); assert.notEqual(dups[0].id, dups[1].id); ok('bloques: máximo 12 y los ids repetidos se renombran');
const ban = cleanBlocks([{ type: 'banner', campaign: 'halloween', banner: { image: 'img/terror.jpg', title: '<b>Terror</b>', cta: 'Ver', href: '#catalogo', align: 'center' } }]); assert.equal(ban[0].campaign, 'halloween'); assert.equal(ban[0].banner.title, '<b>Terror</b>'); ok('bloque banner: ligado a campaña; el HTML se guarda como TEXTO (se escapa al pintar)');

const camps = cleanCampaigns(JSON.parse((await import('node:fs')).readFileSync(new URL('../data/campaigns.json', import.meta.url))));
assert.equal(camps.length, 4); assert.ok(camps.every(c => c.mode === 'off')); assert.deepEqual(camps.map(c => c.theme), ['halloween', 'muertos', 'navidad', 'nuevo-ano']); ok('plantillas de temporada: 4 campañas (Halloween, Muertos, Navidad, Año Nuevo) válidas y APAGADAS por defecto');
for (const [mut, re] of [[{ mode: 'auto', start: '', end: '' }, /fecha de inicio y de fin/], [{ theme: 'pascua' }, /tema no válido/], [{ mode: 'auto', start: '2026-12-31', end: '2026-12-01' }, /antes del inicio/], [{ start: '2026-02-30' }, /fecha no válida/], [{ capacity: { total: 999 } }, /cupos entre/], [{ ai: { jokes: Array(41).fill('x') } }, /máximo/], [{ name: 'A' }, /al menos/]])
  assert.throws(() => cleanCampaigns([{ id: 'x-1', name: 'Prueba', mode: 'off', ...mut }]), re);
ok('campañas: auto sin fechas, tema inexistente, fin < inicio, 30-feb, cupos > 500, >40 chistes y nombre corto se rechazan');
const mk = (id, o) => cleanCampaigns([{ id, name: id, ...o }])[0];
const A = mk('aa', { mode: 'auto', start: '2026-10-15', end: '2026-10-31', theme: 'halloween' }), Bc = mk('bb', { mode: 'auto', start: '2026-10-20', end: '2026-11-02', theme: 'muertos' }), Off = mk('off', { mode: 'off', start: '2026-10-01', end: '2026-10-31' }), On = mk('on', { mode: 'on' });
assert.equal(activeCampaign([A, Bc], '2026-10-25')?.id, 'aa'); assert.equal(activeCampaign([A, Bc], '2026-11-01')?.id, 'bb'); assert.equal(activeCampaign([A, Bc], '2026-11-03'), null); assert.equal(activeCampaign([A, Bc], '2026-10-14'), null); ok('activación automática: ventana inclusiva; si dos campañas se traslapan gana la primera de la lista (prioridad)');
assert.equal(activeCampaign([Off], '2026-10-10'), null); assert.equal(activeCampaign([Off, On], '2026-01-01')?.id, 'on'); assert.equal(activeCampaign([A, On], '2026-10-20')?.id, 'aa'); assert.equal(activeCampaign([A, Bc], '2026-01-01', 'bb')?.id, 'bb'); assert.equal(activeCampaign([A], '2026-01-01', 'no-existe'), null); ok('modos: "apagada" nunca activa, "encendida" activa siempre, y la vista previa fuerza la campaña elegida');
const NY = mk('ny', { mode: 'auto', yearly: true, start: '2026-12-26', end: '2027-01-06' });
assert.equal(inWindow(NY, '2027-01-03'), true); assert.equal(inWindow(NY, '2026-12-28'), true); assert.equal(inWindow(NY, '2028-01-02'), true); assert.equal(inWindow(NY, '2026-12-20'), false); assert.equal(inWindow(NY, '2027-01-07'), false); ok('campaña anual: la ventana 26-dic → 6-ene cruza el año y se repite cada año');
assert.equal(todayMX(new Date('2026-11-01T05:30:00Z')), '2026-10-31'); assert.equal(todayMX(new Date('2026-11-01T06:30:00Z')), '2026-11-01'); ok('fecha de hoy en HORA DE MÉXICO: a las 5:30 UTC del 1-nov todavía es 31-oct (la campaña no se corta a las 6 pm)');
const blocksAll = cleanBlocks([{ id: 'siempre', type: 'banner', banner: { image: 'img/b.jpg' } }, { id: 'solo-halloween', type: 'banner', campaign: 'halloween', banner: { image: 'img/b.jpg' } }, { id: 'apagado', type: 'banner', enabled: false, banner: { image: 'img/b.jpg' } }]);
assert.deepEqual(resolveBlocks(blocksAll, '').map(b => b.id), ['siempre']); assert.deepEqual(resolveBlocks(blocksAll, 'halloween').map(b => b.id), ['siempre', 'solo-halloween']); assert.deepEqual(resolveBlocks(blocksAll, 'navidad').map(b => b.id), ['siempre']); ok('bloques de temporada: aparecen SOLO mientras su campaña está activa; los apagados nunca');
assert.equal(publicCampaign(A).mode, undefined); assert.equal(publicCampaign(A).start, undefined); assert.equal(publicCampaign(null), null); ok('lo público de una campaña no expone modo ni fechas internas');
const B_ = (method, key, body) => settingsHandler({ method, query: Q({ key }), body });
const tpl = await B_('GET', 'campaigns', {}); assert.equal(tpl.value.length, 4); await B_('PUT', 'campaigns', { value: [{ id: 'solo', name: 'Solo una', mode: 'on', theme: 'navidad' }] }); assert.equal((await B_('GET', 'campaigns', {})).value.length, 1); await B_('PUT', 'blocks', { value: blocksAll }); assert.equal((await B_('GET', 'blocks', {})).value.length, 3); ok('settings: sin nada guardado devuelve las 4 plantillas; PUT/GET de campañas y bloques persisten');
await assert.rejects(B_('PUT', 'blocks', { value: [{ type: 'collage', tiles: [{ image: 'javascript:x' }] }] }), /tesela 1: usa una ruta/); ok('settings: un bloque inválido se rechaza en el PUT (el servidor es la última defensa)');
console.log(`\n${n} pruebas OK`);
