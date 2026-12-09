// d1mock.mjs — Simula la REST de Cloudflare D1 sobre node:sqlite (mismo motor SQLite que D1).
// Exige el contrato documentado: params SOLO como string. Si el código manda un número/null, la "API" responde 400.
import { DatabaseSync } from 'node:sqlite';

export function installD1({ onOther } = {}) {
  const db = new DatabaseSync(':memory:');
  const calls = [];
  let down = false;
  const realFetch = globalThis.fetch;
  const jres = (status, body) => ({ ok: status < 400, status, json: async () => body, headers: new Map() });
  const exec = (sql, params = []) => {
    if (params.some(p => typeof p !== 'string')) throw new Error('CONTRATO: D1 REST documenta params como string[]');
    const st = db.prepare(sql);
    if (/^\s*(select|with|pragma)/i.test(sql)) return { results: st.all(...params), success: true, meta: {} };
    const r = st.run(...params);
    return { results: [], success: true, meta: { changes: r.changes, last_row_id: Number(r.lastInsertRowid) } };
  };
  globalThis.fetch = async (url, opts = {}) => {
    url = String(url);
    const m = /\/accounts\/([^/]+)\/d1\/database\/([^/]+)\/query$/.exec(url);
    if (!m) return onOther ? onOther(url, opts) : realFetch(url, opts);
    calls.push({ url, opts });
    if (down) return jres(500, { success: false, errors: [{ code: 7500, message: 'D1 internal error' }] });
    if (opts.headers.Authorization !== 'Bearer d1tok') return jres(403, { success: false, errors: [{ code: 10000, message: 'Authentication error' }] });
    const body = JSON.parse(opts.body);
    try {
      let result;
      if (body.batch) {
        db.exec('BEGIN');
        try { result = body.batch.map(s => exec(s.sql, s.params)); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
      } else result = [exec(body.sql, body.params)];
      return jres(200, { success: true, errors: [], messages: [], result });
    } catch (e) {
      return jres(400, { success: false, errors: [{ code: 7500, message: e.message }] });
    }
  };
  return { db, calls, setDown: v => { down = v; }, restore: () => { globalThis.fetch = realFetch; } };
}

export const ENV = { CLOUDFLARE_ACCOUNT_ID: 'acc1', CLOUDFLARE_D1_DATABASE_ID: 'db1', CLOUDFLARE_D1_TOKEN: 'd1tok', ADMIN_PASSWORD: 'taller-seguro-2026' };
