# PixelCraft — El Laboratorio de la Casa

Landing One Page. Sin framework ni build: HTML + CSS + JS (módulos ES) + Vercel Functions.

```
index.html          # estructura de la página
css/                # tokens → base → components → responsive (en ese orden)
js/                 # main · store · utils · catalog · cart · studio · lead
api/                # generate (Replicate) · checkout (Stripe) · lead (n8n)
data/               # products.json y site.json: lo que editas sin tocar código
```

## Arranque
```bash
npm run static                   # ver el sitio (Estudio IA en modo simulado, sin pagos)
npx vercel link && npx vercel env pull .env.local
npm run dev                      # sitio + /api con tus llaves
```

Variables (ver `.env.example`): `REPLICATE_API_TOKEN`, `STRIPE_SECRET_KEY`, `N8N_LEAD_WEBHOOK`.
Nunca subas `.env*` a Git.


## Estudio IA (chat)

Frontend: `js/studio.js` (estado y negocio) · `js/studio-ui.js` (DOM) · `js/studio-images.js` (adjuntos) · `css/studio-chat.css`.
Backend: `api/generate.js` (un turno del chat) · `lib/prompts.js` (**aquí se editan los prompts del taller**) · `lib/refine.js` (LLM → brief) ·
`lib/cloudflare.js` / `lib/gemini.js` / `lib/replicate.js` (motores).

- Diagnóstico sin gastar crédito: `GET /api/generate` (capacidades) y `GET /api/generate?check=1`.
- Local: el API solo existe con `vercel dev`; con `npm run static` el chat carga pero responde 404.
- Antes de lanzar: pon el WhatsApp real en `data/site.json` (el actual es un placeholder).

## Rastreo y Admin

- **Público:** `rastreo.html` + `js/track.js` + `api/track.js`. Folio + últimos 4 dígitos del teléfono → timeline de 4 pasos. Solo devuelve la vista pública (`lib/orders.js → publicView`): sin costos, márgenes, notas ni ficha técnica.
- **Privado:** `admin.html` + `js/admin/*` + `api/admin.js` (un solo router: `?r=orders|products|employees|tasks|stats|init|login|logout|session`). Lógica en `lib/admin/*`.
- **Datos:** Cloudflare D1 por REST (`lib/db.js`, esquema en `lib/schema.js`). El catálogo vive en D1 y `data/products.json` queda de respaldo.
- **Primer uso:** configura las variables de `.env.example`, haz Redeploy, entra a `/admin` y pulsa «Inicializar base de datos».
- **Paqueterías:** `data/carriers.json` (plantillas de enlace de rastreo, edítalas sin tocar código).
- **Regla de oro:** nunca uses la etiqueta `<header>` dentro de componentes: `components.css` la fija arriba (`position: fixed`).

## Multicanal, calculadoras y ayuda

- **Etapas del taller:** Cotizada → Por asignar → En taller → Control de calidad → Enviado → Entregada. El cliente ve 4 pasos (`lib/orders.js`); una *Cotizada* aún no es venta (no cuenta en ventas ni descuenta inventario).
- **Canales:** WhatsApp / Web / Estudio IA / Presencial y marketplaces (Mercado Libre, Amazon, Facebook). La orden guarda `channel`, `ext_ref` (n.º de orden externo, único por canal) y `fee` (comisión del canal, se resta de la utilidad).
- **Inventario:** libro de movimientos (`stock_moves`); stock = suma. Las partidas con `sku` descuentan al aprobar y devuelven al cotizar/borrar. Productos sin movimientos = «sin control».
- **Publicaciones:** `listings` mapea producto ↔ marketplace con reserva (`buffer`). Publicas = stock − reserva.
- **n8n:** `POST /api/channels` (entrada de ventas, idempotente) y `GET /api/channels?op=stock` (stock a publicar). Auth: `Authorization: Bearer <INTAKE_TOKEN>`.
- **Calculadoras:** fórmulas puras en `lib/calc.js` (se prueban en Node), UI en `js/admin/calc.js`, valores base en la tabla `settings`.
- **Ayuda pública:** `#ayuda` se alimenta de `data/help.json`; los mínimos salen del catálogo.
- **Actualizar una base ya inicializada:** entra a `/admin` y pulsa «Inicializar base de datos» (migra columnas nuevas, idempotente).

## Diseño y temas (claro / oscuro / sistema)

- **Tokens:** `css/tokens.css` es la ÚNICA fuente de color. Usa `light-dark(claro, oscuro)` y `color-scheme`. Regla: nunca escribas un color suelto en el CSS; usa un token (si falta, agrégalo ahí).
- **Tema:** `js/theme.js` guarda la elección (`pc-theme`) y pone `data-theme` en `<html>`. Un script de 1 línea en el `<head>` lo aplica antes de pintar. Sin elección = sigue al sistema operativo.
- **Header:** `<header class="site-header">` es `sticky` (no `fixed`), 2 filas en escritorio; en móvil, buscador en la 2ª fila y menú ☰ (drawer) arriba a la derecha. `js/site-header.js` maneja drawer, scroll-spy y mide `--header-h`.
- **Catálogo:** `js/catalog.js`. Al elegir una categoría, pasa al primer lugar de la línea y sus subcategorías (iconos SVG de `lib/icons.js`) aparecen pegadas a ella (animación FLIP).
- **Contenido editable:** `/admin → Sitio` (botones, insignias, total de cupos, valor, proceso, mensajes de la burbuja). Se guarda en D1 y tiene prioridad sobre `data/content.json`. Valida `lib/content.js`.
- **Cupos reales:** `GET /api/site` cuenta las órdenes activas del taller (Por asignar + En taller + Control de calidad, cualquier canal). Caché de borde de 30 s.
- **Burbuja del Estudio IA:** `js/float.js` + `css/float.css`. Arrastrable (Pointer Events), con límites estrictos, imán a los bordes y tips aleatorios que se pueden silenciar. El logo se pone en `/admin → Sitio → Burbuja`.
- **Regla de oro (otra vez):** nunca uses `<header>` dentro de componentes.

