// lib/geo.js — COBERTURA geográfica de productos. PURO (sin red, sin DOM, sin node:): lo usan el servidor, el admin y las pruebas.
//
//   nacional      → se ve y se vende en todo México (es el valor por defecto: un producto sin `cobertura` es nacional)
//   local         → solo para visitantes de las CIUDADES PERMITIDAS (p. ej. Irapuato, Salamanca, Abasolo): pruebas físicas y tolerancias en taller
//   internacional → se ve y se vende en todo el mundo
// La ciudad del visitante la entrega Vercel por cabecera (sin pedirle nada al cliente); ver lib/coverage.js.
export const COBERTURAS = ['nacional', 'local', 'internacional'];
export const COBERTURA_LABEL = { nacional: 'Nacional', local: 'Local', internacional: 'Internacional' };
export const DEFAULT_COVERAGE = { enabled: true, cities: [] };

/** Nombre de ciudad comparable: sin acentos, minúsculas y espacios simples. «  León » = «leon» = «LEÓN». */
export const normCity = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
