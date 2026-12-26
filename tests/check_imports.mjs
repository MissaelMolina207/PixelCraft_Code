// check_imports.mjs — Auditoría PRE-DESPLIEGUE (sin dependencias): node tests/check_imports.mjs
//  1) Todo import relativo apunta a un archivo que existe (Vercel es sensible a mayúsculas; Windows no).
//  2) El código del NAVEGADOR nunca alcanza código de SERVIDOR (node:fs, base de datos, claves…): rompe el sitio entero.
//  3) Vercel: máximo 12 funciones en el plan Hobby, y los archivos de /data viajan con las funciones (includeFiles).
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const walk = d => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? (['node_modules', 'tests', 'img', '.git'].includes(f) ? [] : walk(p)) : [p]; });
const files = walk(ROOT).filter(f => f.endsWith('.js'));
const rel = f => relative(ROOT, f).replaceAll('\\', '/');
const IMPORT = /(?:^|\n)\s*(?:import|export)\s[^'"\n]*?from\s*['"]([^'"]+)['"]|(?:^|\n)\s*import\s*['"]([^'"]+)['"]|\bimport\(\s*['"](\.[^'"]+)['"]\s*\)/g;   // estáticos y import('./…') dinámicos
const importsOf = f => [...readFileSync(f, 'utf8').matchAll(IMPORT)].map(m => m[1] || m[2] || m[3]);

let fail = 0, n = 0;
const bad = (msg) => { fail++; console.log('  ✗ ' + msg); };
const ok = msg => { n++; console.log('  ✓ ' + msg); };

// 1) imports relativos resueltos (y con la MISMA capitalización que en disco)
let unresolved = 0;
const graph = new Map();
for (const f of files) {
  const deps = [];
  for (const spec of importsOf(f)) {
    if (spec.startsWith('node:')) { deps.push(spec); continue; }
    if (!spec.startsWith('.')) { deps.push(spec); continue; }
    const target = resolve(dirname(f), spec);
    if (!existsSync(target)) { bad(`${rel(f)} importa «${spec}» y NO existe`); unresolved++; continue; }
    const dir = dirname(target), real = readdirSync(dir).find(x => x.toLowerCase() === target.slice(dir.length + 1).toLowerCase());
    if (real && real !== target.slice(dir.length + 1)) { bad(`${rel(f)}: «${spec}» difiere en mayúsculas del archivo real «${real}» (funciona en Windows, FALLA en Vercel)`); unresolved++; }
    deps.push(target);
  }
  graph.set(f, deps);
}
if (!unresolved) ok(`${files.length} archivos JS: todos los imports relativos existen y coinciden en mayúsculas`);

// 2) el navegador no puede alcanzar código de servidor
const SAFE_LIB = /^lib\/(icons|techs|calc|cms-core|estimate|geo)\.js$|^lib\/print\//;   // módulos PUROS (sin node:, sin DB): los únicos de /lib que el navegador puede importar
const entries = ['js/main.js', 'js/track.js', 'js/admin/main.js'].map(e => join(ROOT, e)).filter(existsSync);
const reach = (start) => { const seen = new Set(), stack = [start]; while (stack.length) { const f = stack.pop(); if (seen.has(f)) continue; seen.add(f); for (const d of graph.get(f) || []) if (typeof d === 'string' && d.startsWith(ROOT)) stack.push(d); } return seen; };
let leaks = 0;
for (const e of entries) {
  for (const f of reach(e)) {
    const r = rel(f);
    if (r.startsWith('js/') || SAFE_LIB.test(r)) { const nodeDeps = (graph.get(f) || []).filter(d => typeof d === 'string' && (d.startsWith('node:') || !d.startsWith(ROOT) && !d.startsWith('.'))); nodeDeps.forEach(d => { bad(`NAVEGADOR: ${r} (desde ${rel(e)}) importa «${d}»`); leaks++; }); continue; }
    bad(`NAVEGADOR: ${rel(e)} alcanza ${r} (código de servidor) → el sitio NO cargaría`); leaks++;
  }
}
if (!leaks) ok(`el navegador (${entries.map(rel).join(', ')}) solo alcanza código seguro para el navegador`);

// 3) Vercel
const vj = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8'));
const apis = readdirSync(join(ROOT, 'api')).filter(f => f.endsWith('.js'));
apis.length <= 12 ? ok(`${apis.length} funciones en /api (límite Hobby: 12)`) : bad(`${apis.length} funciones en /api: el plan Hobby permite 12`);
const inc = JSON.stringify(vj.functions || {});
/data\/\*\*/.test(inc) ? ok('vercel.json: includeFiles incluye data/** (content.json, campaigns.json, help.json… viajan con las funciones)') : bad('vercel.json: falta includeFiles para data/** → readData() fallaría en producción');
for (const a of apis) { const src = readFileSync(join(ROOT, 'api', a), 'utf8'); if (!/export default/.test(src)) bad(`api/${a} no tiene export default`); }
ok('cada función de /api exporta un handler por defecto');
console.log(`\n${n} comprobaciones OK${fail ? `, ${fail} FALLOS` : ''}`);
process.exit(fail ? 1 : 0);