## Carruseles y vista expandida del catálogo

- **Filas de 10:** `js/catalog.js` parte la lista filtrada en bloques de 10 (`ROW_SIZE`). Más de 10 productos = fila nueva automática. El título de cada fila sale de `/admin → Sitio → Carruseles del catálogo` (1.ª línea = fila 1…); si faltan, usa «Más diseños (n)».
- **Orden:** en `/admin → Catálogo`, ↑ ↓ cambia la posición de un producto (y con eso en qué fila cae).
- **Visibles por pantalla:** `--n` en `css/sections.css` (1.5 en celular, 2 desde 480 px, 3 desde 640, 4 desde 900, 5 desde 1200). Las flechas `cat-prev` / `cat-next` avanzan una "página" y solo aparecen con mouse; en táctil se desliza (scroll-snap).
- **Tarjeta:** insignias técnicas (`lib/techs.js`: agrega una técnica = una línea), precio de 1 pieza y mayoreo (`pmayoreo` + `minmay`; vacío = sin mayoreo). El mayoreo es informativo: el checkout cobra la muestra de 1 pieza.
- **Vista expandida (inline):** clic en cualquier parte de la tarjeta o en «Ver detalles». Muestra precios, tolerancia (`tolerancia`), ficha técnica (`ficha`: una línea «Dato: valor») y comprar muestra / cotizar. Abajo: carrusel de relacionados (parecido por subcategoría/categoría/técnica + lo que buscaste + lo que ya viste, guardado SOLO en el navegador del cliente).
- **Estudio IA:** «Rediseñar con el Estudio IA» (tarjeta y detalle) abre la burbuja con el producto como contexto: adjunta su foto (`img`, si tiene) y deja el concepto escrito. Evento `studio:open` → `js/float.js` → `studio:seed` → `js/studio.js`.
- **Pruebas:** `tests/e2e_catalog.py`.

## Proveedores B2B y calculadoras

- **/admin → Proveedores:** ficha del proveedor mayorista (contacto, entrega, pedido mínimo) + su catálogo de insumos: SKU, unidad y costo base. Se guarda el costo anterior para mostrar ▲/▼.
- **Importar CSV:** `SKU, Nombre, Unidad, Costo [, Categoría]` (coma, `;` o tabulador). **Todo o nada**: si una línea falla no se importa nada. Un SKU existente se actualiza.
- **Conexión con las Calculadoras:** en `/admin → Calculadoras`, cada costo clave (prenda, revelado, tinta, filamento) se puede **vincular** a un insumo: queda en solo lectura con el costo VIGENTE del proveedor. Si el proveedor sube el precio, la calculadora lo ve sin reconfigurar. Aviso ⚠ si la unidad del insumo no coincide con la del campo. Al guardar una cotización, la ficha interna guarda una foto de los insumos usados.
- Tablas: `suppliers`, `supplier_items` (se crean con «Inicializar base de datos»; es seguro repetirlo). Código: `lib/admin/suppliers.js`, `js/admin/suppliers.js`.

## Bloques CMS, temporadas y humor estacional

- **Bloques (`/admin → Bloques`):** se insertan entre «Taller de verdad…» y «Cuatro pasos…», en el orden de la lista. Tres tipos: **carrusel** de productos destacados (ancho completo, de 5 en 5, mismas tarjetas del catálogo), **collage** (CSS Grid, hasta 12 teselas con tamaños 1×1, 2×1, 1×2, 2×2) y **banner**. Todo editable; las imágenes son rutas `img/…` (súbelas a tu repositorio) o enlaces `https://`. Código: `lib/cms.js`, `js/blocks.js`, `css/blocks.css`.
- **Temporadas (`/admin → Temporadas`):** cada campaña define tema (Día de Muertos, Halloween, Navidad, Año Nuevo, estándar), modo **Automática** (por fechas, con «repetir cada año»), **Encendida** o **Apagada**, barra de anuncio, cupos propios, etiquetas de urgencia y un pack de frases de IA. Si dos coinciden, gana la primera de la lista. Vienen 4 plantillas APAGADAS.
- **Identidad gráfica:** `css/seasons.css` redefine tokens bajo `<html data-season="…">`. Para una temporada nueva: copia un bloque, agrégala a `THEMES` en `lib/cms-core.js` y ajusta colores hasta que `tests/contrast_scan.py` pase.
- **Cupos de campaña:** si la campaña define un total, la barra global muestra su etiqueta («Cupos para entregas antes de Halloween: 4 de 15») y descuenta con las órdenes REALES en el taller.
- **Bloques de temporada:** un bloque ligado a una campaña solo aparece mientras esa campaña está activa.
- **Vista previa:** el botón «Vista previa» abre `index.html?preview=<id>` y solo funciona con tu sesión de admin (nunca se cachea ni se publica).
- **IA estacional:** la burbuja mezcla (≈60 %) o usa solo las frases de la campaña activa.
- La fecha «de hoy» se calcula en hora de México (`America/Mexico_City`), no en UTC.
