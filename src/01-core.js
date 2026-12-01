// ===== utilities =====
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const rotPt = (p, c, a) => { const s = Math.sin(a), co = Math.cos(a), dx = p.x - c.x, dy = p.y - c.y; return { x: c.x + dx * co - dy * s, y: c.y + dx * s + dy * co }; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const LS = {
  get(k, d) { try { let v = localStorage.getItem('panno:' + k); if (v == null && (v = localStorage.getItem('muse:' + k)) != null) localStorage.setItem('panno:' + k, v); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('panno:' + k, JSON.stringify(v)); } catch {} }
};
function distToSeg(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  let t = l2 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2 : 0; t = clamp(t, 0, 1);
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}
function ptInPoly(p, poly) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) ins = !ins;
  }
  return ins;
}
function segIntersect(p1, p2, p3, p4) {
  const d = (p2.x - p1.x) * (p4.y - p3.y) - (p2.y - p1.y) * (p4.x - p3.x);
  if (Math.abs(d) < 1e-9) return null;
  const t = ((p3.x - p1.x) * (p4.y - p3.y) - (p3.y - p1.y) * (p4.x - p3.x)) / d;
  const u = ((p3.x - p1.x) * (p2.y - p1.y) - (p3.y - p1.y) * (p2.x - p1.x)) / d;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { x: p1.x + t * (p2.x - p1.x), y: p1.y + t * (p2.y - p1.y), t } : null;
}
// One-euro filter for jittery signals (gaze, hands)
class OneEuro {
  constructor(minCut = 1, beta = .02, dCut = 1) { this.minCut = minCut; this.beta = beta; this.dCut = dCut; this.x = null; this.dx = 0; this.t = 0; }
  a(cut, dt) { const r = 2 * Math.PI * cut * dt; return r / (r + 1); }
  f(v, t = performance.now() / 1000) {
    if (this.x == null) { this.x = v; this.t = t; return v; }
    const dt = Math.max(1e-3, t - this.t); this.t = t;
    const dv = (v - this.x) / dt; this.dx = lerp(this.dx, dv, this.a(this.dCut, dt));
    const cut = this.minCut + this.beta * Math.abs(this.dx);
    this.x = lerp(this.x, v, this.a(cut, dt)); return this.x;
  }
  reset() { this.x = null; this.dx = 0; }
}

