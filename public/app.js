import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY, LOGIN_DOMAIN, VAPID_PUBLIC_KEY } from './config.js';

// ---------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------
// Shown in the help sheet, so anyone can check their phone has the latest app.
// Keep in step with the ?v= in index.html.
const APP_VERSION = '183';
const BUCKET = 'vehicle-photos';
const PURGE_DAYS = 30;

// Keys are stored in the database; labels can change freely. Anyone on staff
// can mark any service (who/when is recorded by the database).
const SERVICES = [
  { key: 'first',      label: 'First Clean / Tar Remove' },
  { key: 'polish',     label: 'Polish / Compound' },
  { key: 'full',       label: 'Full Valet' },
  // Asked for by a manager on the cars that get one (not part of "All"); Dmytro does it (040_*.sql)
  { key: 'bodykit',    label: 'Body kit', optional: true },
  // Asked for by the sales managers like Polish (its own list); Andrej does it (054_*.sql)
  { key: 'smart',      label: 'Smart Repair', optional: true },
];
// No longer offered as job bubbles (the Bodyshop tab and the work log took
// them over); kept only to name old records.
const RETIRED_SERVICES = [
  { key: 'decrome',    label: 'Window Tint / Dechrome' },
  { key: 'windscreen', label: 'Windscreen' },
  { key: 'repair',     label: 'Repair / Body Shop' },
];
// The washing / valet jobs ("All" in the car form)
const CLEANING = SERVICES.filter(s => !s.optional);
const SERVICE = Object.fromEntries([...SERVICES, ...RETIRED_SERVICES].map(s => [s.key, s]));
const NEXT_STATE = { pending: 'doing', doing: 'done', done: 'pending' };

const COLOURS = [
  ['White', '#ffffff'], ['Black', '#111111'], ['Carbon Black', '#1c2230'], ['Grey', '#8a8f98'], ['Brooklyn Grey', '#8c949b'], ['Silver', '#c9ccd1'],
  ['Navy', '#1f2f5c'], ['Gold', '#c8a24a'],
  ['Blue', '#2f5fd0'], ['Red', '#c9302c'], ['Green', '#2e8b57'], ['Beige', '#d8c8a8'],
  ['Brown', '#7a4e2d'], ['Orange', '#f08a24'], ['Yellow', '#f2c230'],
];
const COLOUR_HEX = Object.fromEntries(COLOURS.map(([n, h]) => [n.toLowerCase(), h]));

// Tabs are views, not the database status (see tabOf): the DB status
// 'in_prep' means "sold, not delivered yet".
const TAB_TITLE = { viewing: 'Viewings', refresh: 'Refresh', stock: 'Stock', in_prep: 'In prep', polish: 'Polish', smart: 'Smart repair', sold: 'Deliveries', bodyshop: 'Bodyshop', dent: 'Dent', issues: 'Issues', loan: 'Loan', trade: 'Trade', delivered: 'Delivered' };

const ICON = {
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  team: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><circle cx="17" cy="9" r="2.8"/><path d="M16.5 14.6c2.6.2 4.4 2 5 4.9"/></svg>',
  doe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="m9 13 2 2 4-4"/></svg>',
  euro: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 7.5A6.5 6.5 0 1 0 18 16.5"/><path d="M4 10h9M4 14h9"/></svg>',
  box: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg>',
  help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.6-3 4.5"/><circle cx="12" cy="18" r=".6" fill="currentColor"/></svg>',
  report: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5A1.5 1.5 0 0 1 4.5 7h2.3l1.6-2.2h7.2L17.2 7h2.3A1.5 1.5 0 0 1 21 8.5v10a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/><circle cx="12" cy="13" r="3.8"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>',
  // Car silhouette shown where a car has no photo yet
  car: '<svg viewBox="0 0 64 40" fill="currentColor" aria-hidden="true"><path d="M13 28a5 5 0 1 0 10 0 5 5 0 0 0-10 0zm28 0a5 5 0 1 0 10 0 5 5 0 0 0-10 0z" opacity=".9"/><path d="M8.5 27.5C5 27.3 3 25.8 3 23.2v-3.4c0-2 1.3-3.4 3.4-3.9l7.8-1.9 7.2-6.3C23.5 5.9 26 5 29 5h8.6c2.7 0 5 1 6.9 2.9l6.1 6.3 5.6 1.2c2.6.6 4.3 2.6 4.3 5.3v2.9c0 2.4-1.7 3.8-4.6 3.9h-1.2a7 7 0 0 0-13.4 0H23.6a7 7 0 0 0-13.4 0zM24.6 14.4h10.2V8.6h-5.3c-1.9 0-3.4.6-4.8 1.8l-4.6 4zm13.9 0h9.7l-4.4-4.5c-1.2-1.2-2.8-1.9-4.6-1.9h-.7z" opacity=".55"/></svg>',
  // Play button on a screen: training videos
  video: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="5" width="19" height="14" rx="3.5"/><path d="M10 9.2v5.6l4.8-2.8z" fill="currentColor"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>',
  // Four tiles: the Overview (the company at a glance)
  overview: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7.5" height="9" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="5.5" rx="1.5"/><rect x="13.5" y="11.5" width="7.5" height="9.5" rx="1.5"/><rect x="3" y="15" width="7.5" height="6" rx="1.5"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};

// ---------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clean = v => String(v ?? '').trim();
const plate = v => clean(v).toUpperCase().replace(/\s+/g, ' ');
const norm = v => String(v ?? '').toLowerCase().replace(/[\s-]/g, '');
// Same plate whatever the spaces / dashes / case: "221-D-20541" = "221d20541"
const plateKey = v => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// Reading a plate: tidy it and tell the year it was first registered.
//   Irish: YY[1|2]-CC-N  (since 2013 the digit after the year is the half: 1 = Jan–Jun, 2 = Jul–Dec)
//   UK:    AA00 AAA      (the two digits: 24 = Mar 2024, 74 = Sep 2024)
const IRISH_COUNTIES = new Set(['C', 'CE', 'CN', 'CW', 'D', 'DL', 'G', 'KE', 'KK', 'KY', 'L', 'LD', 'LH', 'LK', 'LM',
  'LS', 'MH', 'MN', 'MO', 'OY', 'RN', 'SO', 'T', 'TN', 'TS', 'W', 'WD', 'WH', 'WX', 'WW']);
function plateInfo(raw) {
  const p = plateKey(raw);
  let m = p.match(/^(\d{2})([12]?)([A-Z]{1,2})(\d{1,6})$/);
  if (m && IRISH_COUNTIES.has(m[3])) {
    const year = 2000 + Number(m[1]);
    if (year > new Date().getFullYear() + 1) return null;
    const half = m[2] ? (m[2] === '1' ? 'Jan–Jun' : 'Jul–Dec') : '';
    return { kind: 'ie', text: `${m[1]}${m[2]}-${m[3]}-${m[4]}`, year, when: `${half ? `${half} ` : ''}${year}` };
  }
  m = p.match(/^([A-Z]{2})(\d{2})([A-Z]{3})$/);
  if (m) {
    const n = Number(m[2]);
    if (!n) return null;
    const year = 2000 + (n >= 50 ? n - 50 : n);
    return { kind: 'uk', text: `${m[1]}${m[2]} ${m[3]}`, year, when: `${n >= 50 ? 'Sep' : 'Mar'} ${year}` };
  }
  return null;
}

// Another car (not delivered) already in the app with one of these plates
function samePlateCar(regs, exceptId) {
  const keys = regs.map(plateKey).filter(Boolean);
  if (!keys.length) return null;
  return [...S.vehicles.values()].find(x => x.id !== exceptId && x.status !== 'delivered'
    && [x.reg_ie, x.reg_imp].some(r => keys.includes(plateKey(r)))) ?? null;
}

function fmtDate(ts, withTime = true) {
  if (!ts) return '';
  const d = new Date(ts);
  const date = d.toLocaleDateString('en-IE', { day: 'numeric', month: 'short' });
  return withTime ? `${date} ${d.toLocaleTimeString('en-IE', { hour: '2-digit', minute: '2-digit' })}` : date;
}

// Delivery dates are plain 'YYYY-MM-DD' strings in local time.
function dayDiff(dateStr) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return Math.round((new Date(`${dateStr}T00:00`) - today) / 864e5);
}

function dayName(dateStr) {
  const diff = dayDiff(dateStr);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  return new Date(`${dateStr}T00:00`).toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', month: 'short' });
}

// A sold car's delivery day was changed in the last 3 days (055_*.sql): "📅 MOVED" on the card
const MOVED_DAYS = 3;
const deliveryMoved = v => !!v.delivery_moved_at && v.status === 'in_prep'
  && Date.now() - new Date(v.delivery_moved_at).getTime() < MOVED_DAYS * 86400000;
const plainDay = d => new Date(`${d}T00:00`).toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', month: 'short' });

// "Today · 5PM", "Fri 2 Oct", or the old free-text day for older records.
function deliveryLabel(v) {
  const day = v.delivery_date ? dayName(v.delivery_date) : clean(v.delivery_day);
  return [day, clean(v.delivery_time)].filter(Boolean).join(' · ');
}

// "Ana Paula" → "ana.paula@m6.local". A full email (contains @) is used as-is.
function loginEmail(input) {
  const v = clean(input).toLowerCase();
  if (v.includes('@')) return v;
  const slug = v.normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '');
  return `${slug}@${LOGIN_DOMAIN}`;
}

function loginName(email) {
  return email?.endsWith(`@${LOGIN_DOMAIN}`) ? email.slice(0, -LOGIN_DOMAIN.length - 1) : email;
}

function initials(name) {
  return clean(name).split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() ?? '').join('') || '?';
}

function toast(message, { error = false, action = null, ms = 3500 } = {}) {
  const el = document.createElement('div');
  el.className = 'toast' + (error ? ' error' : '');
  el.innerHTML = `<span>${esc(message)}</span>`;
  if (action) {
    const b = document.createElement('button');
    b.textContent = action.label;
    b.onclick = () => { el.remove(); action.run(); };
    el.append(b);
  }
  $('#toasts').append(el);
  setTimeout(() => el.remove(), action ? Math.max(ms, 6000) : ms);
}

function errorText(err) {
  const msg = err?.message || String(err);
  if (/^This job belongs to/.test(msg)) return msg;
  if (err?.code === '42501' || /row-level security|not allowed/i.test(msg)) return 'You don’t have permission to do that.';
  if (/plate_required/.test(msg)) return 'Enter at least one registration.';
  if (/duplicate_plate/.test(msg)) return msg.replace(/^.*duplicate_plate:\s*/, '');
  return msg;
}

// Destructive buttons need a second tap within 3s.
function confirmTap(btn, label = 'Tap again to confirm') {
  if (btn.dataset.armed) {
    clearTimeout(+btn.dataset.armed);
    delete btn.dataset.armed;
    return true;
  }
  const original = btn.innerHTML;
  btn.classList.add('armed');
  btn.textContent = label;
  btn.dataset.armed = setTimeout(() => {
    delete btn.dataset.armed;
    btn.classList.remove('armed');
    btn.innerHTML = original;
  }, 3000);
  return false;
}

// Resize to JPEG. The bitmap and canvas are freed straight away: phones (iPhone
// above all) close the app if decoded photos pile up in memory.
async function compressImage(file, maxSide = 1400, quality = 0.82) {
  let bmp = null;
  const canvas = document.createElement('canvas');
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close(); bmp = null;
    return await new Promise(res => canvas.toBlob(b => res(b || file), 'image/jpeg', quality));
  } catch {
    return file;
  } finally {
    bmp?.close();
    canvas.width = canvas.height = 0;
  }
}

// ---------------------------------------------------------------------
// State
// ---------------------------------------------------------------------
const S = {
  session: null,
  me: null,                 // current user's profile
  profiles: new Map(),      // id → profile
  vehicles: new Map(),      // id → row
  photoUrls: new Map(),     // storage path → signed URL of the full photo (only when opened)
  thumbUrls: new Map(),     // storage path → signed URL of its small thumbnail (cards, pickers)
  noThumb: new Set(),       // photos that don't have a thumbnail yet (one gets made)
  tab: 'sold',
  view: 'main',
  search: '',
  channel: null,
  supplies: [],
  suppliesReady: false,
  mats: [],                 // sets of mats on the shelf (051_*.sql)
  matsReady: false,
  myMonth: null,            // my finished jobs this month (show_count), or null
  issues: new Map(),        // vehicle id → open issues (024_*.sql)
  issuesReady: false,
  workLog: new Map(),       // vehicle id → work done, newest first (025_*.sql)
  workLogReady: false,
  online: new Set(),        // ids of people with the app open right now (presence)
  trades: [],               // trade cars: part-exchanges sold on to the trade (041_*.sql)
  tradeOffers: new Map(),   // trade id → offers, best first
  tradeWash: [],            // trade cars the sales team asked to be washed (refresh people, 045_*.sql)
  tradeReady: false,
};

const configured = !SUPABASE_URL.includes('YOUR-') && !SUPABASE_ANON_KEY.includes('YOUR-');
// "Keep me signed in": the session lives in localStorage (survives closing the
// browser) when ticked, otherwise in sessionStorage (gone when the browser closes).
const REMEMBER_KEY = 'm6.remember';
const LOGIN_KEY = 'm6.login';
const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { value == null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch {} },
};
const authStorage = {
  area() {
    try { return store.get(REMEMBER_KEY) === '0' ? sessionStorage : localStorage; } catch { return null; }
  },
  getItem(key) { try { return this.area()?.getItem(key) ?? null; } catch { return null; } },
  setItem(key, value) { try { this.area()?.setItem(key, value); } catch {} },
  removeItem(key) {
    try { localStorage.removeItem(key); } catch {}
    try { sessionStorage.removeItem(key); } catch {}
  },
};

const sb = configured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { storage: authStorage, persistSession: true, autoRefreshToken: true } })
  : null;

const isAdmin = () => !!S.me?.is_admin;
// The Team screen is for the system admin (029_*.sql); until that runs, any admin
const canManageTeam = () => (S.me && 'system_admin' in S.me ? !!S.me.system_admin : isAdmin());
const nameOf = id => S.profiles.get(id)?.display_name || 'Someone';

// ---------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------
async function loadAll() {
  const [p, v] = await Promise.all([
    sb.from('profiles').select('*'),
    sb.from('vehicles').select('*'),
  ]);
  const err = p.error || v.error;
  if (err) throw err;

  S.profiles = new Map(p.data.map(x => [x.id, x]));
  S.me = S.profiles.get(S.session.user.id) ?? null;
  S.vehicles = new Map(v.data.map(x => [x.id, withJobs(x)]));
  S.syncedAt = syncMark();
  await Promise.all([refreshPhotoUrls(), loadSupplies(), loadMats(), loadMyMonth(), loadIssues(), loadWorkLog(), loadTrades().then(refreshPhotoUrls), loadDoe(), loadDentHist()]);
}

// Trade cars (managers + sales only; others get nothing back). Finished ones
// (collected and paid) stay 30 days. Loaded separately so the app still works
// before 041_*.sql runs.
async function loadTrades() {
  await Promise.all([loadTradeWash(), loadTradeCars()]);
}

// The refresh people's wash list: just the car, no prices (045_*.sql)
async function loadTradeWash() {
  S.tradeWash = canRefresh() ? (await sb.rpc('trade_wash_list')).data ?? [] : [];
}

async function loadTradeCars() {
  if (!canTrade()) { S.tradeReady = false; S.trades = []; return; }
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const [t, o] = await Promise.all([
    sb.from('trade_cars').select('*').neq('status', 'retail')
      .or(`paid_at.is.null,status.neq.collected,updated_at.gte.${since}`).order('created_at'),
    sb.from('trade_offers').select('*').order('amount', { ascending: false }),
  ]);
  S.tradeReady = !t.error;
  S.trades = t.data ?? [];
  S.tradeOffers = new Map();
  for (const x of o.data ?? []) {
    if (!S.tradeOffers.has(x.trade_id)) S.tradeOffers.set(x.trade_id, []);
    S.tradeOffers.get(x.trade_id).push(x);
  }
  for (const list of S.tradeOffers.values()) list.sort((a, b) => Number(b.amount) - Number(a.amount));  // best first
}

// Work done on cars, newest first. Loaded separately so the app still works
// if the table doesn't exist yet.
async function loadWorkLog() {
  const { data, error } = await sb.from('vehicle_work_log').select('*').order('created_at', { ascending: false });
  S.workLogReady = !error;
  S.workLog = new Map();
  for (const w of data ?? []) {
    if (!S.workLog.has(w.vehicle_id)) S.workLog.set(w.vehicle_id, []);
    S.workLog.get(w.vehicle_id).push(w);
  }
}

// Open issues on cars (fixed ones drop off). Loaded separately so the app still
// works if the table doesn't exist yet.
async function loadIssues() {
  const { data, error } = await sb.from('vehicle_issues').select('*').is('fixed_at', null).order('created_at');
  S.issuesReady = !error;
  S.issues = new Map();
  for (const i of data ?? []) {
    if (!S.issues.has(i.vehicle_id)) S.issues.set(i.vehicle_id, []);
    S.issues.get(i.vehicle_id).push(i);
  }
}

// Mats on the shelf (taken ones drop off). Loaded separately so the app still
// works before 051_*.sql runs.
async function loadMats() {
  const { data, error } = await sb.from('mat_stock').select('*').is('used_at', null).order('added_at');
  S.matsReady = !error;
  S.mats = data ?? [];
}

// Supplies requested by the team. Loaded separately so the app still works
// if the supplies table doesn't exist yet.
async function loadSupplies() {
  const since = new Date(Date.now() - 14 * 864e5).toISOString();
  const { data, error } = await sb.from('supplies').select('*')
    .or(`status.neq.done,updated_at.gte.${since}`).order('requested_at');
  S.supplies = error ? [] : data;
  S.suppliesReady = !error;
}

// ---------------------------------------------------------------------
// Photos — kept light on data (Supabase's free plan counts every download):
// cards show a small thumbnail (thumbs/<path>, ~15 KB), the full photo is only
// fetched when someone opens it, and signed links are reused for days so the
// phone's cache can do its job. Photos from before thumbnails existed get one
// made the first time they're shown.
// ---------------------------------------------------------------------
const THUMB_DIR = 'thumbs/';
const SIGN_SECONDS = 7 * 24 * 60 * 60;
const LINKS_KEY = 'm6.signedLinks';
const savedLinks = (() => { try { return JSON.parse(localStorage.getItem(LINKS_KEY) || '{}'); } catch { return {}; } })();
const keepLink = (key, url) => {
  savedLinks[key] = { u: url, e: Date.now() + (SIGN_SECONDS - 3600) * 1000 };
  try { localStorage.setItem(LINKS_KEY, JSON.stringify(savedLinks)); } catch {}
};
const savedLink = key => { const x = savedLinks[key]; return x && x.e > Date.now() ? x.u : null; };

// Signed links for paths, reusing saved ones; returns { path: url } (missing files left out)
async function signLinks(paths) {
  const out = {}, need = [];
  for (const p of new Set(paths)) { const u = savedLink(p); u ? (out[p] = u) : need.push(p); }
  if (need.length) {
    const { data } = await sb.storage.from(BUCKET).createSignedUrls(need, SIGN_SECONDS);
    for (const item of data ?? []) if (item.signedUrl && !item.error) { out[item.path] = item.signedUrl; keepLink(item.path, item.signedUrl); }
  }
  return out;
}

async function refreshPhotoUrls() {
  const paths = [...new Set([...S.vehicles.values()].flatMap(v => [v.photo_path, ...(inDent(v) ? v.dent_photos ?? [] : [])])
    .concat(S.trades.map(t => t.photo_path), S.tradeWash.map(t => t.photo_path)).filter(Boolean))]
    .filter(p => !S.thumbUrls.has(p) && !S.noThumb.has(p));
  if (!paths.length) return;
  const thumbs = await signLinks(paths.map(p => THUMB_DIR + p));
  const without = [];
  for (const p of paths) thumbs[THUMB_DIR + p] ? S.thumbUrls.set(p, thumbs[THUMB_DIR + p]) : without.push(p);
  if (!without.length) return;
  // No thumbnail yet: show the full photo for now (a manager's app makes the thumbnail)
  without.forEach(p => S.noThumb.add(p));
  const full = await signLinks(without);
  for (const p of without) if (full[p]) S.photoUrls.set(p, full[p]);
  if (isAdmin()) without.forEach(queueThumb);  // one manager's phone makes them, not everyone's
}

// The small picture for a card / picker (falls back to the full photo meanwhile)
const photoSrc = path => (path ? S.thumbUrls.get(path) ?? S.photoUrls.get(path) ?? null : null);

// The full photo, fetched only when someone opens it
async function fullPhotoUrl(path) {
  if (!S.photoUrls.has(path)) { const l = await signLinks([path]); if (l[path]) S.photoUrls.set(path, l[path]); }
  return S.photoUrls.get(path) ?? null;
}

// Make missing thumbnails one at a time, in the background
const thumbQueue = [];
let thumbBusy = false;
function queueThumb(path) {
  if (!thumbQueue.includes(path)) thumbQueue.push(path);
  if (!thumbBusy) runThumbs();
}
// A few at a time, gently: some per app session, with pauses, starting after
// the app has settled — the rest are made the next times the app is opened.
const THUMBS_PER_SESSION = 12;
let thumbsMade = 0;
async function runThumbs() {
  thumbBusy = true;
  await new Promise(r => setTimeout(r, 8000));
  while (thumbQueue.length && thumbsMade < THUMBS_PER_SESSION) {
    const path = thumbQueue.shift();
    thumbsMade++;
    await new Promise(r => setTimeout(r, 1500));
    try {
      const { data: blob, error } = await sb.storage.from(BUCKET).download(path);
      if (error || !blob) continue;
      const small = await compressImage(blob, 320, 0.72);
      if (small === blob || small.size >= blob.size) continue;  // couldn't shrink it: don't store a big copy
      await sb.storage.from(BUCKET).upload(THUMB_DIR + path, small, { contentType: 'image/jpeg', cacheControl: '2592000' });
      // (someone else may have made it first — either way it exists now)
      const l = await signLinks([THUMB_DIR + path]);
      if (l[THUMB_DIR + path]) { S.thumbUrls.set(path, l[THUMB_DIR + path]); S.noThumb.delete(path); }
    } catch { /* try again next time the app opens */ }
  }
  thumbBusy = false;
  renderAll();
}

// A job column a row doesn't have reads as "to do"
function withJobs(row) {
  for (const s of SERVICES) row[`${s.key}_state`] ??= 'pending';
  return row;
}

function upsertLocal(row) {
  S.vehicles.set(row.id, withJobs(row));
}

let renderQueued = false;
function queueRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(async () => {
    renderQueued = false;
    await refreshPhotoUrls();
    renderAll();
  });
}

function subscribe() {
  sb.getChannels().forEach(ch => sb.removeChannel(ch));
  const ch = sb.channel(`prep-${Date.now()}`);
  // (only once 051_*.sql has run — a table that doesn't exist yet would break the channel)
  if (S.matsReady) ch.on('postgres_changes', { event: '*', schema: 'public', table: 'mat_stock' }, async () => {
    await loadMats();
    renderAll();
    if ($('#issueSheet')) drawMatsHint();
  });
  S.channel = ch
    .on('postgres_changes', { event: '*', schema: 'public', table: 'vehicles' }, payload => {
      if (payload.eventType === 'DELETE') S.vehicles.delete(payload.old.id);
      else upsertLocal(payload.new);
      queueRender();
      queueMyMonth();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'supplies' }, async () => {
      await loadSupplies();
      renderAll();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'vehicle_issues' }, async () => {
      await loadIssues();
      renderAll();
      refreshIssueSheet();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'trade_cars' }, async () => {
      await loadTrades(); await refreshPhotoUrls(); renderAll();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'trade_offers' }, async () => {
      await loadTrades(); renderAll();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'vehicle_work_log' }, async () => {
      await loadWorkLog();
      renderAll();
      refreshWorkSheet();
    })
    .subscribe();
  joinPresence();
}

// Who has the app open right now: each app joins one shared presence channel
// under its own user id. Only the Team screen (system admin) shows it.
function joinPresence() {
  if (!S.me) return;
  const ch = sb.channel('m6-online', { config: { presence: { key: S.me.id } } });
  ch.on('presence', { event: 'sync' }, () => {
    S.online = new Set(Object.keys(ch.presenceState?.() ?? {}));
    renderOnline();
    if (S.view === 'team') renderTeam();
  }).subscribe(async status => {
    if (status === 'SUBSCRIBED') await ch.track({ at: new Date().toISOString() });
  });
}

// Header pill for the system admin: "🟢 4 online" (tap → Team screen)
function renderOnline() {
  const pill = $('#onlineBtn');
  pill.hidden = !canManageTeam();
  if (pill.hidden) return;
  const names = [...S.online].map(nameOf).sort();
  pill.innerHTML = `<span class="dot-on"></span>${S.online.size} online`;
  pill.title = names.length ? `Online now: ${names.join(', ')}` : 'Nobody online right now';
}

// "Last seen": stamp my own time when the app opens and every few minutes on screen
async function touchLastSeen() {
  if (!S.me || document.hidden) return;
  try { await sb.rpc('touch_last_seen'); } catch {}
}

const ago = ts => {
  const min = Math.round((Date.now() - new Date(ts)) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : d < 7 ? `${d} days ago` : fmtDate(ts, false);
};

// Draw on a photo (dent photos, v173): a pen to circle the dent so it shows.
// Resolves with the marked photo (a File), or null if cancelled / nothing drawn.
function openMarkup(src, { title = 'Circle the dent', cancel = 'Cancel' } = {}) {
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';  // photos already saved come from Supabase Storage
    img.onerror = () => { toast('Couldn’t open this photo', { error: true }); resolve(null); };
    img.onload = () => {
      const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      const W = Math.round(img.naturalWidth * scale), H = Math.round(img.naturalHeight * scale);
      const box = document.createElement('div');
      box.className = 'markup';
      box.innerHTML = `<div class="markup-bar">
          <button type="button" class="btn small ghost" data-mk="cancel">${esc(cancel)}</button>
          <strong>${esc(title)}</strong>
          <button type="button" class="btn small primary" data-mk="done">✓ Done</button>
        </div>
        <div class="markup-stage"><canvas></canvas></div>
        <div class="markup-tools">
          ${['#ef4444', '#facc15', '#ffffff'].map((c, i) => `<button type="button" class="mk-color${i ? '' : ' on'}" data-mk-color="${c}" style="--c:${c}" aria-label="Pen colour"></button>`).join('')}
          <button type="button" class="btn small ghost" data-mk="undo">↶ Undo</button>
          <button type="button" class="btn small ghost" data-mk="clear">Clear</button>
        </div>
        <p class="markup-hint">Draw round the dent with your finger.</p>`;
      document.body.appendChild(box);
      const cv = box.querySelector('canvas');
      cv.width = W; cv.height = H;
      const ctx = cv.getContext('2d');
      const lw = Math.max(5, Math.round(Math.max(W, H) / 140));
      const strokes = [];
      let color = '#ef4444', cur = null;
      const pen = c => { ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; };
      const drawStroke = st => {
        pen(st.color);
        ctx.beginPath();
        st.pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
        if (st.pts.length === 1) ctx.lineTo(st.pts[0][0] + 0.1, st.pts[0][1]);
        ctx.stroke();
      };
      const redraw = () => { ctx.drawImage(img, 0, 0, W, H); strokes.forEach(drawStroke); };
      redraw();
      const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
      cv.addEventListener('pointerdown', e => {
        e.preventDefault();
        cv.setPointerCapture?.(e.pointerId);
        cur = { color, pts: [pos(e)] };
        strokes.push(cur);
        drawStroke(cur);
      });
      cv.addEventListener('pointermove', e => {
        if (!cur) return;
        const last = cur.pts[cur.pts.length - 1], pt = pos(e);
        cur.pts.push(pt);
        pen(cur.color);
        ctx.beginPath(); ctx.moveTo(...last); ctx.lineTo(...pt); ctx.stroke();
      });
      const end = () => { cur = null; };
      cv.addEventListener('pointerup', end);
      cv.addEventListener('pointercancel', end);
      const close = v => { box.remove(); resolve(v); };
      box.addEventListener('click', e => {
        const c = e.target.closest('[data-mk-color]');
        if (c) { color = c.dataset.mkColor; box.querySelectorAll('.mk-color').forEach(b => b.classList.toggle('on', b === c)); return; }
        const act = e.target.closest('[data-mk]')?.dataset.mk;
        if (act === 'undo') { strokes.pop(); redraw(); }
        if (act === 'clear') { strokes.length = 0; redraw(); }
        if (act === 'cancel') close(null);
        if (act === 'done') {
          if (!strokes.length) return close(null);
          try {
            cv.toBlob(b => close(b ? new File([b], 'dent.jpg', { type: 'image/jpeg' }) : null), 'image/jpeg', 0.9);
          } catch {
            toast('Couldn’t save the drawing on this photo — take it again', { error: true });
            close(null);
          }
        }
      });
    };
    img.src = src;
  });
}

async function uploadPhoto(file) {
  const [blob, small] = await Promise.all([compressImage(file), compressImage(file, 320, 0.72)]);
  const path = `${crypto.randomUUID()}.jpg`;
  const opts = { contentType: 'image/jpeg', cacheControl: '2592000' };  // phones may keep it 30 days
  const { error } = await sb.storage.from(BUCKET).upload(path, blob, opts);
  if (error) throw error;
  await sb.storage.from(BUCKET).upload(THUMB_DIR + path, small, opts);  // card thumbnail
  return path;
}

async function removePhotos(paths) {
  paths = paths.filter(Boolean);
  if (paths.length) await sb.storage.from(BUCKET).remove([...paths, ...paths.map(p => THUMB_DIR + p)]);
}

async function updateVehicle(id, patch) {
  const { data, error } = await sb.from('vehicles').update(patch).eq('id', id).select().single();
  if (error) throw error;
  upsertLocal(data);
  return data;
}

// Change a car only if `field` is still what this screen shows, so a phone that
// hadn't caught up can't take over what someone else just did. Returns the saved
// row, or null: then the card is reloaded and a toast says who got there first.
async function updateIfStill(v, field, patch, byField) {
  const { data, error } = await sb.from('vehicles').update(patch)
    .eq('id', v.id).eq(field, v[field]).select().maybeSingle();
  if (error) throw error;
  if (data) { upsertLocal(data); return data; }
  const { data: fresh } = await sb.from('vehicles').select('*').eq('id', v.id).maybeSingle();
  if (fresh) upsertLocal(fresh);
  renderAll();
  toast(`${nameOf(fresh?.[byField])} already changed this car — nothing done`, { error: true });
  return null;
}

// ---------------------------------------------------------------------
// Screens
// ---------------------------------------------------------------------
function showScreen(name) {
  $('#setupScreen').hidden = name !== 'setup';
  $('#loginScreen').hidden = name !== 'login';
  $('#appScreen').hidden = name !== 'app';
}

function setView(view) {
  S.view = view;
  $('#mainView').hidden = view !== 'main';
  $('#teamView').hidden = view !== 'team';
  $('#reportView').hidden = view !== 'report';
  $('#suppliesView').hidden = view !== 'supplies';
  $('#overviewView').hidden = view !== 'overview';
  $('#costsView').hidden = view !== 'costs';
  $('#doeView').hidden = view !== 'doe';
  $('#backBtn').hidden = view === 'main';
  $('#viewTitle').textContent = { main: 'Dealer system', team: 'Team', report: 'Pay report', supplies: 'Supplies', overview: 'Overview', costs: 'Valet shed costs', doe: 'DOE / NCT' }[view];
  window.scrollTo(0, 0);
  if (view === 'overview') { renderOverview(); loadOverviewData(true); }
  if (view === 'team') renderTeam();
  if (view === 'report') renderReport();
  if (view === 'supplies') renderSupplies();
  if (view === 'costs') { renderCosts(); loadCosts(); }
  if (view === 'doe') { renderDoe(); loadDoe(); }
}

// The sales managers (Alan, Eanna, Derek: Sales switch) get the sales side —
// Mark sold, Loan, the Trade and Delivered tabs; the system admin sees those
// tabs too. Bart (admin, no Sales) doesn't.
const salesManager = () => isAdmin() && canTestdrive();
const seesSalesSide = () => salesManager() || canManageTeam();
// Overview: the sales managers + anyone given the switch (Bart, 058_*.sql)
const seesOverview = () => salesManager() || !!S.me?.see_overview;
// Delivered button: the sales team + anyone given the switch (Bart, 058_*.sql; also in the DB)
const canDeliver = () => canTestdrive() || !!S.me?.can_deliver;

function renderAll() {
  document.body.classList.toggle('is-admin', isAdmin());
  // Training videos: the valet team (a cleaning job ticked), the sold-cars person and the system admin
  $('#trainingBtn').hidden = !(canManageTeam() || canReady() || CLEANING.some(s => (S.me?.services ?? []).includes(s.key)));
  // Overview: the sales managers (Alan, Eanna, Derek) + the Overview switch (Bart)
  $('#overviewBtn').hidden = !seesOverview();
  if (S.view === 'overview' && !seesOverview()) setView('main');
  // DOE / NCT bookings: only people given the switch (Bart) — 058_*.sql
  $('#doeBtn').hidden = !canDoe();
  if (S.view === 'doe' && !canDoe()) setView('main');
  $('#teamBtn').hidden = !canManageTeam();
  // Valet shed costs: only people given the switch on the Team screen (Bart) — 056_*.sql
  $('#costsBtn').hidden = !canShedCosts();
  if (S.view === 'costs' && !canShedCosts()) setView('main');
  renderOnline();
  if (S.view === 'team' && !canManageTeam()) setView('main');
  $('#meBtn').textContent = initials(S.me?.display_name);
  const needed = (S.supplies ?? []).filter(s => s.status === 'needed').length;
  $('#suppliesBadge').textContent = needed || '';
  $('#suppliesBadge').hidden = !needed;
  renderMyMonth();
  renderTabs();
  renderList();
  if (S.view === 'team') renderTeam();
  if (S.view === 'supplies') renderSupplies();
  if (S.view === 'overview') renderOverview();
}

// ---------------------------------------------------------------------
// Main list
// ---------------------------------------------------------------------
// Which tab a car shows in. Delivered is history; Loan takes the car out of
// the normal flow until it comes back; a car with someone working on it (any
// service "doing") is In prep; otherwise it's Deliveries (tab key 'sold') or Stock.
// Dent is NOT a place: it's a written to-do list (dent_since set) — the car
// stays in its own tab and also appears on the Dent list.
const isWorking = v => SERVICES.some(s => v.services.includes(s.key) && v[`${s.key}_state`] === 'doing');
const inDent = v => !!v.dent_since && v.status !== 'delivered';
// Viewings is a list too (like Dent): the car stays in its own tab as well.
// Only today's and later ones: past days come off by themselves at midnight
// (and go on the car's work log, 039_*.sql). Ones just marked done are hidden
// while their Undo is offered.
const viewingsGoing = new Set();
const inViewing = v => !!v.viewing_at && v.status !== 'delivered' && !viewingsGoing.has(v.id)
  && dayDiff(inputDate(new Date(v.viewing_at))) >= 0;
const canRefresh = () => !!S.me?.does_refresh;
// The Viewings tab: the refresh team + the sales team (Glenio, Yann, Alan, Eanna, Derek)
const canSeeViewings = () => !!(S.me?.does_refresh || S.me?.can_testdrive);
// Refresh list (046_*.sql): the sales team and the refresh people put cars on it;
// the refresh people do them. Done ones stay 12 h for the Undo.
const canAskYard = canSeeViewings;
const onYardList = v => 'yard_state' in v && v.status !== 'delivered'
  && (v.yard_state === 'asked' || v.yard_state === 'doing'
    || (v.yard_state === 'done' && Date.now() - new Date(v.yard_at).getTime() < 12 * 3600e3));
// (after 046_*.sql the cars have yard_state)
const yardReady = () => { const first = S.vehicles.values().next().value; return !!first && 'yard_state' in first; };
const yardToDo = v => v.status !== 'delivered' && (v.yard_state === 'asked' || v.yard_state === 'doing');
// The Refresh tab: only the cars put on the yard list (viewings stay on Viewings)
const onRefreshTab = onYardList;
// Test drives: the sales team (profiles.can_testdrive) marks a car out / back
const canTestdrive = () => !!S.me?.can_testdrive;
const onTestdrive = v => !!v.testdrive_since && v.status !== 'delivered';
// The sales team doesn't work on the cars: no + Issue / 🔧 Log buttons for them.
// They still see open issues and the latest log line (tap → history, read-only).
const worksOnCars = () => !canTestdrive() || myServiceKeys().length > 0;
// "Today 15:00", "Tomorrow 10:30", "Fri 9 Oct 11:00"
function viewingLabel(v) {
  const d = new Date(v.viewing_at);
  return `${dayName(inputDate(d))} ${d.toLocaleTimeString('en-IE', { hour: '2-digit', minute: '2-digit' })}`;
}

function tabOf(v) {
  if (v.status === 'delivered') return 'delivered';
  if (v.hold === 'loan') return 'loan';
  if (v.hold === 'bodyshop') return 'bodyshop';
  if (isWorking(v)) return 'in_prep';
  if (v.status === 'in_prep' && !soldOnArrival(v)) return 'sold';
  return 'stock';
}

// A car added already sold ("Already sold" / "Car not in stock") stays at the top
// of Stock (SOLD chip) with the cars to wash until all its jobs are done — In prep
// while someone works on it — and then moves to Deliveries. It also moves as soon
// as the delivery prep starts (Start prep / Ready to go), even if a job bubble was
// never ticked. Cars imported before this existed are left alone.
const SOLD_ON_ARRIVAL_SINCE = Date.parse('2026-09-30T00:00:00Z');
function soldOnArrival(v) {
  const made = Date.parse(v.created_at ?? ''), sold = Date.parse(v.sold_at ?? '');
  return made >= SOLD_ON_ARRIVAL_SINCE && Math.abs(sold - made) < 5000 && !v.done_at
    && (v.ready_state ?? 'pending') === 'pending';
}

const isSold = v => v.status === 'in_prep';
// No job started or done yet on this car (its first wash comes first)
const untouched = v => SERVICES.every(s => (v[`${s.key}_state`] ?? 'pending') === 'pending');
// Stock order: nothing done yet → jobs under way → all done
const workStage = v => (untouched(v) ? 0 : v.services.length && v.done_at ? 2 : 1);
// The car is waiting for one of MY jobs (asked for on it and still to do)
const needsMe = v => myServiceKeys().some(k => v.services.includes(k) && v[`${k}_state`] === 'pending');
// In prep: you see the cars YOU are working on; managers see all
const seesAllInPrep = () => isAdmin();
const workingOnIt = v => SERVICES.some(s => v[`${s.key}_state`] === 'doing' && v[`${s.key}_by`] === S.me?.id);
const onTab = (v, tab) => (tab === 'dent' ? inDent(v) : tab === 'viewing' ? inViewing(v) : tab === 'refresh' ? onRefreshTab(v)
  : tab === 'in_prep' ? tabOf(v) === 'in_prep' && (seesAllInPrep() || workingOnIt(v)) : tabOf(v) === tab);

function renderTabs() {
  const counts = Object.fromEntries(Object.keys(TAB_TITLE).map(t => [t, 0]));
  for (const v of S.vehicles.values()) {
    const tab = tabOf(v);
    if (tab !== 'in_prep' || onTab(v, 'in_prep')) counts[tab]++;
    if (inDent(v)) counts.dent++;
    if (inViewing(v)) counts.viewing++;
    if (yardToDo(v)) counts.refresh++;
  }
  counts.viewing += washToDo().length;
  // Delivered (history) is for managers only
  $('.tabs [data-tab=delivered]').hidden = !seesSalesSide();
  if (S.tab === 'delivered' && !seesSalesSide()) S.tab = 'sold';
  // Viewings and Refresh: the sales team + the refresh people
  $('.tabs [data-tab=viewing]').hidden = !canSeeViewings();
  $('.tabs [data-tab=refresh]').hidden = !canSeeViewings();
  // Mechanic: Deliveries, Stock and Issues (Dent / Bodyshop only if given them)
  $('.tabs [data-tab=loan]').hidden = mechanicOnly();
  $('.tabs [data-tab=dent]').hidden = mechanicOnly() && !canDent();
  $('.tabs [data-tab=bodyshop]').hidden = mechanicOnly() && !canBodyshop();
  if (mechanicOnly() && (S.tab === 'loan' || (S.tab === 'dent' && !canDent()) || (S.tab === 'bodyshop' && !canBodyshop()))) S.tab = 'issues';
  const noPrepTab = !isAdmin() && !myServiceKeys().length;
  $('.tabs [data-tab=in_prep]').hidden = noPrepTab;
  if (S.tab === 'in_prep' && noPrepTab) S.tab = 'sold';
  if (S.tab === 'viewing' && !canSeeViewings()) S.tab = 'sold';
  if (S.tab === 'refresh' && !canSeeViewings()) S.tab = 'sold';
  // Issues list: managers and whoever gets issue alerts (Bart); Polish list: the polish team + sales managers
  const noIssues = !seesIssuesList() || !S.issuesReady;
  $('.tabs [data-tab=issues]').hidden = noIssues;
  if (S.tab === 'issues' && noIssues) S.tab = 'sold';
  counts.issues = openIssueRows().length;
  for (const k of QUEUE_KEYS) {  // Polish / Smart repair lists: their team + the sales managers
    const hide = !seesJobList(k) || ![...S.vehicles.values()].some(v => queueReady(k, v));
    $(`.tabs [data-tab=${k}]`).hidden = hide;
    if (S.tab === k && hide) S.tab = 'sold';
    counts[k] = jobQueue(k).length;
  }
  const noTrade = !canTrade() || !S.tradeReady;
  $('.tabs [data-tab=trade]').hidden = noTrade;
  if (S.tab === 'trade' && noTrade) S.tab = 'sold';
  counts.trade = S.trades.filter(tradeOpen).length;
  for (const b of $$('.tabs button')) {
    b.setAttribute('aria-selected', b.dataset.tab === S.tab);
    $('.count', b).textContent = counts[b.dataset.tab];
  }
  // Red badge on Deliveries: how many of the cars on that tab go out today (overdue included)
  const today = [...S.vehicles.values()].filter(v => dueToday(v) && tabOf(v) === 'sold').length;
  const badge = $('[data-tab=sold] .today');
  badge.hidden = !today;
  badge.textContent = today;
  badge.title = `${today} to deliver today`;
  // Red badge on Stock: sold cars still waiting there (arrived already sold)
  const soldInStock = [...S.vehicles.values()].filter(v => isSold(v) && tabOf(v) === 'stock').length;
  const stockBadge = $('[data-tab=stock] .today');
  stockBadge.hidden = !soldInStock;
  stockBadge.textContent = soldInStock;
  stockBadge.title = `${soldInStock} sold ${soldInStock === 1 ? 'car' : 'cars'} waiting in Stock`;
  // Issues: just the red number with all the open issues (no grey count)
  const openCount = noIssues ? 0 : counts.issues;
  $('[data-tab=issues] .count:not(.today)').hidden = true;
  const issuesBadge = $('[data-tab=issues] .today');
  issuesBadge.hidden = !openCount;
  issuesBadge.textContent = openCount;
  issuesBadge.title = `${openCount} open ${openCount === 1 ? 'issue' : 'issues'}`;
  $('#purgeBtn').hidden = S.tab !== 'delivered';
  const print = $('#printBtn');
  print.hidden = !(isAdmin() || (S.tab === 'issues' && seesIssuesList())) || !['sold', 'dent', 'issues', ...QUEUE_KEYS].includes(S.tab);
  print.textContent = `🖨 Print ${TAB_TITLE[S.tab]?.toLowerCase()} list`;
  const fab = $('#fab');
  // Adding stock is admin-only (also enforced in the database); trade-ins: managers + sales
  fab.hidden = !((S.tab === 'stock' && isAdmin()) || (S.tab === 'trade' && canTrade()) || (S.tab === 'refresh' && canAskYard() && yardReady()));
  fab.innerHTML = `${ICON.plus}<span>${S.tab === 'trade' ? 'Trade-in' : S.tab === 'refresh' ? 'Add cars' : 'New stock'}</span>`;
  $('#photosFab').hidden = S.tab !== 'stock' || !isAdmin();
}

function visibleVehicles() {
  const q = norm(S.search);
  let list = [...S.vehicles.values()].filter(v => onTab(v, S.tab));
  if (q) {
    list = list.filter(v => [v.reg_ie, v.reg_imp, v.make, v.model, v.seller, v.loan_to, `${v.make}${v.model}`]
      .some(f => norm(f).includes(q)));
  }

  const t = x => new Date(x ?? 0).getTime();
  const due = d => d ?? '9999-12-31';
  const sorts = {
    // Sold first, then urgent, then cars waiting for my job, then nothing done → under way → all done
    stock: (a, b) => (isSold(b) - isSold(a)) || (b.urgent - a.urgent) || (needsMe(b) - needsMe(a))
      || (workStage(a) - workStage(b)) || (t(b.created_at) - t(a.created_at)),
    // Sold cars being worked on first (they're the priority), then by delivery date
    in_prep: (a, b) => (isSold(b) - isSold(a)) || (b.urgent - a.urgent) || due(a.delivery_date).localeCompare(due(b.delivery_date)),
    sold: (a, b) => due(a.delivery_date).localeCompare(due(b.delivery_date)) || (b.urgent - a.urgent)
      || clean(a.delivery_time).localeCompare(clean(b.delivery_time)),
    viewing: (a, b) => t(a.viewing_at) - t(b.viewing_at),
    dent: (a, b) => due(a.dent_date).localeCompare(due(b.dent_date)) || (isSold(b) - isSold(a)) || (t(a.dent_since) - t(b.dent_since)),
    loan: (a, b) => due(a.loan_due).localeCompare(due(b.loan_due)),
    bodyshop: (a, b) => due(a.body_due).localeCompare(due(b.body_due)),
    delivered: (a, b) => t(b.delivered_at) - t(a.delivered_at),
  };
  return list.sort(sorts[S.tab]);
}

function plateHTML(v) {
  const out = [];
  if (clean(v.reg_ie)) out.push(`<span class="plate"><span class="band">IRL</span><span class="reg">${esc(v.reg_ie)}</span></span>`);
  if (clean(v.reg_imp)) out.push(`<span class="plate imp"><span class="band">IMP</span><span class="reg">${esc(v.reg_imp)}</span></span>`);
  return `<div class="plates">${out.join('')}</div>`;
}

function colourHTML(color) {
  if (!clean(color)) return '';
  const hex = COLOUR_HEX[clean(color).toLowerCase()];
  return `<span class="colour">${hex ? `<span class="dot" style="background:${hex}"></span>` : ''}${esc(color)}</span>`;
}

// Which service buttons this person gets on the cards: the jobs ticked for
// them on the Team screen (admins too). With nothing ticked (managers, the
// sold-cars person) they get a read-only summary instead (jobStatusHTML).
function myServiceKeys() {
  return S.me?.services ?? [];
}

// For people with no jobs ticked (managers, the sold-cars person): a small,
// read-only line of where each job on the car stands — nothing to tap.
function jobStatusHTML(v) {
  const keys = SERVICES.map(s => s.key).filter(k => v.services.includes(k) || v[`${k}_state`] !== 'pending');
  if (!keys.length) return '';
  return `<div class="job-status">${keys.map(k => {
    const st = v[`${k}_state`];
    const mark = { done: '✓', doing: '◐', pending: '○' }[st];
    const who = st === 'pending' ? '' : ` <em>${esc(nameOf(v[`${k}_by`]))}</em>`;
    return `<span class="js ${st}">${mark} ${esc(SERVICE[k].label)}${who}</span>`;
  }).join('')}</div>`;
}

// About the jobs this person has no button for: who is working on one right
// now (so you can see who has the car), then which are done / still to do, e.g.
// "◐ Lucas — Polish / Compound" / "Other jobs: ✓ Full Valet · ○ First Clean / Tar Remove"
// (named, not counted, since v172: Andrej needs to see if the Full Valet is done)
function otherJobsHTML(v) {
  const hidden = SERVICES.map(s => s.key).filter(k => !myServiceKeys().includes(k)
    && (v.services.includes(k) || v[`${k}_state`] !== 'pending'));
  if (!hidden.length) return '';
  const doing = hidden.filter(k => v[`${k}_state`] === 'doing')
    .map(k => `<div class="other-doing"><span class="ring half"></span> <strong>${esc(nameOf(v[`${k}_by`]))}</strong> — ${esc(SERVICE[k].label)}</div>`);
  const named = st => hidden.filter(k => v[`${k}_state`] === st)
    .map(k => `<span class="oj ${st}">${st === 'done' ? '✓' : '○'} ${esc(SERVICE[k].label)}</span>`);
  const parts = [...named('done'), ...named('pending')];
  const label = myServiceKeys().length ? 'Other jobs' : 'Jobs';
  return doing.join('') + (parts.length ? `<div class="other-jobs">${label}: ${parts.join(' · ')}</div>` : '');
}

// A service this car wasn't asked for (and nobody has touched): shown faded
// with "+"; tapping it adds it to the car and starts it.
const isExtra = (v, key) => !v.services.includes(key) && v[`${key}_state`] === 'pending';

// Problems noted on a car until someone marks them fixed
const ISSUE_KINDS = {
  mats:     { label: 'Mats missing',          icon: '🟫', hint: 'e.g. front and rear mats' },
  wheels:   { label: 'Wheels / alloys',       icon: '🛞', hint: 'e.g. front left alloy scuffed' },
  interior: { label: 'Missing interior part', icon: '🧩', hint: 'e.g. parcel shelf, boot floor cover' },
  scratch:  { label: 'Scratch / paint',       icon: '🎨', hint: 'e.g. scratch on rear bumper' },
  other:    { label: 'Other',                 icon: '⚠️', hint: 'what’s wrong' },
};
const openIssues = v => S.issues.get(v.id) ?? [];
const issueText = i => `${ISSUE_KINDS[i.kind]?.label ?? i.kind}${clean(i.note) ? ` — ${clean(i.note)}` : ''}`;

// Work log: one line on the card with the latest entry; tap for the full list
const workLog = v => S.workLog.get(v.id) ?? [];
function workLogHTML(v) {
  const log = workLog(v);
  if (!log.length) return '';
  const last = log[0];
  return `<button type="button" class="worklog-line" data-act="worklog" title="Tap to see all the work done on this car">
    <span>🔧</span><span class="worklog-text"><strong>${esc(last.note)}</strong> <small>${esc(nameOf(last.created_by))} · ${esc(fmtDate(last.created_at, false))}</small></span>
    ${log.length > 1 ? `<span class="worklog-more">+${log.length - 1}</span>` : ''}
  </button>`;
}

// ---------------------------------------------------------------------
// Mats on the shelf (051_*.sql): sets already bought. "Mats missing" on a car
// with a set that fits → the app says so, and "Use for this car" keeps it for
// that car (the issue then says "from the shelf") — so nobody orders them again.
// ---------------------------------------------------------------------
// Fits: same make (blank = any make) and the same model (blank = any model);
// a set with neither is universal
function matsFor(make, model) {
  const mk = norm(make), md = norm(model);
  return S.mats.filter(m => {
    const mm = norm(m.model);
    if (norm(m.make) && norm(m.make) !== mk) return false;
    return !mm || (!!md && (md.includes(mm) || mm.includes(md)));
  }).sort((a, b) => (!norm(a.make) - !norm(b.make)) || (!norm(a.model) - !norm(b.model)));
}
const matName = m => [m.make, m.model].map(clean).filter(Boolean).join(' ') || 'Universal';
const matText = m => [matName(m), clean(m.description)].filter(Boolean).join(' — ');
const FROM_SHELF = 'From the shelf:';
const matsSorted = i => i.kind === 'mats' && clean(i.note).includes(FROM_SHELF);

// Lines "🟫 On the shelf: … [Use for this car]" for a car (issue sheet, Issues list)
function matsFitHTML(v, { buttons = true } = {}) {
  const fits = S.matsReady ? matsFor(v.make, v.model) : [];
  if (!fits.length) return '';
  return `<div class="mats-hint"><strong>🟫 ${fits.length === 1 ? 'A set of mats on the shelf may fit' : `${fits.length} sets of mats on the shelf may fit`} — don’t order, check these first:</strong>
    ${fits.slice(0, 4).map(m => `<div class="mats-fit"><span>${esc(matText(m))}${clean(m.place) ? ` <small class="muted">· ${esc(m.place)}</small>` : ''}</span>
      ${buttons ? `<button type="button" class="btn small accent" data-act="matuse" data-mat="${m.id}">Use for this car</button>` : ''}</div>`).join('')}
  </div>`;
}

// Take a set off the shelf for a car; the car's "Mats missing" issue says where they are
async function useMat(v, matId) {
  const m = S.mats.find(x => x.id === matId);
  if (!m) return toast('Those mats aren’t on the shelf any more.');
  const { data: took, error } = await sb.from('mat_stock')
    .update({ used_at: new Date().toISOString(), vehicle_id: v.id }).eq('id', matId).is('used_at', null).select();
  if (error) return toast(errorText(error), { error: true });
  if (!took?.length) { await loadMats(); renderAll(); return toast('Someone has just taken those mats.'); }
  const line = `${FROM_SHELF} ${matText(m)}${clean(m.place) ? ` (${clean(m.place)})` : ''} — fit them, don’t order`;
  const open = openIssues(v).find(i => i.kind === 'mats' && !matsSorted(i));
  const before = open?.note ?? null;
  const res = open
    ? await sb.from('vehicle_issues').update({ note: [clean(open.note), line].filter(Boolean).join(' · ') }).eq('id', open.id).select().single()
    : await sb.from('vehicle_issues').insert({ vehicle_id: v.id, kind: 'mats', note: line }).select().single();
  if (res.error) toast(`Mats kept for the car, but the issue wasn’t updated: ${errorText(res.error)}`, { error: true });
  await Promise.all([loadMats(), loadIssues()]);
  renderAll();
  if ($('#issueSheet')) { drawIssueList(); drawMatsHint(); }
  toast(`Mats kept for ${carName(v)} — no need to order`, { action: { label: 'Undo', run: async () => {
    await sb.from('mat_stock').update({ used_at: null }).eq('id', matId);
    if (res.data) {
      if (open) await sb.from('vehicle_issues').update({ note: before ?? '' }).eq('id', res.data.id);
      else await sb.from('vehicle_issues').delete().eq('id', res.data.id);
    }
    await Promise.all([loadMats(), loadIssues()]); renderAll();
    if ($('#issueSheet')) { drawIssueList(); drawMatsHint(); }
  } } });
}

// In the issue sheet: shown while "Mats missing" is picked, or the car has an open mats issue
function drawMatsHint() {
  const box = $('#matsHint');
  const v = S.vehicles.get(issueSheetFor);
  if (!box || !v) return;
  const picked = $('#issueForm [name=kind]:checked')?.value === 'mats';
  const waiting = openIssues(v).some(i => i.kind === 'mats' && !matsSorted(i));
  box.innerHTML = picked || waiting ? matsFitHTML(v) : '';
}

function issuesHTML(v) {
  const list = openIssues(v);
  if (!list.length) return '';
  return `<button type="button" class="issues" data-act="issues" title="Tap to see or mark fixed">${list.map(i =>
    `<span class="issue"><span class="issue-icon">${ISSUE_KINDS[i.kind]?.icon ?? '⚠️'}</span>${esc(issueText(i))}</span>`).join('')}</button>`;
}

// My jobs this car doesn't need (staff can't add them): a quiet line instead of a button
function notNeededHTML(v) {
  if (isAdmin() || v.status === 'delivered') return '';
  // (a job only some cars get, like Body kit, isn't worth a line on every other car)
  const skip = myServiceKeys().filter(k => SERVICE[k] && !SERVICE[k].optional && isExtra(v, k) && !(QUEUE_KEYS.includes(k) && queueReady(k, v)))
    .map(k => SERVICE[k].label);
  return skip.length ? `<div class="other-jobs">Not needed on this car: ${esc(skip.join(', '))}</div>` : '';
}

// A job someone else started or finished is theirs: only they or an admin can
// finish, undo or change it (also enforced in the database, 020_*.sql).
function jobOwner(v, key) {
  const by = v[`${key}_by`];
  return v[`${key}_state`] !== 'pending' && by && by !== S.me?.id && !isAdmin() ? by : null;
}

// One bubble per service: grey = to do, amber = someone is on it, green ✓ = done.
function serviceHTML(v, key) {
  const s = SERVICE[key];
  const state = v[`${key}_state`];
  if (isExtra(v, key)) {
    return `<button type="button" class="svc extra" data-act="svc" data-key="${key}" title="${esc(`${s.label} — not requested. Tap to add it and start`)}">
      <span class="plus">+</span><span class="svc-text"><strong>${esc(s.label)}</strong></span>
    </button>`;
  }
  const by = v[`${key}_by`];
  const who = state === 'doing' ? nameOf(by) : state === 'done' ? `${nameOf(by)} · ${fmtDate(v[`${key}_done_at`], false)}` : 'Tap to start';
  const owner = jobOwner(v, key);
  const hint = owner ? `${nameOf(owner)}’s job — only they or a manager can change it`
    : { pending: 'Tap to start', doing: 'Tap when finished', done: 'Done — tap twice to undo' }[state];
  const mark = { pending: '<span class="play">▶</span>', doing: '<span class="ring half"></span>', done: ICON.check }[state];
  return `<button type="button" class="svc ${state}${owner ? ' locked' : ''}" data-act="svc" data-key="${key}" title="${esc(`${s.label} — ${hint}`)}">
    ${mark}<span class="svc-text"><strong>${esc(s.label)}</strong>${who ? `<small>${esc(who)}</small>` : ''}</span>${owner ? `<span class="svc-lock">${ICON.lock}</span>` : ''}
  </button>`;
}

// The valet team's own jobs, like the sold-cars person's Start prep: a big
// "▶ Start Full Valet", then a green "✓ Finish Full Valet"; once done it's the
// small green bubble (tap twice to undo). Two jobs → two buttons, one under the
// other. Jobs that are someone else's, or not asked for, keep the small bubble.
function myJobsHTML(v) {
  const keys = SERVICES.map(s => s.key).filter(k => myServiceKeys().includes(k))
    // Jobs the car wasn't asked for: only managers can add them (032_*.sql)
    .filter(k => !isExtra(v, k) || (isAdmin() && v.status !== 'delivered'));
  const big = k => v.status !== 'delivered' && !isExtra(v, k) && !jobOwner(v, k) && v[`${k}_state`] !== 'done';
  const bigHTML = keys.filter(big).map(k => {
    const label = SERVICE[k].label;
    return v[`${k}_state`] === 'doing'
      ? `<div class="ready-big"><button type="button" class="btn small finish" data-act="svc" data-key="${k}" title="${esc(`${label} — tap when finished`)}">${ICON.check} Finish ${esc(label)}</button></div>`
      : `<div class="ready-big"><button type="button" class="btn small primary" data-act="svc" data-key="${k}" title="${esc(`${label} — tap to start`)}">▶ Start ${esc(label)}</button></div>`;
  }).join('');
  const small = keys.filter(k => !big(k));
  return bigHTML + (small.length ? `<div class="services">${small.map(k => serviceHTML(v, k)).join('')}</div>` : '');
}

function detailRow(label, value, html = null) {
  return clean(value) ? `<div><dt>${label}</dt><dd>${html ?? esc(value)}</dd></div>` : '';
}

// ---------------------------------------------------------------------
// "Ready to go": the sold-cars person (profiles.handles_sold, not admins
// automatically) taps Start prep (people with sold alerts get a notification),
// then Ready to go when done. Dent / Bodyshop are per-person permissions too.
// ---------------------------------------------------------------------
const canReady = () => !!S.me?.handles_sold;
const canDent = () => !!S.me?.can_dent;
// Signing a dent off (Done / Take off list) — Bart (031_*.sql); before that runs, Dent people
const canFinishDent = () => (S.me && 'can_finish_dent' in S.me ? !!S.me.can_finish_dent : canDent());
const canBodyshop = () => !!S.me?.can_bodyshop;
const dueToday = v => isSold(v) && !!v.delivery_date && dayDiff(v.delivery_date) <= 0;

// The sold-cars person who isn't a manager and has no jobs (Ryann): on sold cars
// the job list (who did what) is replaced by their own buttons, full width,
// plus a short line if a requested job isn't done yet.
const soldPersonOnly = () => canReady() && !isAdmin() && !myServiceKeys().length;
function readyBlockHTML(v) {
  const waiting = SERVICES.filter(s => v.services.includes(s.key) && v[`${s.key}_state`] !== 'done').map(s => s.label);
  return `${waiting.length && v.ready_state === 'pending' ? `<div class="ready-waiting">Waiting: ${esc(waiting.join(', '))}</div>` : ''}
    <div class="ready-big">${readyButtons(v)}</div>`;
}

function readyButtons(v) {
  if (!canReady()) return '';
  // Someone else's prep: only they can finish or undo it (the bar says who)
  if (v.ready_state !== 'pending' && v.ready_by && v.ready_by !== S.me?.id) return '';
  const undo = label => `<button class="btn small ghost" data-act="unready" title="Back to not started">${label}</button>`;
  if (v.ready_state === 'doing') return undo('Cancel') + `<button class="btn small accent" data-act="ready">${ICON.check} Ready to go</button>`;
  if (v.ready_state === 'done') return undo('↺ Undo');  // handing the car over is for the sales team
  return `<button class="btn small primary" data-act="ready">▶ Start prep</button>`;
}

// Everyone sees where the delivery prep is at
function readyStatusHTML(v) {
  if (v.ready_state === 'doing') {
    return `<div class="ready-bar doing"><span class="ring half"></span> Prep for delivery · <strong>${esc(nameOf(v.ready_by))}</strong> since ${esc(fmtDate(v.ready_started_at))}</div>`;
  }
  if (v.ready_state === 'done') {
    return `<div class="ready-bar done">${ICON.check} Ready to go · ${esc(nameOf(v.ready_by))} · ${esc(fmtDate(v.ready_at))}</div>`;
  }
  return '';
}

// ---------------------------------------------------------------------
// Test drives: the sales team (profiles.can_testdrive) marks a car out / back.
// Back puts "Test drive · 35 min" on the work log (done by the database).
// ---------------------------------------------------------------------
async function setTestdrive(v, out) {
  try {
    await updateVehicle(v.id, { testdrive_since: out ? new Date().toISOString() : null });
    if (!out) await loadWorkLog();
    renderAll();
    toast(out ? 'Out on a test drive' : 'Back from the test drive — added to the work log');
  } catch (err) { toast(errorText(err), { error: true }); }
}

// ---------------------------------------------------------------------
// Viewings: the sales team books one; the refresh people (profiles.does_refresh)
// tap Start refresh → Refreshed, and whoever booked it is told at each step.
// ---------------------------------------------------------------------
function refreshButtons(v) {
  if (!inViewing(v) || !canRefresh()) return '';
  const undo = label => `<button class="btn small ghost" data-act="unrefresh">${label}</button>`;
  if (v.refresh_state === 'doing') return undo('Cancel') + `<button class="btn small accent" data-act="refresh">${ICON.check} Refreshed</button>`;
  if (v.refresh_state === 'done') return undo('↺ Undo');
  return `<button class="btn small primary" data-act="refresh">▶ Start refresh</button>`;
}

function refreshStatusHTML(v) {
  if (!inViewing(v)) return '';
  // Who booked it: the keys go to their desk once the car is refreshed
  const keys = v.viewing_by ? ` · 🔑 keys to <strong>${esc(nameOf(v.viewing_by))}</strong>` : '';
  if (v.refresh_state === 'doing') {
    return `<div class="ready-bar doing"><span class="ring half"></span> Refresh · <strong>${esc(nameOf(v.refresh_by))}</strong> since ${esc(fmtDate(v.refresh_started_at))}${keys}</div>`;
  }
  if (v.refresh_state === 'done') {
    return `<div class="ready-bar done">${ICON.check} Refreshed · ${esc(nameOf(v.refresh_by))} · ${esc(fmtDate(v.refresh_at))}${keys}</div>`;
  }
  return `<div class="ready-bar todo">🧽 Refresh needed before the viewing${clean(v.viewing_note) ? ` · ${esc(v.viewing_note)}` : ''}${keys}</div>`;
}

async function cycleRefresh(v, btn, next = v.refresh_state === 'doing' ? 'done' : 'doing') {
  if (!canRefresh()) return;
  if (next === 'pending' && btn && !confirmTap(btn, 'Tap again to undo')) return;
  const before = { ...v };
  const now = new Date().toISOString();
  S.vehicles.set(v.id, next === 'pending'
    ? { ...v, refresh_state: 'pending', refresh_by: null, refresh_started_at: null, refresh_at: null }
    : { ...v, refresh_state: next, refresh_by: v.refresh_by ?? S.me.id, refresh_started_at: v.refresh_started_at ?? now, refresh_at: next === 'done' ? now : null });
  renderAll();
  try {
    if (!(await updateIfStill(before, 'refresh_state', { refresh_state: next }, 'refresh_by'))) return;
    toast(next === 'doing' ? 'Refresh started — whoever booked the viewing has been told'
      : next === 'done' ? 'Refreshed ✓ — whoever booked the viewing has been told' : 'Back to refresh needed');
  } catch (err) {
    S.vehicles.set(v.id, before);
    toast(errorText(err), { error: true });
  }
  renderAll();
}

// Tap the delivery box on a sold car: change just the day and time (managers, like Edit)
function openDeliveryDateForm(v) {
  const car = [v.make, v.model].map(clean).filter(Boolean).join(' ');
  const sheet = openSheet(`<form class="form" id="delForm" novalidate>
    ${sheetHead('Delivery date')}
    <div class="hold-car">${plateHTML(v)}<span class="muted">${esc(car)}</span></div>
    <div class="grid2">
      <label>Day<input type="date" name="delivery_date" value="${esc(v.delivery_date ?? '')}"></label>
      <label>Time<input name="delivery_time" value="${esc(v.delivery_time)}" placeholder="e.g. 5PM"></label>
    </div>
    <button type="button" class="link-btn" id="delNoDate" style="justify-self:start">✕ No date yet (not confirmed)</button>
    <p class="form-error" id="delError" hidden></p>
    <div class="sheet-actions">
      <button type="button" class="btn ghost" data-close>Cancel</button>
      <button type="submit" class="btn primary">Save</button>
    </div>
  </form>`);
  const form = $('#delForm', sheet);
  $('#delNoDate', form).addEventListener('click', () => { form.elements.delivery_date.value = ''; form.elements.delivery_time.value = ''; });
  form.onsubmit = async e => {
    e.preventDefault();
    const f = form.elements;
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      await updateVehicle(v.id, { delivery_date: f.delivery_date.value || null, delivery_time: clean(f.delivery_time.value) });
      closeSheet();
      renderAll();
      toast(f.delivery_date.value ? `Delivery: ${dayName(f.delivery_date.value)}${clean(f.delivery_time.value) ? ` · ${clean(f.delivery_time.value)}` : ''}` : 'No delivery date yet');
    } catch (err) {
      btn.disabled = false;
      const el = $('#delError', form); el.textContent = errorText(err); el.hidden = false;
    }
  };
}

function openViewingForm(v) {
  const editing = inViewing(v);
  const when = editing ? new Date(v.viewing_at) : new Date(Date.now() + 60 * 60 * 1000);
  const time = editing ? when.toTimeString().slice(0, 5) : `${String(when.getHours()).padStart(2, '0')}:00`;
  const car = [v.make, v.model].map(clean).filter(Boolean).join(' ');
  const sheet = openSheet(`<form class="form" id="viewForm" novalidate>
    ${sheetHead(editing ? 'Viewing' : 'Book a viewing')}
    <div class="hold-car">${plateHTML(v)}<span class="muted">${esc(car)}</span></div>
    <div class="grid2">
      <label>Day<input type="date" name="view_day" value="${inputDate(when)}" required></label>
      <label>Time<input type="time" name="view_time" value="${time}" required></label>
    </div>
    <label>Note (optional)<input name="view_note" value="${esc(v.viewing_note)}" placeholder="e.g. customer wants to see the boot space"></label>
    <p class="hint" style="margin:0">The refresh team gets a notification now, at 8am on the day and an hour before — and you’ll be told when the car is refreshed.</p>
    <p class="form-error" id="viewError" hidden></p>
    <div class="sheet-actions">
      ${editing ? `<button type="button" class="btn ghost danger" id="viewClear">Viewing done</button><span class="spacer"></span>` : ''}
      <button type="button" class="btn ghost" data-close>Cancel</button>
      <button type="submit" class="btn primary">${editing ? 'Save' : 'Book viewing'}</button>
    </div>
  </form>`);
  const form = $('#viewForm', sheet);
  form.onsubmit = async e => {
    e.preventDefault();
    const f = form.elements;
    const fail = msg => { const el = $('#viewError', form); el.textContent = msg; el.hidden = false; };
    if (!f.view_day.value || !f.view_time.value) return fail('Pick the day and the time.');
    const at = new Date(`${f.view_day.value}T${f.view_time.value}`);
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      await updateVehicle(v.id, { viewing_at: at.toISOString(), viewing_note: clean(f.view_note.value) });
      closeSheet();
      renderAll();
      toast(editing ? 'Viewing saved' : 'Viewing booked — the refresh team has been told',
        { action: { label: 'Show', run: () => followCard(v.id, 'viewing') } });
    } catch (err) {
      btn.disabled = false;
      fail(errorText(err));
    }
  };
  $('#viewClear', form)?.addEventListener('click', e => {
    if (!confirmTap(e.currentTarget, 'Tap again — viewing done')) return;
    closeSheet();
    viewingsDone([v]);
  });
}

// Viewing(s) done: off the list straight away; saved once the Undo is gone
// (so an Undo doesn't book the viewing again or tell the refresh team twice).
function viewingsDone(cars) {
  cars.forEach(v => viewingsGoing.add(v.id));
  renderAll();
  let undone = false;
  const save = setTimeout(async () => {
    if (undone) return;
    for (const v of cars) {
      try { await updateVehicle(v.id, { viewing_at: null }); } catch (err) { toast(errorText(err), { error: true }); }
      viewingsGoing.delete(v.id);
    }
    await loadWorkLog();
    renderAll();
  }, 6500);
  toast(cars.length === 1 ? 'Viewing done — saved on the car’s log' : `${cars.length} viewings cleared — saved on the cars’ logs`, {
    action: { label: 'Undo', run: () => { undone = true; clearTimeout(save); cars.forEach(v => viewingsGoing.delete(v.id)); renderAll(); } },
  });
}

// Today's viewings whose time has passed (the "Clear past" button)
const pastViewingsToday = () => [...S.vehicles.values()]
  .filter(v => inViewing(v) && dayDiff(inputDate(new Date(v.viewing_at))) === 0 && new Date(v.viewing_at) < new Date());

// Viewings in a period: the work log (done ones) + the ones booked
function viewingsIn(preset) {
  const [a, b] = presetRange(preset);
  const list = [];
  for (const [id, log] of S.workLog) for (const w of log) if (w.note.startsWith('👀 Viewing'))
    list.push({ id, at: new Date(w.created_at), text: w.note.replace(/^👀 Viewing\s*·?\s*/, ''), done: true });
  for (const v of S.vehicles.values()) if (inViewing(v))
    list.push({ id: v.id, at: new Date(v.viewing_at), text: [clean(v.viewing_note), `booked by ${nameOf(v.viewing_by)}`].filter(Boolean).join(' · '), done: false });
  return list.filter(x => x.at >= a && x.at < b).sort((x, y) => y.at - x.at);
}
const viewingCount = preset => viewingsIn(preset).length;


// "👀 5 viewings this week · 18 this month"
function viewingStatsHTML() {
  if (!S.workLogReady) return '';
  const week = viewingCount('this-week'), month = viewingCount('this-month');
  return `<p class="viewing-stats">👀 <strong>${week}</strong> ${week === 1 ? 'viewing' : 'viewings'} this week · <strong>${month}</strong> this month</p>`;
}

// Viewings tab: cards under day headings, earliest first
function viewingGroup(v) {
  const day = inputDate(new Date(v.viewing_at));
  const diff = dayDiff(day);
  const long = new Date(`${day}T00:00`).toLocaleDateString('en-IE', { weekday: 'long', day: 'numeric', month: 'short' });
  if (diff === 0) return { key: 'today', title: `Today — ${long}`, cls: 'today' };
  if (diff === 1) return { key: 'tomorrow', title: `Tomorrow — ${long}`, cls: '' };
  return { key: day, title: long, cls: '' };
}

function viewingHTML(list) {
  const groups = new Map();
  for (const v of list) {
    const g = viewingGroup(v);
    if (!groups.has(g.key)) groups.set(g.key, { ...g, items: [] });
    groups.get(g.key).items.push(v);
  }
  const past = canTestdrive() ? pastViewingsToday().length : 0;
  return [...groups.values()].map(g => `<section class="deliv-group ${g.cls}">
    <h3>${esc(g.title)} <span class="count">${g.items.length}</span>
      ${g.key === 'today' && past ? `<button type="button" class="link-btn clear-past" data-clear-viewings>✓ Clear past (${past})</button>` : ''}</h3>
    ${g.items.map(viewingCardHTML).join('')}
  </section>`).join('');
}

// Viewings tab: a short card — the car, when and who booked it, and the refresh
// (big Start refresh / Refreshed for the refresh team; edit / Done for the sales team)
function viewingCardHTML(v) {
  const b = (act, label, cls = 'ghost') => `<button type="button" class="btn small ${cls}" data-act="${act}">${label}</button>`;
  let big = '';
  if (canRefresh()) {
    if (v.refresh_state === 'doing') big = b('unrefresh', 'Cancel') + b('refresh', `${ICON.check} Refreshed`, 'finish');
    else if (v.refresh_state !== 'done') big = b('refresh', '▶ Start refresh', 'primary');
  }
  const actions = (canRefresh() && v.refresh_state === 'done' ? b('unrefresh', '↺ Undo') : '')
    + (canTestdrive() ? b('viewing', '👀 Viewing ✓', 'ghost viewing-btn on') + b('viewdone', `${ICON.check} Done`, 'ghost viewing-btn') : '');
  const today = dayDiff(inputDate(new Date(v.viewing_at))) <= 0;
  return `<article class="card" data-id="${v.id}">
    ${vehicleHeadHTML(v)}
    <div class="chips"><span class="chip viewing${today ? ' soon' : ''}">👀 ${esc(viewingLabel(v))}${v.viewing_by ? ` · ${esc(nameOf(v.viewing_by))}` : ''}</span></div>
    ${refreshStatusHTML(v)}
    ${big ? `<div class="ready-big">${big}</div>` : ''}
    ${actions ? `<div class="card-actions">${actions}</div>` : ''}
  </article>`;
}

// next: 'doing' / 'done', or 'pending' to undo (Cancel / ↺ Undo)
async function cycleReady(v, btn, next = v.ready_state === 'doing' ? 'done' : 'doing') {
  if (!canReady()) return;
  if (next === 'pending' && btn && !confirmTap(btn, 'Tap again to undo')) return;
  if (next === 'done' && !v.done_at && !confirmTap(btn, 'Jobs not all done — tap again')) return;
  const before = { ...v };
  const now = new Date().toISOString();
  S.vehicles.set(v.id, next === 'pending'
    ? { ...v, ready_state: 'pending', ready_by: null, ready_started_at: null, ready_at: null }
    : { ...v, ready_state: next, ready_by: v.ready_by ?? S.me.id, ready_started_at: v.ready_started_at ?? now, ready_at: next === 'done' ? now : null });
  renderAll();
  try {
    const saved = await updateIfStill(before, 'ready_state', { ready_state: next }, 'ready_by');
    if (!saved) return;
    if (next === 'doing') toast('Prep started — the boss has been told');
    else if (next === 'done') toast('Ready to go ✓', { action: { label: 'Undo', run: () => cycleReady(saved, null, 'doing') } });
    else toast('Back to not started');
  } catch (err) {
    S.vehicles.set(v.id, before);
    toast(errorText(err), { error: true });
  }
  renderAll();
}

// Photo, plate, make / model and colour at the top of a car's card
// ---------------------------------------------------------------------
// Gauges next to the plate: 🔋 battery on hybrids / electrics (052_*.sql) and
// ⛽ fuel on every car that isn't fully electric (054_*.sql). Anyone on staff
// taps one and picks a level; the DB stamps who and when and writes it on the
// work log. Low / flat / empty ones are listed on the Overview.
// ---------------------------------------------------------------------
// A self-charging hybrid can't be plugged in: it counts as petrol / diesel (fuel
// only); old cars saved as 'hybrid' are shown the same way (v165)
const POWERTRAINS = [['', 'Petrol / diesel / hybrid'], ['phev', 'Plug-in hybrid'], ['ev', 'Electric']];
const PLUG_IN = ['phev', 'ev'];
const powertrainName = k => POWERTRAINS.find(([key]) => key === k)?.[1] || '';
const GAUGE_STALE_DAYS = 7;  // after this the last check is shown faded with a "?"
const GAUGES = {
  battery: {
    title: '🔋 Battery', col: 'battery_level', at: 'battery_at', by: 'battery_by',
    // [level, label, hint, bars out of 3]
    levels: [['full', 'Full', 'Charged — ready to go', 3], ['half', 'Half', 'About half', 2],
      ['low', 'Low', 'Needs a charge / a drive soon', 1], ['flat', 'Flat', 'Won’t start — needs a jump or a charge', 0]],
    bad: ['low', 'flat'],
    on: v => PLUG_IN.includes(v.powertrain),  // only cars you can plug in
  },
  fuel: {
    title: '⛽ Fuel', col: 'fuel_level', at: 'fuel_at', by: 'fuel_by',
    levels: [['full', 'Full', 'Full tank', 3], ['half', 'Half', 'About half a tank', 2],
      ['low', 'Low', 'Needs fuel soon', 1], ['empty', 'Empty', 'Fuel light on — fill it before it goes out', 0]],
    bad: ['low', 'empty'],
    // every car except a fully electric one (once 054 has run)
    on: v => 'fuel_level' in v && v.powertrain !== 'ev',
  },
};
const gaugeLevel = (kind, level) => GAUGES[kind].levels.find(([k]) => k === level);
const gaugeName = (kind, level) => gaugeLevel(kind, level)?.[1] || '';
const hasBattery = v => GAUGES.battery.on(v);
const batteryReady = () => [...S.vehicles.values()].some(v => 'powertrain' in v);
// Low / flat / empty on a car still here (Overview "To charge / to fuel")
const gaugeBad = (v, kind) => v.status !== 'delivered' && GAUGES[kind].on(v) && GAUGES[kind].bad.includes(v[GAUGES[kind].col]);

function gaugeIcon(kind, level) {
  const bars = gaugeLevel(kind, level)?.[3] ?? -1;
  if (kind === 'fuel') {
    // a fuel pump with the level as a column inside it
    const fill = bars < 0 ? '' : `<rect x="5.5" y="${17 - bars * 3}" width="7" height="${bars * 3}" rx=".6" fill="currentColor" stroke="none"/>`;
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><rect x="3.5" y="4" width="11" height="16" rx="2"/><path d="M14.5 9h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V8l-3-3"/>${fill}${level === 'empty' ? '<path d="M6.5 9.5l5 5M11.5 9.5l-5 5"/>' : ''}</svg>`;
  }
  const cells = [0, 1, 2].map(i => `<rect x="${4.5 + i * 4.5}" y="9" width="3.5" height="6" rx=".8" fill="currentColor" stroke="none" opacity="${i < bars ? 1 : 0}"/>`).join('');
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6.5" width="17.5" height="11" rx="2.5"/><path d="M22 10.5v3" stroke-linecap="round"/>${cells}${level === 'flat' ? '<path d="M8 9.5l5 5M13 9.5l-5 5" stroke-linecap="round"/>' : ''}</svg>`;
}

// CSS class per level: green / amber / orange / red (flat and empty look the same)
const gaugeClass = level => (level === 'empty' ? 'flat' : level || 'none');

function gaugeHTML(v, kind) {
  const g = GAUGES[kind];
  if (!g.on(v) || v.status === 'delivered') return '';
  const lvl = v[g.col];
  const stale = lvl && daysSince(v[g.at]) >= GAUGE_STALE_DAYS;
  const label = lvl ? gaugeName(kind, lvl) : 'Check';
  const what = kind === 'battery' ? `${powertrainName(v.powertrain)} · battery` : 'Fuel';
  const title = lvl ? `${what} ${label.toLowerCase()} · ${nameOf(v[g.by])}, ${fmtDate(v[g.at])}` : `${what} not checked yet`;
  return `<button type="button" class="batt ${gaugeClass(lvl)}${stale ? ' stale' : ''}" data-act="gauge" data-gauge="${kind}" title="${esc(title)}" aria-label="${esc(title)}">${gaugeIcon(kind, lvl)}<span>${esc(label)}${stale ? '?' : ''}</span></button>`;
}

function openGaugeSheet(v, kind) {
  const g = GAUGES[kind];
  if (!g.on(v)) return;
  const lvl = v[g.col];
  const days = v[g.at] ? daysSince(v[g.at]) : 0;
  const last = lvl
    ? `Last check: <strong>${esc(gaugeName(kind, lvl))}</strong> · ${esc(nameOf(v[g.by]))} · ${esc(fmtDate(v[g.at]))}${days >= 1 ? ` (${plural(days, 'day')} ago)` : ''}`
    : 'Not checked yet.';
  const sub = kind === 'battery' ? ` · ${powertrainName(v.powertrain)}` : '';
  const sheet = openSheet(`<div class="form">
    ${sheetHead(g.title)}
    <div class="hold-car">${plateHTML(v)}<span class="muted">${esc(carName(v))}${esc(sub)}</span></div>
    <p class="muted">${last}</p>
    <div class="batt-pick">${g.levels.map(([k, label, hint]) => `<button type="button" class="batt-opt${lvl === k ? ' on' : ''}" data-level="${k}">
      <span class="batt ${gaugeClass(k)}">${gaugeIcon(kind, k)}</span><span><strong>${label}</strong><small>${hint}</small></span></button>`).join('')}</div>
    <p class="form-error" id="gaugeError" hidden></p>
    <div class="sheet-actions"><button type="button" class="btn ghost" data-close>Close</button></div>
  </div>`);
  $('.batt-pick', sheet).addEventListener('click', async e => {
    const opt = e.target.closest('[data-level]');
    if (!opt) return;
    const level = opt.dataset.level;
    if (level === lvl && days < 1) {  // nothing new to save
      closeSheet();
      return toast(`Already marked ${gaugeName(kind, level)} today by ${nameOf(v[g.by])}`);
    }
    for (const b of $$('.batt-opt', sheet)) b.disabled = true;
    try {
      await updateVehicle(v.id, { [g.col]: level });
      closeSheet();
      renderAll();
      loadWorkLog().then(renderAll);
      toast(`${g.title}: ${gaugeName(kind, level)} — saved`);
    } catch (err) {
      for (const b of $$('.batt-opt', sheet)) b.disabled = false;
      const el = $('#gaugeError', sheet); el.textContent = errorText(err); el.hidden = false;
    }
  });
}

// The plates with the car's gauges beside them (card heads only)
// 🔍 Check: free plate checks on other sites (no free Irish plate API to pull data in).
// The plate is copied, the site opens in a new tab — managers and the sales team.
const canLookup = () => isAdmin() || canTestdrive();
const LOOKUPS = [
  { plate: 'reg_ie', url: 'https://www.motorcheck.ie/', title: '🇮🇪 MotorCheck — free check', what: 'Make, model, version, body, fuel, gearbox and registered colour.' },
  { plate: 'reg_imp', url: 'https://www.gov.uk/check-mot-history', title: '🇬🇧 MOT history (GOV.UK)', what: 'UK MOT tests and mileage, make, colour, fuel.' },
  { plate: 'reg_imp', url: 'https://www.gov.uk/get-vehicle-information-from-dvla', title: '🇬🇧 Vehicle information (DVLA)', what: 'First registered, engine size, CO2, tax status.' },
];
const lookupHTML = v => canLookup() && v.status !== 'delivered' && (clean(v.reg_ie) || clean(v.reg_imp))
  ? '<button type="button" class="batt lookup" data-act="lookup" title="Check this plate (free)" aria-label="Check this plate">🔍</button>' : '';

function openLookupSheet(v) {
  const car = [v.make, v.model].map(clean).filter(Boolean).join(' ');
  const links = LOOKUPS.filter(l => clean(v[l.plate])).map(l => {
    const plate = clean(v[l.plate]).toUpperCase();
    return `<a class="lookup-link" href="${l.url}" target="_blank" rel="noopener noreferrer" data-copy="${esc(plate)}">
      <b>${l.title}</b><span class="muted">${esc(l.what)}</span><small>Plate ${esc(plate)} — copied, paste it on the site</small></a>`;
  }).join('');
  const sheet = openSheet(`${sheetHead('🔍 Check this plate')}
    <div class="hold-car">${plateHTML(v)}<span class="muted">${esc(car)}</span></div>
    <p class="muted" style="margin:4px 0 10px">Free checks on other websites. Tap one: the plate is copied and the site opens — paste it in its search box.</p>
    <div class="lookup-list">${links}</div>
    <div class="sheet-actions"><button type="button" class="btn ghost" data-close>Close</button></div>`);
  sheet.addEventListener('click', e => {
    const a = e.target.closest('[data-copy]');
    if (!a) return;
    navigator.clipboard?.writeText(a.dataset.copy).then(() => toast(`${a.dataset.copy} copied — paste it on the site`), () => {});
  });
}

function platesWithGauges(v) {
  const gauges = gaugeHTML(v, 'battery') + gaugeHTML(v, 'fuel') + lookupHTML(v);
  return gauges ? `<div class="plate-row">${plateHTML(v)}${gauges}</div>` : plateHTML(v);
}

function vehicleHeadHTML(v, placeholderAttrs = '', aside = '') {
  const url = photoSrc(v.photo_path);
  return `<div class="card-head">
      ${url ? `<img class="thumb" src="${esc(url)}" alt="" data-act="photo" loading="lazy">` : `<span class="thumb placeholder"${placeholderAttrs}>${ICON.car}</span>`}
      <div class="card-title">
        ${platesWithGauges(v)}
        <div class="vehicle-name">${esc([v.make, v.model].map(clean).filter(Boolean).join(' ') || 'Unknown vehicle')} ${colourHTML(v.color)}</div>
      </div>
      ${aside}
    </div>`;
}

// The same for a trade car (photoAct: what tapping the photo does, if anything)
function tradeHeadHTML(t, photoAct = '') {
  const url = photoSrc(t.photo_path);
  return `<div class="card-head">
      ${url ? `<img class="thumb" src="${esc(url)}" alt=""${photoAct ? ` data-act="${photoAct}"` : ''} loading="lazy">` : `<span class="thumb placeholder">${ICON.car}</span>`}
      <div class="card-title">${tradePlates(t)}<div class="vehicle-name">${esc(tradeName(t))} ${colourHTML(t.color)}</div></div>
    </div>`;
}

function cardHTML(v) {
  const tab = tabOf(v);
  const sold = isSold(v);
  const chips = [];

  if (tab === 'loan') {
    const late = v.loan_due && dayDiff(v.loan_due) < 0;
    chips.push(`<span class="chip hold">ON LOAN</span>`);
    if (v.loan_due) chips.push(`<span class="chip${late ? ' urgent' : ''}">${late ? 'OVERDUE · ' : ''}Back ${esc(dayName(v.loan_due))}</span>`);
  }
  if (tab === 'bodyshop') {
    const late = v.body_due && dayDiff(v.body_due) < 0;
    chips.push('<span class="chip body">AT BODYSHOP</span>');
    if (v.body_due) chips.push(`<span class="chip${late ? ' urgent' : ''}">${late ? 'OVERDUE · ' : ''}Back ${esc(dayName(v.body_due))}</span>`);
  }
  if (onTestdrive(v)) {
    chips.push(`<span class="chip testdrive">🚗 ON TEST DRIVE · ${esc(nameOf(v.testdrive_by))} · since ${esc(new Date(v.testdrive_since).toLocaleTimeString('en-IE', { hour: '2-digit', minute: '2-digit' }))}</span>`);
  }
  if (inViewing(v)) {
    const today = dayDiff(inputDate(new Date(v.viewing_at))) <= 0;
    chips.push(`<span class="chip viewing${today ? ' soon' : ''}">👀 VIEWING · ${esc(viewingLabel(v))}${v.viewing_by ? ` · ${esc(nameOf(v.viewing_by))}` : ''}</span>`);
  }
  if (yardToDo(v)) chips.push(`<span class="chip viewing">🧽 ${v.yard_state === 'doing' ? `REFRESHING · ${esc(nameOf(v.yard_by))}` : 'REFRESH'}</span>`);
  // 30+ days in stock without a drive: only the sales team, who take it out (054_*.sql)
  if (canTestdrive() && needsDrive(v)) chips.push(`<button type="button" class="chip drive" data-act="drive" title="Tap when you’ve taken it for a drive">🚗 ${esc(driveText(v))} — take it for a drive <span class="chip-go">Driven? ›</span></button>`);
  if (canDoe()) for (const x of doeFor(v)) chips.push(`<span class="chip doe${doeLate(x) ? ' late' : ''}">🛂 ${DOE_KINDS[x.kind]} · ${esc(doeWhen(x))}</span>`);
  if (inDent(v)) chips.push(`<span class="chip hold">DENT${v.dent_date ? ` · ${esc(dayName(v.dent_date))}` : ''}</span>`);
  if (sold && tab !== 'sold') chips.push('<span class="chip sold">SOLD</span>');
  if (!sold && v.status === 'stock' && v.stock_status === 'due_in') chips.push('<span class="chip warn">Due in</span>');
  // Delivery day / time: a box in the top-right corner of the card (easy to miss as a chip)
  let deliveryBox = '';
  if (sold && v.status !== 'delivered') {
    const diff = v.delivery_date ? dayDiff(v.delivery_date) : null;
    const day = v.delivery_date ? dayName(v.delivery_date) : clean(v.delivery_day);
    const time = clean(v.delivery_time);
    const cls = diff === null ? '' : diff <= 0 ? ' now' : diff === 1 ? ' soon' : '';
    const label = diff === null ? 'Delivery' : diff < 0 ? 'Overdue' : diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : 'Delivery';
    const tap = isAdmin() ? ' data-act="deliverydate" role="button" tabindex="0" title="Tap to change the delivery date / time"' : '';
    deliveryBox = day
      ? `<div class="delivery-box${cls}${tap ? ' tap' : ''}"${tap}><small>${label}</small><b>${esc(day)}</b>${time ? `<span>${esc(time)}</span>` : ''}</div>`
      : `<div class="delivery-box none${tap ? ' tap' : ''}"${tap}><small>Delivery</small><b>No date</b></div>`;
  }
  // The customer changed the day: say so, so nobody preps a car that isn't going out
  if (sold && deliveryMoved(v)) {
    const was = [plainDay(v.delivery_moved_from), clean(v.delivery_moved_from_time)].filter(Boolean).join(' ');
    chips.unshift(`<span class="chip moved" title="Delivery day changed ${esc(fmtDate(v.delivery_moved_at))}">📅 MOVED · was ${esc(was)}${v.delivery_moved_by ? ` · by ${esc(nameOf(v.delivery_moved_by))}` : ''}</span>`);
  }
  if (sold) {
    chips.push(v.stock_status === 'due_in' ? '<span class="chip warn">Due in</span>' : '<span class="chip">On site</span>');
  }
  // (Ready to go: the green bar further down says it, with who and when — no chip, v171)
  chips.push(...queueJobChips(v));  // polish / smart repair: suggested, under way, done
  if (v.status !== 'delivered' && v.services.length && v.done_at && v.ready_state !== 'done') {
    if (sold) {
      const prep = v.ready_state === 'doing' ? 'prep in progress' : 'prep not started';
      chips.push(`<span class="chip prep-state">Services done · delivery ${prep}</span>`);
    } else chips.push('<span class="chip ok">All services done</span>');
  }
  if (v.status === 'delivered') chips.push(`<span class="chip ok">Delivered ${esc(fmtDate(v.delivered_at))}</span>`);

  const phone = clean(v.loan_phone);
  const details = [
    tab === 'loan' ? detailRow('Customer', v.loan_to) : '',
    tab === 'loan' ? detailRow('Phone', phone, `<a href="tel:${esc(phone.replace(/[^\d+]/g, ''))}">${esc(phone)}</a>`) : '',
    tab === 'loan' ? detailRow('Out since', v.loan_since && fmtDate(v.loan_since)) : '',
    ...QUEUE_KEYS.map(k => v.services.includes(k) && v[`${k}_state`] !== 'done' ? detailRow(QUEUE_JOBS[k].title, v[`${k}_note`]) : ''),
    tab === 'bodyshop' ? detailRow('Work', v.body_notes) : '',
    tab === 'bodyshop' ? detailRow('Bodyshop', v.body_place) : '',
    tab === 'bodyshop' ? detailRow('Since', v.body_since && fmtDate(v.body_since)) : '',
    v.services.includes('bodykit') ? detailRow('Body kit', v.bodykit_note || 'Requested') : '',
    sold ? detailRow('Salesperson', v.seller) : '',
    v.status !== 'delivered' ? detailRow('DOE / NCT', v.vrt_nct) : '',
    sold ? detailRow('Mechanical', v.mechanical_notes) : '',
  ].join('');

  const b = (act, label, cls = 'ghost', job = '') => `<button class="btn small ${cls}" data-act="${act}"${job ? ` data-job="${job}"` : ''}>${label}</button>`;
  // Dent is for the people given "Can use Dent" on the Team screen (also enforced in the DB)
  const dent = canDent() ? b('dent', inDent(v) ? 'Dent ✓' : 'Dent', `ghost dent-btn${inDent(v) ? ' on' : ''}`) : '';
  const edit = isAdmin() && v.status !== 'delivered' ? b('edit', 'Edit') : '';  // editing car details is admin-only (also in the DB)
  // Bodyshop is for the people given "Can use Bodyshop" on the Team screen (also enforced in the DB)
  const body = canBodyshop() ? b('bodyshop', 'Bodyshop') : '';
  let actions;
  if (tab === 'delivered') actions = b('reopen', 'Reopen');
  else if (tab === 'bodyshop') actions = (canBodyshop() ? b('bodyshop', 'Details') + b('release', `${ICON.check} Back from bodyshop`, 'accent') : '')
    // A car can be sold while it's at the bodyshop (it stays here, SOLD, until it's back)
    + (salesManager() && !sold ? b('sell', 'Mark sold', 'sell-btn') : '');
  else if (tab === 'loan') actions = (isAdmin() ? b('loan', 'Loan details', 'ghost loan-btn') + b('release', `${ICON.check} Returned`, 'accent') : '');
  else if (sold) {
    // The sales team hands the car over: going out today / overdue, or ready to go (036_*.sql)
    const deliver = canDeliver() && (dueToday(v) || v.ready_state === 'done')
      ? b('deliver', `${ICON.check} Delivered`, 'accent') : '';
    actions = body + dent + (soldPersonOnly() ? '' : readyButtons(v)) + deliver;
  }
  // Loan and Mark sold: the sales managers only
  else actions = (salesManager() ? b('loan', 'Loan', 'ghost loan-btn') : '') + body + dent + (salesManager() ? b('sell', 'Mark sold', 'sell-btn') : '');
  const more = isAdmin() && v.status !== 'delivered'
    ? `<details class="card-more"><summary class="btn small ghost" aria-label="More vehicle actions">More</summary><div class="card-more-menu">${edit}${sold && salesManager() ? b('unsell', '↺ Not sold → Stock') : ''}${b('remove', 'Delete', 'ghost danger')}</div></details>`
    : '';
  // Viewings: the sales team books them; the refresh people get Start refresh / Refreshed
  if ('viewing_at' in v && v.status !== 'delivered' && !['loan', 'bodyshop'].includes(tab)) {  // (after 027_*.sql)
    actions = refreshButtons(v) + actions;
    if (canTestdrive() && !sold) actions += b('viewing', inViewing(v) ? '👀 Viewing ✓' : '👀 Viewing', `ghost viewing-btn${inViewing(v) ? ' on' : ''}`);  // sales team (030_*.sql)
    if (canTestdrive() && inViewing(v)) actions += b('viewdone', `${ICON.check} Done`, 'ghost viewing-btn');
  }
  if (yardReady() && canAskYard() && 'yard_state' in v && !yardToDo(v) && v.status !== 'delivered' && !['loan', 'bodyshop'].includes(tab)) {  // (after 046_*.sql)
    actions += b('yardask', '🧽 Refresh', 'ghost viewing-btn');
  }
  // (a sold car isn't viewed or test-driven any more; one already out can still come back)
  if ('testdrive_since' in v && canTestdrive() && v.status !== 'delivered' && !['loan', 'bodyshop'].includes(tab)
      && (!sold || onTestdrive(v))) {  // (after 028_*.sql)
    actions = (onTestdrive(v) ? b('testback', `${ICON.check} Back from test drive`, 'testdrive-btn on') : b('testdrive', '🚗 Test drive', 'ghost testdrive-btn')) + actions;
  }
  // Polish / Smart repair: sales ask for it; its team suggests it; sales answer a suggestion
  if (v.status !== 'delivered' && !['loan', 'bodyshop'].includes(tab)) {
    const [first, last] = queueJobButtons(v, b);
    actions = first + actions + last;
  }
  // DOE / NCT bookings (Bart): book this car
  if (canDoe() && doe.ready && v.status !== 'delivered') actions += b('doe', '🛂 DOE / NCT', 'ghost doe-btn');
  // Anyone on staff can note a problem (wheels, missing part…)
  if (S.workLogReady && worksOnCars() && v.status !== 'delivered') actions = b('worklog', '🔧 Log', 'ghost log-btn') + actions;
  // (a mechanic doesn't add issues — the valet team maps them — but opens them to see / fix)
  if (S.issuesReady && worksOnCars() && v.status !== 'delivered' && (!mechanicOnly() || openIssues(v).length)) actions = b('issues', openIssues(v).length ? `⚠ Issues (${openIssues(v).length})` : '+ Issue', `ghost issue-btn${openIssues(v).length ? ' on' : ''}`) + actions;

  // Red outline: urgent, going out today (or overdue), or a loan / bodyshop car that's late back
  // (a sold car outside Deliveries — the red SOLD chip — gets it too)
  // On Deliveries red means only "goes today / overdue"; elsewhere a sold car stands out
  const flagged = (v.status !== 'delivered' && v.urgent && tab !== 'sold') || (sold && tab !== 'sold') || (sold && dueToday(v)) || (tab === 'loan' && v.loan_due && dayDiff(v.loan_due) < 0)
    || (tab === 'bodyshop' && v.body_due && dayDiff(v.body_due) < 0);
  // Ready to go and nothing open on it: light green all round (wins over the red)
  const readyGo = sold && v.status !== 'delivered' && v.ready_state === 'done' && !openIssues(v).length;
  return `<article class="card${readyGo ? ' ready-go' : flagged ? ' urgent' : ''}" data-id="${v.id}">
    ${vehicleHeadHTML(v, isAdmin() ? ' data-act="edit" title="Add a photo"' : '', deliveryBox)}
    ${chips.length ? `<div class="chips">${chips.join('')}</div>` : ''}
    ${details ? `<dl class="details">${details}</dl>` : ''}
    ${clean(v.notes) ? `<div class="notes">${esc(v.notes)}</div>` : ''}
    ${issuesHTML(v)}
    ${workLogHTML(v)}
    ${myServiceKeys().length ? `${myJobsHTML(v)}
    ${notNeededHTML(v)}
    ${otherJobsHTML(v)}` : soldPersonOnly() && v.status !== 'delivered'
      // not sold yet: the same button, faded — nothing to start until it's sold
      ? (sold ? readyBlockHTML(v) : '<div class="ready-big"><button class="btn small primary" disabled title="Only once the car is sold">▶ Start prep</button></div>')
      : jobStatusHTML(v)}
    ${sold ? readyStatusHTML(v) : ''}
    ${refreshStatusHTML(v)}
    <div class="card-actions">${more}${actions}</div>
  </article>`;
}

// Delivery-day heading for sold cars (screen and printed list)
function deliveryGroup(v) {
  if (!v.delivery_date) return { key: 'none', title: 'No delivery date yet', cls: 'none' };
  const diff = dayDiff(v.delivery_date);
  const long = new Date(`${v.delivery_date}T00:00`).toLocaleDateString('en-IE', { weekday: 'long', day: 'numeric', month: 'short' });
  if (diff < 0) return { key: 'overdue', title: 'Overdue', cls: 'overdue' };
  if (diff === 0) return { key: 'today', title: `Today — ${long}`, cls: 'today' };
  if (diff === 1) return { key: 'tomorrow', title: `Tomorrow — ${long}`, cls: '' };
  return { key: v.delivery_date, title: long, cls: '' };
}

// Sold tab: full cards under delivery-day headings (list is already sorted)
function soldHTML(list) {
  const groups = new Map();
  for (const v of list) {
    const g = deliveryGroup(v);
    if (!groups.has(g.key)) groups.set(g.key, { ...g, items: [] });
    groups.get(g.key).items.push(v);
  }
  return [...groups.values()].map(g => `<section class="deliv-group ${g.cls}">
    <h3>${esc(g.title)} <span class="count">${g.items.length}</span></h3>
    ${g.items.map(cardHTML).join('')}
  </section>`).join('');
}

// Dent day heading (screen and printed list)
function dentGroup(v) {
  if (!v.dent_date) return { key: 'none', title: 'To do', cls: 'none' };
  const diff = dayDiff(v.dent_date);
  const long = new Date(`${v.dent_date}T00:00`).toLocaleDateString('en-IE', { weekday: 'long', day: 'numeric', month: 'short' });
  if (diff < 0) return { key: 'overdue', title: `Missed — was ${long}`, cls: 'overdue' };
  if (diff === 0) return { key: 'today', title: `Today — ${long}`, cls: 'today' };
  if (diff === 1) return { key: 'tomorrow', title: `Tomorrow — ${long}`, cls: '' };
  return { key: v.dent_date, title: long, cls: '' };
}

// Where the car is right now, in words (for the Dent list)
function whereLabel(v) {
  const tab = tabOf(v);
  if (tab === 'loan') return `On loan to ${clean(v.loan_to) || 'a customer'}`;
  if (isSold(v)) return `Sold${deliveryLabel(v) ? ` · delivery ${deliveryLabel(v)}` : ''}${tab === 'in_prep' ? ' · in prep' : ''}`;
  return tab === 'in_prep' ? 'Stock · in prep' : 'Stock';
}

// Dent tab: a plain written to-do list grouped by the day of the dent service
function dentHTML(list) {
  const groups = new Map();
  for (const v of list) {
    const g = dentGroup(v);
    if (!groups.has(g.key)) groups.set(g.key, { ...g, items: [] });
    groups.get(g.key).items.push(v);
  }
  const row = v => `<div class="dent-row${v.urgent ? ' urgent' : ''}" data-id="${v.id}">
    <div class="dent-car">${plateHTML(v)}
      <span class="vehicle-name">${esc([v.make, v.model].map(clean).filter(Boolean).join(' ') || 'Unknown vehicle')} ${colourHTML(v.color)}</span>
      <span class="dent-where">${esc(whereLabel(v))}</span>
    </div>
    <div class="dent-fix">${esc(v.dent_notes || '—')}${(v.dent_photos ?? []).length ? `<div class="dent-photos">${v.dent_photos.map(p => {
      const u = photoSrc(p);
      return u ? `<img src="${esc(u)}" alt="Dent photo" data-act="dentphoto" data-path="${esc(p)}" loading="lazy">` : '<span class="dent-photo-wait">📷</span>';
    }).join('')}</div>` : ''}</div>
    ${canDent() || canFinishDent() ? `<div class="dent-actions">
      ${canDent() ? '<button class="btn small ghost dent-btn" data-act="dent">Edit</button>' : ''}
      ${canFinishDent() ? `<button class="btn small accent" data-act="dentdone">${ICON.check} Done</button>` : ''}
    </div>` : ''}
  </div>`;
  return [...groups.values()].map(g => `<section class="deliv-group dent-group ${g.cls}">
    <h3>${esc(g.title)} <span class="count">${g.items.length}</span></h3>
    ${g.items.map(row).join('')}
  </section>`).join('');
}

const EMPTY = {
  stock: 'No vehicles in stock.',
  in_prep: 'No car in prep for you right now. Tap ▶ on a job to start it.',
  sold: 'No sold cars waiting for delivery.',
  viewing: 'No viewings booked. The sales team taps “👀 Viewing” on a car to book one.',
  refresh: 'Nothing to refresh. Tap “+ Add cars” (or “🧽 Refresh” on a car) to put cars on the list.',
  dent: 'The dent list is empty. Tap “Dent” on a car to add it.',
  loan: 'No cars out on loan.',
  bodyshop: 'No cars at the bodyshop.',
  delivered: 'No deliveries yet.',
};

function renderList() {
  $('#list').innerHTML = listHTML(S.tab);
}

// The list for any tab (used to draw the neighbouring tab while swiping).
// While searching, cars found in OTHER tabs are shown below too, under their
// tab's name, so you don't have to go looking tab by tab.
function listHTML(tab) {
  if (tab === 'trade') return tradeHTML();
  if (tab === 'issues') return issuesListHTML();
  if (QUEUE_KEYS.includes(tab)) return jobListHTML(tab);
  const current = S.tab;
  try {
    S.tab = tab;
    const list = visibleVehicles();
    const here = !list.length ? ''
      : tab === 'sold' ? soldHTML(list) : tab === 'viewing' ? viewingHTML(list)
        : tab === 'dent' ? dentHTML(list) : list.map(cardHTML).join('');
    if (tab === 'refresh') return refreshHTML(list);
    if (!S.search && tab === 'dent') return dentStatsHTML() + (here || `<p class="empty">${EMPTY[tab]}</p>`);
    if (!S.search && tab === 'viewing') return viewingStatsHTML() + tradeWashHTML() + (here || (washShown().length ? '' : `<p class="empty">${EMPTY[tab]}</p>`));
    // Managers: clear cars that left before the app was used properly (never marked sold / delivered)
    const tidy = tab === 'stock' && isAdmin() && list.length
      ? '<p class="tidy-row"><button type="button" class="link-btn" data-tidy-stock>🧹 Cars no longer here? Clear them from the app</button></p>' : '';
    if (!S.search) return (here || `<p class="empty">${EMPTY[tab]}</p>`) + tidy;

    const shown = new Set(list.map(v => v.id));
    const elsewhere = $$('.tabs button:not([hidden])').map(b => b.dataset.tab)
      .filter(t => t !== tab && !['dent', 'viewing', 'refresh', 'trade', 'issues', ...QUEUE_KEYS].includes(t))  // lists only; their cars live in another tab
      .map(t => { S.tab = t; return [t, visibleVehicles().filter(v => !shown.has(v.id))]; })
      .filter(([, cars]) => cars.length);
    if (!here && !elsewhere.length) return '<p class="empty">No vehicles match your search.</p>';
    const groups = elsewhere.map(([t, cars]) => `<section class="deliv-group elsewhere">
      <h3>${esc(TAB_TITLE[t])} <span class="count">${cars.length}</span>
        <button type="button" class="link-btn" data-goto-tab="${t}">Open ${esc(TAB_TITLE[t])} ›</button></h3>
      ${cars.map(cardHTML).join('')}
    </section>`).join('');
    return (here || `<p class="empty search-miss">Not in ${esc(TAB_TITLE[tab])}.</p>`)
      + (groups ? `<p class="elsewhere-title">${here ? 'Also found in other tabs' : 'Found in other tabs'}</p>${groups}` : '');
  } finally {
    S.tab = current;
  }
}

// ---------------------------------------------------------------------
// Printed lists (Deliveries / Dent / Photos / Supplies)
// ---------------------------------------------------------------------
const carCell = v => `<strong>${esc([v.make, v.model].map(clean).filter(Boolean).join(' ') || 'Unknown vehicle')}</strong>${clean(v.color) ? `<br>${esc(v.color)}` : ''}`;
const plateCell = v => [v.reg_ie, v.reg_imp].map(clean).filter(Boolean).map(esc).join('<br>')
  + (v.urgent && v.status !== 'delivered' ? '<div class="urgent-tag">SOLD · PRIORITY</div>' : '');

// rows: [{ group?: title } | { cells: [html…] }]
function printDoc({ title, summary, how, columns, rows, onePage = false }) {
  const now = new Date();
  let n = 0;
  const body = rows.map(r => r.group
    ? `<tr class="group"><td colspan="${columns.length + 1}">${esc(r.group)}</td></tr>`
    : `<tr><td class="num">${++n}</td>${r.cells.map(c => `<td${c.cls ? ` class="${c.cls}"` : ''}>${c.html}</td>`).join('')}</tr>`).join('');
  $('#printSheet').innerHTML = `
    <header>
      <div><h1>M6 Motors · ${esc(title)}</h1>
        ${onePage ? '' : `<p>${esc(now.toLocaleDateString('en-IE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))} · ${esc(summary)}</p>`}</div>
      <p class="how">${esc(how)}</p>
    </header>
    <table>
      <thead><tr><th>#</th>${columns.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead>
      <tbody>${body}</tbody>
    </table>
    <footer>Printed ${esc(fmtDate(now.toISOString()))} by ${esc(S.me?.display_name ?? '')}</footer>`;

  // One page: lay the sheet out off screen at the printed width (A4 landscape
  // less margins) and shrink it until it fits the page height (not below 55%)
  const sheet = $('#printSheet');
  sheet.classList.toggle('compact', onePage);
  sheet.style.zoom = '';
  if (onePage) {
    Object.assign(sheet.style, { display: 'block', position: 'absolute', left: '-10000px', top: '0', width: '277mm' });
    const pageH = 190 * 96 / 25.4 - 12;
    const h = sheet.getBoundingClientRect().height;
    Object.assign(sheet.style, { display: '', position: '', left: '', top: '', width: '' });
    if (h > pageH) sheet.style.zoom = String(Math.max(0.55, pageH / h));
  }
  document.body.classList.add('printing-sheet');
  const done = () => { document.body.classList.remove('printing-sheet'); sheet.classList.remove('compact'); sheet.style.zoom = ''; window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Daily job sheet: every sold car not yet delivered (wherever it is right
// now), overdue → today → tomorrow → later → no date; urgent first per day.
function printSoldList() {
  const cars = [...S.vehicles.values()].filter(isSold);
  if (!cars.length) return toast('No sold cars waiting for delivery.');
  const due = d => d ?? '9999-12-31';
  cars.sort((a, b) => due(a.delivery_date).localeCompare(due(b.delivery_date)) || (b.urgent - a.urgent)
    || clean(a.delivery_time).localeCompare(clean(b.delivery_time)));
  const rows = [];
  let current = null;
  for (const v of cars) {
    const g = deliveryGroup(v);
    if (g.key !== current) { current = g.key; rows.push({ group: g.title }); }
    const notes = [clean(v.notes), clean(v.mechanical_notes) && `Mechanical: ${clean(v.mechanical_notes)}`,
      clean(v.vrt_nct) && `DOE/NCT: ${clean(v.vrt_nct)}`,
      v.services.includes('bodykit') && `Body kit: ${clean(v.bodykit_note) || 'requested'}`, inDent(v) && 'On the Dent list',
      ...openIssues(v).map(i => `Issue: ${issueText(i)}`)]
      .filter(Boolean).map(esc).join('<br>');
    // No jobs column, no Ready to go and no SOLD · PRIORITY tag (owner's choice, v152)
    const where = v.hold === 'loan' ? '<strong>ON LOAN</strong>'
      : v.hold === 'bodyshop' ? '<strong>AT BODYSHOP</strong>'
      : v.stock_status === 'due_in' ? '<strong>NOT ON SITE YET</strong>' : 'On site';
    rows.push({ cells: [
      { html: [v.reg_ie, v.reg_imp].map(clean).filter(Boolean).map(esc).join('<br>'), cls: 'plate-cell' },
      { html: `${carCell(v)}${clean(v.seller) ? `<br><small>Sold by ${esc(v.seller)}</small>` : ''}` },
      { html: `${esc(deliveryLabel(v) || '—')}<br><small>${where}</small>${deliveryMoved(v) ? `<br><small><strong>MOVED</strong> · was ${esc(plainDay(v.delivery_moved_from))}</small>` : ''}` },
      { html: notes, cls: 'notes-cell' },
    ] });
  }
  printDoc({
    title: 'Sold cars', summary: `${plural(cars.length, 'car')} to prepare`,
    how: 'By delivery day, soonest first.',
    columns: ['Plate', 'Car', 'Delivery', 'Notes'], rows, onePage: true,
  });
}

function visibleDentList() {
  const due = d => d ?? '9999-12-31';
  return [...S.vehicles.values()].filter(inDent)
    .sort((a, b) => due(a.dent_date).localeCompare(due(b.dent_date)) || (isSold(b) - isSold(a))
      || new Date(a.dent_since ?? 0) - new Date(b.dent_since ?? 0));
}

function printDentList() {
  // Same order as the Dent tab: by dent day, sold cars first within a day
  const cars = visibleDentList();
  if (!cars.length) return toast('The dent list is empty.');
  const rows = [];
  let current = null;
  for (const v of cars) {
    const g = dentGroup(v);
    if (g.key !== current) { current = g.key; rows.push({ group: g.title }); }
    rows.push({ cells: [
      { html: plateCell(v), cls: 'plate-cell' },
      { html: carCell(v) },
      { html: esc(v.dent_notes || '—').replace(/\n/g, '<br>'), cls: 'notes-cell' },
      { html: isSold(v) ? `<strong>SOLD</strong><br>${esc(deliveryLabel(v) || 'No delivery date')}` : esc(whereLabel(v)) },
      { html: '<span class="tick">☐</span>' },
    ] });
  }
  printDoc({
    title: 'Dent list', summary: plural(cars.length, 'car'),
    how: 'Sold cars first each day. Tick ☐ when the repair is done — then tap “Done” on the Dent list in the app.',
    columns: ['Plate', 'Car', 'What to fix', 'Stock / sold', 'Done'], rows,
  });
}

// Polish / Smart repair list: the queue in the same order as the tab
function printJobList(k) {
  const J = QUEUE_JOBS[k];
  const cars = jobQueue(k);
  if (!cars.length) return toast(`The ${J.title} list is empty.`);
  printDoc({
    title: `${J.title} list`, summary: plural(cars.length, 'car'),
    how: 'In order — sold cars going out soonest first. Tick ☐ when it’s done — then finish the job in the app.',
    columns: ['Plate', 'Car', J.what.replace('?', ''), 'Stock / sold', 'Done'],
    rows: cars.map(v => ({ cells: [
      { html: plateCell(v), cls: 'plate-cell' },
      { html: carCell(v) },
      { html: esc(v[`${k}_note`] || J.title) + (v[`${k}_state`] === 'doing' ? `<br><small>Started by ${esc(nameOf(v[`${k}_by`]))}</small>` : ''), cls: 'notes-cell' },
      { html: isSold(v) ? `<strong>SOLD</strong><br>${esc(deliveryLabel(v) || 'No delivery date')}` : esc(whereLabel(v)) },
      { html: '<span class="tick">☐</span>' },
    ] })),
  });
}

function printCurrentList() {
  if (S.tab === 'issues' && seesIssuesList()) return printIssuesList();
  if (!isAdmin()) return;
  if (QUEUE_KEYS.includes(S.tab)) return printJobList(S.tab);
  ({ sold: printSoldList, dent: printDentList })[S.tab]?.();
}

// ---------------------------------------------------------------------
// Card actions
// ---------------------------------------------------------------------
async function onListClick(e) {
  if (e.target.closest('[data-tidy-stock]')) return openTidyStock();
  if (S.tab === 'dent' && e.target.closest('.dent-report') && onDentReportClick(e)) return;
  const go = e.target.closest('[data-goto-tab]');
  if (go) { switchTab(go.dataset.gotoTab); window.scrollTo(0, 0); return; }
  if (e.target.closest('[data-clear-viewings]')) {
    const cars = pastViewingsToday();
    return canTestdrive() && cars.length && viewingsDone(cars);
  }
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const tradeCard = btn.closest('[data-trade]');
  if (tradeCard) return onTradeAction(btn, tradeCard.dataset.trade);
  const washCard = btn.closest('[data-wash]');
  if (washCard) return onWashAction(btn, washCard.dataset.wash);
  if (btn.dataset.act === 'issuefix') return fixIssue(Number(btn.dataset.issue), btn);
  const id = btn.closest('[data-id]')?.dataset.id;
  const v = S.vehicles.get(id);
  if (!v) return;
  const act = btn.dataset.act;
  if (act === 'matuse') { btn.disabled = true; return useMat(v, Number(btn.dataset.mat)); }

  if (act === 'svc') return cycleService(v, btn.dataset.key, btn);
  if (act === 'edit') return isAdmin() && openVehicleForm({ vehicle: v });
  if (act === 'deliverydate') return isAdmin() && openDeliveryDateForm(v);
  if (act === 'sell') return salesManager() && openVehicleForm({ vehicle: v, convert: true });
  if (act === 'photo') return openPhoto(v);
  if (act === 'lookup') return canLookup() && openLookupSheet(v);
  if (act === 'gauge') return openGaugeSheet(v, btn.dataset.gauge);  // battery / fuel: anyone on staff (052, 054)
  if (act === 'issues') return openIssueSheet(v);
  if (act === 'worklog') return openWorkSheet(v);
  if (act === 'loan') return isAdmin() && openHoldForm(v, act);  // loans are admin-only (also in the DB)
  if (act === 'dent') return canDent() && openHoldForm(v, act);
  if (act === 'bodyshop') return canBodyshop() && openBodyshopForm(v);
  if (act === 'release') return (v.hold === 'bodyshop' ? canBodyshop() : isAdmin()) && releaseHold(v);
  if (act === 'dentdone') return canFinishDent() && dentDone(v);
  if (act === 'dentphoto') return openPhotoPath(btn.dataset.path, [v.reg_ie, v.reg_imp].filter(Boolean).join(' / '));

  // Polish / Smart repair (the job key is on the button, or on the list row)
  const job = btn.dataset.job || btn.closest('[data-job]')?.dataset.job;
  if (QUEUE_KEYS.includes(job)) {
    if (act === 'jobask') return salesManager() && openJobSheet(v, job, 'ask');
    if (act === 'jobsuggest') return doesJob(job) && openJobSheet(v, job, 'suggest');
    if (act === 'jobyes') return (salesManager() || addsJob(job)) && approveJob(v, job);
    if (act === 'jobadd') return addsJob(job) && openJobSheet(v, job, 'add');
    if (act === 'jobno') return salesManager() && confirmTap(btn, `Tap again — no ${QUEUE_JOBS[job].noun}`) && updateVehicle(v.id, { [`${job}_suggested_at`]: null }).then(renderAll, err => toast(errorText(err), { error: true }));
  }
  if (act === 'drive') return canTestdrive() && needsDrive(v) && openDriveSheet(v);
  if (act === 'viewing') return canTestdrive() && openViewingForm(v);
  if (act === 'viewdone') return canTestdrive() && viewingsDone([v]);
  if (act === 'testdrive' || act === 'testback') return canTestdrive() && setTestdrive(v, act === 'testdrive');
  if (act === 'refresh') return cycleRefresh(v, btn);
  if (act === 'unrefresh') return cycleRefresh(v, btn, 'pending');
  if (act === 'ready') return cycleReady(v, btn);
  if (act === 'unready') return cycleReady(v, btn, 'pending');
  if (act === 'deliver') {
    if (!canDeliver()) return;
    if (!v.done_at && !confirmTap(btn, 'Not finished — tap again')) return;
    return setStatus(v, 'delivered', { undo: true });
  }
  if (act === 'doe') return canDoe() && openDoeFor(v);
  if (act === 'reopen') return setStatus(v, 'stock');  // back in Stock (to be sold again)
  if (act === 'yardask') return canAskYard() && openYardForm([v]);
  if (act === 'yard' || act === 'yardcancel' || act === 'yardundo' || act === 'yardoff') return setYard(v, act, btn);
  // Marked sold by mistake: back to Stock (the DB clears sold_at)
  if (act === 'unsell') {
    if (!salesManager() || !confirmTap(btn, 'Tap again — not sold')) return;
    try {
      await updateVehicle(v.id, { status: 'stock' });
      renderAll();
      toast('Back in Stock — not sold', { action: { label: 'Undo', run: () => setStatus(v, 'in_prep') } });
    } catch (err) { toast(errorText(err), { error: true }); }
    return;
  }
  if (act === 'remove') {
    if (!confirmTap(btn, 'Tap again to delete')) return;
    try {
      const { error } = await sb.from('vehicles').delete().eq('id', v.id);
      if (error) throw error;
      S.vehicles.delete(v.id);
      await removePhotos([v.photo_path, ...(v.dent_photos ?? [])]);
      renderAll();
      toast('Vehicle deleted');
    } catch (err) { toast(errorText(err), { error: true }); }
  }
}

// When the viewer's own action moves the car to another tab, follow it there:
// switch tab, scroll to the card and highlight it.
function announceMove(before, after) {
  const from = tabOf(before), to = tabOf(after);
  if (from === to) return;
  if (S.tab === from) followCard(after.id, to);
  else toast(`Moved to ${TAB_TITLE[to]}`, { action: { label: 'Show', run: () => followCard(after.id, to) } });
}

function followCard(id, tab, msg = `Moved to ${TAB_TITLE[tab]}`) {
  S.search = '';
  $('#search').value = '';
  $('#searchClear').hidden = true;
  switchTab(tab);
  requestAnimationFrame(() => {
    const card = document.querySelector(`.card[data-id="${id}"]`);
    if (!card) return;
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    card.classList.remove('flash');
    void card.offsetWidth; // restart the animation
    card.classList.add('flash');
  });
  if (msg) toast(msg);
}

// A notification about one car (?car=<id>): open its card wherever it is and flash it
function showCar(id) {
  const v = S.vehicles.get(id);
  if (!v) return toast('That car isn’t in the app any more.');
  setView('main');
  followCard(id, tabOf(v), '');
}

async function cycleService(v, key, btn) {
  if (!S.me) return;
  if (isExtra(v, key) && !isAdmin()) return toast(`${SERVICE[key].label} isn’t needed on this car — ask a manager if it should be.`);
  const owner = jobOwner(v, key);
  if (owner) return toast(`${SERVICE[key].label} is ${nameOf(owner)}’s job — only ${nameOf(owner)} or a manager can change it.`);
  const state = v[`${key}_state`];
  if (state === 'done' && !confirmTap(btn, 'Tap again to reset')) return;
  const next = NEXT_STATE[state];
  const patch = { [`${key}_state`]: next };
  // Tapping a service the car wasn't asked for adds it to the car and starts it
  if (!v.services.includes(key)) patch.services = SERVICES.map(s => s.key).filter(k => v.services.includes(k) || k === key);
  // A finished Full Valet covers the First Clean: if it isn't done, the database
  // takes it off the car's jobs (not counted for anyone, 038_*.sql) — shown straight away here
  const closesFirst = key === 'full' && next === 'done' && v.services.includes('first') && v.first_state !== 'done';

  // Optimistic update; the server fills in the real who/when.
  const before = { ...v };
  S.vehicles.set(v.id, {
    ...v,
    ...patch,
    [`${key}_by`]: next === 'pending' ? null : (v[`${key}_by`] ?? S.me.id),
    [`${key}_done_at`]: next === 'done' ? new Date().toISOString() : null,
    ...(closesFirst ? { services: (patch.services ?? v.services).filter(k => k !== 'first'), first_state: 'pending', first_by: null } : {}),
  });
  renderAll();
  try {
    const saved = await updateVehicle(v.id, patch);
    announceMove(before, saved);
  } catch (err) {
    S.vehicles.set(v.id, before);
    toast(errorText(err), { error: true });
  }
  renderAll();
}

async function setStatus(v, status, { undo = false } = {}) {
  try {
    await updateVehicle(v.id, { status });
    renderAll();
    if (status === 'delivered') {
      toast('Marked as delivered', undo ? { action: { label: 'Undo', run: () => setStatus(v, 'in_prep') } } : {});
    } else {
      toast(status === 'stock' ? 'Back in Stock' : 'Moved back to Deliveries');
    }
  } catch (err) { toast(errorText(err), { error: true }); }
}

// Loan (customer courtesy car) takes a car out of Stock until someone taps
// Returned. Dent (paintless dent repair) only puts the car on the written
// Dent list — it stays where it is — until someone taps Done.
const HOLD_FIELDS = {
  loan: ['loan_to', 'loan_phone', 'loan_due', 'loan_since'],
  dent: ['dent_notes', 'dent_date', 'dent_since'],
  bodyshop: ['body_notes', 'body_place', 'body_due', 'body_since'],
};

function openHoldForm(v, kind) {
  const loan = kind === 'loan';
  const editing = loan ? v.hold === 'loan' : inDent(v);
  const car = [v.make, v.model].map(clean).filter(Boolean).join(' ');
  const sheet = openSheet(`<form class="form" id="holdForm" novalidate>
    ${sheetHead(loan ? (editing ? 'Loan details' : 'Loan car to a customer') : (editing ? 'Dent list' : 'Add to Dent list'))}
    <div class="hold-car">${plateHTML(v)}<span class="muted">${esc(car)}</span></div>
    ${loan ? `
      <label>Customer name<input name="loan_to" value="${esc(v.loan_to)}" autocapitalize="words" required></label>
      <label>Phone<input name="loan_phone" type="tel" value="${esc(v.loan_phone)}" inputmode="tel"></label>
      <label>Back by<input name="loan_due" type="date" value="${esc(v.loan_due)}"></label>`
    : `<label>Where is the dent?<textarea name="dent_notes" rows="3" placeholder="e.g. rear left door, small dent on bonnet">${esc(v.dent_notes)}</textarea></label>
      ${'dent_photos' in v ? `<div class="section-label">Photos of the dent (up to 3)</div>
      <div class="dent-photo-edit" id="dentPhotos"></div>` : ''}`}
    <p class="form-error" id="holdError" hidden></p>
    <div class="sheet-actions">
      ${!loan && editing && canFinishDent() ? `<button type="button" class="btn ghost danger" id="dentRemove">Take off list</button><span class="spacer"></span>` : ''}
      <button type="button" class="btn ghost" data-close>Cancel</button>
      <button type="submit" class="btn primary">${editing ? 'Save' : loan ? 'Loan car' : 'Add to Dent list'}</button>
    </div>
  </form>`);
  const form = $('#holdForm', sheet);
  // Dent photos: kept ones (paths) + new ones (files), at most 3
  const MAX_DENT_PHOTOS = 3;
  const keptPhotos = loan ? [] : [...(editing ? v.dent_photos ?? [] : [])];
  const newPhotos = [];
  const previews = new Map();  // file → preview link (freed when the sheet closes)
  const preview = file => { if (!previews.has(file)) previews.set(file, URL.createObjectURL(file)); return previews.get(file); };
  const freePreviews = () => { previews.forEach(u => URL.revokeObjectURL(u)); previews.clear(); };
  const drawDentPhotos = () => {
    const box = $('#dentPhotos', form);
    if (!box) return;
    const tiles = [
      ...keptPhotos.map((p, i) => `<span class="dp"><img src="${esc(photoSrc(p) ?? '')}" alt=""><button type="button" data-drop-kept="${i}" aria-label="Remove">✕</button><button type="button" class="dp-pen" data-mark-kept="${i}" aria-label="Draw on this photo">✏️</button></span>`),
      ...newPhotos.map((file, i) => `<span class="dp"><img src="${preview(file)}" alt=""><button type="button" data-drop-new="${i}" aria-label="Remove">✕</button><button type="button" class="dp-pen" data-mark-new="${i}" aria-label="Draw on this photo">✏️</button></span>`),
    ];
    const room = keptPhotos.length + newPhotos.length < MAX_DENT_PHOTOS;
    box.innerHTML = tiles.join('') + (room ? `<label class="dp add">📷<small>Add photo</small><input type="file" accept="image/*" id="dentPhotoInput" hidden></label>` : '')
      + (tiles.length ? '<small class="dp-tip">✏️ on a photo: circle the dent</small>' : '');
  };
  drawDentPhotos();
  form.addEventListener('change', async e => {
    if (e.target.id !== 'dentPhotoInput') return;
    let file = e.target.files?.[0];
    if (!file || keptPhotos.length + newPhotos.length >= MAX_DENT_PHOTOS) return drawDentPhotos();
    // straight to the pen: circle the dent (Skip keeps the photo as it is)
    const marked = await openMarkup(preview(file), { cancel: 'Skip' });
    if (marked) { URL.revokeObjectURL(previews.get(file)); previews.delete(file); file = marked; }
    newPhotos.push(file);
    drawDentPhotos();
  });
  form.addEventListener('click', async e => {
    const k = e.target.closest('[data-drop-kept]'), n = e.target.closest('[data-drop-new]');
    if (k) { keptPhotos.splice(Number(k.dataset.dropKept), 1); drawDentPhotos(); }
    if (n) { newPhotos.splice(Number(n.dataset.dropNew), 1); drawDentPhotos(); }
    const mk = e.target.closest('[data-mark-kept]'), mn = e.target.closest('[data-mark-new]');
    if (mn) {
      const i = Number(mn.dataset.markNew), file = newPhotos[i];
      const marked = await openMarkup(preview(file));
      if (marked) { URL.revokeObjectURL(previews.get(file)); previews.delete(file); newPhotos[i] = marked; drawDentPhotos(); }
    }
    if (mk) {
      // a saved photo: the drawn copy is uploaded on Save, the old file deleted then
      const i = Number(mk.dataset.markKept);
      const marked = await openMarkup((await fullPhotoUrl(keptPhotos[i])) ?? photoSrc(keptPhotos[i]) ?? '');
      if (marked) { keptPhotos.splice(i, 1); newPhotos.push(marked); drawDentPhotos(); }
    }
  });
  form.onsubmit = async e => {
    e.preventDefault();
    const f = form.elements;
    const now = new Date().toISOString();
    const patch = loan
      ? { hold: 'loan', loan_to: clean(f.loan_to.value), loan_phone: clean(f.loan_phone.value),
          loan_due: f.loan_due.value || null, loan_since: editing ? v.loan_since : now }
      : { dent_notes: clean(f.dent_notes.value), dent_since: editing ? v.dent_since : now };
    const fail = msg => { const el = $('#holdError', form); el.textContent = msg; el.hidden = false; };
    if (loan && !patch.loan_to) return fail('Enter the customer’s name.');
    if (!loan && !patch.dent_notes) return fail('Write where the dent is.');
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    let uploaded = [];
    try {
      if (!loan && $('#dentPhotos', form)) {
        btn.textContent = newPhotos.length ? 'Uploading photos…' : btn.textContent;
        uploaded = await Promise.all(newPhotos.map(uploadPhoto));
        patch.dent_photos = [...keptPhotos, ...uploaded];
      }
      const saved = await updateVehicle(v.id, patch);
      // Photos taken off this dent are deleted
      if (!loan) await removePhotos((v.dent_photos ?? []).filter(p => !keptPhotos.includes(p)));
      await refreshPhotoUrls();
      freePreviews();
      closeSheet();
      renderAll();
      if (editing) toast('Saved');
      else if (loan) announceMove(v, saved);
      else toast('Added to the Dent list', { action: { label: 'Show', run: () => switchTab('dent') } });
    } catch (err) {
      if (uploaded.length) await removePhotos(uploaded);
      btn.disabled = false;
      btn.textContent = editing ? 'Save' : loan ? 'Loan car' : 'Add to Dent list';
      fail(errorText(err));
    }
  };
  $('#dentRemove', form)?.addEventListener('click', () => { closeSheet(); dentDone(v); });
}

// Work log sheet: everything done on the car (newest first) + log new work.
let workSheetFor = null;
function openWorkSheet(v) {
  workSheetFor = v.id;
  const car = [v.make, v.model].map(clean).filter(Boolean).join(' ');
  const sheet = openSheet(`<div class="form">
    ${sheetHead('Work log')}
    <div class="hold-car">${plateHTML(v)}<span class="muted">${esc(car)}</span></div>
    ${v.status !== 'delivered' && worksOnCars() ? `<form id="workForm" class="form" novalidate>
      <label>What did you do?<input name="work_note" autocomplete="off" placeholder="e.g. Grille wrapped, back diffuser sprayed"></label>
      <p class="hint" style="margin:0">Your name and today’s date are added by themselves.</p>
      <p class="form-error" id="workError" hidden></p>
      <div class="sheet-actions" style="position:static"><button type="submit" class="btn primary">🔧 Log it</button></div>
    </form>` : ''}
    <div id="workList"></div>
    <div class="sheet-actions"><button type="button" class="btn ghost" data-close>Close</button></div>
  </div>`);
  drawWorkList();

  const form = $('#workForm', sheet);
  if (form) form.onsubmit = async e => {
    e.preventDefault();
    const note = clean(form.elements.work_note.value);
    const fail = msg => { const el = $('#workError', form); el.textContent = msg; el.hidden = false; };
    if (!note) return fail('Write what you did.');
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    const { error } = await sb.from('vehicle_work_log').insert({ vehicle_id: v.id, note });
    btn.disabled = false;
    if (error) return fail(errorText(error));
    form.elements.work_note.value = '';
    $('#workError', form).hidden = true;
    await loadWorkLog();
    renderAll();
    drawWorkList();
    toast('Logged');
  };
  $('#workList', sheet).addEventListener('click', async e => {
    const b = e.target.closest('[data-work-del]');
    if (!b || !confirmTap(b, 'Delete?')) return;
    const { error } = await sb.from('vehicle_work_log').delete().eq('id', Number(b.dataset.workDel));
    if (error) return toast(errorText(error), { error: true });
    await loadWorkLog();
    renderAll();
    drawWorkList();
  });
}

function drawWorkList() {
  const box = $('#workList');
  const v = S.vehicles.get(workSheetFor);
  if (!box || !v) return;
  const log = workLog(v);
  box.innerHTML = log.length ? `<div class="section-label">Done on this car (${log.length})</div>` + log.map(w => `<div class="work-row">
      <span>${w.issue_id ? '✅' : '🔧'}</span>
      <span class="work-main"><strong>${esc(w.note)}</strong>
        <small class="muted">${esc(nameOf(w.created_by))} · ${esc(fmtDate(w.created_at))}</small></span>
      ${isAdmin() || w.created_by === S.me?.id ? `<button type="button" class="btn small ghost danger" data-work-del="${w.id}" aria-label="Delete">✕</button>` : ''}
    </div>`).join('') : '<p class="muted" style="margin:10px 0 0">Nothing logged on this car yet.</p>';
}

function refreshWorkSheet() {
  if (workSheetFor && $('#workList')) drawWorkList();
}

// Issues sheet: what's wrong with the car, mark fixed, add a new one.
let issueSheetFor = null;
function openIssueSheet(v) {
  issueSheetFor = v.id;
  const car = [v.make, v.model].map(clean).filter(Boolean).join(' ');
  const sheet = openSheet(`<div class="form" id="issueSheet">
    ${sheetHead('Issues')}
    <div class="hold-car">${plateHTML(v)}<span class="muted">${esc(car)}</span></div>
    <div id="issueList"></div>
    <div id="matsHint"></div>
    <form id="issueForm" class="form issue-form" novalidate${mechanicOnly() ? ' hidden' : ''}>
      <div class="section-label">Add an issue</div>
      <div class="pills">${Object.entries(ISSUE_KINDS).map(([k, x], n) =>
        `<label class="pill"><input type="radio" name="kind" value="${k}" ${n === 0 ? 'checked' : ''}><span>${x.icon} ${esc(x.label)}</span></label>`).join('')}</div>
      <label>Details<input name="note" autocomplete="off" placeholder="${esc(Object.values(ISSUE_KINDS)[0].hint)}"></label>
      <p class="form-error" id="issueError" hidden></p>
      <div class="sheet-actions">
        <button type="button" class="btn ghost" data-close>Close</button>
        <button type="submit" class="btn primary">Add issue</button>
      </div>
    </form>
    ${mechanicOnly() ? '<div class="sheet-actions"><button type="button" class="btn ghost" data-close>Close</button></div>' : ''}
  </div>`);
  drawIssueList();
  drawMatsHint();

  const form = $('#issueForm', sheet);
  form.addEventListener('change', e => {
    if (e.target.name === 'kind') { form.elements.note.placeholder = ISSUE_KINDS[e.target.value].hint; drawMatsHint(); }
  });
  $('#matsHint', sheet).addEventListener('click', e => {
    const b = e.target.closest('[data-act="matuse"]');
    if (b) { b.disabled = true; useMat(v, Number(b.dataset.mat)); }
  });
  form.onsubmit = async e => {
    e.preventDefault();
    const kind = form.querySelector('[name=kind]:checked').value;
    const note = clean(form.elements.note.value);
    const fail = msg => { const el = $('#issueError', form); el.textContent = msg; el.hidden = false; };
    if (kind === 'other' && !note) return fail('Write what’s wrong.');
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    const { error } = await sb.from('vehicle_issues').insert({ vehicle_id: v.id, kind, note });
    btn.disabled = false;
    if (error) return fail(errorText(error));
    form.elements.note.value = '';
    $('#issueError', form).hidden = true;
    await loadIssues();
    renderAll();
    drawIssueList();
    drawMatsHint();
    toast(kind === 'mats' && S.matsReady && matsFor(v.make, v.model).length ? 'Issue added — mats on the shelf may fit (see above)' : 'Issue added');
  };
  $('#issueList', sheet).addEventListener('click', async e => {
    const b = e.target.closest('[data-issue]');
    if (!b) return;
    const id = Number(b.dataset.issue);
    if (b.dataset.do === 'delete' && !confirmTap(b, 'Delete?')) return;
    const q = sb.from('vehicle_issues');
    const { error } = b.dataset.do === 'delete' ? await q.delete().eq('id', id)
      : await q.update({ fixed_at: new Date().toISOString() }).eq('id', id);
    if (error) return toast(errorText(error), { error: true });
    await Promise.all([loadIssues(), loadWorkLog()]);
    renderAll();
    drawIssueList();
    drawMatsHint();
    if (b.dataset.do === 'fixed') {
      toast('Marked as fixed', { action: { label: 'Undo', run: async () => {
        await sb.from('vehicle_issues').update({ fixed_at: null }).eq('id', id);
        await Promise.all([loadIssues(), loadWorkLog()]); renderAll(); refreshIssueSheet();
      } } });
    }
  });
}

function drawIssueList() {
  const box = $('#issueList');
  const v = S.vehicles.get(issueSheetFor);
  if (!box || !v) return;
  const list = openIssues(v);
  box.innerHTML = list.length ? list.map(i => `<div class="issue-row">
      <span class="issue-icon">${ISSUE_KINDS[i.kind]?.icon ?? '⚠️'}</span>
      <span class="issue-main"><strong>${esc(ISSUE_KINDS[i.kind]?.label ?? i.kind)}</strong>${clean(i.note) ? `<span>${esc(i.note)}</span>` : ''}
        <small class="muted">${esc(nameOf(i.created_by))} · ${esc(fmtDate(i.created_at))}</small></span>
      <span class="issue-btns">
        <button type="button" class="btn small accent" data-issue="${i.id}" data-do="fixed">${ICON.check} Fixed</button>
        ${isAdmin() || i.created_by === S.me?.id ? `<button type="button" class="btn small ghost danger" data-issue="${i.id}" data-do="delete" aria-label="Delete">✕</button>` : ''}
      </span>
    </div>`).join('') : '<p class="muted" style="margin:6px 0">No open issues on this car.</p>';
}

// Someone else changed issues while the sheet is open: redraw it
function refreshIssueSheet() {
  if (issueSheetFor && $('#issueList')) drawIssueList();
}

// Bodyshop (panel beating & paint): the car goes out until "Back from bodyshop".
function openBodyshopForm(v) {
  const editing = v.hold === 'bodyshop';
  const car = [v.make, v.model].map(clean).filter(Boolean).join(' ');
  const sheet = openSheet(`<form class="form" id="bodyForm" novalidate>
    ${sheetHead(editing ? 'Bodyshop details' : 'Send to the bodyshop')}
    <div class="hold-car">${plateHTML(v)}<span class="muted">${esc(car)}</span></div>
    <label>What’s being done<textarea name="body_notes" rows="3" placeholder="e.g. respray rear bumper, repair driver door">${esc(v.body_notes)}</textarea></label>
    <label>Bodyshop<input name="body_place" value="${esc(v.body_place)}" placeholder="e.g. Longford Bodyworks" autocapitalize="words"></label>
    <label>Back by<input name="body_due" type="date" value="${esc(v.body_due)}"></label>
    <p class="form-error" id="bodyError" hidden></p>
    <div class="sheet-actions">
      <button type="button" class="btn ghost" data-close>Cancel</button>
      <button type="submit" class="btn primary">${editing ? 'Save' : 'Send to bodyshop'}</button>
    </div>
  </form>`);
  const form = $('#bodyForm', sheet);
  form.onsubmit = async e => {
    e.preventDefault();
    const f = form.elements;
    const patch = { hold: 'bodyshop', body_notes: clean(f.body_notes.value), body_place: clean(f.body_place.value),
      body_due: f.body_due.value || null, body_since: editing ? v.body_since : new Date().toISOString() };
    const fail = msg => { const el = $('#bodyError', form); el.textContent = msg; el.hidden = false; };
    if (!patch.body_notes) return fail('Write what’s being done.');
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      const saved = await updateVehicle(v.id, patch);
      closeSheet();
      renderAll();
      if (editing) toast('Saved');
      else announceMove(v, saved);
    } catch (err) {
      btn.disabled = false;
      fail(errorText(err));
    }
  };
}

// Dents done (059_*.sql): one history_events line per "Done" (kept when the car
// is deleted; who tapped Done, where the dent was). Feeds the count on the
// Dent tab and the month-by-month sheet. The work log line is written by the DB too.
async function loadDentHist() {
  const since = `${new Date().getFullYear() - 2}-01-01`;
  const { data, error } = await sb.from('history_events').select('*').eq('kind', 'dent').gte('at', since).order('at', { ascending: false });
  S.dentHistReady = !error;
  S.dentHist = data ?? [];
}

async function afterDentChange() {
  await Promise.all([loadDentHist(), loadWorkLog()]);
  renderAll();
}

const dentsIn = (y, m = null) => (S.dentHist ?? []).filter(h => {
  const d = new Date(h.at);
  return d.getFullYear() === y && (m === null || d.getMonth() === m);
});

// Like the pay report: period buttons + two Excel downloads, then month by month for a year.
const DENT_PRESETS = [['this-month', 'This month'], ['this-week', 'This week'], ['last-week', 'Last week'], ['last-month', 'Last month'], ['this-year', 'This year']];
const dentStats = { preset: 'this-month', y: new Date().getFullYear(), m: null, cars: false, months: false };

function dentRange() {
  if (dentStats.m !== null) return [new Date(dentStats.y, dentStats.m, 1), new Date(dentStats.y, dentStats.m + 1, 1)];
  if (dentStats.preset === 'this-year') { const y = new Date().getFullYear(); return [new Date(y, 0, 1), new Date(y + 1, 0, 1)]; }
  return presetRange(dentStats.preset);
}
const dentsBetween = (a, b) => (S.dentHist ?? []).filter(h => { const d = new Date(h.at); return d >= a && d < b; });
const dentPlate = h => [h.reg_ie, h.reg_imp].map(clean).filter(Boolean).join(' / ');
const dentCar = h => [h.make, h.model].map(clean).filter(Boolean).join(' ');

// The report on top of the Dent tab (like the pay report): period, Excel, who did how many;
// the cars and the month-by-month bars fold open.
function dentStatsHTML() {
  if (!S.dentHistReady) return '';
  const now = new Date();
  const [a, b] = dentRange();
  const last = addDays(b, -1);
  const label = dentStats.m !== null ? `${MONTHS[dentStats.m]} ${dentStats.y}` : `${longDate(a)} – ${longDate(last)}`;
  const list = dentsBetween(a, b);
  const people = new Map();
  for (const h of list) people.set(nameOf(h.by_id), (people.get(nameOf(h.by_id)) ?? 0) + 1);
  const y = dentStats.y, thisYear = y === now.getFullYear();
  const per = MONTHS.map((_, i) => dentsIn(y, i).length);
  const most = Math.max(1, ...per);
  const oldest = (S.dentHist ?? []).length ? new Date(S.dentHist[S.dentHist.length - 1].at).getFullYear() : y;
  return `<div class="panel dent-report">
    <div class="dent-report-top">
      <div>
        <h2>🔨 Dents done</h2>
        <div class="presets">${DENT_PRESETS.map(([k, l]) => `<button type="button" class="btn small${dentStats.m === null && dentStats.preset === k ? ' primary' : ''}" data-dp="${k}">${l}</button>`).join('')}</div>
        <div class="report-actions">
          <button type="button" class="btn small" data-dcsv="summary">Download summary (Excel)</button>
          <button type="button" class="btn small" data-dcsv="list">Download full list (Excel)</button>
        </div>
      </div>
      <div class="dent-total"><b>${list.length}</b><small>${esc(label)}</small>
        ${people.size ? `<div class="dent-people">${[...people].sort((p, q) => q[1] - p[1]).map(([n, c]) => `<span class="dent-person">${esc(n)} <strong>${c}</strong></span>`).join('')}</div>` : ''}</div>
    </div>
    <details class="dent-fold"${dentStats.cars ? ' open' : ''}><summary data-dfold="cars">The cars (${list.length})</summary>
      ${list.length ? `<div class="dent-hist">${list.map(h => `<div class="dent-hist-row">
        <span class="dent-hist-day">${esc(fmtDate(h.at, false))}</span>
        <span><strong>${esc(dentPlate(h) || '—')}</strong> ${esc(dentCar(h))}
          <small>✓ ${esc(nameOf(h.by_id))}${clean(h.note) ? ` · ${esc(h.note)}` : ''}</small></span>
      </div>`).join('')}</div>` : '<p class="muted">No dents done in this period.</p>'}
    </details>
    <details class="dent-fold"${dentStats.months ? ' open' : ''}><summary data-dfold="months">Month by month</summary>
      <div class="cost-nav dent-nav">
        <button type="button" class="btn small ghost" data-dy="-1" aria-label="Previous year"${y <= Math.min(oldest, now.getFullYear()) ? ' disabled' : ''}>‹</button>
        <strong>${y} · ${per.reduce((p, q) => p + q, 0)}</strong>
        <button type="button" class="btn small ghost" data-dy="1" aria-label="Next year"${thisYear ? ' disabled' : ''}>›</button>
      </div>
      <div class="ov-bars">${MONTHS.map((name, i) => `<button type="button" class="ov-bar${dentStats.m === i ? ' on' : ''}" data-dm="${i}"${thisYear && i > now.getMonth() ? ' disabled' : ''}><span>${name}</span>
        <span class="ov-track"><span class="ov-fill dent" style="width:${Math.round(per[i] / most * 100)}%"></span></span><strong>${per[i] || '—'}</strong></button>`).join('')}</div>
    </details>
  </div>`;
}

// Clicks inside that report (from onListClick); true when handled
function onDentReportClick(e) {
  const t = e.target;
  const fold = t.closest('[data-dfold]');
  if (fold) { const k = fold.dataset.dfold; dentStats[k] = !fold.parentElement.open; return true; }  // the <details> opens by itself
  const p = t.closest('[data-dp]'), m = t.closest('[data-dm]'), y = t.closest('[data-dy]'), csv = t.closest('[data-dcsv]');
  if (!(p || m || y || csv)) return false;
  if (p) { dentStats.preset = p.dataset.dp; dentStats.m = null; dentStats.y = new Date().getFullYear(); }
  if (m) dentStats.m = Number(m.dataset.dm);
  if (y) { dentStats.y += Number(y.dataset.dy); dentStats.m = null; }
  if (csv) {
    const [a, b] = dentRange();
    const last = addDays(b, -1);
    const label = dentStats.m !== null ? `${MONTHS[dentStats.m]} ${dentStats.y}` : `${longDate(a)} – ${longDate(last)}`;
    const list = dentsBetween(a, b);
    const people = new Map();
    for (const h of list) people.set(nameOf(h.by_id), (people.get(nameOf(h.by_id)) ?? 0) + 1);
    const tag = `${inputDate(a)}_${inputDate(last)}`;
    if (csv.dataset.dcsv === 'summary') downloadCsv(`dents_summary_${tag}.csv`, [['Team member', 'Dents', 'Period'],
      ...[...people].sort((p1, q) => q[1] - p1[1]).map(([n, c]) => [n, c, label]), ['Total', list.length, label]]);
    else downloadCsv(`dents_${tag}.csv`, [['Date', 'Plate', 'Car', 'Where', 'Done by'],
      ...[...list].reverse().map(h => [csvDate(h.at), dentPlate(h), dentCar(h), h.note, nameOf(h.by_id)])]);
    return true;
  }
  renderList();
  return true;
}

// Take a car off the Dent list (repair done), with Undo.
async function dentDone(v) {
  const photos = v.dent_photos ?? [];
  const patch = { dent_notes: '', dent_date: null, dent_since: null, ...('dent_photos' in v ? { dent_photos: [] } : {}) };
  const undo = { dent_notes: v.dent_notes, dent_date: v.dent_date, dent_since: v.dent_since, ...('dent_photos' in v ? { dent_photos: photos } : {}) };
  let undone = false;
  try {
    await updateVehicle(v.id, patch);
    renderAll();
    toast('Dent done — taken off the list', {
      action: { label: 'Undo', run: async () => { undone = true; await updateVehicle(v.id, undo); await afterDentChange(); } },
    });
    afterDentChange();
    // The photos are deleted once the Undo is no longer offered
    if (photos.length) setTimeout(() => { if (!undone) removePhotos(photos); }, 9000);
  } catch (err) { toast(errorText(err), { error: true }); }
}

async function releaseHold(v) {
  const kind = v.hold;
  const patch = { hold: null };
  for (const k of HOLD_FIELDS[kind] ?? []) patch[k] = k.endsWith('_since') || k.endsWith('_due') ? null : '';
  const undo = { hold: kind };
  for (const k of HOLD_FIELDS[kind] ?? []) undo[k] = v[k];
  try {
    const saved = await updateVehicle(v.id, patch);
    renderAll();
    toast(`${{ loan: 'Returned', bodyshop: 'Back from bodyshop' }[kind] ?? 'Done'} — back in ${TAB_TITLE[tabOf(saved)]}`, {
      action: { label: 'Undo', run: async () => { await updateVehicle(v.id, undo); renderAll(); } },
    });
  } catch (err) { toast(errorText(err), { error: true }); }
}

async function purgeOld() {
  const btn = $('#purgeBtn');
  if (!confirmTap(btn, `Delete delivered > ${PURGE_DAYS} days? Tap again`)) return;
  const cutoff = new Date(Date.now() - PURGE_DAYS * 864e5).toISOString();
  try {
    const { data, error } = await sb.from('vehicles').delete()
      .eq('status', 'delivered').lt('delivered_at', cutoff).select('*');
    if (error) throw error;
    data.forEach(r => S.vehicles.delete(r.id));
    await removePhotos(data.flatMap(r => [r.photo_path, ...(r.dent_photos ?? [])]));
    renderAll();
    toast(data.length ? `Deleted ${data.length} old record${data.length === 1 ? '' : 's'}` : 'Nothing older than 30 days');
  } catch (err) { toast(errorText(err), { error: true }); }
}

// ---------------------------------------------------------------------
// Sheets
// ---------------------------------------------------------------------
// Sheets slide/zoom in and out like a Mac / iPhone sheet; a sheet opened while
// the last one is still closing just takes over.
let sheetClosing = null;
const calmMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function openSheet(html) {
  const sheet = $('#sheet');
  clearTimeout(sheetClosing); sheetClosing = null;
  $('#sheetBackdrop').classList.remove('closing');
  sheet.onchange = null;  // drop handlers left by the previous sheet
  sheet.innerHTML = html;
  $('#sheetBackdrop').hidden = false;
  document.body.style.overflow = 'hidden';
  // Always start at the top (photo first), not where the last sheet was scrolled to
  sheet.scrollTop = 0;
  requestAnimationFrame(() => { sheet.scrollTop = 0; });
  return sheet;
}

function closeSheet() {
  const back = $('#sheetBackdrop');
  const done = () => {
    sheetClosing = null;
    back.classList.remove('closing');
    back.hidden = true;
    $('#sheet').innerHTML = '';
    document.body.style.overflow = '';
  };
  if (back.hidden || calmMotion()) return done();
  clearTimeout(sheetClosing);
  back.classList.add('closing');
  sheetClosing = setTimeout(done, 200);
}

// Tapping a tab: the new list fades up into place
function fadeInList() {
  if (calmMotion()) return;
  $('#list')?.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }],
    { duration: 260, easing: 'cubic-bezier(.32,.72,0,1)' });
}

const sheetHead = title => `<div class="sheet-head"><h2>${esc(title)}</h2><button type="button" class="icon-btn" data-close aria-label="Close">${ICON.close}</button></div>`;

// Any stored photo, full size (e.g. a dent photo)
async function openPhotoPath(path, title) {
  const url = path && await fullPhotoUrl(path);
  if (url) openSheet(`${sheetHead(title || 'Photo')}<img class="photo-full" src="${esc(url)}" alt="">`);
}

async function openPhoto(v) {
  const url = v.photo_path && await fullPhotoUrl(v.photo_path);
  if (!url) return;
  openSheet(`${sheetHead([v.reg_ie, v.reg_imp].filter(Boolean).join(' / '))}<img class="photo-full" src="${esc(url)}" alt="">`);
}

// Stock → "Photos": tick the cars that need photos and print a list for the day.
// Tick several cars from a searchable list (Photos list, Refresh list)
// quick: an extra "tick these" link, e.g. { label: 'Added last 7 days', test: v => … }; note(v): a short line per car
function openCarPicker({ title, intro = '', cars, allButton = false, quick = null, note = null, actionLabel, onAction }) {
  const picked = new Set();
  const sheet = openSheet(`${sheetHead(title)}
    ${intro ? `<p class="muted" style="margin:0 0 8px">${esc(intro)}</p>` : ''}
    <input type="search" id="pickSearch" placeholder="Search by plate, make or model" autocomplete="off">
    <div class="photo-tools">
      ${quick && cars.some(quick.test) ? `<button type="button" class="link-btn" id="pickQuick">${esc(quick.label)} (${cars.filter(quick.test).length})</button>` : ''}
      ${allButton ? '<button type="button" class="link-btn" id="pickAll">Select all</button>' : ''}
      <button type="button" class="link-btn" id="pickNone">Clear</button>
      <span class="muted" id="pickCount">0 selected</span>
    </div>
    <div class="pick-list" id="pickList"></div>
    <div class="sheet-actions">
      <button type="button" class="btn ghost" data-close>Cancel</button>
      <button type="button" class="btn primary" id="pickGo" disabled>${actionLabel}</button>
    </div>`);
  const draw = () => {
    const q = norm($('#pickSearch', sheet).value);
    const shown = cars.filter(v => !q || [v.reg_ie, v.reg_imp, v.make, v.model].some(f => norm(f).includes(q)));
    $('#pickList', sheet).innerHTML = shown.length ? shown.map(v => {
      const url = photoSrc(v.photo_path);
      return `<label class="pick photo-pick">
        <input type="checkbox" data-id="${v.id}" ${picked.has(v.id) ? 'checked' : ''}>
        ${url ? `<img class="thumb" src="${esc(url)}" alt="">` : `<span class="thumb placeholder">${ICON.car}</span>`}
        <span>${plateHTML(v)}<span class="muted">${esc([v.make, v.model].map(clean).filter(Boolean).join(' '))}${clean(v.color) ? ` · ${esc(v.color)}` : ''}${isSold(v) ? ' · SOLD' : ''}</span>${note && note(v) ? `<small class="pick-note">${note(v)}</small>` : ''}</span>
      </label>`;
    }).join('') : '<p class="empty">No cars match.</p>';
  };
  const update = () => {
    $('#pickCount', sheet).textContent = `${picked.size} selected`;
    $('#pickGo', sheet).disabled = !picked.size;
  };
  draw();
  $('#pickSearch', sheet).addEventListener('input', draw);
  $('#pickList', sheet).addEventListener('change', e => {
    const id = e.target.dataset.id;
    if (!id) return;
    e.target.checked ? picked.add(id) : picked.delete(id);
    update();
  });
  $('#pickQuick', sheet)?.addEventListener('click', () => { cars.filter(quick.test).forEach(v => picked.add(v.id)); draw(); update(); });
  $('#pickAll', sheet)?.addEventListener('click', () => { $$('#pickList [data-id]', sheet).forEach(b => picked.add(b.dataset.id)); draw(); update(); });
  $('#pickNone', sheet).onclick = () => { picked.clear(); draw(); update(); };
  $('#pickGo', sheet).onclick = () => onAction(cars.filter(v => picked.has(v.id)));
}

// Stock cars that already left (sold / gone before the app was used for everything):
// tick them and they're deleted, after an Undo. Pay records (service_completions) stay.
function openTidyStock() {
  openCarPicker({
    title: '🧹 Cars no longer here',
    intro: 'Oldest first. Tick the cars that are gone (sold or taken away and never marked in the app). They are removed from the app — the jobs already done on them stay in the pay report.',
    cars: [...S.vehicles.values()].filter(v => v.status === 'stock')
      .sort((a, b) => new Date(a.created_at ?? 0) - new Date(b.created_at ?? 0) || byMakeModel(a, b)),
    note: v => {
      const d = daysSince(v.created_at);
      return [`in the app ${d === 0 ? 'since today' : d === 1 ? '1 day' : `${d} days`}`,
        v.stock_status === 'due_in' && 'due in', v.hold === 'loan' && 'on loan', v.hold === 'bodyshop' && 'at the bodyshop']
        .filter(Boolean).join(' · ');
    },
    actionLabel: '🗑 Remove from the app',
    onAction: cars => {
      const btn = $('#pickGo');
      if (!confirmTap(btn, `Tap again to remove ${plural(cars.length, 'car')}`)) return;
      closeSheet();
      tidyStock(cars);
    },
  });
}

function tidyStock(cars) {
  cars.forEach(v => S.vehicles.delete(v.id));
  renderAll();
  let undone = false;
  const save = setTimeout(async () => {
    if (undone) return;
    let failed = 0;
    for (const v of cars) {
      try {
        const { error } = await sb.from('vehicles').delete().eq('id', v.id);
        if (error) throw error;
        await removePhotos([v.photo_path, ...(v.dent_photos ?? [])]).catch(() => {});
      } catch (err) {
        failed++;
        S.vehicles.set(v.id, v);
        toast(errorText(err), { error: true });
      }
    }
    if (failed) renderAll();
  }, 8000);
  toast(`${plural(cars.length, 'car')} removed from the app`, {
    action: { label: 'Undo', run: () => { undone = true; clearTimeout(save); cars.forEach(v => S.vehicles.set(v.id, v)); renderAll(); } },
  });
}

const byMakeModel = (a, b) => [a.make, a.model].join(' ').localeCompare([b.make, b.model].join(' '));

function openPhotoPicker() {
  // Only cars on site (not out on loan or at the bodyshop)
  openCarPicker({
    title: 'Photos list', intro: 'Newest cars first. Tick the cars that need photos, then print the list.', allButton: true,
    // newest arrivals first; one tap ticks everything added in the last 7 days
    cars: [...S.vehicles.values()].filter(v => v.status === 'stock' && !['loan', 'bodyshop'].includes(v.hold))
      .sort((a, b) => new Date(b.created_at ?? 0) - new Date(a.created_at ?? 0) || byMakeModel(a, b)),
    quick: { label: 'Added last 7 days', test: v => daysSince(v.created_at) <= 7 },
    note: v => { const d = daysSince(v.created_at); return d <= 7 ? `<b>NEW</b> · added ${d === 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`}` : ''; },
    actionLabel: '🖨 Print photo list', onAction: printPhotoList,
  });
}

function printPhotoList(cars) {
  if (!cars.length) return;
  printDoc({
    title: 'Photos', summary: plural(cars.length, 'car'),
    how: 'Tick ☐ when the photos of a car are done.',
    columns: ['Plate', 'Car', 'Colour', 'Photos done'],
    rows: cars.map(v => ({ cells: [
      { html: plateCell(v), cls: 'plate-cell' },
      { html: `<strong>${esc([v.make, v.model].map(clean).filter(Boolean).join(' ') || 'Unknown vehicle')}</strong>` },
      { html: esc(v.color || '—') },
      { html: '<span class="tick">☐</span>' },
    ] })),
  });
}

// Makes already in the app, one spelling each (the most used: "BMW", not "Bmw")
function bestSpellings(values) {
  const by = new Map();
  for (const raw of values) {
    const v = clean(raw); if (!v) continue;
    const k = v.toLowerCase();
    if (!by.has(k)) by.set(k, new Map());
    by.get(k).set(v, (by.get(k).get(v) ?? 0) + 1);
  }
  return [...by.values()].map(spell => [...spell.entries()].sort((a, b) => b[1] - a[1])[0][0]).sort((a, b) => a.localeCompare(b));
}
const knownMakes = () => bestSpellings([...S.vehicles.values()].map(x => x.make));
const knownModels = make => bestSpellings([...S.vehicles.values()]
  .filter(x => clean(x.make).toLowerCase() === clean(make).toLowerCase())
  .map(x => clean(x.model).replace(/\s*\(\d{4}\)\s*$/, '')));  // without "(2022)"

// Plates: tidy them, put a UK plate in the Import box (and an Irish one in the
// Irish box), show the year, and refill make / model / colour from a past visit.
function wirePlateHelpers(form, isNew) {
  const f = form.elements, hint = $('#plateHint', form);
  const showHint = () => {
    const infos = [f.reg_ie.value, f.reg_imp.value].map(plateInfo).filter(Boolean);
    const info = infos[0];
    if (!info) { hint.innerHTML = 'At least one registration is required.'; return; }
    const hasYear = /\(\d{4}\)|\b(19|20)\d{2}\b/.test(f.model.value);
    hint.innerHTML = `${info.kind === 'ie' ? 'Irish' : 'UK'} plate · first registered <b>${esc(info.when)}</b>`
      + (hasYear || !clean(f.model.value) ? '' : ` · <button type="button" class="link-btn" id="addYear">Add (${info.year}) to model</button>`);
    $('#addYear', form)?.addEventListener('click', () => { f.model.value = `${clean(f.model.value)} (${info.year})`; showHint(); });
  };
  const tidy = () => {
    for (const [here, there] of [['reg_ie', 'reg_imp'], ['reg_imp', 'reg_ie']]) {
      const info = plateInfo(f[here].value);
      if (!info) continue;
      const belongs = info.kind === 'ie' ? 'reg_ie' : 'reg_imp';
      if (belongs !== here && !clean(f[there].value)) { f[there].value = info.text; f[here].value = ''; }
      else f[here].value = info.text;
    }
    // A car that's been here before (e.g. delivered and back): fill what's empty
    if (isNew && !clean(f.make.value) && !clean(f.model.value)) {
      const keys = [f.reg_ie.value, f.reg_imp.value].map(plateKey).filter(Boolean);
      const before = [...S.vehicles.values()].find(x => [x.reg_ie, x.reg_imp].some(r => r && keys.includes(plateKey(r))));
      if (before) {
        f.make.value = before.make || '';
        f.model.value = before.model || '';
        if (!clean(f.color.value)) f.color.value = before.color || '';
        f.color.dispatchEvent(new Event('input'));
        toast('Filled in from when this car was here before');
      }
    }
    showHint();
  };
  f.reg_ie.addEventListener('blur', tidy);
  f.reg_imp.addEventListener('blur', tidy);
  f.reg_ie.addEventListener('input', showHint);
  f.reg_imp.addEventListener('input', showHint);
  f.model.addEventListener('input', showHint);
  const fillModels = () => { $('#modelList', form).innerHTML = knownModels(f.make.value).map(m => `<option value="${esc(m)}">`).join(''); };
  f.make.addEventListener('input', fillModels);
  f.make.addEventListener('change', fillModels);
  fillModels();
  showHint();
}

// Vehicle form. Modes:
//   {}                          new stock vehicle ("Already sold" for a car sold on arrival)
//   { vehicle }                 edit
//   { vehicle, convert: true }  stock → sold
function openVehicleForm({ vehicle = null, convert = false } = {}) {
  const v = vehicle ?? {};
  const isNew = !vehicle;
  const soldFields = convert || (vehicle && vehicle.status !== 'stock');
  const canBeSold = isNew;  // New stock: "Already sold" shows the sale fields
  const title = convert ? 'Mark as sold' : isNew ? 'New stock vehicle' : 'Edit vehicle';
  const services = isNew ? [] : v.services;  // new cars: pick what they need
  const sellers = [...new Set([...S.vehicles.values()].map(x => clean(x.seller)).filter(Boolean))].sort();

  let newFile = null;
  let removePhoto = false;
  let previewUrl = null;
  const existingUrl = photoSrc(v.photo_path);

  const svcPill = s => {
    const locked = !isNew && v[`${s.key}_state`] === 'done';
    return `<label class="pill"><input type="checkbox" name="svc_${s.key}" ${services.includes(s.key) ? 'checked' : ''}><span>${esc(s.label)}${locked ? ' ✓' : ''}</span></label>`;
  };

  const sheet = openSheet(`<form class="form" id="vform" novalidate>
    ${sheetHead(title)}
    <div class="photo-field">
      <div class="photo-preview" id="photoPreview">${existingUrl ? `<img src="${esc(existingUrl)}" alt="">` : ICON.camera}</div>
      <div class="photo-buttons">
        <label class="btn small">${existingUrl ? 'Change photo' : 'Add photo'}<input type="file" accept="image/*" id="photoInput" hidden></label>
        <button type="button" class="btn small ghost danger" id="photoRemove" ${existingUrl ? '' : 'hidden'}>Remove</button>
      </div>
    </div>
    <div class="grid2">
      <label>Irish reg (IRL)<input name="reg_ie" class="plate-input" value="${esc(v.reg_ie)}" autocapitalize="characters" autocomplete="off"></label>
      <label>Import reg (IMP)<input name="reg_imp" class="plate-input" value="${esc(v.reg_imp)}" autocapitalize="characters" autocomplete="off"></label>
    </div>
    <p class="hint" id="plateHint">At least one registration is required.</p>
    <div class="grid2">
      <label>Make<input name="make" value="${esc(v.make)}" autocapitalize="words" list="makeList" autocomplete="off"></label>
      <label>Model<input name="model" value="${esc(v.model)}" autocapitalize="words" list="modelList" autocomplete="off"></label>
      <datalist id="makeList">${knownMakes().map(m => `<option value="${esc(m)}">`).join('')}</datalist>
      <datalist id="modelList"></datalist>
    </div>
    <label>Colour<input name="color" value="${esc(v.color)}" autocapitalize="words"></label>
    <div class="swatches" id="swatches">${COLOURS.map(([n, h]) => `<button type="button" class="swatch" data-colour="${n}"><span class="dot" style="background:${h}"></span>${n}</button>`).join('')}</div>
    ${batteryReady() ? `<div class="section-label">Engine</div>
    <div class="pills" id="ptPills">${POWERTRAINS.map(([k, label]) => `<label class="pill"><input type="radio" name="powertrain" value="${k}" ${(PLUG_IN.includes(v.powertrain) ? v.powertrain : '') === k ? 'checked' : ''}><span>${k ? '🔋 ' : ''}${label}</span></label>`).join('')}</div>` : ''}
    <label>DOE / NCT<input name="vrt_nct" value="${esc(v.vrt_nct)}" placeholder="e.g. done, DOE pending, 12 Oct"></label>
    <fieldset><legend>Services needed${isNew ? ' — pick at least one' : ''}</legend><div class="pills" id="svcPills">
      <label class="pill all"><input type="checkbox" id="svcAll" ${CLEANING.every(s => services.includes(s.key)) ? 'checked' : ''}><span>All</span></label>
      ${SERVICES.map(svcPill).join('')}
    </div></fieldset>
    <label id="bodykitBox" ${services.includes('bodykit') ? '' : 'hidden'}>Which body kit?<input name="bodykit_note" value="${esc(v.bodykit_note)}" placeholder="e.g. M Sport front lip + side skirts"></label>
    <div class="section-label">Status</div>
    <div class="pills">
      <label class="pill"><input type="radio" name="stock_status" value="in_stock" ${v.stock_status !== 'due_in' ? 'checked' : ''}><span>On site</span></label>
      <label class="pill"><input type="radio" name="stock_status" value="due_in" ${v.stock_status === 'due_in' ? 'checked' : ''}><span>Due in</span></label>
    </div>
    ${canBeSold ? `<label class="pill sold-toggle" style="margin-top:6px"><input type="checkbox" id="alreadySold"><span>✓ Already sold — stays on top of Stock until all its jobs are done</span></label>` : ''}
    ${soldFields || canBeSold ? `<div id="saleFields" ${soldFields ? '' : 'hidden'}>
      <div class="section-label">Sale</div>
      <div class="grid2">
        <label>Delivery date<input type="date" name="delivery_date" value="${esc(v.delivery_date)}"></label>
        <label>Delivery time<input name="delivery_time" value="${esc(v.delivery_time)}" placeholder="e.g. 5PM"></label>
      </div>
      <button type="button" class="link-btn" id="clearDate" ${v.delivery_date ? '' : 'hidden'} style="margin-top:-6px">✕ No date yet (not confirmed)</button>
      ${!v.delivery_date && clean(v.delivery_day) ? `<p class="hint">Previously noted as “${esc(v.delivery_day)}” — pick the date above.</p>` : ''}
      <label>Salesperson<input name="seller" value="${esc(v.seller)}" list="sellerList" autocapitalize="words"></label>
      <datalist id="sellerList">${sellers.map(s => `<option value="${esc(s)}">`).join('')}</datalist>
      <label>Mechanical<textarea name="mechanical_notes" rows="2">${esc(v.mechanical_notes)}</textarea></label></div>` : ''}
    ${isNew && S.issuesReady ? `<div class="section-label">Issues on arrival (optional)</div>
    <div class="pills" id="arrivalKinds">${Object.entries(ISSUE_KINDS).map(([k, x]) =>
      `<label class="pill"><input type="checkbox" data-arrival="${k}"><span>${x.icon} ${esc(x.label)}</span></label>`).join('')}</div>
    <div id="arrivalNotes" class="arrival-notes"></div>` : ''}
    <label>Notes<textarea name="notes" rows="2">${esc(v.notes)}</textarea></label>
    <p class="form-error" id="formError" hidden></p>
    <div class="sheet-actions">
      <button type="button" class="btn ghost" data-close>Cancel</button>
      <button type="submit" class="btn primary" id="saveBtn">${convert ? 'Mark as sold' : 'Save'}</button>
    </div>
  </form>`);

  const form = $('#vform', sheet);
  wirePlateHelpers(form, isNew);
  const colourInput = form.elements.color;
  const markSwatch = () => $$('.swatch', form).forEach(b => b.classList.toggle('on', b.dataset.colour.toLowerCase() === clean(colourInput.value).toLowerCase()));
  markSwatch();
  $('#swatches', form).addEventListener('click', e => {
    const b = e.target.closest('[data-colour]');
    if (!b) return;
    colourInput.value = b.dataset.colour;
    markSwatch();
  });
  colourInput.addEventListener('input', markSwatch);

  // "All" ticks every cleaning job; it stays in sync when they're ticked one by one.
  const svcBoxes = CLEANING.map(s => form.elements[`svc_${s.key}`]);
  const allBox = $('#svcAll', form);
  allBox.addEventListener('change', () => svcBoxes.forEach(b => { b.checked = allBox.checked; }));
  svcBoxes.forEach(b => b.addEventListener('change', () => { allBox.checked = svcBoxes.every(x => x.checked); }));
  // Body kit ticked → say which kit
  form.elements.svc_bodykit?.addEventListener('change', e => { $('#bodykitBox', form).hidden = !e.target.checked; });

  // Already sold: show the sale fields, and it's a priority (Urgent) unless unticked
  $('#alreadySold', form)?.addEventListener('change', e => {
    $('#saleFields', form).hidden = !e.target.checked;
    $('#saveBtn', form).textContent = e.target.checked ? 'Save as sold' : 'Save';
  });
  // A delivery date can be taken off again (date not confirmed any more)
  const dateIn = form.elements.delivery_date, clearDate = $('#clearDate', form);
  if (dateIn && clearDate) {
    ['input', 'change'].forEach(ev => dateIn.addEventListener(ev, () => { clearDate.hidden = !dateIn.value; }));
    clearDate.onclick = () => { dateIn.value = ''; clearDate.hidden = true; };
  }

  // Issues on arrival: tick a kind → a box for its details appears
  const arrivalNotes = $('#arrivalNotes', form);
  $('#arrivalKinds', form)?.addEventListener('change', () => {
    const typed = Object.fromEntries($$('[data-arrival-note]', form).map(i => [i.dataset.arrivalNote, i.value]));
    arrivalNotes.innerHTML = $$('[data-arrival]:checked', form).map(b => {
      const k = b.dataset.arrival, x = ISSUE_KINDS[k];
      return `<label>${x.icon} ${esc(x.label)}<input data-arrival-note="${k}" value="${esc(typed[k] ?? '')}" placeholder="${esc(x.hint)}" autocomplete="off"></label>`;
    }).join('') + '<div id="arrivalMats"></div>';
    arrivalMats();
  });
  // Mats missing ticked and a set on the shelf fits → say so (it's kept for the car from ⚠ Issues once saved)
  const arrivalMats = () => {
    const box = $('#arrivalMats', form);
    if (!box) return;
    const fake = { make: form.elements.make.value, model: form.elements.model.value };
    const html = $('[data-arrival="mats"]:checked', form) ? matsFitHTML(fake, { buttons: false }) : '';
    box.innerHTML = html ? html + '<p class="hint" style="margin:4px 0 0">After saving, tap <b>⚠ Issues</b> on the car → <b>Use for this car</b>.</p>' : '';
  };
  ['make', 'model'].forEach(n => form.elements[n]?.addEventListener('input', arrivalMats));
  const arrivalIssues = () => $$('[data-arrival]:checked', form).map(b => ({
    kind: b.dataset.arrival,
    note: clean($(`[data-arrival-note="${b.dataset.arrival}"]`, form)?.value),
  }));

  $('#photoInput', form).addEventListener('change', e => {
    const file = e.target.files?.[0];
    if (!file) return;
    newFile = file;
    removePhoto = false;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(file);
    $('#photoPreview', form).innerHTML = `<img src="${previewUrl}" alt="">`;
    $('#photoRemove', form).hidden = false;
  });
  $('#photoRemove', form).addEventListener('click', () => {
    newFile = null;
    removePhoto = true;
    $('#photoPreview', form).innerHTML = ICON.camera;
    $('#photoRemove', form).hidden = true;
    $('#photoInput', form).value = '';
  });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const f = form.elements;
    const showError = msg => { const el = $('#formError', form); el.textContent = msg; el.hidden = false; };

    const row = {
      reg_ie: plate(f.reg_ie.value) || null,
      reg_imp: plate(f.reg_imp.value) || null,
      make: clean(f.make.value),
      model: clean(f.model.value),
      color: clean(f.color.value),
      notes: clean(f.notes.value),
      services: SERVICES.filter(s => f[`svc_${s.key}`].checked).map(s => s.key),
      urgent: false,  // set below: a sold car is a priority until its jobs are done
      stock_status: form.querySelector('[name=stock_status]:checked')?.value ?? 'in_stock',
      vrt_nct: clean(f.vrt_nct.value),
      bodykit_note: clean(f.bodykit_note.value),
    };
    const pt = form.querySelector('[name=powertrain]:checked');
    if (pt) row.powertrain = pt.value;  // (after 052_*.sql)
    if (!row.reg_ie && !row.reg_imp) return showError('Enter at least one registration (IRL or IMP).');
    // (an existing car keeping its plates isn't checked again)
    const samePlates = !isNew && plateKey(row.reg_ie) === plateKey(v.reg_ie) && plateKey(row.reg_imp) === plateKey(v.reg_imp);
    const twin = samePlates ? null : samePlateCar([row.reg_ie, row.reg_imp], v.id);
    if (twin) {
      const name = [twin.make, twin.model].map(clean).filter(Boolean).join(' ') || 'A car';
      const plates = [twin.reg_ie, twin.reg_imp].map(clean).filter(Boolean).join(' / ');
      return showError(`${name} (${plates}) is already in the app — ${TAB_TITLE[tabOf(twin)]} tab. Use that one instead of adding it again.`);
    }
    if (isNew && !row.services.length) return showError('Choose the services this car needs (or tap All).');
    const arrival = isNew ? arrivalIssues() : [];
    if (arrival.some(i => i.kind === 'other' && !i.note)) return showError('Write what’s wrong for “Other”.');
    const soldNow = soldFields || !!$('#alreadySold', form)?.checked;
    // Sold = priority (red SOLD chip + red outline) until its jobs are done (037 clears it then)
    row.urgent = soldNow && (isNew || !v.done_at);
    if (soldNow) Object.assign(row, {
      delivery_date: f.delivery_date.value || null,
      delivery_time: clean(f.delivery_time.value),
      seller: clean(f.seller.value),
      mechanical_notes: clean(f.mechanical_notes.value),
    });
    if (isNew) row.status = soldNow ? 'in_prep' : 'stock';
    if (convert) row.status = 'in_prep';

    const saveBtn = $('#saveBtn', form);
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';
    let uploaded = null;
    try {
      if (newFile) uploaded = row.photo_path = await uploadPhoto(newFile);
      else if (removePhoto) row.photo_path = null;

      let saved;
      if (isNew) {
        const { data, error } = await sb.from('vehicles').insert(row).select().single();
        if (error) throw error;
        saved = data;
        upsertLocal(saved);
        // Issues it arrived with go on the card straight away
        if (arrival.length) {
          const { error: issueError } = await sb.from('vehicle_issues')
            .insert(arrival.map(i => ({ vehicle_id: saved.id, kind: i.kind, note: i.note })));
          if (issueError) toast(`Car added, but the issues weren’t saved: ${errorText(issueError)}`, { error: true });
          await loadIssues();
        }
      } else {
        saved = await updateVehicle(v.id, row);
        if ((newFile || removePhoto) && v.photo_path) await removePhotos([v.photo_path]);
      }
      await refreshPhotoUrls();
      closeSheet();
      if (tabOf(saved) !== S.tab) switchTab(tabOf(saved));
      renderAll();
      toast(convert ? 'Marked as sold' : isNew ? `${soldNow ? 'Sold car added' : 'Vehicle added'}${arrival.length ? ` with ${plural(arrival.length, 'issue')}` : ''}` : 'Saved');
    } catch (err) {
      if (uploaded) await removePhotos([uploaded]);
      showError(errorText(err));
      saveBtn.disabled = false;
      saveBtn.textContent = convert ? 'Mark as sold' : soldNow && !soldFields ? 'Save as sold' : 'Save';
    }
  });
}

function openAccount() {
  const sheet = openSheet(`<form class="form" id="accForm">
    ${sheetHead('Account')}
    <p class="muted">Signed in as <strong>${esc(loginName(S.session.user.email))}</strong>${isAdmin() ? ' · Admin' : ''}</p>
    <label>Display name<input name="name" value="${esc(S.me?.display_name)}" required></label>
    <div class="sheet-actions">
      <button type="button" class="btn ghost danger" id="signOut">Sign out</button>
      <button type="submit" class="btn primary">Save</button>
    </div>
  </form>
  <div class="form" style="margin-top:18px">
    <div class="section-label">Notifications</div>
    <div id="pushBox" class="push-box"><p class="muted">Checking…</p></div>
  </div>
  <form class="form" id="pwChange" style="margin-top:18px">
    <div class="section-label">Change password</div>
    <label>New password<input name="pw" type="password" minlength="6" autocomplete="new-password" required></label>
    <label>Repeat new password<input name="pw2" type="password" minlength="6" autocomplete="new-password" required></label>
    <p class="hint" style="margin:0">At least 6 characters.</p>
    <div class="sheet-actions"><button type="submit" class="btn">Change password</button></div>
  </form>`);
  $('#signOut', sheet).onclick = async () => {
    closeSheet();
    // Stop notifications on this phone for the person signing out
    try { await disablePush(); } catch {}
    await sb.auth.signOut();
  };
  renderPushBox();
  $('#pwChange', sheet).onsubmit = async e => {
    e.preventDefault();
    const { pw, pw2 } = e.target.elements;
    if (pw.value !== pw2.value) return toast('The two passwords don’t match.', { error: true });
    const { error } = await sb.auth.updateUser({ password: pw.value });
    if (error) return toast(error.message, { error: true });
    closeSheet();
    toast('Password changed');
  };
  $('#accForm', sheet).onsubmit = async e => {
    e.preventDefault();
    const name = clean(e.target.elements.name.value);
    if (!name) return;
    const { error } = await sb.from('profiles').update({ display_name: name }).eq('id', S.me.id);
    if (error) return toast(errorText(error), { error: true });
    S.me.display_name = name;
    closeSheet();
    renderAll();
    toast('Name updated');
  };
}

function openNewPassword() {
  const sheet = openSheet(`<form class="form" id="pwForm">
    ${sheetHead('Choose a new password')}
    <label>New password<input name="pw" type="password" minlength="6" autocomplete="new-password" required></label>
    <div class="sheet-actions"><button type="submit" class="btn primary">Save password</button></div>
  </form>`);
  $('#pwForm', sheet).onsubmit = async e => {
    e.preventDefault();
    const { error } = await sb.auth.updateUser({ password: e.target.elements.pw.value });
    if (error) return toast(error.message, { error: true });
    closeSheet();
    toast('Password updated');
  };
}

// ---------------------------------------------------------------------
// Team (admin)
// ---------------------------------------------------------------------
// Team screen: a short list of people (who they are at a glance); tapping one
// opens their settings. What each setting does:
//   services     — the jobs they do: they only see those bubbles on the cars
//                  (nothing ticked = a read-only summary; purely visual)
//   handles_sold — can Start prep / Ready to go on sold cars (Delivered: can_testdrive)
//   sold_alerts  — gets prep / ready notifications and the 8am list
//   sale_alerts  — gets a notification when a car is marked sold (061)
//   loan_alerts  — gets a notification when a car is back from loan
//   can_dent / can_bodyshop — may use Dent / Bodyshop
//   show_count   — sees "my cars this month"
//   can_testdrive — sales team: books viewings, marks test drives, Delivered
//   does_refresh — refresh team: viewing notifications + Start refresh / Refreshed
//   is_admin     — adds / sells / edits cars, loans, the Delivered tab and Pay report
//   system_admin — sees the Team screen (only a system admin can change it)
// The database enforces these too, and only admins can change them.
function personTags(p) {
  const tags = [];
  if (p.system_admin) tags.push('<span class="tag admin">🛠 System admin</span>');
  if (p.is_admin) tags.push('<span class="tag admin">Admin</span>');
  const jobs = SERVICES.filter(s => (p.services ?? []).includes(s.key)).map(s => s.label);
  if (jobs.length) tags.push(...jobs.map(j => `<span class="tag job">${esc(j)}</span>`));
  if (p.handles_sold) tags.push('<span class="tag sold">Prepares sold cars</span>');
  if (p.sold_alerts) tags.push('<span class="tag alerts">🔔 Sold notifications</span>');
  if (p.sale_alerts) tags.push('<span class="tag alerts">💰 New sales</span>');
  if (p.can_dent) tags.push('<span class="tag dent">Dent</span>');
  if (p.can_finish_dent) tags.push('<span class="tag dent">✅ Dent done</span>');
  if (p.can_bodyshop) tags.push('<span class="tag body">Bodyshop</span>');
  if (p.can_testdrive) tags.push('<span class="tag sold">🚗 Sales</span>');
  if (p.does_refresh) tags.push('<span class="tag alerts">🧽 Refresh</span>');
  if (p.loan_alerts) tags.push('<span class="tag alerts">🔔 Loan returns</span>');
  if (p.issue_alerts) tags.push('<span class="tag alerts">🔔 Issues</span>');
  if (p.supply_alerts) tags.push('<span class="tag alerts">🛒 Supplies</span>');
  if (p.shed_costs) tags.push('<span class="tag">💶 Shed costs</span>');
  if (p.doe_nct) tags.push('<span class="tag">🛂 DOE / NCT</span>');
  if (p.can_deliver && !p.can_testdrive) tags.push('<span class="tag sold">✓ Delivered</span>');
  if (p.see_overview) tags.push('<span class="tag">📊 Overview</span>');
  if (p.pay_full) tags.push('<span class="tag job">💶 Paid per Full Valet</span>');
  if (p.show_count) tags.push('<span class="tag">🏁 Counter</span>');
  if (!jobs.length && !p.handles_sold) tags.push('<span class="tag muted">Overview only</span>');
  return tags.join('');
}

function renderTeam() {
  const staff = [...S.profiles.values()].sort((a, b) => a.display_name.localeCompare(b.display_name));
  const seen = p => S.online.has(p.id) ? '<span class="seen on">● Online now</span>'
    : p.last_seen_at ? `<span class="seen">Last seen ${esc(ago(p.last_seen_at))}</span>`
    : 'last_seen_at' in p ? '<span class="seen">Not seen yet</span>' : '';
  const row = p => `<button type="button" class="person-row" data-person="${p.id}">
    <span class="person-avatar${S.online.has(p.id) ? ' online' : ''}">${esc(initials(p.display_name))}</span>
    <span class="person-main"><strong>${esc(p.display_name)}</strong>${seen(p)}<span class="person-tags">${personTags(p)}</span></span>
    <span class="person-chevron" aria-hidden="true">›</span>
  </button>`;
  const group = (title, people) => people.length ? `<div class="panel team-group">
    <h2>${title} <span class="badge grey">${people.length}</span></h2>
    ${people.map(row).join('')}
  </div>` : '';
  const onNow = staff.filter(p => S.online.has(p.id));
  $('#teamView').innerHTML = `
    <div class="panel online-now">
      <h2>🟢 ${onNow.length} online now</h2>
      <p class="muted">${onNow.length ? esc(onNow.map(p => p.display_name).join(', ')) : 'Nobody has the app open right now.'}</p>
    </div>
    ${group('Managers', staff.filter(p => p.is_admin))}
    ${group('Team', staff.filter(p => !p.is_admin))}
    <p class="muted team-hint">Tap a person to change their jobs and settings. New people appear here once their login is created.</p>`;
}

function onTeamClick(e) {
  const btn = e.target.closest('[data-person]');
  if (btn) openPerson(btn.dataset.person);
}

function openPerson(id) {
  const p = S.profiles.get(id);
  if (!p) return;
  const me = p.id === S.me.id;
  const sw = (attr, on, title, help, disabled = false) => `<label class="setting">
    <span><strong>${title}</strong><small>${help}</small></span>
    <span class="switch"><input type="checkbox" ${attr} ${on ? 'checked' : ''} ${disabled ? 'disabled' : ''}><span class="track"></span></span>
  </label>`;
  const sheet = openSheet(`<div class="form person-sheet" data-person-id="${p.id}">
    ${sheetHead(p.display_name)}
    <label>Name<input data-field="display_name" value="${esc(p.display_name)}" autocapitalize="words"></label>

    <div class="section-label">Jobs they do</div>
    <p class="hint" style="margin:0">They get a button for these on the cars. Leave all off (managers) to just see a summary of every job.</p>
    <div class="pills">${SERVICES.map(s => `<label class="pill"><input type="checkbox" data-svc="${s.key}" ${(p.services ?? []).includes(s.key) ? 'checked' : ''}><span>${esc(s.label)}</span></label>`).join('')}</div>

    <div class="section-label">Sold cars</div>
    ${sw('data-flag="sold_alerts"', p.sold_alerts, '🔔 Sold car notifications', 'Only notifications — no buttons. When prep starts or a car is ready, and the day’s list at 8am.')}
    ${'sale_alerts' in p ? sw('data-flag="sale_alerts"', p.sale_alerts, '💰 New sale notifications', 'A notification the moment a car is marked sold: the car, the plate, who sold it and the delivery day.') : ''}
    ${sw('data-flag="handles_sold"', p.handles_sold, 'Start prep / Ready to go buttons', 'Only for the person who prepares sold cars (Ryann). Adds these buttons on every sold car.')}

    ${'can_testdrive' in p ? `<div class="section-label">Sales</div>
    ${sw('data-flag="can_testdrive"', p.can_testdrive, '🚗 Sales: test drives & viewings', 'Books viewings and marks a car out on a test drive and back.')}` : ''}

    ${'does_refresh' in p ? `<div class="section-label">Viewings</div>
    ${sw('data-flag="does_refresh"', p.does_refresh, '🧽 Refresh for viewings', 'Gets a notification when a viewing is booked, and the Start refresh / Refreshed buttons.')}` : ''}

    ${'loan_alerts' in p ? `<div class="section-label">Loans</div>
    ${sw('data-flag="loan_alerts"', p.loan_alerts, '🔔 Back from loan notifications', 'A notification when a car comes back from loan, to get it ready again.')}` : ''}

    ${'issue_alerts' in p ? `<div class="section-label">Issues</div>
    ${sw('data-flag="issue_alerts"', p.issue_alerts, '🔔 Issue alerts', 'A notification when someone notes an issue (mats, parts, wheels…), the open issues at 8am, and the Issues list.')}` : ''}

    ${'supply_alerts' in p ? `<div class="section-label">Supplies</div>
    ${sw('data-flag="supply_alerts"', p.supply_alerts, '🛒 Supplies alerts', 'A notification when someone asks for supplies, and at 8am what’s still to buy. (The sales team gets the “someone asked” notification anyway.)')}` : ''}

    ${'shed_costs' in p ? `<div class="section-label">Valet shed costs</div>
    ${sw('data-flag="shed_costs"', p.shed_costs, '💶 Valet shed costs', 'Writes the costs (the € button at the top): add, edit and delete. The sales team can see them without this.')}` : ''}

    ${'doe_nct' in p ? `<div class="section-label">Manager extras</div>
    ${sw('data-flag="doe_nct"', p.doe_nct, '🛂 DOE / NCT list', 'Books cars for their DOE / NCT (day and time) and keeps the list — the clipboard button at the top. Nobody else sees it.')}
    ${sw('data-flag="can_deliver"', p.can_deliver, '✓ Delivered button', 'Marks sold cars delivered (going out today, overdue or ready to go). The sales team has it anyway.')}
    ${sw('data-flag="see_overview"', p.see_overview, '📊 Overview', 'The four-squares Overview screen. The sales managers have it anyway.')}` : ''}

    ${'pay_full' in p ? `<div class="section-label">Pay</div>
    ${sw('data-flag="pay_full"', p.pay_full, '💶 Paid per Full Valet', 'Shows on the pay report. Leave off for someone who does a Full Valet now and then without being paid for it.')}` : ''}

    <div class="section-label">Dent</div>
    ${sw('data-flag="can_dent"', p.can_dent, 'Can use Dent', 'Add cars to the Dent list and edit what’s written.')}
    ${'can_finish_dent' in p ? sw('data-flag="can_finish_dent"', p.can_finish_dent, '✅ Dent done', 'Signs dents off: the Done button that takes a car off the Dent list.') : ''}

    <div class="section-label">Bodyshop</div>
    ${sw('data-flag="can_bodyshop"', p.can_bodyshop, 'Can use Bodyshop', 'Send cars for panel beating & paint and mark them back.')}

    ${'show_count' in p ? `<div class="section-label">Counter</div>
    ${sw('data-flag="show_count"', p.show_count, '🏁 My cars this month', 'Shows them how many cars they’ve done this month, with the list.')}` : ''}

    <div class="section-label">Access</div>
    ${sw('data-flag="is_admin"', p.is_admin, 'Admin', me ? 'You can’t remove your own admin.' : 'Adds and sells cars, edits, loans, the Delivered tab and the Pay report.', me)}
    ${'system_admin' in p ? sw('data-flag="system_admin"', p.system_admin, '🛠 System admin', me ? 'You can’t remove your own system admin.' : 'Sees this Team screen: sets up people, jobs, permissions and notifications.', me) : ''}

    <p class="person-saved muted" aria-live="polite"></p>
    <div class="sheet-actions"><button type="button" class="btn primary" data-close>Done</button></div>
  </div>`);
  sheet.onchange = e => savePerson(p.id, e.target);
}

async function savePerson(id, input) {
  const p = S.profiles.get(id);
  const box = input.closest('.person-sheet');
  let patch;
  if (input.dataset.svc) patch = { services: $$('[data-svc]', box).filter(b => b.checked).map(b => b.dataset.svc) };
  else if (input.dataset.flag) patch = { [input.dataset.flag]: input.checked };
  else if (input.dataset.field === 'display_name') {
    const name = clean(input.value);
    if (!name) { input.value = p.display_name; return; }
    patch = { display_name: name };
  } else return;
  const { error } = await sb.from('profiles').update(patch).eq('id', id);
  if (error) {
    toast(errorText(error), { error: true });
    openPerson(id);  // put the switches back as they were
    return;
  }
  Object.assign(p, patch);
  if (patch.display_name) $('.sheet-head h2', box).textContent = patch.display_name;
  $('.person-saved', box).textContent = '✓ Saved';
  renderAll();
}

// ---------------------------------------------------------------------
// Issues list (Bart): every open problem on the cars in one place — mats,
// interior parts, wheels, scratches — most urgent first: sold cars by
// delivery day, then the oldest. "Fixed" goes on the car's work log.
// ---------------------------------------------------------------------
const seesIssuesList = () => isAdmin() || !!S.me?.issue_alerts;
// A mechanic's account (Nidge): Issue alerts on and nothing else — no cleaning jobs, not
// sales, not refresh, not the sold-cars person, not a manager. Opens on Issues.
const mechanicOnly = () => !isAdmin() && !!S.me?.issue_alerts && !myServiceKeys().length
  && !canTestdrive() && !canRefresh() && !canReady();
const ISSUE_ORDER = ['mats', 'interior', 'wheels', 'scratch', 'other'];
function openIssueRows() {
  const rows = [];
  for (const [vid, list] of S.issues) {
    const v = S.vehicles.get(vid);
    if (!v || v.status === 'delivered') continue;
    for (const i of list) rows.push({ i, v });
  }
  const due = r => (isSold(r.v) ? r.v.delivery_date ?? '9998-12-31' : '9999-12-31');
  return rows.sort((a, b) => due(a).localeCompare(due(b)) || new Date(a.i.created_at) - new Date(b.i.created_at));
}

function issuesListHTML() {
  if (!S.issuesReady) return '<p class="empty">Issues aren’t set up yet (run 024_vehicle_issues.sql).</p>';
  const q = norm(S.search);
  const rows = openIssueRows().filter(({ i, v }) => !q || [v.reg_ie, v.reg_imp, v.make, v.model, i.note, ISSUE_KINDS[i.kind]?.label].some(f => norm(f).includes(q)));
  if (!rows.length) return `<p class="empty">${q ? 'No issues match your search.' : 'No open issues. 👍'}</p>`;
  const soonDays = 1;
  const row = ({ i, v }) => {
    const hot = isSold(v) && v.delivery_date && dayDiff(v.delivery_date) <= soonDays;
    const days = daysSince(i.created_at);
    return `<div class="dent-row issue-line${hot ? ' urgent' : ''}" data-id="${v.id}">
      <div class="dent-car">${plateHTML(v)}
        <span class="vehicle-name">${esc(carName(v))} ${colourHTML(v.color)}</span>
        <span class="dent-where">${esc(whereLabel(v))}</span>
      </div>
      <div class="dent-fix"><strong>${esc(clean(i.note) || ISSUE_KINDS[i.kind]?.label || 'Issue')}</strong>
        <small class="muted"> · ${esc(nameOf(i.created_by))} · ${days === 0 ? 'today' : `${days} ${days === 1 ? 'day' : 'days'} ago`}</small>
        ${i.kind === 'mats' && !matsSorted(i) ? matsFitHTML(v) : ''}</div>
      <div class="dent-actions"><button class="btn small accent" data-act="issuefix" data-issue="${i.id}">${ICON.check} Fixed</button></div>
    </div>`;
  };
  return ISSUE_ORDER.map(k => {
    const items = rows.filter(r => (ISSUE_KINDS[r.i.kind] ? r.i.kind : 'other') === k);
    if (!items.length) return '';
    const x = ISSUE_KINDS[k];
    return `<section class="deliv-group dent-group">
      <h3>${x.icon} ${esc(x.label)} <span class="count">${items.length}</span></h3>
      ${items.map(row).join('')}
    </section>`;
  }).join('');
}

async function fixIssue(id, btn) {
  const { error } = await sb.from('vehicle_issues').update({ fixed_at: new Date().toISOString() }).eq('id', id);
  if (error) return toast(errorText(error), { error: true });
  await Promise.all([loadIssues(), loadWorkLog()]);
  renderAll();
  toast('Marked as fixed — on the car’s log', { action: { label: 'Undo', run: async () => {
    await sb.from('vehicle_issues').update({ fixed_at: null }).eq('id', id);
    await Promise.all([loadIssues(), loadWorkLog()]); renderAll();
  } } });
}

function printIssuesList() {
  const rows = openIssueRows();
  if (!rows.length) return toast('No open issues.');
  const out = [];
  for (const k of ISSUE_ORDER) {
    const items = rows.filter(r => (ISSUE_KINDS[r.i.kind] ? r.i.kind : 'other') === k);
    if (!items.length) continue;
    out.push({ group: `${ISSUE_KINDS[k].label} (${items.length})` });
    for (const { i, v } of items) out.push({ cells: [
      { html: plateCell(v), cls: 'plate-cell' },
      { html: carCell(v) },
      { html: esc(clean(i.note) || '—'), cls: 'notes-cell' },
      { html: isSold(v) ? `<strong>SOLD</strong><br>${esc(deliveryLabel(v) || 'No delivery date')}` : esc(whereLabel(v)) },
      { html: '<span class="tick">☐</span>' },
    ] });
  }
  printDoc({
    title: 'Issues to fix', summary: plural(rows.length, 'issue'),
    how: 'Sold cars going out soonest first. Tick ☐ when fixed — then tap “Fixed” in the app.',
    columns: ['Plate', 'Car', 'What’s wrong', 'Stock / sold', 'Fixed'], rows: out,
  });
}

// ---------------------------------------------------------------------
// Queue jobs — Polish (Lucas, 044_*.sql) and Smart Repair (Andrej, 054_*.sql):
// the sales managers ask for one (with what to do); whoever has the job ticked
// can suggest one they spot in the yard, which the sales managers approve or
// turn down. Each has its own tab: the queue, most urgent first.
// ---------------------------------------------------------------------
const QUEUE_JOBS = {
  polish: {
    icon: '✨', noun: 'polish', title: 'Polish', team: 'polish team', btn: 'polish-btn',
    direct: true,  // the polish team puts cars on the list themselves, no approval (060_*.sql)
    doing: 'POLISHING', done: 'POLISHED', listTitle: 'To polish',
    what: 'What to polish?', placeholder: 'e.g. bonnet swirls, rear bumper scratches',
    empty: 'Nothing to polish right now. 👍',
  },
  smart: {
    icon: '🛠', noun: 'smart repair', title: 'Smart repair', team: 'smart repair team', btn: 'smart-btn',
    doing: 'SMART REPAIR', done: 'SMART REPAIR DONE', listTitle: 'To repair',
    what: 'What to repair?', placeholder: 'e.g. scuff on rear bumper, kerbed front-left alloy',
    empty: 'Nothing to repair right now. 👍',
  },
};
const QUEUE_KEYS = Object.keys(QUEUE_JOBS);
const queueReady = (k, v) => `${k}_suggested_at` in v;  // (after its migration ran)
const doesJob = k => myServiceKeys().includes(k);
// The job's team adds cars straight to its list (no suggestion / approval)
const addsJob = k => !!QUEUE_JOBS[k]?.direct && doesJob(k);
const seesJobList = k => doesJob(k) || salesManager() || canManageTeam();
const jobSuggested = (v, k) => !!v[`${k}_suggested_at`] && v.status !== 'delivered' && !v.services.includes(k);
function jobQueue(k) {
  const due = v => (isSold(v) ? v.delivery_date ?? '9998-12-31' : '9999-12-31');
  return [...S.vehicles.values()]
    .filter(v => v.status !== 'delivered' && v.services.includes(k) && v[`${k}_state`] !== 'done')
    .sort((a, b) => (b[`${k}_state`] === 'doing') - (a[`${k}_state`] === 'doing') || due(a).localeCompare(due(b))
      || (b.urgent - a.urgent) || new Date(a.created_at) - new Date(b.created_at));
}

function jobListHTML(k) {
  const J = QUEUE_JOBS[k];
  const q = norm(S.search);
  const match = v => !q || [v.reg_ie, v.reg_imp, v.make, v.model, v[`${k}_note`]].some(f => norm(f).includes(q));
  const queue = jobQueue(k).filter(match);
  const suggested = [...S.vehicles.values()].filter(v => jobSuggested(v, k) && match(v));
  const row = (v, n) => `<div class="dent-row polish-line${isSold(v) && v.delivery_date && dayDiff(v.delivery_date) <= 1 ? ' urgent' : ''}" data-id="${v.id}" data-job="${k}">
      <div class="dent-car">${n ? `<span class="queue-no">#${n}</span>` : ''}${plateHTML(v)}
        <span class="vehicle-name">${esc(carName(v))} ${colourHTML(v.color)}</span>
        <span class="dent-where">${esc(whereLabel(v))}</span>
        ${n && v[`${k}_asked_by`] ? `<span class="job-asked">Asked by <b>${esc(nameOf(v[`${k}_asked_by`]))}</b> · ${esc(fmtDate(v[`${k}_asked_at`]))}</span>` : ''}
      </div>
      <div class="dent-fix">${n ? esc(v[`${k}_note`] || J.title) : `<strong>${esc(nameOf(v[`${k}_suggested_by`]))} suggests:</strong> ${esc(v[`${k}_suggest_note`] || J.noun)}`}</div>
      <div class="dent-actions">${n ? (doesJob(k) || isAdmin() ? serviceHTML(v, k) : '')
        : salesManager() ? `<button class="btn small ghost" data-act="jobno">✕ No</button><button class="btn small ${J.btn} on" data-act="jobyes">${J.icon} Approve</button>`
          : addsJob(k) ? `<button class="btn small ${J.btn} on" data-act="jobyes">${J.icon} Add to list</button>` : '<span class="muted">Waiting for sales</span>'}</div>
    </div>`;
  const parts = [];
  const answer = salesManager() && suggested.length;  // the sales managers decide them: show those first
  if (answer) parts.push(`<section class="deliv-group dent-group"><h3>${J.icon} Suggested — your answer needed <span class="count">${suggested.length}</span></h3>${suggested.map(v => row(v, 0)).join('')}</section>`);
  if (queue.length) parts.push(`<section class="deliv-group dent-group"><h3>${J.icon} ${J.listTitle} <span class="count">${queue.length}</span></h3>${queue.map((v, i) => row(v, i + 1)).join('')}</section>`);
  if (suggested.length && !answer) parts.push(`<section class="deliv-group dent-group"><h3>Suggested — waiting for sales <span class="count">${suggested.length}</span></h3>${suggested.map(v => row(v, 0)).join('')}</section>`);
  return parts.join('') || `<p class="empty">${q ? 'No cars match your search.' : J.empty}</p>`;
}

// Card buttons: sales ask for the job; its team suggests it; sales answer a suggestion
function queueJobButtons(v, b) {
  let first = '', last = '';
  for (const k of QUEUE_KEYS) {
    if (!queueReady(k, v) || v.services.includes(k)) continue;
    const J = QUEUE_JOBS[k];
    if (salesManager() && jobSuggested(v, k)) first += b('jobno', `✕ No ${J.noun}`, 'ghost', k) + b('jobyes', `${J.icon} Approve ${J.noun}`, `${J.btn} on`, k);
    else if (salesManager()) last += b('jobask', `${J.icon} ${J.title}`, `ghost ${J.btn}`, k);
    else if (addsJob(k)) last += b('jobadd', `${J.icon} ${J.title}`, `ghost ${J.btn}`, k);
    else if (doesJob(k) && !jobSuggested(v, k)) last += b('jobsuggest', `${J.icon} Suggest ${J.noun}`, `ghost ${J.btn}`, k);
  }
  return [first, last];
}

// Card chips: a suggestion waiting for sales; the job under way / done
function queueJobChips(v) {
  const out = [];
  for (const k of QUEUE_KEYS) {
    const J = QUEUE_JOBS[k];
    if (jobSuggested(v, k)) out.push(`<span class="chip polish">${J.icon} ${esc(nameOf(v[`${k}_suggested_by`]))} suggests ${J.noun}${clean(v[`${k}_suggest_note`]) ? ` · ${esc(v[`${k}_suggest_note`])}` : ''}</span>`);
    if (v.status === 'delivered') continue;
    // Done / under way: everyone (and the sold-cars person especially) can see it at a glance
    const by = v[`${k}_by`] ? ` · ${esc(nameOf(v[`${k}_by`]))}` : '';
    if (v[`${k}_state`] === 'done') out.push(`<span class="chip polished">${J.icon} ${J.done}${by}</span>`);
    else if (v[`${k}_state`] === 'doing') out.push(`<span class="chip polishing">${J.icon} ${J.doing}${by}</span>`);
  }
  return out;
}

// ask: a manager asks for the job (adds it to the car); add: its team adds it
// itself (polish); suggest: its team suggests one for sales to approve
function openJobSheet(v, k, mode) {
  const J = QUEUE_JOBS[k];
  const ask = mode !== 'suggest';
  const add = mode === 'add';
  const sheet = openSheet(`<form class="form" id="jobForm" novalidate>
    ${sheetHead(add ? `Add to the ${J.title} list` : ask ? `Ask for ${J.noun}` : `Suggest ${J.noun}`)}
    <div class="hold-car">${plateHTML(v)}<span class="muted">${esc(carName(v))}</span></div>
    <label>${J.what}<input name="what" autocomplete="off" value="${esc(ask ? v[`${k}_suggest_note`] : '')}" placeholder="${esc(J.placeholder)}"></label>
    <p class="hint" style="margin:0">${add ? `The car goes straight on the ${esc(J.title)} list, with your name.` : ask ? `The car goes on the ${esc(J.title)} list and the ${J.team} is told.` : 'The sales team is told and approves it (or not).'}</p>
    <p class="form-error" id="jobError" hidden></p>
    <div class="sheet-actions">
      <button type="button" class="btn ghost" data-close>Cancel</button>
      <button type="submit" class="btn primary">${J.icon} ${add ? 'Add to list' : ask ? `Ask for ${J.noun}` : 'Suggest'}</button>
    </div>
  </form>`);
  const form = $('#jobForm', sheet);
  form.onsubmit = async e => {
    e.preventDefault();
    const what = clean(form.elements.what.value);
    const patch = ask ? { services: withService(v, k), [`${k}_note`]: what }
      : { [`${k}_suggested_at`]: new Date().toISOString(), [`${k}_suggest_note`]: what };
    try {
      await updateVehicle(v.id, patch);
      closeSheet();
      renderAll();
      toast(add ? `On the ${J.title} list` : ask ? `${J.title} asked for — the ${J.team} has been told` : 'Suggestion sent to the sales team');
    } catch (err) { const el = $('#jobError', form); el.textContent = errorText(err); el.hidden = false; }
  };
}

const withService = (v, key) => SERVICES.map(s => s.key).filter(k => v.services.includes(k) || k === key);
async function approveJob(v, k) {
  try {
    await updateVehicle(v.id, { services: withService(v, k), [`${k}_note`]: clean(v[`${k}_suggest_note`]) });
    renderAll();
    toast(salesManager() ? `${QUEUE_JOBS[k].title} approved — on the ${QUEUE_JOBS[k].title} list` : `On the ${QUEUE_JOBS[k].title} list`);
  } catch (err) { toast(errorText(err), { error: true }); }
}

// ---------------------------------------------------------------------
// Drives (054_*.sql): a stock car on site 30+ days without a drive (since it
// arrived, or since its last drive) is flagged for the sales team; "🚗 Driven"
// or coming back from a test drive resets the clock.
// ---------------------------------------------------------------------
const DRIVE_DAYS = 30;
const lastDriveOrArrival = v => (v.last_drive_at && new Date(v.last_drive_at) > new Date(v.created_at) ? v.last_drive_at : v.created_at);
const idleDays = v => daysSince(lastDriveOrArrival(v));
const needsDrive = v => 'last_drive_at' in v && v.status === 'stock' && !v.hold && v.stock_status !== 'due_in'
  && !onTestdrive(v) && idleDays(v) >= DRIVE_DAYS;
const driveList = () => [...S.vehicles.values()].filter(needsDrive).sort((a, b) => idleDays(b) - idleDays(a));
function driveText(v) {
  const d = idleDays(v);
  return v.last_drive_at && new Date(v.last_drive_at) > new Date(v.created_at) ? `${d} days since its last drive` : `${d} days in stock, not driven yet`;
}

// Tapping the pink "take it for a drive" line: one big "Driven today", and
// (optional) how the fuel / battery is after the drive, saved together
function openDriveSheet(v) {
  const gauges = ['fuel', 'battery'].filter(kind => GAUGES[kind].on(v));
  const picks = gauges.map(kind => `<div class="section-label">${GAUGES[kind].title} after the drive <span class="muted">(optional)</span></div>
    <div class="pills">${GAUGES[kind].levels.map(([k, label]) => `<label class="pill"><input type="radio" name="${kind}" value="${k}"><span>${label}</span></label>`).join('')}</div>`).join('');
  const sheet = openSheet(`<form class="form" id="driveForm" novalidate>
    ${sheetHead('🚗 Taken for a drive?')}
    <div class="hold-car">${plateHTML(v)}<span class="muted">${esc(carName(v))}</span></div>
    <p class="muted" style="margin:0">${esc(driveText(v))}. Once it’s been out, mark it here — the reminder goes away and comes back after ${DRIVE_DAYS} more days parked.</p>
    ${picks}
    <p class="form-error" id="driveError" hidden></p>
    <div class="sheet-actions">
      <button type="button" class="btn ghost" data-close>Not yet</button>
      <button type="submit" class="btn primary">${ICON.check} Driven today</button>
    </div>
  </form>`);
  const form = $('#driveForm', sheet);
  form.onsubmit = async e => {
    e.preventDefault();
    const btn = form.querySelector('[type=submit]');
    const patch = { last_drive_at: new Date().toISOString() };
    for (const kind of gauges) {
      const lvl = form.querySelector(`[name=${kind}]:checked`)?.value;
      if (lvl) patch[GAUGES[kind].col] = lvl;
    }
    btn.disabled = true;
    try {
      await updateVehicle(v.id, patch);
      closeSheet();
      renderAll();
      loadWorkLog().then(renderAll);
      toast(`🚗 ${carName(v)} driven — reminder off for ${DRIVE_DAYS} days`);
    } catch (err) {
      btn.disabled = false;
      const el = $('#driveError', form); el.textContent = errorText(err); el.hidden = false;
    }
  };
}

// ---------------------------------------------------------------------
// Trade: a customer's part-exchange that M6 doesn't keep for retail is sold on
// to the trade (other dealers, garages, auctions). Alan decides at the deal;
// the sales team logs the car, collects offers, accepts the best, and marks
// it collected and paid. Prices: managers + sales only (041_*.sql).
// ---------------------------------------------------------------------
// Managers (Bart buys some to sell on too) and the sales team — same as can_trade() in the DB
const canTrade = () => isAdmin() || seesSalesSide();
// Still needs something doing: on site, sold (to be collected) or not paid yet
const tradeOpen = t => t.status === 'in' || t.status === 'sold' || (t.status === 'collected' && !t.paid_at);
const euro = n => (n == null || n === '' ? '' : `€${Number(n).toLocaleString('en-IE', { maximumFractionDigits: 0 })}`);
const tradeName = t => [t.make, t.model].map(clean).filter(Boolean).join(' ') || 'Unknown car';
// A trade car's plate shown like the others (IRL or IMP band)
const tradePlates = t => (clean(t.reg) ? plateHTML(plateInfo(t.reg)?.kind === 'uk' ? { reg_imp: t.reg } : { reg_ie: t.reg }) : '');
const offersOf = t => S.tradeOffers.get(t.id) ?? [];
const money = v => { const n = Number(String(v ?? '').replace(/[^\d.]/g, '')); return String(v ?? '').trim() && Number.isFinite(n) ? n : null; };

function tradeCardHTML(t) {
  const days = daysSince(t.created_at);
  const chips = [];
  if (t.status === 'in' || t.status === 'sold') chips.push(`<span class="chip${days >= 30 ? ' urgent' : days >= 14 ? ' warn' : ''}">${days === 0 ? 'In today' : `${days} ${days === 1 ? 'day' : 'days'} on site`}</span>`);
  if (t.status === 'sold') chips.push(`<span class="chip ok">SOLD${t.buyer ? ` · ${esc(t.buyer)}` : ''}</span>`);
  if (t.status === 'collected') chips.push(`<span class="chip">Collected ${esc(fmtDate(t.collected_at, false))}</span>`);
  if (t.wash_state === 'asked') chips.push(`<span class="chip viewing">🧽 WASH ASKED · ${esc(nameOf(t.wash_asked_by))}</span>`);
  if (t.wash_state === 'doing') chips.push(`<span class="chip warn">🧽 WASHING · ${esc(nameOf(t.wash_by))}</span>`);
  if (t.wash_state === 'done') chips.push(`<span class="chip ok">✓ WASHED · ${esc(nameOf(t.wash_by))} · ${esc(fmtDate(t.wash_at))}</span>`);
  if (t.status !== 'in') chips.push(t.paid_at ? `<span class="chip ok">✓ PAID ${esc(fmtDate(t.paid_at, false))}</span>` : '<span class="chip warn">NOT PAID</span>');
  const docs = [['V5', t.has_v5], ['2 keys', t.has_two_keys], ['Service history', t.has_history]]
    .map(([l, ok]) => `<span class="trade-doc${ok ? ' ok' : ''}">${ok ? '✓' : '✗'} ${l}</span>`).join('');
  const profit = t.sold_price != null && t.allowance != null ? Number(t.sold_price) - Number(t.allowance) : null;
  const details = [
    detailRow('Car', [t.year, t.mileage && `${t.mileage} km`, t.color].map(clean).filter(Boolean).join(' · ')),
    detailRow('Part-ex on', t.part_ex_label),
    detailRow('Allowance', euro(t.allowance)),
    t.status !== 'in' ? detailRow('Sold to', t.buyer) : '',
    t.status !== 'in' ? detailRow('Sold for', euro(t.sold_price), profit == null ? null
      : `${esc(euro(t.sold_price))} <span class="trade-profit ${profit >= 0 ? 'up' : 'down'}">${profit >= 0 ? '+' : '−'}${esc(euro(Math.abs(profit)))} vs allowance</span>`) : '',
    t.status === 'sold' ? detailRow('Collection', t.collect_date && dayName(t.collect_date)) : '',
  ].join('');
  const offers = offersOf(t);
  const offersBox = t.status === 'in' && offers.length ? `<div class="trade-offers">
    <div class="section-label">Offers (${offers.length})</div>
    ${offers.map((o, i) => `<div class="trade-offer${i === 0 ? ' best' : ''}">
      <span><strong>${esc(euro(o.amount))}</strong> · ${esc(o.buyer)}${i === 0 && offers.length > 1 ? ' <em>best</em>' : ''}
        <small>${esc(nameOf(o.created_by))} · ${esc(ago(o.created_at))}${clean(o.note) ? ` · ${esc(o.note)}` : ''}</small></span>
      <button type="button" class="btn small accent" data-act="taccept" data-offer="${o.id}">Accept</button>
      ${isAdmin() || o.created_by === S.me?.id ? `<button type="button" class="btn small ghost danger" data-act="tofferdel" data-offer="${o.id}" aria-label="Remove offer">✕</button>` : ''}
    </div>`).join('')}</div>` : '';
  const b = (act, label, cls = 'ghost') => `<button class="btn small ${cls}" data-act="${act}">${label}</button>`;
  const actions = [
    isAdmin() ? `${b('tdelete', 'Delete', 'ghost danger')}<span class="spacer"></span>` : '',
    b('tedit', 'Edit'),
    t.status === 'in' && isAdmin() ? b('tretail', 'Keep for retail → Stock') : '',
    'wash_state' in t && (t.status === 'in' || t.status === 'sold')  // (after 045_*.sql)
      ? (t.wash_state === 'asked' ? b('twashoff', 'Cancel wash') : t.wash_state === 'doing' ? '' : b('twash', '🧽 Wash', 'ghost viewing-btn')) : '',
    t.status === 'in' ? b('toffer', '+ Offer', 'trade-btn') : '',
    t.status === 'sold' ? b('tunsell', '↺ Not sold') + b('tcollected', `${ICON.check} Collected`, 'accent') : '',
    t.status !== 'in' ? (t.paid_at ? b('tunpaid', '↺ Not paid') : b('tpaid', '€ Paid', 'sell-btn')) : '',
  ].join('');
  return `<article class="card trade-card" data-trade="${t.id}">
    ${tradeHeadHTML(t, 'tphoto')}
    ${chips.length ? `<div class="chips">${chips.join('')}</div>` : ''}
    ${details ? `<dl class="details">${details}</dl>` : ''}
    <div class="trade-docs">${docs}</div>
    ${clean(t.notes) ? `<div class="notes">${esc(t.notes)}</div>` : ''}
    ${offersBox}
    <div class="card-actions">${actions}</div>
  </article>`;
}

// The sales team asks for a trade car to be washed (photos for the buyers)
function openWashForm(t) {
  const sheet = openSheet(`<form class="form" id="washForm" novalidate>
    ${sheetHead('Ask for a wash')}
    <div class="hold-car">${tradePlates(t)}<span class="muted">${esc(tradeName(t))}</span></div>
    <label>Note (optional)<input name="wash_note" maxlength="200" placeholder="e.g. photos for the trade, hoover as well"></label>
    <p class="hint" style="margin:0">The refresh team gets a notification, and you’ll be told when it’s washed.</p>
    <p class="form-error" id="washError" hidden></p>
    <div class="sheet-actions">
      <button type="button" class="btn ghost" data-close>Cancel</button>
      <button type="submit" class="btn primary">🧽 Ask for wash</button>
    </div>
  </form>`);
  const form = $('#washForm', sheet);
  form.onsubmit = async e => {
    e.preventDefault();
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      await saveTrade(t.id, { wash_state: 'asked', wash_note: clean(form.elements.wash_note.value) });
      closeSheet();
      toast('Wash asked — the refresh team has been told');
    } catch (err) {
      btn.disabled = false;
      const el = $('#washError', form); el.textContent = errorText(err); el.hidden = false;
    }
  };
}

// Refresh people: trade cars to wash, on the Viewings tab
const washToDo = () => S.tradeWash.filter(t => t.wash_state === 'asked' || t.wash_state === 'doing');
const washShown = () => S.tradeWash.filter(t => !S.search || [t.reg, t.make, t.model].some(f => norm(f).includes(norm(S.search))));

function tradeWashHTML() {
  const list = washShown();
  if (!list.length) return '';
  return `<section class="deliv-group">
    <h3>🧽 Trade cars to wash <span class="count">${washToDo().length}</span></h3>
    ${list.map(washCardHTML).join('')}
  </section>`;
}

function washCardHTML(t) {
  const b = (act, label, cls = 'ghost') => `<button type="button" class="btn small ${cls}" data-act="${act}">${label}</button>`;
  const bar = t.wash_state === 'doing'
    ? `<div class="ready-bar doing"><span class="ring half"></span> Washing · <strong>${esc(nameOf(t.wash_by))}</strong> since ${esc(fmtDate(t.wash_started_at))}</div>`
    : t.wash_state === 'done'
      ? `<div class="ready-bar done">${ICON.check} Washed · ${esc(nameOf(t.wash_by))} · ${esc(fmtDate(t.wash_at))}</div>`
      : `<div class="ready-bar todo">🧽 Wash for the trade${clean(t.wash_note) ? ` · ${esc(t.wash_note)}` : ''}</div>`;
  const big = t.wash_state === 'asked' ? b('wstart', '▶ Start wash', 'primary')
    : t.wash_state === 'doing' ? b('wcancel', 'Cancel') + b('wdone', `${ICON.check} Washed`, 'finish') : '';
  return `<article class="card" data-wash="${t.id}">
    ${tradeHeadHTML(t)}
    <div class="chips"><span class="chip">TRADE · asked by ${esc(nameOf(t.wash_asked_by))} · ${esc(fmtDate(t.wash_asked_at))}</span></div>
    ${bar}
    ${big ? `<div class="ready-big">${big}</div>` : ''}
    ${t.wash_state === 'done' ? `<div class="card-actions">${b('wundo', '↺ Undo')}</div>` : ''}
  </article>`;
}

// ---------------------------------------------------------------------
// Refresh tab: the cars put on the yard refresh list
// ---------------------------------------------------------------------
function refreshHTML(list) {
  const yard = list
    .sort((a, b) => (a.yard_state === 'done') - (b.yard_state === 'done') || new Date(a.yard_asked_at) - new Date(b.yard_asked_at));
  const section = (title, n, html) => `<section class="deliv-group"><h3>${title} <span class="count">${n}</span></h3>${html}</section>`;
  const out = yard.length ? section('🧽 Yard refresh', yard.filter(yardToDo).length, yard.map(yardCardHTML).join('')) : '';
  return out || `<p class="empty">${S.search ? 'No cars on the refresh list match your search.' : EMPTY.refresh}</p>`;
}

function yardCardHTML(v) {
  const b = (act, label, cls = 'ghost') => `<button type="button" class="btn small ${cls}" data-act="${act}">${label}</button>`;
  const note = clean(v.yard_note) ? ` · ${esc(v.yard_note)}` : '';
  const bar = v.yard_state === 'doing'
    ? `<div class="ready-bar doing"><span class="ring half"></span> Refresh · <strong>${esc(nameOf(v.yard_by))}</strong> since ${esc(fmtDate(v.yard_started_at))}${note}</div>`
    : v.yard_state === 'done'
      ? `<div class="ready-bar done">${ICON.check} Refreshed · ${esc(nameOf(v.yard_by))} · ${esc(fmtDate(v.yard_at))}</div>`
      : `<div class="ready-bar todo">🧽 Refresh needed${note}</div>`;
  let big = '';
  if (canRefresh() && v.yard_state === 'asked') big = b('yard', '▶ Start refresh', 'primary');
  if (canRefresh() && v.yard_state === 'doing') big = b('yardcancel', 'Cancel') + b('yard', `${ICON.check} Refreshed`, 'finish');
  const actions = (canRefresh() && v.yard_state === 'done' ? b('yardundo', '↺ Undo') : '')
    + (v.yard_state === 'asked' && canAskYard() ? b('yardoff', '✕ Take off list', 'ghost danger') : '');
  return `<article class="card" data-id="${v.id}">
    ${vehicleHeadHTML(v)}
    <div class="chips">${isSold(v) ? '<span class="chip sold">SOLD</span>' : ''}<span class="chip">Asked by ${esc(nameOf(v.yard_asked_by))} · ${esc(fmtDate(v.yard_asked_at))}</span></div>
    ${bar}
    ${big ? `<div class="ready-big">${big}</div>` : ''}
    ${actions ? `<div class="card-actions">${actions}</div>` : ''}
  </article>`;
}

async function setYard(v, act, btn) {
  const next = act === 'yardoff' ? 'none' : act === 'yardcancel' ? 'asked' : act === 'yardundo' ? 'doing'
    : v.yard_state === 'doing' ? 'done' : 'doing';
  if (next === 'none' ? !canAskYard() : !canRefresh()) return;
  if (['yardoff', 'yardcancel', 'yardundo'].includes(act) && !confirmTap(btn, 'Tap again')) return;
  try {
    if (!(await updateIfStill(v, 'yard_state', { yard_state: next }, 'yard_by'))) return;
    renderAll();
    if (next === 'done') toast('Refreshed ✓ — it’s on the car’s log');
    if (next === 'none') toast('Taken off the refresh list');
  } catch (err) { toast(errorText(err), { error: true }); }
}

// Put one or more cars on the refresh list, with one note for all
function openYardForm(cars) {
  const one = cars.length === 1 ? cars[0] : null;
  const sheet = openSheet(`<form class="form" id="yardForm" novalidate>
    ${sheetHead(one ? 'Add to refresh list' : `Add ${plural(cars.length, 'car')} to refresh list`)}
    ${one ? `<div class="hold-car">${plateHTML(one)}<span class="muted">${esc([one.make, one.model].map(clean).filter(Boolean).join(' '))}</span></div>` : ''}
    <label>Note (optional)<input name="yard_note" maxlength="200" placeholder="e.g. dusty, leaves on the bonnet, tyres"></label>
    <p class="form-error" id="yardError" hidden></p>
    <div class="sheet-actions">
      <button type="button" class="btn ghost" data-close>Cancel</button>
      <button type="submit" class="btn primary">🧽 Add to list</button>
    </div>
  </form>`);
  const form = $('#yardForm', sheet);
  form.onsubmit = async e => {
    e.preventDefault();
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      const yard_note = clean(form.elements.yard_note.value);
      const { data, error } = await sb.from('vehicles').update({ yard_state: 'asked', yard_note })
        .in('id', cars.map(v => v.id)).select();
      if (error) throw error;
      (data ?? []).forEach(upsertLocal);
      closeSheet();
      renderAll();
      toast(one ? 'On the refresh list' : `${plural(cars.length, 'car')} on the refresh list`,
        S.tab === 'refresh' ? {} : { action: { label: 'Show', run: () => switchTab('refresh') } });
    } catch (err) {
      btn.disabled = false;
      const el = $('#yardError', form); el.textContent = errorText(err); el.hidden = false;
    }
  };
}

// Walking the yard: tick several cars, then add them all
function openYardPicker() {
  openCarPicker({
    title: 'Add cars to refresh list',
    cars: [...S.vehicles.values()]
      .filter(v => v.status !== 'delivered' && !['loan', 'bodyshop'].includes(v.hold) && !yardToDo(v)).sort(byMakeModel),
    actionLabel: 'Next', onAction: openYardForm,
  });
}

async function onWashAction(btn, id) {
  const t = S.tradeWash.find(x => x.id === id);
  if (!t || !canRefresh()) return;
  const next = { wstart: 'doing', wdone: 'done', wcancel: 'asked', wundo: 'doing' }[btn.dataset.act];
  if (!next) return;
  if ((btn.dataset.act === 'wcancel' || btn.dataset.act === 'wundo') && !confirmTap(btn, 'Tap again')) return;
  btn.disabled = true;
  const { error } = await sb.rpc('trade_wash_set', { p_id: id, p_state: next });
  if (error) { btn.disabled = false; return toast(errorText(error), { error: true }); }
  await loadTrades();
  renderAll();
  if (next === 'done') toast('Washed ✓ — whoever asked has been told');
}

function tradeHTML() {
  if (!S.tradeReady) return '<p class="empty">Trade isn’t set up yet (run 041_trade_cars.sql in Supabase).</p>';
  const q = norm(S.search);
  const list = S.trades.filter(t => !q || [t.reg, t.make, t.model, t.buyer, t.part_ex_label].some(f => norm(f).includes(q)));
  const onSite = list.filter(t => t.status === 'in' || t.status === 'sold');
  const tied = onSite.reduce((n, t) => n + Number(t.allowance ?? 0), 0);
  const unpaid = list.filter(t => t.status !== 'in' && !t.paid_at);
  const owed = unpaid.reduce((n, t) => n + Number(t.sold_price ?? 0), 0);
  const groups = [
    ['To sell', list.filter(t => t.status === 'in')],
    ['Sold — to be collected', list.filter(t => t.status === 'sold')],
    ['Collected — waiting for payment', list.filter(t => t.status === 'collected' && !t.paid_at)],
    ['Done (last 30 days)', list.filter(t => t.status === 'collected' && t.paid_at)],
  ].filter(([, items]) => items.length);
  const summary = `<p class="viewing-stats">🔁 <strong>${onSite.length}</strong> on site${tied ? ` · <strong>${esc(euro(tied))}</strong> given in part-ex` : ''}${unpaid.length ? ` · <strong>${esc(euro(owed))}</strong> still to be paid` : ''}</p>`;
  if (!groups.length) return summary + `<p class="empty">${q ? 'No trade cars match your search.' : 'No trade cars. When a part-ex isn’t kept for retail, tap “+ Trade-in”.'}</p>`;
  return summary + groups.map(([title, items]) => `<section class="deliv-group">
    <h3>${esc(title)} <span class="count">${items.length}</span></h3>
    ${items.map(tradeCardHTML).join('')}
  </section>`).join('');
}

async function saveTrade(id, patch) {
  const { data, error } = await sb.from('trade_cars').update(patch).eq('id', id).select().single();
  if (error) throw error;
  await loadTrades();
  renderAll();
  return data;
}

async function onTradeAction(btn, id) {
  const t = S.trades.find(x => x.id === id);
  if (!t || !canTrade()) return;
  const act = btn.dataset.act;
  try {
    if (act === 'tphoto') {
      const url = await fullPhotoUrl(t.photo_path);
      if (url) openSheet(`${sheetHead(tradeName(t))}<img class="photo-full" src="${esc(url)}" alt="">`);
    } else if (act === 'tedit') openTradeForm(t);
    else if (act === 'toffer') openOfferForm(t);
    else if (act === 'twash') openWashForm(t);
    else if (act === 'twashoff') {
      if (!confirmTap(btn, 'Cancel the wash?')) return;
      await saveTrade(t.id, { wash_state: 'none' });
      toast('Wash cancelled');
    }
    else if (act === 'taccept') {
      const o = offersOf(t).find(x => String(x.id) === btn.dataset.offer);
      if (!o || !confirmTap(btn, `Sell for ${euro(o.amount)}?`)) return;
      await saveTrade(t.id, { status: 'sold', buyer: o.buyer, sold_price: o.amount });
      toast(`Sold to ${o.buyer} for ${euro(o.amount)}`);
    } else if (act === 'tofferdel') {
      if (!confirmTap(btn, 'Remove?')) return;
      const { error } = await sb.from('trade_offers').delete().eq('id', Number(btn.dataset.offer));
      if (error) throw error;
      await loadTrades(); renderAll();
    } else if (act === 'tunsell') {
      if (!confirmTap(btn, 'Back to “to sell”?')) return;
      await saveTrade(t.id, { status: 'in', buyer: '', sold_price: null, collect_date: null, paid_at: null });
    } else if (act === 'tcollected') {
      await saveTrade(t.id, { status: 'collected' });
      toast(t.paid_at ? 'Collected — all done' : 'Collected — waiting for payment');
    } else if (act === 'tpaid') {
      await saveTrade(t.id, { paid_at: new Date().toISOString() });
      toast('Marked as paid');
    } else if (act === 'tunpaid') {
      if (!confirmTap(btn, 'Not paid?')) return;
      await saveTrade(t.id, { paid_at: null });
    } else if (act === 'tretail') {
      if (!isAdmin() || !confirmTap(btn, 'Move to Stock? Tap again')) return;
      await tradeToRetail(t);
    } else if (act === 'tdelete') {
      if (!isAdmin() || !confirmTap(btn, 'Tap again to delete')) return;
      const { error } = await sb.from('trade_cars').delete().eq('id', t.id);
      if (error) throw error;
      await removePhotos([t.photo_path]);
      await loadTrades(); renderAll();
      toast('Trade car deleted');
    }
  } catch (err) { toast(errorText(err), { error: true }); }
}

// Alan changed his mind: keep it for retail — it goes into Stock (First Clean +
// Full Valet to start with; Edit to change), with its photo.
async function tradeToRetail(t) {
  const uk = plateInfo(t.reg)?.kind === 'uk';
  const row = {
    reg_ie: uk ? null : plate(t.reg) || null, reg_imp: uk ? plate(t.reg) : null,
    make: clean(t.make), model: clean(t.model), color: clean(t.color),
    notes: [clean(t.year) && `Year ${clean(t.year)}`, clean(t.mileage) && `${clean(t.mileage)} km`, 'From part-ex', clean(t.notes)].filter(Boolean).join(' · '),
    services: ['first', 'full'], status: 'stock', stock_status: 'in_stock', photo_path: t.photo_path || null,
  };
  if (!row.reg_ie && !row.reg_imp) throw new Error('Add the registration first (Edit on the trade car).');
  const { data, error } = await sb.from('vehicles').insert(row).select().single();
  if (error) throw error;
  upsertLocal(data);
  await saveTrade(t.id, { status: 'retail', photo_path: null });  // the photo now belongs to the stock car
  toast('Moved to Stock — More → Edit there to change its jobs', { action: { label: 'Show', run: () => followCard(data.id, tabOf(data)) } });
}

function openTradeForm(t = null) {
  const v = t ?? {};
  const isNew = !t;
  const deals = [...S.vehicles.values()].filter(x => isSold(x) || (x.status === 'delivered' && daysSince(x.delivered_at) < 30))
    .sort((a, b) => new Date(b.sold_at ?? 0) - new Date(a.sold_at ?? 0));
  const dealLabel = x => `${carName(x)} · ${plateText(x)}${x.seller ? ` (${x.seller})` : ''}`;
  let newFile = null, previewUrl = null;
  const sheet = openSheet(`<form class="form" id="tradeForm" novalidate>
    ${sheetHead(isNew ? 'New trade-in' : 'Trade car')}
    <p class="hint" style="margin:0">A part-ex that M6 sells on to the trade (other dealers, garages, auctions). Only managers and sales see this.</p>
    <div class="photo-field">
      <div class="photo-preview" id="tPreview">${photoSrc(v.photo_path) ? `<img src="${esc(photoSrc(v.photo_path))}" alt="">` : ICON.camera}</div>
      <div class="photo-buttons"><label class="btn small">${v.photo_path ? 'Change photo' : 'Add photo'}<input type="file" accept="image/*" id="tPhoto" hidden></label></div>
    </div>
    <label>Registration<input name="reg" class="plate-input" value="${esc(v.reg)}" autocapitalize="characters" autocomplete="off"></label>
    <div class="grid2">
      <label>Make<input name="make" value="${esc(v.make)}" autocapitalize="words" list="makeList" autocomplete="off"></label>
      <label>Model<input name="model" value="${esc(v.model)}" autocapitalize="words" autocomplete="off"></label>
      <datalist id="makeList">${knownMakes().map(m => `<option value="${esc(m)}">`).join('')}</datalist>
    </div>
    <div class="grid2">
      <label>Year<input name="year" value="${esc(v.year)}" inputmode="numeric" placeholder="e.g. 2016"></label>
      <label>Mileage (km)<input name="mileage" value="${esc(v.mileage)}" inputmode="numeric" placeholder="e.g. 185,000"></label>
    </div>
    <label>Colour<input name="color" value="${esc(v.color)}" autocapitalize="words"></label>
    <label>Part-ex on (the car the customer bought)<select name="part_ex_for">
      <option value="">—</option>
      ${deals.map(x => `<option value="${x.id}" ${x.id === v.part_ex_for ? 'selected' : ''}>${esc(dealLabel(x))}</option>`).join('')}
      ${v.part_ex_for && !deals.some(x => x.id === v.part_ex_for) ? `<option value="${v.part_ex_for}" selected>${esc(v.part_ex_label)}</option>` : ''}
    </select></label>
    <label>Allowance — what the customer was given (€)<input name="allowance" value="${esc(v.allowance ?? '')}" inputmode="decimal" placeholder="e.g. 3500"></label>
    <div class="section-label">Papers</div>
    <div class="pills">
      <label class="pill"><input type="checkbox" name="has_v5" ${v.has_v5 ? 'checked' : ''}><span>V5 / logbook</span></label>
      <label class="pill"><input type="checkbox" name="has_two_keys" ${v.has_two_keys ? 'checked' : ''}><span>2 keys</span></label>
      <label class="pill"><input type="checkbox" name="has_history" ${v.has_history ? 'checked' : ''}><span>Service history</span></label>
    </div>
    ${!isNew && t.status !== 'in' ? `<div class="section-label">Sale</div>
    <div class="grid2">
      <label>Buyer<input name="buyer" value="${esc(v.buyer)}" autocapitalize="words"></label>
      <label>Sold for (€)<input name="sold_price" value="${esc(v.sold_price ?? '')}" inputmode="decimal"></label>
    </div>
    <label>Collection day<input type="date" name="collect_date" value="${esc(v.collect_date ?? '')}"></label>` : ''}
    <label>Notes<textarea name="notes" rows="2" placeholder="condition, faults, anything the buyer should know">${esc(v.notes)}</textarea></label>
    <p class="form-error" id="tradeError" hidden></p>
    <div class="sheet-actions">
      <button type="button" class="btn ghost" data-close>Cancel</button>
      <button type="submit" class="btn primary">${isNew ? 'Add trade car' : 'Save'}</button>
    </div>
  </form>`);
  const form = $('#tradeForm', sheet);
  $('#tPhoto', form).addEventListener('change', e => {
    const file = e.target.files?.[0];
    if (!file) return;
    newFile = file;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(file);
    $('#tPreview', form).innerHTML = `<img src="${previewUrl}" alt="">`;
  });
  form.elements.reg.addEventListener('blur', () => { const i = plateInfo(form.elements.reg.value); if (i) form.elements.reg.value = i.text; });
  form.onsubmit = async e => {
    e.preventDefault();
    const f = form.elements;
    const fail = msg => { const el = $('#tradeError', form); el.textContent = msg; el.hidden = false; };
    const deal = deals.find(x => x.id === f.part_ex_for.value);
    const row = {
      reg: plate(f.reg.value), make: clean(f.make.value), model: clean(f.model.value),
      year: clean(f.year.value), mileage: clean(f.mileage.value), color: clean(f.color.value),
      part_ex_for: f.part_ex_for.value || null,
      part_ex_label: deal ? dealLabel(deal) : f.part_ex_for.value ? v.part_ex_label : '',
      allowance: money(f.allowance.value),
      has_v5: f.has_v5.checked, has_two_keys: f.has_two_keys.checked, has_history: f.has_history.checked,
      notes: clean(f.notes.value),
    };
    if (f.buyer) Object.assign(row, { buyer: clean(f.buyer.value), sold_price: money(f.sold_price.value), collect_date: f.collect_date.value || null });
    if (!row.reg && !row.make) return fail('Enter the registration or the make.');
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    let uploaded = null;
    try {
      if (newFile) uploaded = row.photo_path = await uploadPhoto(newFile);
      const { error } = isNew ? await sb.from('trade_cars').insert(row) : await sb.from('trade_cars').update(row).eq('id', t.id);
      if (error) throw error;
      if (uploaded && v.photo_path) await removePhotos([v.photo_path]);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      await loadTrades();
      await refreshPhotoUrls();
      closeSheet();
      if (S.tab !== 'trade') switchTab('trade'); else renderAll();
      toast(isNew ? 'Trade car added' : 'Saved');
    } catch (err) {
      if (uploaded) await removePhotos([uploaded]);
      btn.disabled = false;
      fail(errorText(err));
    }
  };
}

function openOfferForm(t) {
  // Buyers already used, so the same garages are one tap away
  const buyers = [...new Set([...S.tradeOffers.values()].flat().map(o => clean(o.buyer)).concat(S.trades.map(x => clean(x.buyer))).filter(Boolean))].sort();
  const best = offersOf(t)[0];
  const sheet = openSheet(`<form class="form" id="offerForm" novalidate>
    ${sheetHead('New offer')}
    <div class="hold-car">${tradePlates(t)}<span class="muted">${esc(tradeName(t))}${t.allowance != null ? ` · allowance ${esc(euro(t.allowance))}` : ''}${best ? ` · best so far ${esc(euro(best.amount))}` : ''}</span></div>
    <label>Buyer (garage, dealer or person)<input name="buyer" list="buyerList" autocapitalize="words" autocomplete="off" required></label>
    <datalist id="buyerList">${buyers.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    <label>Offer (€)<input name="amount" inputmode="decimal" placeholder="e.g. 4200" required></label>
    <label>Note (optional)<input name="note" placeholder="e.g. collects Friday, cash"></label>
    <p class="form-error" id="offerError" hidden></p>
    <div class="sheet-actions">
      <button type="button" class="btn ghost" data-close>Cancel</button>
      <button type="submit" class="btn primary">Add offer</button>
    </div>
  </form>`);
  const form = $('#offerForm', sheet);
  form.onsubmit = async e => {
    e.preventDefault();
    const f = form.elements;
    const fail = msg => { const el = $('#offerError', form); el.textContent = msg; el.hidden = false; };
    const buyer = clean(f.buyer.value), amount = money(f.amount.value);
    if (!buyer) return fail('Who made the offer?');
    if (amount == null) return fail('Enter the amount.');
    const { error } = await sb.from('trade_offers').insert({ trade_id: t.id, buyer, amount, note: clean(f.note.value) });
    if (error) return fail(errorText(error));
    await loadTrades();
    closeSheet();
    renderAll();
    toast(`Offer added: ${euro(amount)} from ${buyer}`);
  };
}

// ---------------------------------------------------------------------
// Overview (managers): the whole company at a glance — what's in stock and
// sold, what goes out today, viewings, cars out of the building, what needs
// attention, how old the stock is and who is working on what right now.
// Everything comes from the data the app already has.
// ---------------------------------------------------------------------
// Month by month: jobs from service_completions, sales / deliveries / viewings
// from history_events (049_*.sql, kept when cars are deleted). Without 049 the
// Overview counts from the cars still in the app, this month only.
const OV_MONTHS = 6;
const ov = { month: 0, jobs: null, hist: [], histReady: false, at: 0 };
const monthRange = off => { const d = new Date(); return [new Date(d.getFullYear(), d.getMonth() + off, 1), new Date(d.getFullYear(), d.getMonth() + off + 1, 1)]; };
const monthName = (off, opts = { month: 'long', year: 'numeric' }) => monthRange(off)[0].toLocaleDateString('en-IE', opts);

async function loadOverviewData(force = false) {
  if (!force && Date.now() - ov.at < 60 * 1000) return;
  ov.at = Date.now();
  const since = monthRange(-(OV_MONTHS - 1))[0].toISOString();
  const [jobs, hist] = await Promise.all([
    sb.from('service_completions').select('service, done_at').gte('done_at', since),
    sb.from('history_events').select('*').gte('at', since),
  ]);
  if (!jobs.error) ov.jobs = jobs.data;
  ov.histReady = !hist.error;
  ov.hist = hist.error ? [] : hist.data;
  if (!ov.histReady) ov.month = 0;
  if (S.view === 'overview') renderOverview();
}

// Everything the Overview shows for one month (0 = this month, -1 = last…)
function monthFacts(off) {
  const [a, b] = monthRange(off);
  const inR = t => { const d = new Date(t); return d >= a && d < b; };
  const item = (x, at, extra = {}) => {
    const v = x.vehicle_id !== undefined ? (x.vehicle_id ? S.vehicles.get(x.vehicle_id) : null) : x;
    return { vid: v?.id ?? null, at: new Date(at), name: carName(x), plate: plateText(x), seller: clean(x.seller), ...extra };
  };
  let sold, delivered, viewings;
  if (ov.histReady) {
    const hs = ov.hist.filter(h => inR(h.at));
    sold = hs.filter(h => h.kind === 'sold').map(h => item(h, h.at));
    delivered = hs.filter(h => h.kind === 'delivered').map(h => item(h, h.at));
    viewings = hs.filter(h => h.kind === 'viewing').map(h => item(h, h.at, { text: clean(h.note), done: true }));
  } else {
    const all = [...S.vehicles.values()];
    sold = all.filter(v => v.sold_at && inR(v.sold_at)).map(v => item(v, v.sold_at));
    delivered = all.filter(v => v.status === 'delivered' && v.delivered_at && inR(v.delivered_at)).map(v => item(v, v.delivered_at));
    viewings = [];
    for (const [id, log] of S.workLog) for (const w of log) {
      if (!w.note.startsWith('👀 Viewing') || !inR(w.created_at)) continue;
      const v = S.vehicles.get(id);
      viewings.push({ vid: v?.id ?? null, at: new Date(w.created_at), name: v ? carName(v) : 'Car no longer in the app', plate: v ? plateText(v) : '',
        text: w.note.replace(/^👀 Viewing\s*·?\s*/, ''), done: true });
    }
  }
  // Viewings still booked on the cars
  for (const v of S.vehicles.values()) if (inViewing(v) && inR(v.viewing_at))
    viewings.push(item(v, v.viewing_at, { text: [clean(v.viewing_note), `booked by ${nameOf(v.viewing_by)}`].filter(Boolean).join(' · '), done: false }));
  return { sold, delivered, viewings, jobs: ov.jobs ? ov.jobs.filter(r => inR(r.done_at)) : null };
}

const monthLabel = () => ov.month === 0 ? 'this month' : `in ${monthName(ov.month, { month: 'long' })}`;

// A list of cars in a sheet; tapping one (if it's still in the app) goes to its card
function openCarListSheet(title, sections) {
  const when = d => d.toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', month: 'short' });
  const row = x => `<button type="button" class="ov-line"${x.vid ? ` data-list-car="${x.vid}"` : ' disabled'}>
      <span><strong>${esc(x.name)}</strong><small>${esc([x.plate, x.sub].filter(Boolean).join(' · '))}</small></span>
      <span class="age-days">${esc(when(x.at))}</span>${x.vid ? '<span class="person-chevron">›</span>' : ''}</button>`;
  const body = sections.filter(([, items]) => items.length)
    .map(([label, items]) => `${label ? `<div class="section-label">${esc(label)}</div>` : ''}<div class="ov-list">${items.map(row).join('')}</div>`).join('');
  const sheet = openSheet(`<div class="form">
    ${sheetHead(title)}
    ${body || '<p class="muted">Nothing here.</p>'}
    <div class="sheet-actions"><button type="button" class="btn ghost" data-close>Close</button></div>
  </div>`);
  sheet.addEventListener('click', e => {
    const c = e.target.closest('[data-list-car]');
    if (!c) return;
    const v = S.vehicles.get(c.dataset.listCar);
    closeSheet();
    if (!v) return;
    setView('main');
    followCard(v.id, tabOf(v));
  });
}

function openMonthViewings() {
  const list = monthFacts(ov.month).viewings.map(x => ({ ...x, sub: x.text }));
  const coming = list.filter(x => !x.done).sort((a, b) => a.at - b.at);
  const done = list.filter(x => x.done).sort((a, b) => b.at - a.at);
  openCarListSheet(`Viewings ${monthLabel()} (${list.length})`, [['Booked', coming], ['Done', done]]);
}

// Small charts: one bar per month, the chosen month darker; tap a month to open it
function trendHTML() {
  if (!ov.histReady) return '';
  const offs = Array.from({ length: OV_MONTHS }, (_, i) => i - (OV_MONTHS - 1));
  const facts = offs.map(o => [o, monthFacts(o)]);
  const first = facts.findIndex(([, f]) => f.sold.length || f.delivered.length || f.viewings.length || f.jobs?.length);
  const shown = first < 0 ? facts.slice(-1) : facts.slice(first);
  const series = [
    ['Cars sold', f => f.sold.length],
    ['Delivered', f => f.delivered.length],
    ['Viewings', f => f.viewings.length],
    ...SERVICES.filter(sv => !sv.optional).map(sv => [`${sv.label} done`, f => f.jobs ? f.jobs.filter(r => r.service === sv.key).length : 0]),
  ];
  return `<div class="panel"><h2>Month by month</h2><div class="trend-grid">${series.map(([label, val]) => {
    const vals = shown.map(([o, f]) => [o, val(f)]);
    const top = Math.max(1, ...vals.map(([, n]) => n));
    return `<div class="trend"><h3>${esc(label)}</h3><div class="trend-cols">${vals.map(([o, n]) => `<button type="button" class="trend-col${o === ov.month ? ' on' : ''}" data-ov-month="${o}" title="${esc(monthName(o))}: ${n}">
      <span class="trend-n">${n}</span><span class="trend-track"><span class="trend-bar" style="height:${Math.max(3, Math.round(n / top * 100))}%"></span></span><span class="trend-m">${esc(monthName(o, { month: 'short' }))}</span></button>`).join('')}</div></div>`;
  }).join('')}</div></div>`;
}

const carName = v => [v.make, v.model].map(clean).filter(Boolean).join(' ') || 'Unknown vehicle';
const plateText = v => [v.reg_ie, v.reg_imp].map(clean).filter(Boolean).join(' / ');
const daysSince = ts => Math.floor((Date.now() - new Date(ts)) / 864e5);

function renderOverview() {
  const view = $('#overviewView');
  if (!view || !S.me) return;
  const live = [...S.vehicles.values()].filter(v => v.status !== 'delivered');
  const stock = live.filter(v => v.status === 'stock');
  const sold = live.filter(isSold);
  const where = tab => live.filter(v => tabOf(v) === tab);
  const lateOut = tab => where(tab).filter(v => { const d = tab === 'loan' ? v.loan_due : v.body_due; return d && dayDiff(d) < 0; }).length;
  const issues = live.reduce((n, v) => n + openIssues(v).length, 0);

  const tile = (n, label, tab, { cls = '', sub = '', attrs = '' } = {}) => `<button type="button" class="ov-tile ${cls}"${tab ? ` data-ov-tab="${tab}"` : ''}${attrs}>
    <strong>${n}</strong><span>${label}</span>${sub ? `<small>${sub}</small>` : ''}</button>`;
  const outToday = sold.filter(dueToday).length;
  const ready = sold.filter(v => v.ready_state === 'done').length;
  const viewingsToday = live.filter(v => inViewing(v) && dayDiff(inputDate(new Date(v.viewing_at))) === 0).length;
  const now = [
    tile(where('stock').length, 'Stock list', 'stock'),
    tile(sold.length, 'Sold — to deliver', 'sold'),
    tile(outToday, 'Going out today', 'sold', { cls: outToday ? 'hot' : '' }),
    tile(ready, 'Ready to go', 'sold', { cls: ready ? 'good' : '' }),
    tile(live.filter(isWorking).length, 'Being worked on', 'in_prep'),
    tile(viewingsToday, 'Viewings today', canSeeViewings() ? 'viewing' : ''),
    tile(live.filter(onTestdrive).length, 'On a test drive', 'stock'),
    tile(where('bodyshop').length, 'At the bodyshop', 'bodyshop', { sub: lateOut('bodyshop') ? `${lateOut('bodyshop')} overdue` : '' }),
    tile(where('loan').length, 'On loan', 'loan', { sub: lateOut('loan') ? `${lateOut('loan')} overdue` : '' }),
    tile(live.filter(inDent).length, 'On the dent list', 'dent'),
    tile(issues, 'Open issues', seesIssuesList() && S.issuesReady ? 'issues' : '', { cls: issues ? 'warn' : '' }),
    tile(jobQueue('polish').length, 'To polish', seesJobList('polish') ? 'polish' : ''),
    ...([...S.vehicles.values()].some(v => queueReady('smart', v)) ? [tile(jobQueue('smart').length, 'Smart repair to do', seesJobList('smart') ? 'smart' : '')] : []),
    ...(canTrade() && S.tradeReady ? [tile(S.trades.filter(t => t.status === 'in' || t.status === 'sold').length, 'Trade cars on site', 'trade',
      { sub: S.trades.some(t => t.status !== 'in' && !t.paid_at) ? `${S.trades.filter(t => t.status !== 'in' && t.status !== 'retail' && !t.paid_at).length} not paid` : '' })] : []),
  ].join('');

  // The chosen month (arrows / the charts change it)
  loadOverviewData();
  const facts = monthFacts(ov.month);
  const jobCount = key => facts.jobs.filter(r => r.service === key).length;
  const month = [
    tile(facts.sold.length, 'Cars sold', ''),
    tile(facts.delivered.length, 'Delivered', ov.month === 0 && seesSalesSide() ? 'delivered' : ''),
    tile(facts.viewings.length, 'Viewings', '', { attrs: ' data-ov-viewings' }),
    ...SERVICES.map(sv => tile(facts.jobs ? jobCount(sv.key) : '…', `${sv.label} done`, '')),
  ].join('');
  const canBack = ov.histReady && ov.month > -(OV_MONTHS - 1);
  const monthHead = `<h2 class="ov-month-head">${ov.histReady ? `<button type="button" class="ov-month-btn" data-ov-month="${ov.month - 1}"${canBack ? '' : ' disabled'} aria-label="Previous month">‹</button>` : ''}
    <span>${ov.month === 0 ? 'This month' : esc(monthName(ov.month))}</span>
    ${ov.histReady ? `<button type="button" class="ov-month-btn" data-ov-month="${ov.month + 1}"${ov.month < 0 ? '' : ' disabled'} aria-label="Next month">›</button>` : ''}</h2>`;

  // Needs attention: the things that cost money or a customer if they slip
  const att = [];
  for (const v of sold) {
    const d = v.delivery_date ? dayDiff(v.delivery_date) : null;
    if (d !== null && d < 0) att.push([0, v, 'sold', `Delivery overdue — was ${dayName(v.delivery_date)}`]);
    else if (d !== null && d <= 1 && !v.done_at) att.push([1, v, 'sold', `Jobs not finished — delivery ${dayName(v.delivery_date)}`]);
    if (v.stock_status === 'due_in' && d !== null && d <= 2) att.push([1, v, 'sold', `Not on site yet — delivery ${dayName(v.delivery_date)}`]);
  }
  for (const v of where('loan')) if (v.loan_due && dayDiff(v.loan_due) < 0) att.push([2, v, 'loan', `Loan overdue — was due ${dayName(v.loan_due)}`]);
  for (const v of where('bodyshop')) if (v.body_due && dayDiff(v.body_due) < 0) att.push([2, v, 'bodyshop', `Bodyshop overdue — was due ${dayName(v.body_due)}`]);
  for (const v of stock) if (daysSince(v.created_at) >= 60) att.push([3, v, tabOf(v), `In stock ${daysSince(v.created_at)} days`]);
  if (canTrade()) {
    // Trade cars: shown with their own plate; tapping opens the Trade tab
    const asCar = t => ({ id: null, make: t.make, model: t.model, reg_ie: t.reg });
    for (const t of S.trades) {
      if (t.status === 'in' && daysSince(t.created_at) >= 14) att.push([2, asCar(t), 'trade', `Trade car on site ${daysSince(t.created_at)} days`]);
      if (t.status === 'collected' && !t.paid_at) att.push([1, asCar(t), 'trade', `Trade car collected, not paid — ${t.buyer || 'buyer?'}`]);
    }
  }
  att.sort((a, b) => a[0] - b[0]);
  const shown = att.slice(0, 10);
  const attLine = ([lvl, v, tab, text]) => `<button type="button" class="ov-line lvl${lvl}" data-ov-tab="${tab}"${v.id ? ` data-ov-car="${v.id}"` : ''}>
      <span class="ov-dot"></span><span><strong>${esc(text)}</strong><small>${esc(carName(v))} · ${esc(plateText(v))}</small></span><span class="person-chevron">›</span>
    </button>`;
  ovFull.attention = { title: `Needs attention (${att.length})`, html: att.map(attLine).join('') };
  const attention = shown.length ? `<div class="ov-list">${shown.map(attLine).join('')}${moreBtn('attention', att.length - shown.length)}</div>`
    : '<p class="muted">Nothing overdue or at risk right now. 👍</p>';

  // Stock cars that need a drive (30+ days), and cars to charge / to fuel
  const carLine = (v, text, side = '') => `<button type="button" class="ov-line" data-ov-tab="${tabOf(v)}" data-ov-car="${v.id}">
      <span><strong>${esc(text)}</strong><small>${esc(carName(v))} · ${esc(plateText(v))}</small></span>${side}<span class="person-chevron">›</span></button>`;
  const drives = driveList();
  const driveLine = v => carLine(v, driveText(v), `<span class="age-days">${idleDays(v)} d</span>`);
  ovFull.drives = { title: `🚗 Need a drive (${drives.length})`, html: drives.map(driveLine).join('') };
  const drivePanel = [...S.vehicles.values()].some(v => 'last_drive_at' in v) ? `<div class="panel"><h2>🚗 Need a drive <span class="badge${drives.length ? '' : ' grey'}">${drives.length}</span></h2>
    ${drives.length ? `<div class="ov-list">${drives.slice(0, 12).map(driveLine).join('')}</div>${moreBtn('drives', drives.length - 12)}`
      : `<p class="muted">Every stock car has been driven in the last ${DRIVE_DAYS} days. 👍</p>`}</div>` : '';
  const lowLevel = { flat: 0, empty: 0, low: 1 };
  const energy = [];
  for (const v of live) for (const kind of ['battery', 'fuel']) if (gaugeBad(v, kind)) energy.push([v, kind]);
  energy.sort((a, b) => lowLevel[a[0][GAUGES[a[1]].col]] - lowLevel[b[0][GAUGES[b[1]].col]] || isSold(b[0]) - isSold(a[0]));
  const energyText = (v, kind) => `${kind === 'battery' ? '🔋 Battery' : '⛽ Fuel'} ${gaugeName(kind, v[GAUGES[kind].col]).toLowerCase()}${isSold(v) ? ' — sold car' : ''}`;
  // Cars on site whose fuel / battery nobody has marked yet (to map them all)
  const missing = v => ['fuel', 'battery'].filter(k => GAUGES[k].on(v) && !v[GAUGES[k].col]);
  const unchecked = live.filter(v => v.stock_status !== 'due_in' && !['loan', 'bodyshop'].includes(v.hold) && missing(v).length)
    .sort((a, b) => isSold(b) - isSold(a) || new Date(a.created_at) - new Date(b.created_at));
  const uncheckedText = v => `${missing(v).map(k => k === 'battery' ? '🔋 Battery' : '⛽ Fuel').join(' + ')} not checked yet${isSold(v) ? ' — sold car' : ''}`;
  ovFull.unchecked = { title: `Not checked yet (${unchecked.length})`, html: unchecked.map(v => carLine(v, uncheckedText(v))).join('') };
  const uncheckedBtn = unchecked.length
    ? `<button type="button" class="ov-more" data-ov-more="unchecked">❓ Not checked yet: ${unchecked.length} car${unchecked.length === 1 ? '' : 's'} — see all ›</button>`
    : '<p class="muted">Every car on site has its level marked. 👍</p>';
  const energyPanel = [...S.vehicles.values()].some(v => 'powertrain' in v) ? `<div class="panel"><h2>🔋 To charge / ⛽ to fuel <span class="badge${energy.length ? '' : ' grey'}">${energy.length}</span></h2>
    ${energy.length ? `<div class="ov-list">${energy.map(([v, kind]) => carLine(v, energyText(v, kind))).join('')}</div>`
      : '<p class="muted">No car marked low, flat or empty. 👍</p>'}
    ${'fuel_level' in (live[0] ?? {}) ? uncheckedBtn : ''}</div>` : '';

  // Cars sold this month per salesperson (tap a bar for the cars)
  const bySeller = sellersOf(facts.sold);
  const topSeller = Math.max(1, ...bySeller.map(g => g.cars.length));
  const sellers = bySeller.length ? `<div class="ov-bars">${bySeller.map(g => `<button type="button" class="ov-bar" data-seller="${esc(g.key)}"><span>${esc(g.name)}</span>
      <span class="ov-track"><span class="ov-fill seller" style="width:${Math.round(g.cars.length / topSeller * 100)}%"></span></span><strong>${g.cars.length}</strong></button>`).join('')}</div>`
    : `<p class="muted">No cars sold ${esc(monthLabel())}${ov.month === 0 ? ' yet' : ''}.</p>`;

  // Stock age (tap a bar for the list of cars)
  const buckets = STOCK_AGE.map(([label, a, b]) => [label, stockInAge(stock, a, b).length]);
  const most = Math.max(1, ...buckets.map(([, n]) => n));
  const age = `<div class="ov-bars">${buckets.map(([label, n], i) => `<button type="button" class="ov-bar"${n ? ` data-age="${i}"` : ' disabled'}><span>${label}</span>
      <span class="ov-track"><span class="ov-fill age${i}" style="width:${Math.round(n / most * 100)}%"></span></span><strong>${n}</strong></button>`).join('')}</div>`;

  // Who is working on what, right now
  const doing = [];
  for (const v of live) {
    for (const sv of SERVICES) if (v.services.includes(sv.key) && v[`${sv.key}_state`] === 'doing') doing.push([v[`${sv.key}_by`], sv.label, v]);
    if (isSold(v) && v.ready_state === 'doing') doing.push([v.ready_by, 'Delivery prep', v]);
    if (inViewing(v) && v.refresh_state === 'doing') doing.push([v.refresh_by, 'Refresh for a viewing', v]);
  }
  const team = doing.length ? `<div class="ov-list">${doing.map(([by, job, v]) => `<div class="ov-work">
      <span class="ring half"></span><span><strong>${esc(nameOf(by))}</strong> — ${esc(job)}<small>${esc(carName(v))} · ${esc(plateText(v))}</small></span></div>`).join('')}</div>`
    : '<p class="muted">Nobody has a job started right now.</p>';

  view.innerHTML = `
    <div class="ov-head">
      <h1>M6 Motors today</h1>
      <p class="muted">${esc(new Date().toLocaleDateString('en-IE', { weekday: 'long', day: 'numeric', month: 'long' }))} · live from the app</p>
    </div>
    <div class="panel"><h2>Right now</h2><div class="ov-tiles">${now}</div></div>
    <div class="panel"><h2>Needs attention <span class="badge${att.length ? '' : ' grey'}">${att.length}</span></h2>${attention}</div>
    ${drivePanel || energyPanel ? `<div class="ov-two">${drivePanel}${energyPanel}</div>` : ''}
    <div class="panel">${monthHead}<div class="ov-tiles">${month}</div></div>
    <div class="panel"><h2>Sold ${esc(monthLabel())} by salesperson</h2>${sellers}</div>
    ${trendHTML()}
    <div class="ov-two">
      <div class="panel"><h2>Stock age</h2>${age}</div>
      <div class="panel"><h2>At work now</h2>${team}</div>
    </div>
    <p class="muted team-hint">Tap a number or a line to open that list.</p>`;
}

// Cars sold grouped by the (free-text) Salesperson, most first.
// "EANNA" and "Eanna" are the same person.
const titleCase = t => t.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, m => m.toUpperCase());
function sellersOf(items) {
  const groups = new Map();
  for (const x of items) {
    const key = x.seller.toLowerCase();
    if (!groups.has(key)) groups.set(key, { key, name: x.seller ? titleCase(x.seller) : 'No salesperson', cars: [] });
    groups.get(key).cars.push(x);
  }
  return [...groups.values()].sort((a, b) => b.cars.length - a.cars.length || (a.key ? 0 : 1) - (b.key ? 0 : 1) || a.name.localeCompare(b.name));
}

function openSellerCars(key) {
  const g = sellersOf(monthFacts(ov.month).sold).find(x => x.key === key);
  if (!g) return;
  const cars = g.cars.map(x => {
    const v = x.vid && S.vehicles.get(x.vid);
    return { ...x, sub: v ? (v.status === 'delivered' ? 'delivered' : 'to deliver') : 'no longer in the app' };
  }).sort((a, b) => b.at - a.at);
  openCarListSheet(`${g.name} — ${cars.length} sold ${monthLabel()}`, [['', cars]]);
}

const STOCK_AGE = [['Under 30 days', 0, 30], ['30–59 days', 30, 60], ['60–89 days', 60, 90], ['90 days +', 90, Infinity]];
const stockInAge = (stock, a, b) => stock.filter(v => { const d = daysSince(v.created_at); return d >= a && d < b; });

// "…and N more" on the Overview lists opens the whole list in a sheet
const ovFull = {};
const moreBtn = (key, n) => n > 0 ? `<button type="button" class="ov-more" data-ov-more="${key}">…and ${n} more — see all ›</button>` : '';
function openOvList(key) {
  const list = ovFull[key];
  if (!list) return;
  const sheet = openSheet(`<div class="form">
    ${sheetHead(list.title)}
    <div class="ov-list">${list.html}</div>
    <div class="sheet-actions"><button type="button" class="btn ghost" data-close>Close</button></div>
  </div>`);
  sheet.addEventListener('click', e => {
    const b = e.target.closest('[data-ov-tab]');
    if (!b || !b.dataset.ovTab) return;
    closeSheet();
    setView('main');
    if (b.dataset.ovCar) followCard(b.dataset.ovCar, b.dataset.ovTab);
    else { switchTab(b.dataset.ovTab); window.scrollTo(0, 0); }
  });
}

// The cars in one stock-age bar, oldest first; tap one to go to its card
function openStockAge(i) {
  const [label, a, b] = STOCK_AGE[i];
  const stock = [...S.vehicles.values()].filter(v => v.status === 'stock');
  const cars = stockInAge(stock, a, b).sort((x, y) => new Date(x.created_at) - new Date(y.created_at));
  const sheet = openSheet(`<div class="form">
    ${sheetHead(`Stock ${label.toLowerCase()} (${cars.length})`)}
    <p class="muted">Days since the car was added to the app.</p>
    <div class="ov-list">${cars.map(v => { const d = daysSince(v.created_at); return `<button type="button" class="ov-line" data-age-car="${v.id}">
      <span><strong>${esc(carName(v))}</strong><small>${esc(plateText(v))}${clean(v.color) ? ` · ${esc(clean(v.color))}` : ''}</small></span>
      <span class="age-days">${d} ${d === 1 ? 'day' : 'days'}</span><span class="person-chevron">›</span></button>`; }).join('')}</div>
    <div class="sheet-actions"><button type="button" class="btn ghost" data-close>Close</button></div>
  </div>`);
  sheet.addEventListener('click', e => {
    const c = e.target.closest('[data-age-car]');
    if (!c) return;
    const v = S.vehicles.get(c.dataset.ageCar);
    closeSheet();
    if (!v) return;
    setView('main');
    followCard(v.id, tabOf(v));
  });
}

function onOverviewClick(e) {
  const more = e.target.closest('[data-ov-more]');
  if (more) return openOvList(more.dataset.ovMore);
  const ageBar = e.target.closest('[data-age]');
  if (ageBar) return openStockAge(Number(ageBar.dataset.age));
  const monthBtn = e.target.closest('[data-ov-month]');
  if (monthBtn) {
    if (monthBtn.disabled) return;
    ov.month = Math.min(0, Math.max(-(OV_MONTHS - 1), Number(monthBtn.dataset.ovMonth)));
    return renderOverview();
  }
  if (e.target.closest('[data-ov-viewings]')) return openMonthViewings();
  const sellerBar = e.target.closest('[data-seller]');
  if (sellerBar) return openSellerCars(sellerBar.dataset.seller);
  const b = e.target.closest('[data-ov-tab]');
  if (!b || !b.dataset.ovTab) return;
  setView('main');
  if (b.dataset.ovCar) followCard(b.dataset.ovCar, b.dataset.ovTab);
  else { switchTab(b.dataset.ovTab); window.scrollTo(0, 0); }
}

// ---------------------------------------------------------------------
// Pay report (admin)
// ---------------------------------------------------------------------
// Opens on this month (1st → last day); weeks are still one tap away
const REPORT_PRESETS = [
  ['this-month', 'This month'],
  ['this-week', 'This week'],
  ['last-week', 'Last week'],
  ['last-month', 'Last month'],
];
const report = { preset: 'this-month', start: null, end: null, rows: [] };
// Only Full Valet is paid per car, so the report counts only that service
// (the other jobs are still recorded in service_completions).
const PAY_SERVICES = SERVICES.filter(s => s.key === 'full');

const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const inputDate = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const longDate = d => d.toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const csvDate = ts => {
  const d = new Date(ts);
  return `${inputDate(d).split('-').reverse().join('/')} ${d.toLocaleTimeString('en-IE', { hour: '2-digit', minute: '2-digit' })}`;
};

// [start, end) for a preset; weeks run Monday → Sunday.
function presetRange(preset) {
  const today = startOfDay(new Date());
  const monday = addDays(today, -((today.getDay() + 6) % 7));
  const y = today.getFullYear(), m = today.getMonth();
  return {
    'this-week': [monday, addDays(monday, 7)],
    'last-week': [addDays(monday, -7), monday],
    'this-month': [new Date(y, m, 1), new Date(y, m + 1, 1)],
    'last-month': [new Date(y, m - 1, 1), new Date(y, m, 1)],
  }[preset];
}

function periodLabel() {
  const last = addDays(report.end, -1);
  return report.start.getTime() === last.getTime() ? longDate(report.start) : `${longDate(report.start)} – ${longDate(last)}`;
}

function renderReport() {
  $('#reportView').innerHTML = `
    <div class="panel no-print">
      <h2>Period</h2>
      <div class="presets" id="presets">${REPORT_PRESETS.map(([k, label]) =>
        `<button type="button" class="btn small" data-preset="${k}">${label}</button>`).join('')}</div>
      <div class="report-actions">
        <button type="button" class="btn" id="csvSummaryBtn">Download summary (Excel)</button>
        <button type="button" class="btn" id="csvListBtn">Download full list (Excel)</button>
      </div>
    </div>
    <div id="reportBody"><p class="empty">Loading…</p></div>`;

  $('#presets').addEventListener('click', e => {
    const b = e.target.closest('[data-preset]');
    if (b) setReportPreset(b.dataset.preset);
  });
  $('#csvSummaryBtn').addEventListener('click', exportSummaryCsv);
  $('#csvListBtn').addEventListener('click', exportListCsv);

  $('#reportBody').addEventListener('click', e => {
    const btn = e.target.closest('[data-clear-person]');
    if (btn) clearPersonRecords(btn.dataset.clearPerson, btn);
  });

  setReportPreset(report.preset || 'this-month');
}

function setReportPreset(preset) {
  report.preset = preset;
  [report.start, report.end] = presetRange(preset);
  loadReport();
}

async function loadReport() {
  for (const b of $$('#presets [data-preset]')) b.classList.toggle('primary', b.dataset.preset === report.preset);
  $('#reportBody').innerHTML = '<p class="empty">Loading…</p>';

  const { data, error } = await sb.from('service_completions')
    .select('service, user_id, user_name, plate, vehicle, done_at')
    .in('service', PAY_SERVICES.map(s => s.key))
    .gte('done_at', report.start.toISOString()).lt('done_at', report.end.toISOString())
    .order('done_at');
  if (error) {
    $('#reportBody').innerHTML = `<p class="empty">${esc(errorText(error))}</p>`;
    return;
  }
  report.rows = data;
  drawReport();
}

// 🗑 on a person: delete their Full Valet records for the period on screen
// (admins only, also in the database — 022_*.sql). No undo, so two taps.
async function clearPersonRecords(id, btn) {
  if (!isAdmin()) return;
  const name = nameOf(id);
  const n = report.rows.filter(r => r.user_id === id).length;
  if (!confirmTap(btn, `Delete ${plural(n, 'car')}? Tap again`)) return;
  const { data, error } = await sb.from('service_completions').delete()
    .eq('user_id', id).in('service', PAY_SERVICES.map(s => s.key))
    .gte('done_at', report.start.toISOString()).lt('done_at', report.end.toISOString())
    .select('id');
  if (error) return toast(errorText(error), { error: true });
  if (!data.length) return toast('Nothing was deleted — run 022_admin_clear_pay_records.sql in Supabase first.', { error: true });
  toast(`Deleted ${plural(data.length, 'record')} for ${name}`);
  loadReport();
}

// The Full Valet team = people with Full Valet ticked as their job on the Team
// screen (Marcelo, Rimmas). They're always listed, even with 0 cars; Full
// Valets marked by anyone else aren't paid and don't show.
const payTeam = () => [...S.profiles.values()]
  .filter(p => ('pay_full' in p ? p.pay_full : PAY_SERVICES.some(s => (p.services ?? []).includes(s.key))));

// One entry per person of the team: their cars and count per service.
function reportPeople() {
  const people = new Map();
  for (const p of payTeam()) people.set(p.id, { id: p.id, name: p.display_name, items: [], counts: {} });
  for (const r of report.rows) {
    if (!people.has(r.user_id)) continue;
    const p = people.get(r.user_id);
    p.items.push(r);
    p.counts[r.service] = (p.counts[r.service] ?? 0) + 1;
  }
  return [...people.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function drawReport() {
  const body = $('#reportBody');
  if (!body) return;
  const people = reportPeople();
  const totals = Object.fromEntries(PAY_SERVICES.map(s => [s.key, people.reduce((n, p) => n + (p.counts[s.key] ?? 0), 0)]));

  const head = `<div class="panel report-head">
    <h2>Pay report</h2>
    <p class="period">${esc(periodLabel())}</p>
    <div class="stat-row">${PAY_SERVICES.map(s => `<div class="stat"><strong>${totals[s.key]}</strong><span>${esc(s.label)}</span></div>`).join('')}</div>
    <p class="muted how">Full Valet only, for the Full Valet team (people with Full Valet as their job on the Team screen). Each person below shows how many cars they finished in this period and the list of those cars.
      A car counts on the day its service was marked <strong>Done</strong>, by the person credited for it.</p>
  </div>`;

  if (!people.length) {
    body.innerHTML = head + '<p class="empty">Nobody has Full Valet as their job yet — tick it for them on the Team screen.</p>';
    return;
  }

  const personBlock = p => {
    const lines = PAY_SERVICES.map(s => {
      const n = p.counts[s.key] ?? 0;
      return `<tr><td>${esc(s.label)}</td><td>${n} car${n === 1 ? '' : 's'}</td></tr>`;
    }).join('');
    return `<div class="panel person">
      <div class="person-head">
        <h2>${esc(p.name)}</h2>
        <div class="person-total">${p.items.length} car${p.items.length === 1 ? '' : 's'}</div>
      </div>
      <table class="compact">
        <thead><tr><th>Service</th><th>Cars</th></tr></thead>
        <tbody>${lines}</tbody>
      </table>
      <div class="car-list-row">
      <details class="car-list">
        <summary>Cars done (${p.items.length})</summary>
        <table class="compact">
          <thead><tr><th>Date</th><th>Plate</th><th>Car</th><th>Service</th></tr></thead>
          <tbody>${p.items.map(i => `<tr>
            <td>${esc(fmtDate(i.done_at))}</td><td class="mono">${esc(i.plate)}</td>
            <td>${esc(i.vehicle)}</td><td>${esc(SERVICE[i.service]?.label ?? i.service)}</td></tr>`).join('')}</tbody>
        </table>
      </details>
      ${p.items.length ? `<button type="button" class="icon-btn trash-btn no-print" data-clear-person="${p.id}"
        title="Delete ${esc(p.name)}’s records for this period" aria-label="Delete ${esc(p.name)}’s records for this period">${ICON.trash}</button>` : ''}
      </div>
    </div>`;
  };

  body.innerHTML = head + people.map(personBlock).join('');
}

function downloadCsv(filename, rows) {
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const text = rows.map(r => r.map(q).join(',')).join('\r\n');
  // BOM so Excel opens accents and € correctly
  const blob = new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const reportFileTag = () => `${inputDate(report.start)}_to_${inputDate(addDays(report.end, -1))}`;

function exportSummaryCsv() {
  const rows = [['Period', 'Team member', 'Service', 'Cars']];
  for (const p of reportPeople()) {
    for (const s of PAY_SERVICES) rows.push([periodLabel(), p.name, s.label, p.counts[s.key] ?? 0]);
  }
  downloadCsv(`m6-pay-summary_${reportFileTag()}.csv`, rows);
}

function exportListCsv() {
  const rows = [['Date', 'Team member', 'Service', 'Plate', 'Car']];
  for (const p of reportPeople()) {
    for (const i of p.items) rows.push([csvDate(i.done_at), p.name, SERVICE[i.service]?.label ?? i.service, i.plate, i.vehicle]);
  }
  downloadCsv(`m6-cars-done_${reportFileTag()}.csv`, rows);
}

// ---------------------------------------------------------------------
// Push notifications (new stock for everyone; sold / loan alerts for the
// people chosen on the Team screen)
// ---------------------------------------------------------------------
const PUSH_BANNER_KEY = 'm6.pushBanner';
let swReg = null;

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

async function registerSw() {
  if (!('serviceWorker' in navigator)) return null;
  try { swReg = await navigator.serviceWorker.register('sw.js'); } catch { swReg = null; }
  return swReg;
}

function base64UrlToBytes(b64) {
  const padded = (b64 + '='.repeat((4 - b64.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(padded), c => c.charCodeAt(0));
}

async function currentPushSubscription() {
  const reg = swReg || await navigator.serviceWorker?.getRegistration();
  return reg?.pushManager ? reg.pushManager.getSubscription() : null;
}

// 'needs-install' | 'unsupported' | 'blocked' | 'on' | 'off'
async function pushStatus() {
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (isIos() && !isInstalled()) return 'needs-install';
  if (!supported || !VAPID_PUBLIC_KEY) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission !== 'granted') return 'off';
  return (await currentPushSubscription()) ? 'on' : 'off';
}

async function savePushSubscription(sub) {
  const { endpoint, keys } = sub.toJSON();
  const { error } = await sb.from('push_subscriptions')
    .upsert({ endpoint, p256dh: keys.p256dh, auth: keys.auth, user_id: S.me.id });
  if (error) throw error;
}

async function enablePush() {
  // Must be the first await after the tap: iPhone only asks from a user gesture.
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Notifications were not allowed on this phone.');
  const reg = swReg || await registerSw();
  if (!reg) throw new Error('This browser can’t receive notifications.');
  const sub = await reg.pushManager.getSubscription()
    || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(VAPID_PUBLIC_KEY) });
  try {
    await savePushSubscription(sub);
  } catch (err) {
    await sub.unsubscribe();
    throw err;
  }
}

async function disablePush() {
  const sub = await currentPushSubscription();
  if (!sub) return;
  await sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
  await sub.unsubscribe();
}

async function turnOnPush() {
  try {
    await enablePush();
    toast('Notifications on for this phone');
  } catch (err) {
    toast(errorText(err), { error: true });
  }
  renderPushBox();
  renderPushBanner();
}

// Re-save this phone's subscription after login, in case it was lost.
async function syncPush() {
  try {
    if (await pushStatus() === 'on') await savePushSubscription(await currentPushSubscription());
  } catch {}
  renderPushBanner();
}

const PUSH_TEXT = {
  on: 'This phone gets the app’s notifications: new stock, and any alerts set for you.',
  off: 'Get notifications on this phone: new stock, and any alerts set for you.',
  'needs-install': 'On iPhone, notifications only work from the app on your home screen: in Safari tap Share → Add to Home Screen, then open M6 Prep from the new icon and turn them on here.',
  blocked: 'Notifications are blocked for this app. Allow them in your phone’s settings, then come back here.',
  unsupported: 'This browser can’t receive notifications. Try Chrome on Android or the home-screen app on iPhone.',
};

async function renderPushBox() {
  const box = $('#pushBox');
  if (!box) return;
  const status = await pushStatus();
  const button = status === 'on'
    ? '<button type="button" class="btn ghost" data-push="off">Turn off</button>'
    : status === 'off' ? `<button type="button" class="btn primary" data-push="on">${ICON.bell} Enable notifications</button>` : '';
  box.innerHTML = `<p class="${status === 'on' ? '' : 'muted'}">${status === 'on' ? '✅ ' : ''}${esc(PUSH_TEXT[status])}</p>${button}`;
  box.onclick = async e => {
    const b = e.target.closest('[data-push]');
    if (!b) return;
    b.disabled = true;
    if (b.dataset.push === 'on') return turnOnPush();
    try { await disablePush(); toast('Notifications off'); } catch (err) { toast(errorText(err), { error: true }); }
    renderPushBox();
    renderPushBanner();
  };
}

async function renderPushBanner() {
  const banner = $('#pushBanner');
  const status = await pushStatus();
  const show = (status === 'off' || status === 'needs-install') && store.get(PUSH_BANNER_KEY) !== 'dismissed';
  banner.hidden = !show;
  banner.dataset.status = status;
  if (!show) return;
  banner.innerHTML = `<span>${ICON.bell}</span>
    <p>Get a notification when a new car arrives in stock.</p>
    <button type="button" class="btn small primary" data-enable>${status === 'off' ? 'Turn on' : 'How?'}</button>
    <button type="button" class="icon-btn" data-dismiss aria-label="Dismiss">${ICON.close}</button>`;
}

// ---------------------------------------------------------------------
// My cars this month (people with profiles.show_count)
// ---------------------------------------------------------------------
// Their own finished jobs from the pay-report log (same credit rules as the
// pay report), refreshed when cars change.
const monthStart = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); };
async function loadMyMonth() {
  if (!S.me?.show_count) { S.myMonth = null; return; }
  const { data, error } = await sb.from('service_completions')
    .select('service, plate, vehicle, done_at')
    .eq('user_id', S.me.id).gte('done_at', monthStart().toISOString())
    .order('done_at', { ascending: false });
  // Only their own jobs (e.g. Full Valet for the Full Valet team)
  S.myMonth = error ? null : data.filter(r => !myServiceKeys().length || myServiceKeys().includes(r.service));
}
let myMonthTimer = null;
function queueMyMonth() {
  if (!S.me?.show_count) return;
  clearTimeout(myMonthTimer);
  myMonthTimer = setTimeout(async () => { await loadMyMonth(); renderMyMonth(); }, 1500);
}
const carsIn = rows => new Set(rows.map(r => `${r.plate}|${r.vehicle}`)).size;

function renderMyMonth() {
  const btn = $('#myCount');
  btn.hidden = !S.myMonth;
  if (!S.myMonth) return;
  const month = new Date().toLocaleDateString('en-IE', { month: 'long' });
  const n = carsIn(S.myMonth);
  btn.innerHTML = `<span class="my-count-num">${n}</span><span>${n === 1 ? 'car' : 'cars'} done in ${esc(month)}</span><span class="my-count-more">See list ›</span>`;
}

function openMyMonth() {
  const rows = S.myMonth ?? [];
  const month = new Date().toLocaleDateString('en-IE', { month: 'long', year: 'numeric' });
  const per = SERVICES.map(sv => [sv.label, carsIn(rows.filter(r => r.service === sv.key))]).filter(([, n]) => n);
  openSheet(`${sheetHead(`My cars — ${month}`)}
    <div class="my-month-total"><strong>${carsIn(rows)}</strong> ${carsIn(rows) === 1 ? 'car' : 'cars'} done this month</div>
    ${per.length > 1 ? `<p class="muted" style="margin:0 0 10px">${per.map(([l, n]) => `${esc(l)}: <strong>${n}</strong>`).join(' · ')}</p>` : ''}
    ${rows.length ? `<div class="my-month-list">${rows.map(r => `<div class="my-month-row">
      <span class="my-month-day">${esc(new Date(r.done_at).toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', month: 'short' }))}</span>
      <span><strong>${esc(r.plate || '—')}</strong> ${esc(r.vehicle)}</span>
      <span class="muted">${esc(SERVICE[r.service]?.label ?? r.service)}</span>
    </div>`).join('')}</div>` : '<p class="empty">Nothing yet this month.</p>'}
    <p class="hint">A car counts for the person who started the job. It resets on the 1st of each month.</p>
    <div class="sheet-actions"><button type="button" class="btn primary" data-close>Close</button></div>`);
}

// ---------------------------------------------------------------------
// Supplies: the team asks for materials; the boss prints the list
// ---------------------------------------------------------------------
const SUPPLY_STATUS = { needed: 'Needed', ordered: 'Ordered', done: 'Got it' };

// Admins manage every request; others can change or remove their own.
const canEditSupply = s => isAdmin() || s.requested_by === S.me?.id;

function supplyRow(s) {
  const mine = canEditSupply(s);
  const meta = `${esc(nameOf(s.requested_by))} · ${esc(fmtDate(s.requested_at))}`
    + (s.status !== 'needed' && s.updated_by ? ` — ${esc(SUPPLY_STATUS[s.status].toLowerCase())} by ${esc(nameOf(s.updated_by))}` : '');
  const buttons = !mine ? '' : [
    s.status === 'needed' && isAdmin() ? '<button class="btn small ghost" data-supply="ordered">Ordered</button>' : '',
    s.status !== 'done' ? `<button class="btn small accent" data-supply="done">${ICON.check} Got it</button>` : '',
    s.status === 'done' ? '<button class="btn small ghost" data-supply="needed">Need again</button>' : '',
    s.status !== 'done' ? '<button class="btn small ghost danger" data-supply="delete" aria-label="Remove">✕</button>' : '',
  ].join('');
  return `<div class="supply-row ${s.status}" data-supply-id="${s.id}">
    <div class="supply-main">
      <strong>${esc(s.item)}</strong>${clean(s.qty) ? `<span class="supply-qty">× ${esc(s.qty)}</span>` : ''}
      ${clean(s.note) ? `<div class="supply-note">${esc(s.note)}</div>` : ''}
      <div class="supply-meta">${meta}</div>
    </div>
    <div class="supply-actions">${buttons}</div>
  </div>`;
}

// ---------------------------------------------------------------------
// Valet shed costs (Bart, 056_*.sql): every euro spent on the shed,
// by month and by year. Only profiles.shed_costs can read / write (RLS).
// ---------------------------------------------------------------------
// Bart (Team switch) writes them; the sales team can see them too (057_*.sql)
const canEditCosts = () => !!S.me?.shed_costs;
const canShedCosts = () => canEditCosts() || canTestdrive();
const COST_KINDS = [
  ['products', '🧴 Products & chemicals', '#2563eb'], ['equipment', '🔌 Equipment & tools', '#7c3aed'],
  ['cloths', '🧽 Cloths, pads & brushes', '#0891b2'], ['repairs', '🔧 Repairs & maintenance', '#f97316'],
  ['utilities', '💡 Water, power & rent', '#ca8a04'], ['other', '📦 Other', '#64748b'],
];
const kindOf = k => COST_KINDS.find(c => c[0] === k) ?? COST_KINDS[COST_KINDS.length - 1];
const eur = n => `€${Number(n || 0).toLocaleString('en-IE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const costs = { list: null, ready: true, mode: 'month', y: new Date().getFullYear(), m: new Date().getMonth(), edit: null };

async function loadCosts() {
  if (!canShedCosts()) return;
  const { data, error } = await sb.from('shed_costs').select('*').order('spent_on', { ascending: false }).order('id', { ascending: false });
  costs.ready = !error;
  costs.list = data ?? [];
  if (S.view === 'costs') renderCosts();
}

const costKey = (y, m) => `${y}-${String(m + 1).padStart(2, '0')}`;
const costsIn = prefix => (costs.list ?? []).filter(c => c.spent_on.startsWith(prefix));
const costSum = list => list.reduce((t, c) => t + Number(c.amount), 0);

function costKindBars(list) {
  const total = costSum(list);
  const rows = COST_KINDS.map(([k, label, color]) => [label, color, costSum(list.filter(c => c.category === k))]).filter(r => r[2] > 0)
    .sort((a, b) => b[2] - a[2]);
  if (!rows.length) return '';
  const most = rows[0][2];
  return `<div class="ov-bars cost-bars">${rows.map(([label, color, n]) => `<div class="ov-bar"><span>${label}</span>
    <span class="ov-track"><span class="ov-fill" style="width:${Math.round(n / most * 100)}%;background:${color}"></span></span>
    <strong>${eur(n)} <small class="muted">${Math.round(n / total * 100)}%</small></strong></div>`).join('')}</div>`;
}

function costRowHTML(c) {
  const [, label] = kindOf(c.category);
  return `<div class="supply-row cost-row" data-cost-id="${c.id}">
    <div class="supply-main"><strong>${esc(c.description)}</strong>
      <div class="supply-meta">${esc(dayName(c.spent_on))}${clean(c.supplier) ? ` · ${esc(c.supplier)}` : ''} · ${label}</div>
      ${clean(c.note) ? `<div class="supply-note">${esc(c.note)}</div>` : ''}</div>
    <strong class="cost-amount">${eur(c.amount)}</strong>
    ${canEditCosts() ? `<div class="supply-actions">
      <button type="button" class="btn small ghost" data-cost-do="edit">Edit</button>
      <button type="button" class="btn small ghost danger" data-cost-do="delete" aria-label="Delete this cost">✕</button>
    </div>` : ''}
  </div>`;
}

function renderCosts() {
  const view = $('#costsView');
  if (!costs.ready) {
    view.innerHTML = '<div class="panel"><p class="muted">Valet shed costs aren’t set up yet (run 056_shed_costs.sql in Supabase).</p></div>';
    return;
  }
  const e = costs.edit;
  const past = f => [...new Set((costs.list ?? []).map(c => clean(c[f])).filter(Boolean))].sort();
  const form = !canEditCosts() ? '' : `<form class="panel form" id="costForm" autocomplete="off">
    <h2>${e ? 'Edit cost' : 'Add a cost'}</h2>
    <div class="grid2">
      <label>Day<input type="date" name="spent_on" value="${esc(e?.spent_on ?? inputDate(new Date()))}" required></label>
      <label>Amount (€)<input name="amount" inputmode="decimal" placeholder="e.g. 45.90" value="${e ? esc(Number(e.amount).toFixed(2)) : ''}" required></label>
    </div>
    <label>What was it?<input name="description" list="costWhat" placeholder="e.g. Snow foam 20L" value="${esc(e?.description ?? '')}" required></label>
    <datalist id="costWhat">${past('description').map(i => `<option value="${esc(i)}">`).join('')}</datalist>
    <div class="grid2">
      <label>Supplier<input name="supplier" list="costWho" placeholder="e.g. Autosmart" value="${esc(e?.supplier ?? '')}"></label>
      <label>Kind<select name="category">${COST_KINDS.map(([k, label]) => `<option value="${k}"${(e?.category ?? 'products') === k ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
    </div>
    <datalist id="costWho">${past('supplier').map(i => `<option value="${esc(i)}">`).join('')}</datalist>
    <label>Note (optional)<input name="note" placeholder="invoice no., paid by card…" value="${esc(e?.note ?? '')}"></label>
    <div class="sheet-actions" style="position:static">
      ${e ? '<button type="button" class="btn ghost" data-cost-do="cancel">Cancel</button>' : ''}
      <button type="submit" class="btn primary">${e ? 'Save' : `${ICON.plus} Add cost`}</button>
    </div>
  </form>`;

  if (!costs.list) { view.innerHTML = form + '<div class="panel"><p class="muted">Loading…</p></div>'; return; }

  const month = costs.mode === 'month';
  const label = month ? `${MONTHS[costs.m]} ${costs.y}` : String(costs.y);
  const now = new Date();
  const atNow = month ? costs.y === now.getFullYear() && costs.m === now.getMonth() : costs.y === now.getFullYear();
  const controls = `<div class="panel cost-controls">
    <div class="seg" role="tablist">
      <button type="button" data-cost-mode="month" class="${month ? 'on' : ''}">Month</button>
      <button type="button" data-cost-mode="year" class="${month ? '' : 'on'}">Year</button>
    </div>
    <div class="cost-nav">
      <button type="button" class="btn small ghost" data-cost-nav="-1" aria-label="Previous">‹</button>
      <strong>${label}</strong>
      <button type="button" class="btn small ghost" data-cost-nav="1" aria-label="Next"${atNow ? ' disabled' : ''}>›</button>
    </div>
    <div class="cost-out">
      <button type="button" class="btn small" data-cost-do="csv">⬇ Excel</button>
      <button type="button" class="btn small" data-cost-do="print">🖨 Print</button>
    </div>
  </div>`;

  let body;
  if (month) {
    const list = costsIn(costKey(costs.y, costs.m));
    const pm = costs.m === 0 ? [costs.y - 1, 11] : [costs.y, costs.m - 1];
    const prev = costSum(costsIn(costKey(...pm)));
    const total = costSum(list);
    const diff = prev ? Math.round((total - prev) / prev * 100) : null;
    body = `<div class="panel">
      <div class="cost-total"><small>Spent in ${MONTHS[costs.m]}</small><b>${eur(total)}</b>
        <span class="muted">${plural(list.length, 'cost')}${diff !== null ? ` · ${diff >= 0 ? '▲' : '▼'} ${Math.abs(diff)}% vs ${MONTHS[pm[1]]} (${eur(prev)})` : ''}</span></div>
      ${costKindBars(list)}
    </div>
    <div class="panel"><h2>Costs <span class="badge grey">${list.length}</span></h2>
      ${list.length ? list.map(costRowHTML).join('') : '<p class="muted">Nothing written for this month yet.</p>'}</div>`;
  } else {
    const list = costsIn(`${costs.y}-`);
    const total = costSum(list);
    const per = MONTHS.map((_, i) => costSum(costsIn(costKey(costs.y, i))));
    const most = Math.max(1, ...per);
    // average over the months since the first cost written this year (not the empty ones before)
    const first = per.findIndex(n => n > 0);
    const last = costs.y === now.getFullYear() ? now.getMonth() : 11;
    const months = first < 0 ? 1 : Math.max(1, last - first + 1);
    body = `<div class="panel">
      <div class="cost-total"><small>Spent in ${costs.y}</small><b>${eur(total)}</b>
        <span class="muted">${plural(list.length, 'cost')} · average ${eur(total / months)} a month</span></div>
      <div class="ov-bars">${MONTHS.map((name, i) => `<button type="button" class="ov-bar" data-cost-month="${i}"${costs.y === now.getFullYear() && i > now.getMonth() ? ' disabled' : ''}><span>${name}</span>
        <span class="ov-track"><span class="ov-fill seller" style="width:${Math.round(per[i] / most * 100)}%"></span></span><strong>${per[i] ? eur(per[i]) : '—'}</strong></button>`).join('')}</div>
    </div>
    <div class="panel"><h2>By kind</h2>${costKindBars(list) || '<p class="muted">Nothing written for this year yet.</p>'}</div>`;
  }
  view.innerHTML = form + controls + body;
}

function shownCosts() {
  return costs.mode === 'month' ? costsIn(costKey(costs.y, costs.m)) : costsIn(`${costs.y}-`);
}

async function onCostsSubmit(ev) {
  if (ev.target.id !== 'costForm' || !canEditCosts()) return;
  ev.preventDefault();
  const f = ev.target.elements;
  const amount = Number(String(f.amount.value).replace(/[€\s]/g, '').replace(',', '.'));
  if (!(amount >= 0) || !String(f.amount.value).trim()) return toast('Write the amount, e.g. 45.90', { error: true });
  const row = { spent_on: f.spent_on.value, amount: Math.round(amount * 100) / 100, description: clean(f.description.value),
    supplier: clean(f.supplier.value), category: f.category.value, note: clean(f.note.value) };
  if (!row.spent_on || !row.description) return toast('Write the day and what it was.', { error: true });
  const btn = ev.target.querySelector('[type=submit]');
  btn.disabled = true;
  const editing = costs.edit;
  const { error } = editing
    ? await sb.from('shed_costs').update(row).eq('id', editing.id)
    : await sb.from('shed_costs').insert(row);
  btn.disabled = false;
  if (error) return toast(errorText(error), { error: true });
  costs.edit = null;
  // show the month the cost belongs to
  const d = new Date(`${row.spent_on}T00:00`);
  costs.y = d.getFullYear(); costs.m = d.getMonth();
  await loadCosts();
  toast(editing ? 'Cost saved' : `${eur(row.amount)} added — ${MONTHS[costs.m]} ${costs.y}`);
}

async function onCostsClick(ev) {
  const t = ev.target;
  const mode = t.closest('[data-cost-mode]');
  if (mode) { costs.mode = mode.dataset.costMode; return renderCosts(); }
  const nav = t.closest('[data-cost-nav]');
  if (nav) {
    const step = Number(nav.dataset.costNav);
    if (costs.mode === 'year') costs.y += step;
    else { const d = new Date(costs.y, costs.m + step, 1); costs.y = d.getFullYear(); costs.m = d.getMonth(); }
    return renderCosts();
  }
  const mb = t.closest('[data-cost-month]');
  if (mb) { costs.mode = 'month'; costs.m = Number(mb.dataset.costMonth); renderCosts(); return window.scrollTo(0, 0); }
  const act = t.closest('[data-cost-do]');
  if (!act) return;
  const what = act.dataset.costDo;
  if (what === 'cancel') { costs.edit = null; return renderCosts(); }
  if (what === 'csv') {
    const list = shownCosts();
    const tag = costs.mode === 'month' ? costKey(costs.y, costs.m) : String(costs.y);
    return downloadCsv(`valet_shed_costs_${tag}.csv`, [['Date', 'What', 'Supplier', 'Kind', 'Amount (€)', 'Note'],
      ...[...list].reverse().map(c => [c.spent_on, c.description, c.supplier, kindOf(c.category)[1].replace(/^\S+\s/, ''), Number(c.amount).toFixed(2), c.note]),
      ['', 'Total', '', '', costSum(list).toFixed(2), '']]);
  }
  if (what === 'print') {
    const list = [...shownCosts()].reverse();
    if (!list.length) return toast('Nothing to print for this period.');
    const label = costs.mode === 'month' ? `${MONTHS[costs.m]} ${costs.y}` : String(costs.y);
    return printDoc({
      title: `Valet shed costs — ${label}`, summary: `${plural(list.length, 'cost')} · total ${eur(costSum(list))}`,
      how: COST_KINDS.map(([k, l]) => [l.replace(/^\S+\s/, ''), costSum(list.filter(c => c.category === k))]).filter(r => r[1]).map(([l, n]) => `${l} ${eur(n)}`).join(' · '),
      columns: ['Date', 'What', 'Supplier', 'Kind', 'Amount'],
      rows: list.map(c => ({ cells: [
        { html: esc(fmtDate(`${c.spent_on}T00:00`, false)) },
        { html: `<strong>${esc(c.description)}</strong>${clean(c.note) ? `<br><small>${esc(c.note)}</small>` : ''}` },
        { html: esc(c.supplier || '—') },
        { html: esc(kindOf(c.category)[1].replace(/^\S+\s/, '')) },
        { html: `<strong>${eur(c.amount)}</strong>` },
      ] })),
    });
  }
  const id = Number(t.closest('[data-cost-id]')?.dataset.costId);
  const c = (costs.list ?? []).find(x => x.id === id);
  if (!c) return;
  if (!canEditCosts()) return;
  if (what === 'edit') { costs.edit = c; renderCosts(); return window.scrollTo({ top: 0, behavior: 'smooth' }); }
  if (what === 'delete') {
    if (!confirmTap(act, 'Tap again')) return;
    const { error } = await sb.from('shed_costs').delete().eq('id', id);
    if (error) return toast(errorText(error), { error: true });
    if (costs.edit?.id === id) costs.edit = null;
    await loadCosts();
    toast(`Deleted: ${c.description} (${eur(c.amount)})`);
  }
}

// ---------------------------------------------------------------------
// DOE / NCT bookings (Bart, 058_*.sql): which car goes for its DOE or NCT,
// on what day and time, and who booked it. Only profiles.doe_nct can read /
// write (RLS). Plate and car are copied in, so a line outlives the car.
// ---------------------------------------------------------------------
const canDoe = () => !!S.me?.doe_nct;
const DOE_KINDS = { doe: 'DOE', nct: 'NCT' };
const doe = { list: null, ready: true, edit: null, car: null };
const doeDay = x => inputDate(new Date(x.due_at));
const doeTime = x => new Date(x.due_at).toLocaleTimeString('en-IE', { hour: '2-digit', minute: '2-digit' });
const doeWhen = x => `${dayName(doeDay(x))} · ${doeTime(x)}`;
const doeLate = x => !x.done_at && dayDiff(doeDay(x)) < 0;
const doeFor = v => (doe.list ?? []).filter(x => !x.done_at && x.vehicle_id === v.id);
const doeCarOf = plate => [...S.vehicles.values()].find(v => v.status !== 'delivered'
  && [v.reg_ie, v.reg_imp].some(r => clean(r) && norm(r) === norm(plate))) ?? null;
const doeCarText = v => [carName(v), clean(v.color)].filter(Boolean).join(' · ');

async function loadDoe() {
  if (!canDoe()) { doe.list = null; return; }
  const since = new Date(Date.now() - 60 * 864e5).toISOString();
  const { data, error } = await sb.from('doe_nct').select('*')
    .or(`done_at.is.null,done_at.gte.${since}`).order('due_at');
  doe.ready = !error;
  doe.list = data ?? [];
  if (S.view === 'doe') renderDoe();
}

function openDoeFor(v) {
  doe.edit = null;
  doe.car = v;
  setView('doe');
  setTimeout(() => $('#doeForm [name=day]')?.focus(), 50);
}

function doeRowHTML(x) {
  const v = x.vehicle_id ? S.vehicles.get(x.vehicle_id) : null;
  const done = !!x.done_at;
  const meta = [`🕘 ${esc(doeWhen(x))}`, `booked by <b>${esc(nameOf(x.booked_by))}</b> (${esc(fmtDate(x.booked_at, false))})`,
    done && `✓ done ${esc(fmtDate(x.done_at, false))} by ${esc(nameOf(x.done_by))}`].filter(Boolean).join(' · ');
  const buttons = done
    ? `<button type="button" class="btn small ghost" data-doe-do="undo">↺ Undo</button>
       <button type="button" class="btn small ghost danger" data-doe-do="delete" aria-label="Delete this booking">✕</button>`
    : `<button type="button" class="btn small ghost" data-doe-do="edit">Edit</button>
       <button type="button" class="btn small ghost danger" data-doe-do="delete" aria-label="Delete this booking">✕</button>
       <button type="button" class="btn small accent" data-doe-do="done">${ICON.check} Done</button>`;
  return `<div class="supply-row doe-row${doeLate(x) ? ' late' : ''}${done ? ' done' : ''}" data-doe-id="${x.id}">
    <div class="supply-main">
      <div class="doe-head"><span class="chip doe">${DOE_KINDS[x.kind]}</span>${v ? plateHTML(v) : `<span class="plate"><span class="reg">${esc(x.plate)}</span></span>`}</div>
      <strong>${esc(x.car || (v ? doeCarText(v) : ''))}</strong>
      <div class="supply-meta">${meta}</div>
      ${clean(x.note) ? `<div class="supply-note">${esc(x.note)}</div>` : ''}
    </div>
    <div class="supply-actions">${buttons}</div>
  </div>`;
}

function renderDoe() {
  const view = $('#doeView');
  if (!doe.ready) {
    view.innerHTML = '<div class="panel"><p class="muted">The DOE / NCT list isn’t set up yet (run 058_doe_nct_and_bart.sql in Supabase).</p></div>';
    return;
  }
  const e = doe.edit;
  const c = doe.car;
  const live = [...S.vehicles.values()].filter(v => v.status !== 'delivered');
  const plates = live.flatMap(v => [v.reg_ie, v.reg_imp].map(clean).filter(Boolean).map(p => [p, doeCarText(v)]));
  const val = (f, fallback = '') => esc(e ? e[f] ?? '' : fallback);
  const form = `<form class="panel form" id="doeForm" autocomplete="off">
    <h2>${e ? 'Edit booking' : 'Book a DOE / NCT'}</h2>
    <div class="grid2">
      <label>DOE or NCT?<select name="kind">${Object.entries(DOE_KINDS).map(([k, l]) => `<option value="${k}"${(e?.kind ?? 'doe') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Plate<input name="plate" list="doePlates" placeholder="Type the plate" value="${val('plate', c ? clean(c.reg_ie) || clean(c.reg_imp) : '')}" required></label>
    </div>
    <datalist id="doePlates">${plates.map(([p, car]) => `<option value="${esc(p)}">${esc(car)}</option>`).join('')}</datalist>
    <label>Car<input name="car" placeholder="e.g. Toyota Yaris · White" value="${val('car', c ? doeCarText(c) : '')}"></label>
    <div class="grid2">
      <label>Day<input type="date" name="day" value="${e ? esc(doeDay(e)) : ''}" required></label>
      <label>Time<input type="time" name="time" value="${e ? esc(doeTime(e)) : ''}" required></label>
    </div>
    <label>Note (optional)<input name="note" placeholder="test centre, booking ref…" value="${val('note')}"></label>
    <div class="sheet-actions" style="position:static">
      ${e || c ? '<button type="button" class="btn ghost" data-doe-do="cancel">Cancel</button>' : ''}
      <button type="submit" class="btn primary">${e ? 'Save' : `${ICON.plus} Book it`}</button>
    </div>
  </form>`;
  if (!doe.list) { view.innerHTML = form + '<div class="panel"><p class="muted">Loading…</p></div>'; return; }

  const open = doe.list.filter(x => !x.done_at);
  const late = open.filter(doeLate);
  const coming = open.filter(x => !doeLate(x));
  const done = doe.list.filter(x => x.done_at).sort((a, b) => new Date(b.done_at) - new Date(a.done_at));
  const days = [...new Set(coming.map(doeDay))];
  const label = d => { const n = dayName(d); return n === plainDay(d) ? n : `${n} · ${plainDay(d)}`; };
  view.innerHTML = form + `
    <div class="report-actions no-print"><button type="button" class="btn" data-doe-do="print">🖨 Print the list</button></div>
    ${late.length ? `<div class="panel doe-late"><h2>Past day — not marked done <span class="badge">${late.length}</span></h2>${late.map(doeRowHTML).join('')}</div>` : ''}
    <div class="panel"><h2>Coming up <span class="badge grey">${coming.length}</span></h2>
      ${days.length ? days.map(d => `<div class="section-label">${esc(label(d))}</div>${coming.filter(x => doeDay(x) === d).map(doeRowHTML).join('')}`).join('')
        : '<p class="muted">Nothing booked. Book one above, or tap 🛂 DOE / NCT on a car.</p>'}</div>
    ${done.length ? `<details class="panel doe-done"><summary><h2>Done — last 60 days <span class="badge grey">${done.length}</span></h2></summary>${done.map(doeRowHTML).join('')}</details>` : ''}`;
}

async function onDoeSubmit(ev) {
  if (ev.target.id !== 'doeForm' || !canDoe()) return;
  ev.preventDefault();
  const f = ev.target.elements;
  const plate = clean(f.plate.value).toUpperCase();
  if (!plate || !f.day.value || !f.time.value) return toast('Write the plate, the day and the time.', { error: true });
  const v = doeCarOf(plate);
  const row = { kind: f.kind.value, plate, car: clean(f.car.value) || (v ? doeCarText(v) : ''), vehicle_id: v?.id ?? null,
    due_at: new Date(`${f.day.value}T${f.time.value}`).toISOString(), note: clean(f.note.value) };
  const btn = ev.target.querySelector('[type=submit]');
  btn.disabled = true;
  const editing = doe.edit;
  const { error } = editing
    ? await sb.from('doe_nct').update(row).eq('id', editing.id)
    : await sb.from('doe_nct').insert(row);
  btn.disabled = false;
  if (error) return toast(errorText(error), { error: true });
  doe.edit = null; doe.car = null;
  await loadDoe();
  renderList();
  toast(`${DOE_KINDS[row.kind]} ${editing ? 'saved' : 'booked'}: ${plate} — ${dayName(f.day.value)} ${f.time.value}`);
}

async function onDoeClick(ev) {
  const t = ev.target;
  // the car fills in when a known plate is picked
  if (t.name === 'plate') return;
  const act = t.closest('[data-doe-do]');
  if (!act) return;
  const what = act.dataset.doeDo;
  if (what === 'cancel') { doe.edit = null; doe.car = null; return renderDoe(); }
  if (what === 'print') {
    const list = (doe.list ?? []).filter(x => !x.done_at);
    if (!list.length) return toast('Nothing booked to print.');
    return printDoc({
      title: 'DOE / NCT bookings', summary: `${plural(list.length, 'booking')} · printed ${fmtDate(new Date())}`,
      columns: ['Day', 'Time', 'Type', 'Plate', 'Car', 'Booked by'],
      rows: list.map(x => ({ cells: [
        { html: `<strong>${esc(plainDay(doeDay(x)))}</strong>${doeLate(x) ? '<br><small>NOT DONE</small>' : ''}` },
        { html: esc(doeTime(x)) },
        { html: `<strong>${DOE_KINDS[x.kind]}</strong>` },
        { html: `<strong>${esc(x.plate)}</strong>` },
        { html: `${esc(x.car)}${clean(x.note) ? `<br><small>${esc(x.note)}</small>` : ''}` },
        { html: esc(nameOf(x.booked_by)) },
      ] })),
    });
  }
  const id = Number(t.closest('[data-doe-id]')?.dataset.doeId);
  const x = (doe.list ?? []).find(r => r.id === id);
  if (!x || !canDoe()) return;
  if (what === 'edit') { doe.edit = x; doe.car = null; renderDoe(); return window.scrollTo({ top: 0, behavior: 'smooth' }); }
  const save = async (patch, msg, undo) => {
    const { error } = await sb.from('doe_nct').update(patch).eq('id', id);
    if (error) return toast(errorText(error), { error: true });
    await loadDoe();
    renderList();
    toast(msg, undo ? { action: { label: 'Undo', run: () => save(undo, 'Undone') } } : {});
  };
  if (what === 'done') return save({ done_at: new Date().toISOString() }, `${DOE_KINDS[x.kind]} done: ${x.plate}`, { done_at: null });
  if (what === 'undo') return save({ done_at: null }, `${x.plate} back on the list`);
  if (what === 'delete') {
    if (!confirmTap(act, 'Tap again')) return;
    const { error } = await sb.from('doe_nct').delete().eq('id', id);
    if (error) return toast(errorText(error), { error: true });
    if (doe.edit?.id === id) doe.edit = null;
    await loadDoe();
    renderList();
    toast(`Deleted: ${DOE_KINDS[x.kind]} ${x.plate}`);
  }
}

// Picking a plate the app knows fills in the car
function onDoeInput(ev) {
  if (ev.target.name !== 'plate') return;
  const v = doeCarOf(ev.target.value);
  const car = $('#doeForm [name=car]');
  if (v && car && !clean(car.value)) car.value = doeCarText(v);
}

function renderSupplies() {
  const view = $('#suppliesView');
  if (!S.suppliesReady) {
    view.innerHTML = '<div class="panel"><p class="muted">The supplies list isn’t set up yet (run 009_supplies.sql in Supabase).</p></div>';
    return;
  }
  const by = st => S.supplies.filter(s => s.status === st);
  const pastItems = [...new Set(S.supplies.map(s => clean(s.item)).filter(Boolean))].sort();
  const section = (st, title, empty) => {
    const items = by(st);
    return `<div class="panel">
      <h2>${title} <span class="badge${st === 'needed' ? '' : ' grey'}">${items.length}</span></h2>
      ${items.length ? items.map(supplyRow).join('') : `<p class="muted">${empty}</p>`}
    </div>`;
  };
  view.innerHTML = `
    <form class="panel form" id="supplyForm" autocomplete="off">
      <h2>Ask for supplies</h2>
      <p class="muted">Running low on something for the valet? Add it here — the manager sees it and prints the list.</p>
      <label>What do you need?<input name="supply_item" list="supplyItems" placeholder="e.g. Snow foam 5L, microfibre cloths" required></label>
      <datalist id="supplyItems">${pastItems.map(i => `<option value="${esc(i)}">`).join('')}</datalist>
      <div class="grid2">
        <label>How many?<input name="qty" placeholder="e.g. 2, 1 box"></label>
        <label>Note (optional)<input name="note" placeholder="brand, size, urgent…"></label>
      </div>
      <div class="sheet-actions" style="position:static"><button type="submit" class="btn primary">${ICON.plus} Add to list</button></div>
    </form>
    ${isAdmin() ? '<div class="report-actions no-print"><button type="button" class="btn" id="printSuppliesBtn">🖨 Print supplies list</button></div>' : ''}
    <div id="supplyMatsHint"></div>
    ${section('needed', 'Needed', 'Nothing needed right now. 👍')}
    ${matsShelfHTML()}
    ${section('ordered', 'Ordered', 'Nothing on order.')}
    ${section('done', 'Got it (last 14 days)', 'Nothing received recently.')}`;
}

// The mats shelf (Supplies screen): what's there, add sets, take one
function matsShelfHTML() {
  if (!S.matsReady) return '';
  const groups = new Map();
  for (const m of S.mats) {
    const k = `${norm(m.make)}|${norm(m.model)}|${norm(m.description)}|${norm(m.place)}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(m);
  }
  const rows = [...groups.values()].sort((a, b) => matName(a[0]).localeCompare(matName(b[0])));
  return `<div class="panel" id="matsPanel">
    <h2>🟫 Mats on the shelf <span class="badge grey">${S.mats.length}</span></h2>
    <p class="muted">Mats we already have. When someone notes <b>Mats missing</b> on a car they fit, the app tells them — so we don’t buy them again.</p>
    ${rows.length ? rows.map(list => {
      const m = list[0];
      // ✕ removes a set this person may delete: any for admins, else one they added
      const mine = isAdmin() ? m : list.find(x => x.added_by === S.me?.id);
      return `<div class="supply-row" data-mat-id="${m.id}">
        <div class="supply-main"><strong>${esc(matName(m))}</strong>${list.length > 1 ? `<span class="supply-qty">× ${list.length} sets</span>` : ''}
          ${clean(m.description) ? `<div class="supply-note">${esc(m.description)}</div>` : ''}
          <div class="supply-meta">${clean(m.place) ? `${esc(m.place)} · ` : ''}added by ${esc(nameOf(m.added_by))} · ${esc(fmtDate(m.added_at))}</div></div>
        <div class="supply-actions">
          <button type="button" class="btn small ghost" data-mat-do="used" title="Taken without a car in the app">Used one</button>
          ${mine ? `<button type="button" class="btn small ghost danger" data-mat-do="delete" data-mat-del="${mine.id}" aria-label="Remove one set">✕</button>` : ''}
        </div>
      </div>`;
    }).join('') : '<p class="muted">No mats on the shelf.</p>'}
    <details class="mats-add"${S.mats.length ? '' : ' open'}><summary class="link-btn">+ Add mats to the shelf</summary>
      <form class="form" id="matForm" autocomplete="off">
        <div class="grid2">
          <label>Make<input name="make" list="matMakes" autocapitalize="words" placeholder="blank = fits any car"></label>
          <label>Model<input name="model" autocapitalize="words" placeholder="blank = any model"></label>
        </div>
        <datalist id="matMakes">${knownMakes().map(m => `<option value="${esc(m)}">`).join('')}</datalist>
        <label>What are they?<input name="description" placeholder="e.g. black carpet, front + rear"></label>
        <div class="grid2">
          <label>Where?<input name="place" placeholder="e.g. valet room shelf"></label>
          <label>How many sets?<input name="sets" type="number" min="1" max="20" value="1" inputmode="numeric"></label>
        </div>
        <div class="sheet-actions" style="position:static"><button type="submit" class="btn primary">${ICON.plus} Add to the shelf</button></div>
      </form>
    </details>
  </div>`;
}

// Asking for mats on the supplies list while some are on the shelf → a reminder
function drawSupplyMatsHint(text) {
  const box = $('#supplyMatsHint');
  if (!box) return;
  box.innerHTML = S.matsReady && S.mats.length && /\bmats?\b|tapete/i.test(text)
    ? `<div class="mats-hint"><strong>🟫 There ${S.mats.length === 1 ? 'is 1 set' : `are ${S.mats.length} sets`} of mats on the shelf already</strong> — check <a href="#matsPanel">the list below</a> before ordering.</div>`
    : '';
}

async function onMatsSubmit(form) {
  const f = form.elements;
  const row = { make: clean(f.make.value), model: clean(f.model.value), description: clean(f.description.value), place: clean(f.place.value) };
  const sets = Math.min(20, Math.max(1, Number(f.sets.value) || 1));
  if (!row.make && !row.description) return toast('Write the make, or what the mats are.', { error: true });
  const btn = form.querySelector('[type=submit]');
  btn.disabled = true;
  const { error } = await sb.from('mat_stock').insert(Array.from({ length: sets }, () => ({ ...row })));
  btn.disabled = false;
  if (error) return toast(errorText(error), { error: true });
  await loadMats();
  renderAll();
  toast(`${plural(sets, 'set')} of mats added to the shelf`);
}

async function onSuppliesSubmit(e) {
  if (e.target.id === 'matForm') { e.preventDefault(); return onMatsSubmit(e.target); }
  if (e.target.id !== 'supplyForm') return;
  e.preventDefault();
  const f = e.target.elements;
  // (a field can't be called "item": form.elements.item is a built-in method)
  const row = { item: clean(f.supply_item.value), qty: clean(f.qty.value), note: clean(f.note.value) };
  if (!row.item) return;
  const btn = e.target.querySelector('[type=submit]');
  btn.disabled = true;
  const { error } = await sb.from('supplies').insert(row);
  btn.disabled = false;
  if (error) return toast(errorText(error), { error: true });
  await loadSupplies();
  renderAll();
  toast('Added to the supplies list');
}

async function onSuppliesClick(e) {
  if (e.target.closest('#printSuppliesBtn')) return printSuppliesList();
  const mb = e.target.closest('[data-mat-do]');
  if (mb) {
    const id = Number(mb.dataset.matDel || mb.closest('[data-mat-id]').dataset.matId);
    if (!confirmTap(mb, mb.dataset.matDo === 'delete' ? 'Remove?' : 'Sure?')) return;
    const q = sb.from('mat_stock');
    const { error } = mb.dataset.matDo === 'delete' ? await q.delete().eq('id', id) : await q.update({ used_at: new Date().toISOString() }).eq('id', id);
    if (error) return toast(errorText(error), { error: true });
    await loadMats();
    return renderAll();
  }
  const btn = e.target.closest('[data-supply]');
  if (!btn) return;
  const id = Number(btn.closest('[data-supply-id]').dataset.supplyId);
  const action = btn.dataset.supply;
  if (action === 'delete' && !confirmTap(btn, 'Remove?')) return;
  const q = sb.from('supplies');
  const { error } = action === 'delete' ? await q.delete().eq('id', id) : await q.update({ status: action }).eq('id', id);
  if (error) return toast(errorText(error), { error: true });
  await loadSupplies();
  renderAll();
}

function printSuppliesList() {
  const items = S.supplies.filter(s => s.status !== 'done');
  if (!items.length) return toast('Nothing on the supplies list.');
  const rows = [];
  for (const st of ['needed', 'ordered']) {
    const group = items.filter(s => s.status === st);
    if (!group.length) continue;
    rows.push({ group: `${SUPPLY_STATUS[st]} (${group.length})` });
    for (const s of group) rows.push({ cells: [
      { html: `<strong>${esc(s.item)}</strong>` },
      { html: esc(s.qty || '—') },
      { html: esc(s.note || ''), cls: 'notes-cell' },
      { html: `${esc(nameOf(s.requested_by))}<br><small>${esc(fmtDate(s.requested_at))}</small>` },
      { html: '<span class="tick">☐</span>' },
    ] });
  }
  printDoc({
    title: 'Supplies needed', summary: plural(items.length, 'item'),
    how: 'Tick ☐ when bought — then tap “Got it” in the app.',
    columns: ['Item', 'Qty', 'Note', 'Asked by', 'Bought'], rows,
  });
}

// ---------------------------------------------------------------------
// Help: a short guide from the "?" button in the corner
// ---------------------------------------------------------------------
// Training videos (YouTube): channels checked on 2026-10-01, plus a ready-made
// YouTube search per service so the list never goes stale.
const TRAINING_CHANNELS = [
  ['Forensic Detailing', 'https://www.youtube.com/@ForensicDetailing', 'UK detailer — machine polishing, paint correction, valeting.'],
  ['Pan The Organizer', 'https://www.youtube.com/@PanTheOrganizer', 'Step by step for beginners: washing, interiors, polishing.'],
  ['AMMO NYC', 'https://www.youtube.com/@AMMO-NYC', 'Larry Kosilla — pro tips, deep cleans, polishing.'],
  ['Wilson Auto Detailing', 'https://www.youtube.com/@WilsonAutoDetailing', 'Full details start to finish, products explained.'],
];
const TRAINING_SEARCHES = [
  ['First Clean / Tar Remove', 'car exterior wash tar and iron fallout removal how to'],
  ['Full Valet', 'full car valet interior and exterior step by step'],
  ['Polish / Compound', 'how to machine polish a car beginner dual action compound'],
];
const ytSearch = q => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
const trainingHTML = () => `
    <p>Free video lessons on YouTube — they open in the YouTube app.</p>
    <div class="training">${TRAINING_CHANNELS.map(([name, url, about]) =>
      `<a class="training-link" href="${url}" target="_blank" rel="noopener"><strong>▶ ${esc(name)}</strong><small>${esc(about)}</small></a>`).join('')}</div>
    <p style="margin-top:10px"><b>Videos for each job:</b></p>
    <div class="training">${TRAINING_SEARCHES.map(([job, q]) =>
      `<a class="training-link" href="${ytSearch(q)}" target="_blank" rel="noopener"><strong>🔎 ${esc(job)}</strong></a>`).join('')}</div>`;

function openTraining() {
  openSheet(`${sheetHead('🎓 Training videos')}<div class="help-body">${trainingHTML()}</div>
    <div class="sheet-actions"><button type="button" class="btn primary" data-close>Close</button></div>`);
}

const HELP = [
  { id: 'jobs', title: 'Marking a job', tabs: ['stock', 'in_prep', 'sold'], body: `
    <p>Each service on a car is a bubble:</p>
    <ul><li><b>○ Grey</b> — still to do.</li>
      <li><b>◐ Amber</b> — someone is working on it (shows their name).</li>
      <li><b>✓ Green</b> — done (shows who and when).</li>
      <li><b>Not needed on this car</b> — that job wasn’t asked for. Only a manager can add it (More → Edit).</li></ul>
    <p><b>Tap ▶ when you start</b>, <b>tap again when you finish</b>. Finishing a Full Valet closes the First Clean if it isn’t done (the Full Valet covered it). The <b>In prep</b> tab shows the cars you are working on. The job goes in <b>your name</b> — that’s what counts for pay (Full Valet) and for your monthly counter, so always use your own login.</p>
    <p>Tapped by mistake on a green one? Tap it twice to undo.</p>
    <p>🔒 A job someone else started or finished is theirs: only they (or a manager) can change it.</p>` },
  { id: 'tabs', title: 'What the tabs mean', tabs: ['stock', 'in_prep', 'sold', 'delivered'], body: `
    <ul><li><b>Deliveries</b> — sold cars waiting for delivery, by delivery day.</li>
      <li><b>Viewings</b> — cars booked for a viewing, by day and time, with their refresh.</li>
      <li><b>Stock</b> — cars not sold, nobody working on them. Sold cars (red SOLD), then cars waiting for <b>your</b> job, then cars with nothing done yet are on top. A car that arrived <b>already sold</b> stays here (SOLD) until all its jobs are done (or its delivery prep starts), then moves to Deliveries. The red outline comes off by itself when all the car’s jobs are done.</li>
      <li><b>In prep</b> — the cars you are working on right now (managers see everyone’s). When the job is done it goes back to Stock (or to Deliveries).</li>
      <li><b>Bodyshop</b> — out for panel beating & paint.</li>
      <li><b>Dent</b> — the written dent list.</li>
      <li><b>Loan</b> — cars lent to customers.</li>
      <li><b>Delivered</b> — history.</li></ul>
    <p>Swipe left / right on the list to change tab.</p>` },
  { id: 'sold', title: 'Deliveries & the daily sheet', tabs: ['sold'], body: `
    <p>The Deliveries tab groups the sold cars by delivery day: <b>Overdue</b>, <b>Today</b>, <b>Tomorrow</b>…</p>
    <p>Each morning the manager prints the day’s job sheet (<b>🖨 Print deliveries list</b>). It lists the cars by delivery day — plate, car, delivery and notes; the jobs are tapped in the app.</p>
    <p>Cars going out <b>today</b> have a red outline, and the red number on the Deliveries tab says how many.</p>
    <p><b>📅 MOVED · was …</b> — the customer changed the day. The sold-cars people and whoever is working on the car get a notification; the yellow tag stays on the card for 3 days and the change goes on the car’s <b>🔧 Log</b>. Check the new day before you prep it.</p>
    <p><b>Delivery prep</b> (the sold-cars person): tap <b>▶ Start prep</b> when you take the car — the boss gets a notification — and <b>✓ Ready to go</b> when it’s done. When the customer takes it, the sales team taps <b>✓ Delivered</b>.</p>` },
  { id: 'refresh', title: 'Refresh list', tabs: ['refresh'], body: `
    <p>The <b>Refresh</b> tab is the list of cars in the yard that need a quick refresh. (Viewings and trade washes stay on the <b>Viewings</b> tab.)</p>
    <p>Walking the yard? Tap <b>+ Add cars</b>, tick the cars that need a refresh, add a note if you like and save. Or tap <b>🧽 Refresh</b> on a car.</p>
    <p>Refresh team: <b>▶ Start refresh</b> → <b>✓ Refreshed</b>. It goes on the car’s <b>🔧 Log</b>.</p>` },
  { id: 'viewing', title: 'Viewings & refresh', tabs: ['viewing'], body: `
    <p>The sales team taps <b>👀 Viewing</b> on a car and picks the day and time. The refresh team gets a notification, and the car goes on the <b>Viewings</b> tab.</p>
    <p>Refresh team: tap <b>▶ Start refresh</b> when you take the car and <b>✓ Refreshed</b> when it’s ready — whoever booked it is told each time.</p>
    <p>After the viewing, the sales team taps <b>✓ Done</b> on the car — or <b>✓ Clear past</b> on Today to clear all the ones whose time has gone. Anything left is cleared by itself at midnight.</p>
    <p>Every viewing goes on the car’s <b>🔧 Log</b> (who booked it, who refreshed it), and the top of the tab counts the viewings this week and this month.</p>` },
  { id: 'testdrive', title: 'Test drives (sales)', tabs: ['stock', 'sold'], body: `
    <p>Sales team: tap <b>🚗 Test drive</b> on a car when it goes out — everyone sees <b>ON TEST DRIVE</b> with your name and the time. No customer details needed.</p>
    <p>When it’s back, tap <b>✓ Back from test drive</b>. The drive is added to the car’s work log by itself.</p>` },
  { id: 'issues', title: 'Issues (mats, wheels, missing parts…)', tabs: ['stock', 'sold', 'in_prep', 'issues'], body: `
    <p>Found a problem on a car? Tap <b>+ Issue</b> on its card, pick what it is (<b>🟫 Mats missing</b>, <b>🛞 Wheels / alloys</b>, <b>🧩 Missing interior part</b>, <b>🎨 Scratch / paint</b> or <b>Other</b>) and write the details.</p>
    <p>The <b>Issues</b> tab lists every open problem by type — sold cars going out soonest first — with <b>✓ Fixed</b> on each line and a print button.</p>
    <p>It shows on the card in orange for everyone until someone taps it and marks it <b>Fixed</b> — then it goes on the car’s work log.</p>
    <p><b>Mats:</b> if a set on the shelf may fit the car, the app says so — tap <b>Use for this car</b> instead of ordering. The issue then says where they are.</p>` },
  { id: 'battery', title: '🔋 Battery and ⛽ fuel', tabs: ['stock', 'sold', 'in_prep'], body: `
    <p>Next to the plate: a <b>⛽ fuel</b> gauge on every car (not on fully electric ones) and a <b>🔋 battery</b> on plug-in hybrids and electric cars. Moved a car, filled it or charged it? <b>Tap the gauge</b> and pick the level. Anyone can do it — your name and the time are saved, and it goes on the car’s work log.</p>
    <p>Green = full, amber = half, orange = low, red = flat / empty, dashed “Check” = nobody has checked it yet. A faded one with “?” wasn’t checked for a week. Managers see the low ones on the <b>Overview</b> (“To charge / to fuel”).</p>
    <p>The battery is only on cars you can plug in: a manager ticks <b>Plug-in hybrid</b> or <b>Electric</b> in the car form (<b>More → Edit → Engine</b>). A normal hybrid charges itself, so it only has the fuel gauge.</p>` },
  { id: 'drives', title: '🚗 Cars that need a drive', tabs: ['stock'], body: `
    <p>Sales team: a stock car that has been on site <b>30 days or more without a drive</b> shows a pink <b>🚗 … take it for a drive</b> line. Take it out, then <b>tap that pink line</b> → <b>✓ Driven today</b> (you can note the fuel too) — the reminder goes and the 30 days start again. Coming back from a <b>test drive</b> counts as a drive too.</p>
    <p>The list is on the <b>Overview</b> (“Need a drive”), and new ones are sent to you at 8am.</p>` },
  { id: 'worklog', title: 'Work log (what was done)', tabs: ['stock', 'sold', 'in_prep', 'delivered'], body: `
    <p>Did something on a car that isn’t one of the job bubbles (e.g. <i>grille wrapped</i>, <i>diffuser sprayed</i>)? Tap <b>🔧 Log</b> on its card and write it. Your name and the date are added by themselves.</p>
    <p>The card shows the latest entry; tap it to see everything done on that car. Fixed issues are logged automatically.</p>` },
  { id: 'smart', title: 'Smart repair', tabs: ['smart', 'stock'], body: `
    <p>Works like Polish. The sales team taps <b>🛠 Smart repair</b> on a car and writes what to repair — it goes on the <b>Smart repair</b> list and the smart repair team is told.</p>
    <p>Smart repair team: the list is in order — sold cars going out soonest first. Tap <b>▶</b> to start and again when it’s done. See a car that needs it? Tap <b>🛠 Suggest smart repair</b> — the sales team approves it or not.</p>` },
  { id: 'polish', title: 'Polish', tabs: ['polish', 'stock'], body: `
    <p>The sales team taps <b>✨ Polish</b> on a car and writes what to polish — it goes on the <b>Polish</b> list and the polish team is told.</p>
    <p>Polish team: the list is in order — sold cars going out soonest first. Tap <b>▶</b> to start and again when it’s done. See a car that needs it? Tap <b>✨ Polish</b> on it, write what to polish and it goes straight on the list — no approval needed.</p>
    <p>Each car on the list shows who put it there and when (<b>Asked by … · day time</b>).</p>` },
  { id: 'bodykit', title: 'Body kit', tabs: ['stock', 'in_prep', 'sold'], body: `
    <p>A manager ticks <b>Body kit</b> on a car (<b>More → Edit</b>) and writes which kit — it shows on the card as <b>Body kit: …</b>.</p>
    <p>Whoever fits body kits gets the button: <b>▶</b> when you start, tap again when it’s done. The car isn’t ready until the kit is on.</p>` },
  { id: 'dent', title: 'Dent list', tabs: ['dent'], body: `
    <p>On top: how many dents were done this month and this year — it works like the pay report: This month / This week / Last week / Last month / This year, who did how many, two Excel downloads; open <b>The cars</b> or <b>Month by month</b> for more. Tapping <b>Done</b> also writes “🔨 Dent done” on the car’s 🔧 Log, with your name. On the car’s card there’s just the lilac <b>DENT</b> tag; where the dent is and the photos are only here.</p>
    <p>Tap <b>Dent</b> on a car, write where the dent is and add up to 3 photos. The car stays where it is — it’s just added to the list, where the photos show (tap one to enlarge).</p>
    <p>The manager can print the list from the <b>Dent</b> tab. When a car is fixed, the person who signs dents off taps <b>Done</b>.</p>` },
  { id: 'bodyshop', title: 'Bodyshop', tabs: ['bodyshop'], body: `
    <p>When a car goes out for panel beating & paint, tap <b>Bodyshop</b> on it, write what’s being done, which bodyshop and when it’s due back. It moves to the <b>Bodyshop</b> tab (red when overdue).</p>
    <p>When it comes back, tap <b>Back from bodyshop</b> — it returns to Stock or Deliveries.</p>` },
  { id: 'loan', title: 'Loan cars (managers)', tabs: ['loan'], admin: true, body: `
    <p>Tap <b>Loan</b> on a stock car, enter the customer’s name, phone and the day it comes back. It moves to the <b>Loan</b> tab (red when overdue).</p>
    <p>When it’s back, tap <b>Returned</b> — the people set for loan alerts get a notification to get it ready again.</p>` },
  { id: 'costs', title: 'Valet shed costs', tabs: [], only: () => canShedCosts(), body: `
    <p>Tap the <b>€ button</b> at the top. Write each cost: the day, how much, what it was, the supplier and the kind (products, equipment, cloths…), and tap <b>Add cost</b>.</p>
    <p><b>Month</b> shows that month’s costs, the total and how it splits by kind; <b>Year</b> shows each month as a bar — tap one to open it. Use ‹ › to go back.</p>
    <p><b>Edit</b> fixes a cost; <b>✕</b> (tap twice) deletes it. <b>Excel</b> downloads what’s on screen; <b>Print</b> prints it.</p>
    <p>The people given “Valet shed costs” on the Team screen write the costs; the sales team can see them.</p>` },
  { id: 'supplies', title: 'Asking for supplies', tabs: [], body: `
    <p>Tap the <b>box icon</b> at the top, write what you need and how many, and tap <b>Add to list</b>.</p>
    <p>The sales team and the person who buys supplies get a notification straight away, and at 8am the buyer gets what’s still to buy.</p>
    <p>The manager marks it <b>Ordered</b>, and <b>Got it</b> when it arrives. The manager can print the list.</p>
    <p><b>🟫 Mats on the shelf</b> (same screen): the mats we already have. Add sets with <b>+ Add mats to the shelf</b> (make and model, or blank for any car). When someone notes <b>Mats missing</b> on a car they fit, the app tells them.</p>` },
  { id: 'admin', title: 'Adding & selling cars (managers)', tabs: ['stock'], admin: true, body: `
    <p><b>+ New stock</b> (Stock tab): plate, make, model, colour, DOE / NCT, <b>the services the car needs</b> (or <b>All</b>) and On site / Due in. Already sold? Tick <b>Already sold</b>. Scratches, scuffed wheels or missing parts? Tick them under <b>Issues on arrival</b>.</p>
    <p><b>Mark sold</b> on a stock car and pick the delivery date and time. A car that arrives already sold: <b>+ New stock</b> → <b>Already sold</b>.</p>
    <p>The <b>chart icon</b> is the pay report: Full Valet cars per person, for <b>this month</b> (or this / last week). Print it before using the 🗑 to clear someone’s records.</p>` },
  { id: 'trade', title: 'Trade cars (sales)', tabs: ['trade'], body: `
    <p>A customer’s part-ex that M6 doesn’t keep for retail is sold on to the trade. The manager decides at the deal.</p>
    <ul><li><b>+ Trade-in</b> (Trade tab): plate, car, year, mileage, the deal it came in on, the <b>allowance</b> (what the customer was given), papers (V5, 2 keys, service history) and a photo.</li>
      <li><b>+ Offer</b> for every offer from a garage or dealer — the best is on top. <b>Accept</b> sells it.</li>
      <li>Then <b>Collected</b> when they take it and <b>€ Paid</b> when the money is in.</li>
      <li><b>🧽 Wash</b> asks the refresh team to wash it (for photos) — they get a notification and see it on their Viewings tab, and you’re told when it’s washed.</li>
      <li>The card shows days on site (amber after 14, red after 30) and the result against the allowance.</li>
      <li>Changed your mind? A manager taps <b>Keep for retail → Stock</b>.</li></ul>
    <p>Only managers and the sales team see the Trade tab — it has prices.</p>` },
  { id: 'overview', title: 'Overview (managers)', tabs: [], only: () => seesOverview(), body: `
    <p>The <b>four-squares icon</b> at the top opens the Overview: the whole company at a glance — stock, sold cars, what goes out today, viewings, cars at the bodyshop or on loan, what needs attention, how old the stock is and who is working on what right now.</p>
    <p>Everything is live from the app. Tap any number or line to open that list.</p>` },
  { id: 'doe', title: 'DOE / NCT bookings', tabs: [], only: () => canDoe(), body: `
    <p>The <b>clipboard button</b> at the top (or <b>🛂 DOE / NCT</b> on a car) opens your list of DOE and NCT bookings. Only you see it.</p>
    <ul><li><b>Book:</b> DOE or NCT, the plate (cars in the app are suggested and the car fills in), the day and the time, and a note if you want.</li>
      <li>The list goes by day — today first. It shows the plate, the car, the day and time, and <b>who booked it</b>.</li>
      <li><b>✓ Done</b> when the car has been. A booking from a past day that isn’t done shows in red at the top.</li>
      <li>Cars with a booking show a <b>🛂 DOE · day · time</b> chip (only you see it). <b>🖨 Print</b> prints what’s coming up.</li></ul>` },
  { id: 'phone', title: 'Phone tips', tabs: [], body: `
    <ul><li><b>iPhone:</b> Safari → Share → <b>Add to Home Screen</b>. Open it from the icon.</li>
      <li><b>Notifications:</b> tap your initial (top right) → <b>Enable notifications</b>.</li>
      <li><b>Password:</b> tap your initial → <b>Change password</b>.</li>
      <li><b>Training videos:</b> the ▶ button at the top.</li>
      <li>The app updates itself; the version is at the bottom of this help.</li></ul>` },
];

function openHelp() {
  const topics = HELP.filter(h => (!h.admin || isAdmin()) && (!h.sales || salesManager()) && (!h.only || h.only()));
  const first = S.view === 'supplies' ? 'supplies' : S.view === 'costs' ? 'costs' : S.view === 'doe' ? 'doe' : S.view === 'overview' ? 'overview' : (topics.find(h => h.tabs.includes(S.tab))?.id ?? 'jobs');
  openSheet(`${sheetHead('How to use the app')}
    <div class="help">${topics.map(h => `<details ${h.id === first ? 'open' : ''}>
      <summary>${esc(h.title)}</summary><div class="help-body">${h.body}</div>
    </details>`).join('')}</div>
    <p class="muted" style="font-size:13px;margin:14px 0 0">Still stuck? Ask the manager. · M6 Motors Dealer System · version ${esc(APP_VERSION)}</p>`);
}

// ---------------------------------------------------------------------
// Swipe between tabs
// ---------------------------------------------------------------------
// Phones: swipe left / right to go to the next / previous tab. The list
// follows the finger and the neighbouring tab slides in beside it; let go past
// a quarter of the screen (or flick) to switch, otherwise it springs back.
function wireSwipeTabs() {
  const track = $('#listTrack');
  let g = null;  // current gesture

  const tabsInOrder = () => $$('.tabs button:not([hidden])').map(b => b.dataset.tab);
  const setX = (x, animate) => {
    track.style.transition = animate ? 'transform .22s ease-out' : 'none';
    track.style.transform = x ? `translate3d(${x}px, 0, 0)` : '';
  };
  const dropPeek = () => { $('#listPeek')?.remove(); };

  document.addEventListener('touchstart', e => {
    const t = e.touches[0];
    const busy = S.view !== 'main' || $('#appScreen').hidden || e.touches.length > 1
      || !$('#sheetBackdrop').hidden || e.target.closest('input, textarea, select, .tabs, .topbar');
    g = busy ? null : { x: t.clientX, y: t.clientY, at: Date.now(), dx: 0, locked: null, next: null };
  }, { passive: true });

  document.addEventListener('touchmove', e => {
    if (!g) return;
    const t = e.touches[0];
    const dx = t.clientX - g.x, dy = t.clientY - g.y;
    if (g.locked === null) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      g.locked = Math.abs(dx) > Math.abs(dy) * 1.5 ? 'x' : 'y';  // decide once: sideways or scrolling
      if (g.locked === 'y') { g = null; return; }
    }
    const tabs = tabsInOrder();
    const next = tabs[tabs.indexOf(S.tab) + (dx < 0 ? 1 : -1)] ?? null;
    if (next !== g.next) {
      dropPeek();
      g.next = next;
      if (next) {
        const peek = document.createElement('div');
        peek.id = 'listPeek';
        peek.className = 'list peek';
        peek.style.left = dx < 0 ? '100%' : '-100%';
        peek.innerHTML = listHTML(next);
        track.append(peek);
      }
    }
    g.dx = next ? dx : dx * 0.25;  // resist at the first / last tab
    setX(g.dx, false);
  }, { passive: true });

  document.addEventListener('touchend', () => {
    if (!g || g.locked !== 'x') { g = null; return; }
    const { dx, next, at } = g;
    g = null;
    const width = track.offsetWidth;
    const flick = Math.abs(dx) > 40 && Date.now() - at < 250;
    if (!next || (Math.abs(dx) < width * 0.25 && !flick)) {
      setX(0, true);  // spring back
      setTimeout(dropPeek, 230);
      return;
    }
    setX(dx < 0 ? -width : width, true);  // slide the rest of the way
    setTimeout(() => {
      dropPeek();
      setX(0, false);
      switchTab(next);
      $(`.tabs [data-tab="${next}"]`).scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    }, 220);
  }, { passive: true });
  document.addEventListener('touchcancel', () => {
    if (g?.locked === 'x') { setX(0, true); setTimeout(dropPeek, 230); }
    g = null;
  }, { passive: true });
}

// ---------------------------------------------------------------------
// Auth & boot
// ---------------------------------------------------------------------
function switchTab(tab) {
  S.tab = tab;
  try { localStorage.setItem('m6.tab', tab); } catch {}
  renderAll();
}

let sessionRun = 0;

async function onSessionChange() {
  const run = ++sessionRun;  // a newer call supersedes this one
  if (S.channel) { sb.removeChannel(S.channel); S.channel = null; }
  if (!S.session) {
    S.me = null;
    showScreen('login');
    return;
  }
  showScreen('app');
  setView('main');
  $('#fab').hidden = true;
  // A fresh login token can briefly look "issued in the future" to the API
  // when the Supabase servers' clocks differ by a second or two — retry.
  for (let attempt = 1; ; attempt++) {
    try {
      await loadAll();
      if (run !== sessionRun) return;
      break;
    } catch (err) {
      if (/issued at future/i.test(err?.message) && attempt < 5) {
        $('#list').innerHTML = '<p class="empty">Loading…</p>';
        await new Promise(r => setTimeout(r, 1500 * attempt));
        continue;
      }
      $('#list').innerHTML = `<p class="empty">Couldn’t load data: ${esc(errorText(err))}</p>`;
      return;
    }
  }
  if (!S.me) {
    $('#list').innerHTML = '<p class="empty">Your account has no staff profile yet. Ask an admin to check the setup.</p>';
    return;
  }
  renderAll();
  subscribe();
  syncPush();
  touchLastSeen();
  // The sales managers (Alan, Eanna, Derek) start on the Overview when the app opens
  const params = new URLSearchParams(location.search);
  const linked = params.get('tab') || params.get('supplies') || params.get('car');
  if (isAdmin() && canTestdrive() && !linked) {
    let shown = false;
    try { shown = sessionStorage.getItem('m6.overviewShown') === '1'; sessionStorage.setItem('m6.overviewShown', '1'); } catch {}
    if (!shown) setView('overview');
  }
  // A mechanic starts on the Issues list (unless a notification opened another tab)
  if (mechanicOnly() && !linked) {
    let shown = false;
    try { shown = sessionStorage.getItem('m6.issuesShown') === '1'; sessionStorage.setItem('m6.issuesShown', '1'); } catch {}
    if (!shown) switchTab('issues');
  }
  // A supplies notification (?supplies=1) opens the Supplies list
  if (params.get('supplies')) setView('supplies');
  if (params.get('car')) showCar(params.get('car'));
}

function wireUi() {
  // iPhone ignores user-scalable=no in Safari: stop the pinch gesture itself
  for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, e => e.preventDefault(), { passive: false });
  $('#backBtn').innerHTML = ICON.back;
  $('#teamBtn').innerHTML = ICON.team;
  $('#reportBtn').innerHTML = ICON.report;
  $('#overviewBtn').innerHTML = ICON.overview;
  $('#overviewBtn').addEventListener('click', () => setView('overview'));
  $('#overviewView').addEventListener('click', onOverviewClick);

  try { S.tab = localStorage.getItem('m6.tab') || S.tab; } catch {}
  // A tapped notification opens the app on its tab (e.g. ?tab=stock)
  const linkTab = new URLSearchParams(location.search).get('tab');
  if (TAB_TITLE[linkTab]) S.tab = linkTab;
  if (!TAB_TITLE[S.tab]) S.tab = 'sold';
  navigator.serviceWorker?.addEventListener('message', e => {
    if (e.data?.type !== 'open') return;
    const params = new URL(e.data.url).searchParams;
    if (params.get('supplies')) return setView('supplies');
    if (params.get('car')) return showCar(params.get('car'));
    const tab = params.get('tab');
    if (TAB_TITLE[tab]) { setView('main'); switchTab(tab); }
  });

  $('#pushBanner').addEventListener('click', async e => {
    if (e.target.closest('[data-dismiss]')) {
      store.set(PUSH_BANNER_KEY, 'dismissed');
      $('#pushBanner').hidden = true;
    } else if (e.target.closest('[data-enable]')) {
      // Status is read from the rendered banner so the permission prompt
      // runs straight from the tap (iPhone requires that).
      if ($('#pushBanner').dataset.status === 'off') turnOnPush();
      else openAccount();
    }
  });

  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target.elements;
    const errEl = $('#loginError');
    errEl.hidden = true;
    const btn = e.target.querySelector('[type=submit]');
    btn.disabled = true;
    const login = clean(f.login.value);
    const remember = f.remember.checked;
    store.set(REMEMBER_KEY, remember ? '1' : '0');
    const { error } = await sb.auth.signInWithPassword({ email: loginEmail(login), password: f.password.value });
    btn.disabled = false;
    if (error) {
      errEl.textContent = error.message === 'Invalid login credentials' ? 'Wrong name or password.' : error.message;
      errEl.hidden = false;
      return;
    }
    store.set(LOGIN_KEY, remember ? login : null);
    f.password.value = '';
  });

  // Pre-fill the last remembered name so only the password is needed.
  const savedLogin = store.get(LOGIN_KEY);
  const loginFields = $('#loginForm').elements;
  loginFields.remember.checked = store.get(REMEMBER_KEY) === '1';
  if (savedLogin) loginFields.login.value = savedLogin;

  wireSwipeTabs();
  wireFabHide();
  $('.tabs').addEventListener('click', e => {
    const b = e.target.closest('[data-tab]');
    if (b) { const changed = b.dataset.tab !== S.tab; switchTab(b.dataset.tab); window.scrollTo(0, 0); if (changed) fadeInList(); }
  });
  const showClear = () => { $('#searchClear').hidden = !S.search; };
  $('#search').addEventListener('input', e => { S.search = e.target.value; showClear(); renderList(); });
  $('#searchClear').innerHTML = ICON.close;
  $('#searchClear').addEventListener('click', () => {
    S.search = '';
    $('#search').value = '';
    showClear();
    renderList();
    $('#search').focus();
  });
  $('#purgeBtn').addEventListener('click', purgeOld);
  $('#printBtn').addEventListener('click', printCurrentList);
  $('#photosFab').innerHTML = `${ICON.camera}<span>Photos</span>`;
  $('#photosFab').addEventListener('click', openPhotoPicker);
  $('#myCount').addEventListener('click', openMyMonth);
  $('#fab').addEventListener('click', () => (S.tab === 'trade' ? openTradeForm() : S.tab === 'refresh' ? openYardPicker() : openVehicleForm()));
  $('#list').addEventListener('click', onListClick);
  // A card's "More" menu: one open at a time; tapping elsewhere (or an item in it) closes it
  document.addEventListener('click', e => {
    const inside = e.target.closest('.card-more');
    for (const d of $$('.card-more[open]')) {
      if (d !== inside || e.target.closest('.card-more-menu [data-act=edit]')) d.open = false;
    }
  });

  $('#teamBtn').addEventListener('click', () => canManageTeam() && setView('team'));
  $('#onlineBtn').addEventListener('click', () => canManageTeam() && setView('team'));
  $('#reportBtn').addEventListener('click', () => setView('report'));
  $('#trainingBtn').innerHTML = ICON.video;
  $('#trainingBtn').addEventListener('click', openTraining);
  $('#suppliesBtn').insertAdjacentHTML('afterbegin', ICON.box);
  $('#suppliesBtn').addEventListener('click', () => setView('supplies'));
  $('#costsBtn').innerHTML = ICON.euro;
  // Top-bar icons scroll sideways on small phones: fade the edge that has more icons
  const icons = $('.top-icons');
  const iconEdges = () => {
    icons.classList.toggle('more-right', icons.scrollLeft + icons.clientWidth < icons.scrollWidth - 2);
    icons.classList.toggle('more-left', icons.scrollLeft > 2);
  };
  icons.addEventListener('scroll', iconEdges, { passive: true });
  addEventListener('resize', iconEdges);
  new MutationObserver(iconEdges).observe(icons, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  setTimeout(iconEdges, 0);
  $('#costsBtn').addEventListener('click', () => setView('costs'));
  $('#costsView').addEventListener('submit', onCostsSubmit);
  $('#costsView').addEventListener('click', onCostsClick);
  $('#doeBtn').innerHTML = ICON.doe;
  $('#doeBtn').addEventListener('click', () => { doe.car = null; setView('doe'); });
  $('#doeView').addEventListener('submit', onDoeSubmit);
  $('#doeView').addEventListener('click', onDoeClick);
  $('#doeView').addEventListener('input', onDoeInput);
  $('#suppliesView').addEventListener('submit', onSuppliesSubmit);
  $('#suppliesView').addEventListener('click', onSuppliesClick);
  $('#suppliesView').addEventListener('input', e => { if (e.target.name === 'supply_item') drawSupplyMatsHint(e.target.value); });
  $('#helpBtn').innerHTML = ICON.help;
  $('#helpBtn').addEventListener('click', openHelp);
  $('#backBtn').addEventListener('click', () => setView('main'));
  $('#meBtn').addEventListener('click', openAccount);
  $('#teamView').addEventListener('click', onTeamClick);

  $('#sheetBackdrop').addEventListener('click', e => {
    if (e.target.id === 'sheetBackdrop' || e.target.closest('[data-close]')) closeSheet();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#sheetBackdrop').hidden) closeSheet(); });
}

// Floating buttons (Photos / New stock / ?) slide away while you scroll
// down the list so they don't sit on top of the cards, and come back as soon as
// you scroll up or reach the top / bottom.
function wireFabHide() {
  let lastY = window.scrollY;
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const y = window.scrollY;
      const atBottom = window.innerHeight + y >= document.documentElement.scrollHeight - 40;
      if (y < 80 || atBottom || y < lastY - 6) document.body.classList.remove('fabs-away');
      else if (y > lastY + 6) document.body.classList.add('fabs-away');
      if (Math.abs(y - lastY) > 6) lastY = y;
    });
  }, { passive: true });
}

// ---------------------------------------------------------------------
// Staying up to date without closing the app
// ---------------------------------------------------------------------
// 1) New app version: the published index.html names the current version
//    (app.js?v=N). Check when the app comes back to the screen and every few
//    minutes; reload by itself unless someone is in the middle of a form.
// 2) Colleagues' changes: phones drop the live connection while the screen is
//    off, so reload the data and reconnect when the app comes back.
const VERSION_CHECK_MS = 3 * 60 * 1000;
let hiddenAt = null;
let updateOffered = false;

async function latestVersion() {
  try {
    const res = await fetch(`./?check=${Date.now()}`, { cache: 'no-store' });
    const m = (await res.text()).match(/app\.js\?v=(\d+)/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

const busyEditing = () => !$('#sheetBackdrop').hidden
  || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);

// Load the new version from a fresh address, so no cached page gets in the
// way — and never more than once per version (no reload loops).
function loadVersion(latest) {
  try {
    if (sessionStorage.getItem('m6.updatedTo') === latest) return false;
    sessionStorage.setItem('m6.updatedTo', latest);
  } catch {}
  const link = new URLSearchParams(location.search);
  const tab = link.get('tab'), car = link.get('car');
  location.replace(`./?u=${latest}${tab ? `&tab=${tab}` : ''}${car ? `&car=${encodeURIComponent(car)}` : ''}`);
  return true;
}

async function checkForUpdate() {
  const latest = await latestVersion();
  if (!latest || Number(latest) <= Number(APP_VERSION)) return;
  if (!busyEditing() && loadVersion(latest)) return;
  if (updateOffered) return;
  updateOffered = true;
  toast('A new version of the app is ready', {
    action: { label: 'Update', run: () => { try { sessionStorage.removeItem('m6.updatedTo'); } catch {} loadVersion(latest); } },
    ms: 60000,
  });
}

// A little before now, so a change made while we were loading isn't missed
const syncMark = () => new Date(Date.now() - 2 * 60 * 1000).toISOString();
const canSyncChanges = () => !!S.syncedAt && [...S.vehicles.values()].some(v => 'updated_at' in v);

// Coming back to the app: only the cars changed since last time (+ the id list,
// to notice deleted cars), instead of downloading every car again.
async function loadChanges() {
  const mark = syncMark();
  const [changed, ids, p] = await Promise.all([
    sb.from('vehicles').select('*').gt('updated_at', S.syncedAt),
    sb.from('vehicles').select('id'),
    sb.from('profiles').select('*'),
  ]);
  const err = changed.error || ids.error || p.error;
  if (err) throw err;
  const keep = new Set(ids.data.map(r => r.id));
  for (const id of [...S.vehicles.keys()]) if (!keep.has(id)) S.vehicles.delete(id);
  for (const row of changed.data) S.vehicles.set(row.id, withJobs(row));
  S.profiles = new Map(p.data.map(x => [x.id, x]));
  S.me = S.profiles.get(S.session.user.id) ?? S.me;
  S.syncedAt = mark;
  await Promise.all([refreshPhotoUrls(), loadSupplies(), loadMats(), loadMyMonth(), loadIssues(), loadWorkLog(), loadTrades().then(refreshPhotoUrls), loadDoe(), loadDentHist()]);
}

async function refreshData() {
  if (!S.session || !S.me) return;
  try {
    if (canSyncChanges()) await loadChanges(); else await loadAll();
    renderAll();
    subscribe();
  } catch { /* offline for a moment — the next return will try again */ }
}

function wireAutoUpdate() {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    const away = hiddenAt ? Date.now() - hiddenAt : 0;
    hiddenAt = null;
    checkForUpdate();
    touchLastSeen();
    if (away > 20 * 1000) refreshData();  // back after a while: fresh data + live updates
  });
  // Last seen every 5 min while on screen; the Team screen's "x min ago" every minute
  setInterval(touchLastSeen, 5 * 60 * 1000);
  setInterval(() => { if (S.view === 'team' && !document.hidden) renderTeam(); }, 60 * 1000);
  // Refresh people outside sales get no live trade_cars updates (RLS): check the wash list every minute
  setInterval(async () => {
    if (document.hidden || !S.me || !canRefresh() || canTrade()) return;
    const before = JSON.stringify(S.tradeWash);
    await loadTradeWash();
    if (JSON.stringify(S.tradeWash) !== before) { await refreshPhotoUrls(); renderAll(); }
  }, 60 * 1000);
  window.addEventListener('online', refreshData);
  setInterval(() => { if (!document.hidden) checkForUpdate(); }, VERSION_CHECK_MS);
}

function boot() {
  if (!sb) { showScreen('setup'); return; }
  registerSw();
  wireUi();
  wireAutoUpdate();
  sb.auth.onAuthStateChange((event, session) => {
    const changed = (session?.user?.id ?? null) !== (S.session?.user?.id ?? null) || event === 'INITIAL_SESSION';
    S.session = session;
    // Don't await Supabase calls inside this callback (supabase-js recommendation).
    if (changed) setTimeout(onSessionChange, 0);
    if (event === 'PASSWORD_RECOVERY') setTimeout(openNewPassword, 0);
  });
}

boot();
