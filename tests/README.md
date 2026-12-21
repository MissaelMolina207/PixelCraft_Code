# Pruebas de PixelCraft

No son parte del sitio (Vercel las ignora): son tu red de seguridad antes de hacer `git push`.

## Requisitos (una vez)
- Node 22.5+ (usa `node:sqlite`, el mismo motor SQLite que Cloudflare D1)
- Python 3 + Playwright: `pip install playwright && playwright install chromium`

## Qué hace cada una
| Archivo | Comprueba |
|---|---|
| `smoke_srv.mjs` | Validador del contenido editable, cupos y configuración (sin navegador): `node tests/smoke_srv.mjs` |
| `e2e_ui.py` | Tema, header de 2 filas, drawer, cupos reales, chips, burbuja (arrastre, límites, tips), panel, carrito, editor de contenido |
| `e2e_catalog.py` | Filas de 10 y 3.er carrusel automático, tarjetas por pantalla (5/4/3/2/1.5), flechas, swipe táctil real, insignias y mayoreo, vista expandida, relacionados, traspaso de imagen+concepto al Estudio IA, editores del admin |
| `e2e_b2b.py` | Proveedores: alta, insumos, importación CSV todo-o-nada, cambios de precio ▲▼, y vínculo con las calculadoras (costo vigente, advertencia de unidad, foto en la cotización, vínculo roto) |
| `e2e_cms.py` | Bloques CMS (carrusel de ancho completo, collage CSS Grid, banner), orden/ocultar/duplicar, campañas (manual, automática por fechas, prioridad), vista previa solo-admin, cupos de campaña, caché anti-parpadeo, IA estacional, infografía |
| `e2e_screens.py` | Cotización/Ayuda a pantalla completa (100vh, 2 columnas), estimador, Ayuda plegable y sus botones, rotación inteligente (al recargar, al cambiar de sección, pills, clics recientes, ventas reales) |
| `e2e_print.py` | Herramienta «Impresión» del admin (carga, fondo, DPI, ficha, descarga del ZIP verificada con PIL/qpdf/pypdf) y botón «Listo para imprimir» del Estudio IA |
| `smoke_print.mjs` | 52 pruebas unitarias de `lib/print/*` con imágenes sintéticas de resultado conocido |
| `verify_print.py` | Verifica el paquete con herramientas EXTERNAS: PIL (DPI/alfa), qpdf, pdfinfo, pypdf, poppler (render) y un escáner Code 128 con la tabla de reportlab |
| `check_imports.mjs` | Auditoría pre-despliegue (imports, navegador↔servidor, límites de Vercel) |
| `e2e_admin.py` | Humo del admin: órdenes, productos, calculadoras, canales, tablero, tablas-tarjeta en móvil |
| `contrast_scan.py` | Contraste WCAG AA (4.5:1) de TODO el texto visible, en claro y oscuro, incluyendo estados hover |
| `responsive_audit.py` | Cero desbordamientos en 5 tamaños de pantalla × 2 temas × todas las vistas, drawer, chat y modales |

Se corren desde la raíz del proyecto: `python tests/e2e_ui.py`. Levantan su propio servidor local con una base SQLite en memoria (`devserver.mjs` + `d1mock.mjs`): no tocan tu Vercel, tu D1 ni tu Cloudflare.

> `responsive_audit.py` tarda varios minutos: se puede partir con `AUDIT_ONLY=360x740,390x844 AUDIT_SCHEMES=dark python3 tests/responsive_audit.py`.
