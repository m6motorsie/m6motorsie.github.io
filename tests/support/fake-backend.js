// An in-memory stand-in for Supabase. The app's config is swapped for one that
// points at a made-up address, so a test can never reach the real database.
import { randomUUID } from 'node:crypto';

export const FAKE_URL = 'https://fake-backend.test';
export const PASSWORD = 'test-password';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };

const CONFIG = `
export const SUPABASE_URL = '${FAKE_URL}';
export const SUPABASE_ANON_KEY = 'fake-anon-key';
export const LOGIN_DOMAIN = 'm6.local';
export const VAPID_PUBLIC_KEY = '';
`;

const CONTROL = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns', 'or', 'and']);
const text = v => (v === null || v === undefined ? 'null' : String(v));

// The PostgREST filters the app uses: ?id=eq.1, ?fixed_at=is.null, ?updated_at=gt.…
function matches(row, params) {
  for (const [col, expr] of params) {
    if (CONTROL.has(col)) continue;
    let [, not, op, value] = expr.match(/^(not\.)?([a-z]+)\.(.*)$/s) ?? [];
    const cell = row[col];
    let ok;
    if (op === 'eq') ok = cell !== null && cell !== undefined && text(cell) === value;
    else if (op === 'neq') ok = text(cell) !== value;
    else if (op === 'is') ok = text(cell) === value;
    else if (op === 'gt') ok = cell > value;
    else if (op === 'gte') ok = cell >= value;
    else if (op === 'lt') ok = cell < value;
    else if (op === 'lte') ok = cell <= value;
    else if (op === 'in') ok = value.slice(1, -1).split(',').map(x => x.replace(/^"|"$/g, '')).includes(text(cell));
    else throw new Error(`fake backend: filter not supported: ${col}=${expr}`);
    if (not ? ok : !ok) return false;
  }
  return true;
}

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');

export class FakeBackend {
  constructor({ profiles = [], vehicles = [] } = {}) {
    this.tables = { profiles, vehicles };
    this.user = null;
    this.writes = [];          // every insert / update / delete the app sent
    this.escaped = [];         // requests to anywhere unexpected (must stay empty)
    this.failNext = null;      // { method, table, message } → answer the next one with an error
  }

  rows(table) { return (this.tables[table] ??= []); }

  async attach(page) {
    // Anything not served below is stopped (fonts etc. are simply left out)
    await page.route(/^https?:\/\/(?!localhost)/, route => {
      const url = route.request().url();
      if (/^https:\/\/cdn\.jsdelivr\.net\//.test(url)) return route.continue();
      if (!/^https:\/\/fonts\./.test(url)) this.escaped.push(url);
      return route.abort();
    });
    await page.route('**/config.js', route => route.fulfill({ contentType: 'text/javascript', body: CONFIG }));
    await page.route(`${FAKE_URL}/**`, route => this.handle(route));
    await page.routeWebSocket(/fake-backend\.test/, () => {});  // live updates: connected, but silent
  }

  json(route, status, body, headers = {}) {
    return route.fulfill({ status, headers: { ...CORS, ...headers }, contentType: 'application/json', body: body === null ? '' : JSON.stringify(body) });
  }

  handle(route) {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const url = new URL(req.url());
    if (url.pathname.startsWith('/auth/v1/')) return this.auth(route, url);
    if (url.pathname.startsWith('/rest/v1/rpc/')) return this.json(route, 200, []);
    if (url.pathname.startsWith('/rest/v1/')) return this.rest(route, req, url);
    return this.json(route, 200, []);
  }

  auth(route, url) {
    const user = p => ({ id: p.id, aud: 'authenticated', role: 'authenticated', email: p.email, app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' });
    if (url.pathname.endsWith('/token')) {
      const { email, password } = route.request().postDataJSON() ?? {};
      const p = this.rows('profiles').find(x => x.email === email);
      if (!p || password !== PASSWORD) {
        return this.json(route, 400, { code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
      }
      this.user = p;
      const exp = Math.floor(Date.now() / 1000) + 3600;
      return this.json(route, 200, {
        access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: p.id, exp, role: 'authenticated' })}.c2ln`,
        token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'fake-refresh', user: user(p),
      });
    }
    if (url.pathname.endsWith('/logout')) { this.user = null; return this.json(route, 204, null); }
    return this.json(route, 200, this.user ? user(this.user) : {});
  }

  rest(route, req, url) {
    const table = url.pathname.split('/').pop();
    const method = req.method();
    if (this.failNext?.method === method && this.failNext.table === table) {
      const { message } = this.failNext;
      this.failNext = null;
      return this.json(route, 400, { code: 'P0001', message, details: null, hint: null });
    }
    const rows = this.rows(table);
    const now = new Date().toISOString();
    let result;
    if (method === 'GET' || method === 'HEAD') {
      result = rows.filter(r => matches(r, url.searchParams));
    } else if (method === 'POST') {
      const body = req.postDataJSON();
      result = (Array.isArray(body) ? body : [body]).map(b => ({ id: randomUUID(), created_at: now, updated_at: now, ...b }));
      if (table === 'vehicles') result = result.map(r => ({ ...r, sold_at: r.status === 'in_prep' ? now : null }));
      rows.push(...result);
      this.writes.push({ method, table, body });
    } else if (method === 'PATCH') {
      const body = req.postDataJSON();
      result = rows.filter(r => matches(r, url.searchParams));
      for (const r of result) this.update(table, r, body, now);
      this.writes.push({ method, table, body });
    } else if (method === 'DELETE') {
      result = rows.filter(r => matches(r, url.searchParams));
      this.tables[table] = rows.filter(r => !result.includes(r));
      this.writes.push({ method, table });
    }
    if (/vnd\.pgrst\.object/.test(req.headers().accept ?? '')) {
      return result.length === 1 ? this.json(route, 200, result[0])
        : this.json(route, 406, { code: 'PGRST116', message: 'Cannot coerce the result to a single JSON object', details: `The result contains ${result.length} rows`, hint: null });
    }
    return this.json(route, method === 'POST' ? 201 : 200, result, { 'content-range': `0-${Math.max(result.length - 1, 0)}/${result.length}` });
  }

  // What the database triggers do in production: stamp who / when on each job
  update(table, row, patch, now) {
    if (table === 'vehicles') {
      for (const [k, state] of Object.entries(patch)) {
        const key = k.match(/^(.+)_state$/)?.[1];
        if (!key || !['first', 'polish', 'full', 'bodykit', 'smart'].includes(key) || row[k] === state) continue;
        row[`${key}_by`] = state === 'pending' ? null : this.user.id;
        row[`${key}_done_at`] = state === 'done' ? now : null;
      }
      if (patch.status === 'in_prep' && row.status === 'stock') row.sold_at = now;
    }
    Object.assign(row, patch, { updated_at: now });
    if (table === 'vehicles') {
      row.done_at = row.services.length && row.services.every(k => row[`${k}_state`] === 'done') ? now : null;
    }
  }
}