// ===== theme & palette =====
const PALETTE = {
  ink: ['#1d1d20', '#ececef'], grey: ['#8b8e96', '#9ea1a9'], red: ['#e5484d', '#ff6369'], orange: ['#f76b15', '#ff8b3e'],
  yellow: ['#f0b100', '#ffcb47'], green: ['#2e9e5b', '#4cc38a'], teal: ['#12a594', '#0ac5b3'], blue: ['#3e63dd', '#5b8bff'],
  violet: ['#8e4ec6', '#b07ef0'], pink: ['#d6409f', '#f06ab8'], white: ['#ffffff', '#ffffff'], black: ['#000000', '#000000']
};
const COLOR_NAMES = ['ink', 'grey', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'violet', 'pink'];
const STICKY = { yellow: '#ffe17a', orange: '#ffbf8a', pink: '#ffb3d1', violet: '#d6c2ff', blue: '#a9d1ff', teal: '#9ee8dc', green: '#b9eb9c', grey: '#e1e3e8', red: '#ffaaa8', ink: '#e1e3e8' };
const FONTS = { hand: 'Kalam, "Comic Sans MS", cursive', sans: 'Inter, system-ui, sans-serif', serif: '"Source Serif 4", Georgia, serif', mono: '"JetBrains Mono", ui-monospace, monospace' };
const FS = { s: 16, m: 24, l: 36, xl: 56 };
const SW = { s: 2, m: 3.5, l: 6, xl: 10 };
let DARK = true;
function themeInit() {
  const pref = LS.get('theme', 'dark');
  const sys = matchMedia('(prefers-color-scheme: dark)');
  const apply = () => {
    const t = pref === 'system' ? (sys.matches ? 'dark' : 'light') : pref;
    DARK = t === 'dark'; document.documentElement.dataset.theme = t; document.documentElement.style.colorScheme = t;
    R && R.dirty();
  };
  sys.addEventListener?.('change', apply); apply();
}
function col(name) {
  if (!name) return 'transparent';
  if (name[0] === '#' || name.startsWith('rgb')) return name;
  const p = PALETTE[name] || PALETTE.ink; return DARK ? p[1] : p[0];
}
function fillCol(name, kind) {
  const c = col(name);
  if (kind === 'solid') return c;
  if (kind === 'semi') return mix(c, DARK ? '#111214' : '#ffffff', DARK ? .78 : .82);
  return null;
}
function mix(a, b, t) {
  const pa = hex(a), pb = hex(b);
  return `rgb(${Math.round(lerp(pa[0], pb[0], t))},${Math.round(lerp(pa[1], pb[1], t))},${Math.round(lerp(pa[2], pb[2], t))})`;
}
function hex(c) {
  if (c.startsWith('rgb')) return c.match(/\d+/g).map(Number);
  let h = c.slice(1); if (h.length === 3) h = [...h].map(x => x + x).join('');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
const cssVar = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

// ===== document store =====
const DEFAULT_STYLE = { color: 'ink', fill: 'none', sw: 'm', dash: 'solid', font: 'hand', fs: 'm', align: 'middle', opacity: 1, arrowStart: 'none', arrowEnd: 'arrow', sticky: 'yellow', geo: 'rect', sketch: false };
const D = {
  shapes: [], byId: new Map(), assets: new Map(), sel: new Set(),
  cam: { x: 0, y: 0, z: 1 }, style: { ...DEFAULT_STYLE, ...LS.get('style', {}) }, name: 'Untitled board',
  listeners: new Set(),
  get(id) { return this.byId.get(id); },
  index() { this.byId.clear(); this.shapes.forEach(s => this.byId.set(s.id, s)); },
  add(s, opts = {}) {
    s.id ||= uid(); s.rot ||= 0; s.style = { ...this.style, ...(s.style || {}) };
    if (opts.under) this.shapes.unshift(s); else this.shapes.push(s);
    this.byId.set(s.id, s); s._v = (s._v || 0) + 1; this.changed([s.id]); return s;
  },
  update(id, patch) {
    const s = this.byId.get(id); if (!s) return;
    if (patch.style) patch = { ...patch, style: { ...s.style, ...patch.style } };
    Object.assign(s, patch); s._v = (s._v || 0) + 1; this.changed([id]); return s;
  },
  remove(ids) {
    const set = new Set(ids);
    // remove children of frames too
    this.shapes.forEach(s => { if (s.parent && set.has(s.parent)) set.add(s.id); });
    this.shapes = this.shapes.filter(s => !set.has(s.id));
    set.forEach(id => { this.byId.delete(id); this.sel.delete(id); });
    // unbind arrows
    this.shapes.forEach(s => {
      if (s.type === 'arrow' || s.type === 'line') {
        if (s.start?.bind && set.has(s.start.bind)) { s.start.bind = null; s._v++; }
        if (s.end?.bind && set.has(s.end.bind)) { s.end.bind = null; s._v++; }
      }
    });
    Embeds?.sync(); this.changed([...set]);
  },
  changed(ids) { this.listeners.forEach(f => f(ids)); R?.dirty(); Save?.soon(); },
  select(ids, add = false) { if (!add) this.sel.clear(); ids.forEach(i => this.byId.has(i) && this.sel.add(i)); UI?.onSel(); R?.dirty(); },
  selected() { return [...this.sel].map(i => this.byId.get(i)).filter(Boolean); },
  toJSON() { return { v: 1, name: this.name, shapes: this.shapes.map(strip), cam: this.cam }; },
};
function strip(s) { const o = {}; for (const k in s) if (k[0] !== '_') o[k] = s[k]; return JSON.parse(JSON.stringify(o)); }

// ===== history =====
const H = {
  stack: [], i: -1, last: '',
  snap() { return JSON.stringify(D.shapes.map(strip)); },
  commit() {
    const s = this.snap(); if (s === this.last) return;
    this.stack = this.stack.slice(0, this.i + 1); this.stack.push(s); if (this.stack.length > 300) this.stack.shift();
    this.i = this.stack.length - 1; this.last = s; UI?.hist();
  },
  restore(s) { D.shapes = JSON.parse(s); D.shapes.forEach(x => x._v = 1); D.index(); [...D.sel].forEach(id => !D.byId.has(id) && D.sel.delete(id)); this.last = s; Embeds?.sync(); D.changed([]); UI?.onSel(); UI?.hist(); },
  undo() { if (this.i <= 0) return; this.i--; this.restore(this.stack[this.i]); },
  redo() { if (this.i >= this.stack.length - 1) return; this.i++; this.restore(this.stack[this.i]); },
  reset() { this.stack = [this.snap()]; this.i = 0; this.last = this.stack[0]; UI?.hist(); }
};

// ===== persistence (IndexedDB, falls back to localStorage) =====
const Save = {
  t: 0, db: null,
  async open() {
    if (this.db !== null) return this.db;
    try {
      this.db = await new Promise((res, rej) => { const r = indexedDB.open('muse-board', 1); r.onupgradeneeded = () => { r.result.createObjectStore('kv'); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    } catch { this.db = false; }
    return this.db;
  },
  async put(k, v) {
    const db = await this.open();
    if (!db) { LS.set('kv:' + k, v); return; }
    await new Promise(res => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = res; tx.onerror = res; });
  },
  async getK(k) {
    const db = await this.open();
    if (!db) return LS.get('kv:' + k, null);
    return new Promise(res => { const tx = db.transaction('kv'); const r = tx.objectStore('kv').get(k); r.onsuccess = () => res(r.result ?? null); r.onerror = () => res(null); });
  },
  soon() { clearTimeout(this.t); this.t = setTimeout(() => this.now(), 600); },
  async now() {
    try {
      const doc = D.toJSON(); doc.assets = {};
      const used = new Set(D.shapes.flatMap(shapeAssets));
      used.forEach(a => { const v = D.assets.get(a); if (v) doc.assets[a] = v.src; });
      await this.put(Pages.key(), doc);
    } catch (e) { console.warn('save failed', e); }
  },
  async load() {
    const doc = await this.getK(Pages.key());
    if (doc && doc.shapes) { loadDoc(doc); return true; }
    return false;
  }
};
function loadDoc(doc) {
  D.shapes = doc.shapes || []; D.shapes.forEach(s => s._v = 1); D.index();
  D.name = doc.name || 'Untitled board'; if (doc.cam) D.cam = doc.cam;
  for (const [k, v] of Object.entries(doc.assets || {})) Assets.put(k, v);
  D.sel.clear(); Embeds?.sync(); H.reset(); D.changed([]); UI?.onSel();
  const bn = $('#bname'); if (bn) bn.value = D.name;
}

// ===== assets (images held once, referenced by id) =====
// every asset a shape needs: its own, plus the takes in a directed video's branches
const shapeAssets = s => [s.asset, ...(s.dir?.nodes || []).flatMap(n => n.segs.map(g => g.a))].filter(Boolean);
const Assets = {
  put(id, src) {
    id ||= 'a' + uid();
    const img = new Image(); const rec = { src, img, ok: false };
    img.onload = () => { rec.ok = true; R.dirty(); }; img.src = src;
    D.assets.set(id, rec); return id;
  },
  async fromBlob(blob) { const src = await blobToDataURL(blob); return this.put(null, src); },
  img(id) { const r = D.assets.get(id); return r?.ok ? r.img : null; },
};
const blobToDataURL = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); });
async function dataURLToBlob(u) { return (await fetch(u)).blob(); }
function imgSize(src) { return new Promise(res => { const i = new Image(); i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight, img: i }); i.onerror = () => res({ w: 512, h: 512 }); i.src = src; }); }
