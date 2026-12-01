// ===== DOM embeds: applets (sandboxed iframes) and videos =====
const Embeds = {
  els: new Map(), live: null,
  sync() {
    const want = new Set(D.shapes.filter(s => (s.type === 'applet' && s.html) || (s.type === 'video' && s.asset)).map(s => s.id));
    for (const [id, el] of this.els) if (!want.has(id)) { el.remove(); this.els.delete(id); }
    for (const id of want) {
      const s = D.get(id); let el = this.els.get(id);
      const key = s.type === 'applet' ? hashStr(s.html) : s.asset;
      if (el && el._key === key) continue;
      el?.remove();
      el = document.createElement('div'); el.className = 'emb'; el._key = key; el.dataset.id = id;
      if (s.type === 'applet') {
        const f = document.createElement('iframe');
        f.setAttribute('sandbox', 'allow-scripts allow-forms allow-modals allow-pointer-lock allow-popups');
        f.setAttribute('allow', 'camera; microphone; clipboard-write; fullscreen; autoplay');
        f.srcdoc = Applets.wrap(s.html, id); el.appendChild(f);
      } else {
        const v = document.createElement('video'); v.src = D.assets.get(s.asset)?.src || ''; v.loop = true; v.muted = true; v.autoplay = true; v.playsInline = true; v.controls = true; el.appendChild(v);
      }
      $('#dom').appendChild(el); this.els.set(id, el);
    }
    this.place();
  },
  place() {
    const c = D.cam, dom = $('#dom');
    dom.style.transform = `scale(${c.z}) translate(${c.x}px,${c.y}px)`;
    for (const [id, el] of this.els) {
      const s = D.get(id); if (!s) continue;
      el.style.left = s.x + 'px'; el.style.top = s.y + 'px'; el.style.width = s.w + 'px'; el.style.height = s.h + 'px';
      el.style.transform = s.rot ? `rotate(${s.rot}rad)` : ''; el.style.transformOrigin = '50% 50%';
      el.style.opacity = s.style.opacity ?? 1; el.style.display = s.hidden ? 'none' : '';
      el.classList.toggle('live', this.live === id || s.type === 'video');
      const pe = this.live === id || (s.type === 'video' && D.sel.has(id));
      el.style.pointerEvents = pe ? 'auto' : 'none';
    }
  },
  interact(id) { this.live = id; this.place(); UI.toast(id ? 'Interacting with applet · Esc to exit' : ''); },
};

// ===== tools & input =====
const TOOLS = [
  { id: 'select', k: 'v', icon: 'cursor', t: 'Select' }, { id: 'hand', k: 'h', icon: 'hand', t: 'Hand' },
  { id: 'draw', k: 'p', icon: 'pen', t: 'Draw' }, { id: 'marker', k: 'm', icon: 'marker', t: 'Highlighter' },
  { id: 'eraser', k: 'e', icon: 'eraser', t: 'Eraser' }, { sep: 1 },
  { id: 'geo', k: 'r', icon: 'square', t: 'Shape' }, { id: 'arrow', k: 'a', icon: 'arrow', t: 'Arrow' }, { id: 'line', k: 'l', icon: 'line', t: 'Line' },
  { id: 'text', k: 't', icon: 'type', t: 'Text' }, { id: 'sticky', k: 's', icon: 'sticky', t: 'Sticky note' }, { id: 'frame', k: 'f', icon: 'frame', t: 'Frame' },
  { id: 'image', k: 'i', icon: 'image', t: 'Image' }, { id: 'laser', k: 'k', icon: 'laser', t: 'Laser' },
];
const Tools = {
  tool: 'select', locked: false, st: null, editing: null, hover: null, pointers: new Map(), space: false, guides: [], laser: [], mouse: { x: 0, y: 0 }, wmouse: { x: 0, y: 0 },
  set(t, opts = {}) {
    if (t === 'image') { $('#filein').click(); return; }
    if (this.editing) this.endEdit();
    this.tool = t; if (opts.geo) D.style.geo = opts.geo;
    $('#stage').style.cursor = { hand: 'grab', draw: 'crosshair', marker: 'crosshair', eraser: 'cell', laser: 'crosshair', geo: 'crosshair', arrow: 'crosshair', line: 'crosshair', text: 'text', sticky: 'crosshair', frame: 'crosshair' }[t] || 'default';
    if (t !== 'select') { D.sel.clear(); UI.onSel(); }
    UI.toolbar(); UI.stylePanel(); R.dirty();
  },
  init() {
    const st = $('#stage');
    st.addEventListener('pointerdown', e => this.down(e));
    addEventListener('pointermove', e => this.move(e));
    addEventListener('pointerup', e => this.up(e));
    addEventListener('pointercancel', e => this.up(e));
    st.addEventListener('dblclick', e => this.dbl(e));
    st.addEventListener('wheel', e => this.wheel(e), { passive: false });
    st.addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('keydown', e => this.key(e));
    addEventListener('keyup', e => { if (e.code === 'Space') { this.space = false; if (!this.st) $('#stage').style.cursor = this.tool === 'hand' ? 'grab' : ''; } });
    // gesture events (Safari trackpad pinch)
    st.addEventListener('gesturestart', e => e.preventDefault());
    this.editorInit();
  },
  pt(e) { const r = $('#stage').getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; },
  down(e) {
    if (e.target.closest('.panel')) return;
    const sp = this.pt(e), wp = R.toWorld(sp);
    this.pointers.set(e.pointerId, sp);
    try { $('#stage').setPointerCapture(e.pointerId); } catch {}
    if (Embeds.live) { Embeds.interact(null); }
    UI.closeMenus();
    if (this.pointers.size === 2) { // pinch start
      const [a, b] = [...this.pointers.values()];
      this.cancelSt(); this.st = { k: 'pinch', d0: dist(a, b), z0: D.cam.z, m0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, cam0: { ...D.cam } }; return;
    }
    if (e.button === 2) { Voice.rightDown(e, sp, wp); this.st = { k: 'voice', sp }; return; }
    if (e.button === 1 || this.space || this.tool === 'hand') { this.st = { k: 'pan', sp, cam0: { ...D.cam } }; $('#stage').style.cursor = 'grabbing'; e.preventDefault(); return; }
    if (e.button !== 0) return;
    if (this.editing) { const s = D.get(this.editing); if (s && hit(s, wp, 4 / D.cam.z) && s.type !== 'text') return; this.endEdit(); if (this.tool === 'select') return; }
    const T = this.tool;
    if (T === 'select') return this.selDown(e, sp, wp);
    if (T === 'draw' || T === 'marker') { const p = { x: wp.x, y: wp.y, p: e.pointerType === 'pen' ? e.pressure : .5 }; this.st = { k: 'draw', pts: [p], hl: T === 'marker', pen: e.pointerType === 'pen', t: performance.now() }; return; }
    if (T === 'eraser') { this.st = { k: 'erase', hit: new Set(), trail: [sp] }; this.eraseAt(wp); return; }
    if (T === 'laser') { this.st = { k: 'laser' }; this.laser.push({ p: sp, t: performance.now() }); return; }
    if (T === 'geo' || T === 'sticky' || T === 'frame') { this.st = { k: 'create', type: T, a: this.snapPt(wp), b: this.snapPt(wp) }; return; }
    if (T === 'arrow' || T === 'line') {
      const tgt = shapeAt(wp, 8 / D.cam.z, s => !isLinear(s) && s.type !== 'draw');
      this.st = { k: 'line', type: T, a: wp, b: wp, startBind: tgt ? bindFor(tgt, wp) : null }; return;
    }
    if (T === 'text') { e.preventDefault(); const s = D.add({ type: 'text', x: wp.x, y: wp.y - (FS[D.style.fs] || 24) * .7, w: 20, h: (FS[D.style.fs] || 24) * 1.35, text: '', autoW: true }); if (!this.locked) this.set("select"); D.select([s.id]); this.startEdit(s.id); return; }
  },
  selDown(e, sp, wp) {
    const h = this.handleAt(sp);
    const sel = D.selected();
    if (h) {
      const b = selBounds();
      if (h.k === 'rot') { const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 }; this.st = { k: 'rotate', c, a0: Math.atan2(wp.y - c.y, wp.x - c.x), orig: sel.map(strip) }; return; }
      if (h.k === 'lp') { this.st = { k: 'lpt', id: h.id, end: h.end, orig: strip(D.get(h.id)) }; return; }
      if (h.k === 'bend') { this.st = { k: 'bend', id: h.id }; return; }
      this.st = { k: 'resize', h: h.h, b0: b, orig: sel.map(strip), wp0: wp, single: sel.length === 1 && isBox(sel[0]) ? strip(sel[0]) : null }; return;
    }
    let s = shapeAt(wp);
    // clicking inside a selected frame's area should select the frame only via title/border
    if (s && s.locked) s = null;
    if (!s) {
      if (!e.shiftKey) D.select([]);
      this.st = { k: 'marquee', a: wp, b: wp, add: e.shiftKey, base: new Set(D.sel) }; return;
    }
    const ids = groupOf(s).map(x => x.id);
    if (e.shiftKey) { if (D.sel.has(s.id)) ids.forEach(i => D.sel.delete(i)); else ids.forEach(i => D.sel.add(i)); D.select([...D.sel]); }
    else if (!D.sel.has(s.id)) D.select(ids);
    if (e.altKey) { const dup = duplicate(D.selected(), { x: 0, y: 0 }); D.select(dup.map(x => x.id)); }
    this.st = { k: 'move', wp0: wp, orig: dragSet().map(strip), moved: false };
  },
  move(e) {
    const sp = this.pt(e), wp = R.toWorld(sp);
    this.mouse = sp; this.wmouse = wp;
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, sp);
    Voice.onMove?.(sp, wp);
    const st = this.st;
    if (!st) {
      if (this.tool === 'select' && !e.buttons) {
        const h = this.handleAt(sp); const cur = h ? (h.k === 'rot' ? 'grab' : h.k === 'lp' || h.k === 'bend' ? 'move' : cursorFor(h.h)) : '';
        const hv = h ? null : shapeAt(wp); if (hv?.id !== this.hover) { this.hover = hv?.id; R.dirty(); }
        $('#stage').style.cursor = this.space ? 'grab' : cur || (hv ? 'move' : 'default');
      }
      if (this.tool === 'laser' || this.tool === 'eraser') R.dirty();
      return;
    }
    if (st.k === 'pinch') {
      const [a, b] = [...this.pointers.values()]; if (!a || !b) return;
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, z = clamp(st.z0 * dist(a, b) / st.d0, .05, 16);
      const w0 = { x: st.m0.x / st.cam0.z - st.cam0.x, y: st.m0.y / st.cam0.z - st.cam0.y };
      D.cam = { x: m.x / z - w0.x, y: m.y / z - w0.y, z }; R.dirty(); return;
    }
    if (st.k === 'voice') return;
    if (st.k === 'pan') { D.cam.x = st.cam0.x + (sp.x - st.sp.x) / D.cam.z; D.cam.y = st.cam0.y + (sp.y - st.sp.y) / D.cam.z; R.dirty(); return; }
    if (st.k === 'draw') {
      const last = st.pts[st.pts.length - 1];
      if (dist(last, wp) * D.cam.z < 1.5) return;
      let p = e.pointerType === 'pen' ? e.pressure : clamp(.75 - dist(last, wp) * D.cam.z / 60, .25, .75);
      if (!st.pen) p = lerp(last.p ?? .5, p, .3);
      if (e.shiftKey) st.pts = [st.pts[0], { x: wp.x, y: wp.y, p }]; else st.pts.push({ x: wp.x, y: wp.y, p });
      R.dirty(); return;
    }
    if (st.k === 'erase') { st.trail.push(sp); if (st.trail.length > 12) st.trail.shift(); this.eraseAt(wp); R.dirty(); return; }
    if (st.k === 'laser') { this.laser.push({ p: sp, t: performance.now() }); R.dirty(); return; }
    if (st.k === 'create') { st.b = this.snapPt(wp); st.shift = e.shiftKey; R.dirty(); return; }
    if (st.k === 'line') {
      let b = wp; if (e.shiftKey) b = snapAngle(st.a, wp);
      st.b = b; st.endT = shapeAt(b, 8 / D.cam.z, s => !isLinear(s) && s.type !== 'draw'); R.dirty(); return;
    }
    if (st.k === 'marquee') {
      st.b = wp; const m = rectOf(st.a, st.b);
      const ids = D.shapes.filter(s => !s.locked && (e.ctrlKey || e.metaKey ? bHit(bounds(s), m) : bInB(bounds(s), m)) && !(s.parent && D.sel.has(s.parent))).flatMap(s => groupOf(s).map(x => x.id));
      D.sel = new Set([...(st.add ? st.base : []), ...ids]); UI.onSel(); R.dirty(); return;
    }
    if (st.k === 'move') {
      let dx = wp.x - st.wp0.x, dy = wp.y - st.wp0.y;
      if (!st.moved && Math.hypot(dx, dy) * D.cam.z < 3) return;
      st.moved = true;
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      const sn = e.ctrlKey || e.metaKey ? { dx: 0, dy: 0, g: [] } : snapMove(st.orig, dx, dy); dx += sn.dx; dy += sn.dy; this.guides = sn.g;
      st.orig.forEach(o => { const s = D.get(o.id); if (!s) return; s.x = o.x + dx; s.y = o.y + dy; s._v++; if (isLinear(s) && D.sel.size === 1) { s.start && (s.start.bind = null); s.end && (s.end.bind = null); } });
      // highlight drop frame
      const b = unionB(st.orig.map(o => bounds(D.get(o.id))));
      st.dropFrame = frameAt(b, st.orig.find(o => o.type === 'frame')?.id);
      Embeds.place(); R.dirty(); return;
    }
    if (st.k === 'resize') return this.resizeMove(st, wp, e);
    if (st.k === 'rotate') {
      let a = Math.atan2(wp.y - st.c.y, wp.x - st.c.x) - st.a0;
      if (e.shiftKey) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12);
      st.orig.forEach(o => {
        const s = D.get(o.id); if (!s) return;
        if (isBox(o)) { const c = rotPt(center(o), st.c, a); s.x = c.x - o.w / 2; s.y = c.y - o.h / 2; s.rot = (o.rot || 0) + a; }
        else { s.pts = o.pts.map(p => { const r = rotPt({ x: p.x + o.x, y: p.y + o.y }, st.c, a); return { ...p, x: r.x - o.x, y: r.y - o.y }; }); }
        s._v++;
      });
      Embeds.place(); R.dirty(); return;
    }
    if (st.k === 'lpt') {
      const s = D.get(st.id); let p = wp;
      const other = linePts(s)[st.end ? 0 : 1]; if (e.shiftKey) p = snapAngle(other, wp);
      const tgt = shapeAt(p, 8 / D.cam.z, x => x.id !== s.id && !isLinear(x) && x.type !== 'draw');
      const pts = s.pts.map(q => ({ ...q })); const i = st.end ? pts.length - 1 : 0;
      pts[i] = { x: p.x - s.x, y: p.y - s.y };
      const k = st.end ? 'end' : 'start';
      s[k] = tgt ? bindFor(tgt, p, e.altKey) : null;
      s.pts = pts; s._v++; st.tgt = tgt; R.dirty(); return;
    }
    if (st.k === 'bend') {
      const s = D.get(st.id); const [a, b] = linePts(s); const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, d = dist(a, b) || 1;
      const nx = -(b.y - a.y) / d, ny = (b.x - a.x) / d; let bend = (wp.x - m.x) * nx + (wp.y - m.y) * ny;
      if (Math.abs(bend) * D.cam.z < 6) bend = 0;
      s.bend = bend; s._v++; R.dirty();
    }
  },
  up(e) {
    this.pointers.delete(e.pointerId);
    const st = this.st; if (!st) return;
    const sp = this.pt(e), wp = R.toWorld(sp);
    if (st.k === 'pinch') { if (this.pointers.size < 2) this.st = null; return; }
    this.st = null; this.guides = []; R.dirty();
    if (st.k === 'voice') { Voice.rightUp(e, sp, wp); return; }
    if (st.k === 'pan') { $('#stage').style.cursor = this.tool === 'hand' || this.space ? 'grab' : ''; return; }
    if (st.k === 'draw') {
      const pts = st.pts; if (!pts.length) return;
      const b = bboxOf(pts); const ox = b.x, oy = b.y;
      let rel = pts.map(p => ({ x: p.x - ox, y: p.y - oy, p: p.p }));
      if (rel.length > 3) { const keep = simplify(rel, .35 / D.cam.z); rel = keep.map(k => rel.find(r => r === k) || k); }
      const closed = pts.length > 8 && dist(pts[0], pts[pts.length - 1]) < Math.max(14 / D.cam.z, Math.hypot(b.w, b.h) * .12);
      const s = D.add({ type: 'draw', x: ox, y: oy, pts: rel, hl: st.hl, closed, pressure: st.pen ? true : undefined });
      const f = frameAt(bounds(s)); if (f) s.parent = f.id;
      H.commit(); LiveRender.kick(); return;
    }
    if (st.k === 'erase') { if (st.hit.size) { D.shapes.forEach(s => delete s._fade); D.remove([...st.hit]); H.commit(); } R.dirty(); return; }
    if (st.k === 'laser') return;
    if (st.k === 'create') {
      let r = rectOf(st.a, st.b); const tiny = r.w * D.cam.z < 6 && r.h * D.cam.z < 6;
      const T = st.type;
      if (tiny) { const d = T === 'sticky' ? { w: 200, h: 200 } : T === 'frame' ? { w: 640, h: 420 } : { w: 160, h: 110 }; r = { x: st.a.x - d.w / 2, y: st.a.y - d.h / 2, ...d }; }
      else if (st.shift) { const m = Math.max(r.w, r.h); r = { x: st.b.x < st.a.x ? st.a.x - m : st.a.x, y: st.b.y < st.a.y ? st.a.y - m : st.a.y, w: m, h: m }; }
      let s;
      if (T === 'geo') s = D.add({ type: 'geo', geo: D.style.geo, ...r, text: '' });
      else if (T === 'sticky') { if (!tiny && !st.shift) r.h = Math.max(r.h, 60); s = D.add({ type: 'sticky', ...r, text: '' }); }
      else { s = D.add({ type: 'frame', ...r, name: 'Frame ' + (D.shapes.filter(x => x.type === 'frame').length) }, { under: true }); adoptInto(s); }
      if (T !== 'frame') { const f = frameAt(bounds(s)); if (f) s.parent = f.id; }
      D.select([s.id]); H.commit();
      if (!this.locked) this.set('select');
      if (T === 'sticky') this.startEdit(s.id);
      LiveRender.kick(); return;
    }
    if (st.k === 'line') {
      const a = st.a, b = st.b, T = st.type;
      if (dist(a, b) * D.cam.z < 6) return;
      const s = D.add({ type: T, x: a.x, y: a.y, w: 0, h: 0, pts: [{ x: 0, y: 0 }, { x: b.x - a.x, y: b.y - a.y }], start: st.startBind, end: st.endT ? bindFor(st.endT, b, e.altKey) : null, bend: 0, text: '' });
      if (s.start?.bind === s.end?.bind && s.start) s.end = null;
      D.select([s.id]); H.commit(); if (!this.locked) this.set('select'); return;
    }
    if (st.k === 'marquee') { R.dirty(); return; }
    if (st.k === 'move') {
      if (!st.moved) {
        // click without drag on an already-selected group member selects just it when it's part of multi selection
        return;
      }
      const ids = st.orig.map(o => o.id);
      ids.forEach(id => { const s = D.get(id); if (!s || s.type === 'frame') return; if (s.parent && D.sel.has(s.parent)) return; const f = frameAt(bounds(s), s.id); s.parent = f ? f.id : undefined; });
      ids.forEach(id => { const s = D.get(id); if (s?.type === 'frame') adoptInto(s); });
      H.commit(); LiveRender.kick(); return;
    }
    if (st.k === 'resize' || st.k === 'rotate' || st.k === 'lpt' || st.k === 'bend') { H.commit(); LiveRender.kick(); return; }
  },
  cancelSt() { if (this.st?.k === 'move' || this.st?.k === 'resize') { /* revert */ } this.st = null; },
  resizeMove(st, wp, e) {
    const h = st.h, b0 = st.b0;
    if (st.single) {
      const o = st.single, c0 = center(o);
      const lp = rotPt(wp, c0, -(o.rot || 0));
      let x0 = o.x, y0 = o.y, x1 = o.x + o.w, y1 = o.y + o.h;
      if (h.includes('w')) x0 = lp.x; if (h.includes('e')) x1 = lp.x; if (h.includes('n')) y0 = lp.y; if (h.includes('s')) y1 = lp.y;
      if (e.shiftKey || o.type === 'image' || o.type === 'video') {
        const ar = o.w / o.h;
        if (h.length === 2) { const nw = Math.abs(x1 - x0), nh = Math.abs(y1 - y0); if (nw / nh > ar) { const w = nh * ar; if (h.includes('w')) x0 = x1 - w; else x1 = x0 + w; } else { const hh = nw / ar; if (h.includes('n')) y0 = y1 - hh; else y1 = y0 + hh; } }
        else if (h === 'e' || h === 'w') { const hh = Math.abs(x1 - x0) / ar, cy = (y0 + y1) / 2; y0 = cy - hh / 2; y1 = cy + hh / 2; }
        else { const w = Math.abs(y1 - y0) * ar, cx = (x0 + x1) / 2; x0 = cx - w / 2; x1 = cx + w / 2; }
      }
      if (e.altKey) { const cx = o.x + o.w / 2, cy = o.y + o.h / 2; if (h.includes('w')) x1 = cx * 2 - x0; if (h.includes('e')) x0 = cx * 2 - x1; if (h.includes('n')) y1 = cy * 2 - y0; if (h.includes('s')) y0 = cy * 2 - y1; }
      const nx = Math.min(x0, x1), ny = Math.min(y0, y1), nw = Math.max(4, Math.abs(x1 - x0)), nh = Math.max(4, Math.abs(y1 - y0));
      // keep the opposite corner fixed in world space when rotated
      const s = D.get(o.id); const lc = { x: nx + nw / 2, y: ny + nh / 2 }; const wc = rotPt(lc, c0, o.rot || 0);
      s.x = wc.x - nw / 2; s.y = wc.y - nh / 2; s.w = nw; s.h = nh; if (s.type === 'text') s.autoW = false;
      if (s.type === 'frame') { const sx = nw / o.w, sy = nh / o.h; }
      s._v++; Embeds.place(); R.dirty(); return;
    }
    // multi / non-box: scale everything relative to the opposite anchor
    let x0 = b0.x, y0 = b0.y, x1 = b0.x + b0.w, y1 = b0.y + b0.h;
    if (h.includes('w')) x0 = wp.x; if (h.includes('e')) x1 = wp.x; if (h.includes('n')) y0 = wp.y; if (h.includes('s')) y1 = wp.y;
    let sx = (x1 - x0) / b0.w, sy = (y1 - y0) / b0.h;
    if (e.shiftKey || h.length === 2 && st.orig.some(o => o.type === 'image')) { const k = Math.max(Math.abs(sx), Math.abs(sy)); sx = Math.sign(sx || 1) * k; sy = Math.sign(sy || 1) * k; }
    if (h === 'n' || h === 's') sx = 1; if (h === 'e' || h === 'w') sy = 1;
    const ax = h.includes('w') ? b0.x + b0.w : b0.x, ay = h.includes('n') ? b0.y + b0.h : b0.y;
    const tx = x => ax + (x - ax) * sx, ty = y => ay + (y - ay) * sy;
    st.orig.forEach(o => {
      const s = D.get(o.id); if (!s) return;
      if (o.type === 'draw' || isLinear(o)) {
        s.x = tx(o.x); s.y = ty(o.y); s.pts = o.pts.map(p => ({ ...p, x: p.x * sx, y: p.y * sy }));
        if (o.type === 'draw') { const bb = bboxOf(s.pts); s.pts = s.pts.map(p => ({ ...p, x: p.x - bb.x, y: p.y - bb.y })); s.x += bb.x; s.y += bb.y; }
      } else {
        const nx = tx(o.x), ny = ty(o.y), nx2 = tx(o.x + o.w), ny2 = ty(o.y + o.h);
        s.x = Math.min(nx, nx2); s.y = Math.min(ny, ny2); s.w = Math.max(4, Math.abs(nx2 - nx)); s.h = Math.max(4, Math.abs(ny2 - ny));
      }
      s._v++;
    });
    Embeds.place(); R.dirty();
  },
  eraseAt(wp) {
    const tol = 8 / D.cam.z;
    D.shapes.forEach(s => { if (!s.locked && !this.st.hit.has(s.id) && s.type !== 'frame' && hit(s, wp, tol)) { this.st.hit.add(s.id); s._fade = true; s.style.opacity0 = s.style.opacity; s.hidden = false; } });
    D.shapes.forEach(s => { if (s._fade) s.style.opacity = .25; });
  },
  snapPt(p) { if (!LS.get('snapGrid', false)) return p; const g = 24; return { x: Math.round(p.x / g) * g, y: Math.round(p.y / g) * g }; },
  handleAt(sp) {
    const sel = D.selected(); if (!sel.length || this.tool !== 'select') return null;
    const hs = selHandles(sel);
    for (const h of hs) if (dist(sp, h.p) <= (h.r || 7) + 3) return h;
    return null;
  },
  dbl(e) {
    if (this.tool !== 'select') return;
    const wp = R.toWorld(this.pt(e)); const s = shapeAt(wp);
    if (!s) { const t = D.add({ type: 'text', x: wp.x, y: wp.y - (FS[D.style.fs] || 24) * .7, w: 20, h: (FS[D.style.fs] || 24) * 1.35, text: '', autoW: true }); D.select([t.id]); this.startEdit(t.id); return; }
    if (s.locked) return;
    if (s.type === 'applet') { Embeds.interact(s.id); return; }
    if (s.type === 'image' || s.type === 'video' || s.type === 'draw') return;
    D.select([s.id]); this.startEdit(s.id);
  },
  wheel(e) {
    if (e.target.closest('.panel')) return;
    e.preventDefault();
    const sp = this.pt(e);
    const zoomMode = e.ctrlKey || e.metaKey || LS.get('wheelZoom', false) && !e.shiftKey && e.deltaX === 0 && Math.abs(e.deltaY) >= 40;
    if (zoomMode) {
      const f = Math.exp(-e.deltaY * (e.ctrlKey && Math.abs(e.deltaY) < 40 ? .012 : .0022));
      zoomAt(sp, D.cam.z * f);
    } else {
      const k = e.deltaMode === 1 ? 20 : 1;
      D.cam.x -= (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * k / D.cam.z; D.cam.y -= (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * k / D.cam.z;
    }
    R.dirty();
  },
  key(e) {
    const tgt = e.target; const typing = tgt.closest?.('input,textarea,[contenteditable=true]');
    if (this.editing && e.key === 'Escape') { this.endEdit(); e.preventDefault(); return; }
    if (typing) { if (tgt.id === 'editor' && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { this.endEdit(); } return; }
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (e.code === 'Space' && !e.repeat) { this.space = true; $('#stage').style.cursor = 'grab'; e.preventDefault(); return; }
    if (mod && k === 'z') { e.shiftKey ? H.redo() : H.undo(); e.preventDefault(); return; }
    if (mod && k === 'y') { H.redo(); e.preventDefault(); return; }
    if (mod && k === 'k' || (!mod && e.key === '/')) { AI.openBar(); e.preventDefault(); return; }
    if (mod && k === 'a') { D.select(D.shapes.filter(s => !s.locked && !(s.parent && false)).map(s => s.id)); e.preventDefault(); return; }
    if (mod && k === 'd') { const d = duplicate(D.selected(), { x: 24, y: 24 }); D.select(d.map(s => s.id)); H.commit(); e.preventDefault(); return; }
    if (mod && k === 'c') { Clip.copy(); e.preventDefault(); return; }
    if (mod && k === 'x') { Clip.copy(); D.remove([...D.sel]); H.commit(); e.preventDefault(); return; }
    if (mod && k === 'g') { e.shiftKey ? ungroup() : group(); e.preventDefault(); return; }
    if (mod && k === 'l') { toggleLock(); e.preventDefault(); return; }
    if (mod && k === 's') { Save.now(); UI.toast('Saved'); e.preventDefault(); return; }
    if (mod && k === 'e') { Exporter.png(); e.preventDefault(); return; }
    if (mod && (k === '=' || k === '+')) { zoomAt({ x: R.W / 2, y: R.H / 2 }, D.cam.z * 1.25); e.preventDefault(); return; }
    if (mod && k === '-') { zoomAt({ x: R.W / 2, y: R.H / 2 }, D.cam.z / 1.25); e.preventDefault(); return; }
    if (mod && k === '0') { zoomAt({ x: R.W / 2, y: R.H / 2 }, 1); e.preventDefault(); return; }
    if (mod && k === ']') { order(e.shiftKey ? 'front' : 'forward'); e.preventDefault(); return; }
    if (mod && k === '[') { order(e.shiftKey ? 'back' : 'backward'); e.preventDefault(); return; }
    if (mod) return;
    if (e.key === 'Escape') { if (Embeds.live) Embeds.interact(null); D.select([]); this.set('select'); UI.closeMenus(); AI.closeBar(); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { if (D.sel.size) { D.remove([...D.sel]); H.commit(); } e.preventDefault(); return; }
    if (e.key === 'Enter' && D.sel.size === 1) { const s = D.selected()[0]; if (s.type === 'applet') Embeds.interact(s.id); else if (!['image', 'draw', 'video'].includes(s.type)) this.startEdit(s.id); e.preventDefault(); return; }
    if (e.key.startsWith('Arrow') && D.sel.size) {
      const d = e.shiftKey ? 10 : 1, dx = e.key === 'ArrowLeft' ? -d : e.key === 'ArrowRight' ? d : 0, dy = e.key === 'ArrowUp' ? -d : e.key === 'ArrowDown' ? d : 0;
      dragSet().forEach(s => { s.x += dx; s.y += dy; s._v++; }); D.changed([]); clearTimeout(this._nt); this._nt = setTimeout(() => H.commit(), 400); e.preventDefault(); return;
    }
    if (e.shiftKey && e.key === '!') { zoomFit(); return; }
    if (e.shiftKey && e.key === '@') { zoomFit(true); return; }
    if (e.key === 'q') { this.locked = !this.locked; UI.toast(this.locked ? 'Tool lock on' : 'Tool lock off'); UI.toolbar(); return; }
    if (e.key === 'g' && !e.shiftKey) { R.grid = !R.grid; LS.set('grid', R.grid); R.dirty(); return; }
    if (e.key === 'o') { this.set('geo', { geo: 'ellipse' }); return; }
    if (e.key === 'd') { this.set('geo', { geo: 'diamond' }); return; }
    if (e.key === 'r') { this.set('geo', { geo: 'rect' }); return; }
    const t = TOOLS.find(t => t.k === k); if (t) { this.set(t.id); return; }
  },
  // ----- text editing -----
  editorInit() {
    const ed = $('#editor');
    ed.addEventListener('input', () => this.editSync());
    ed.addEventListener('paste', e => { e.preventDefault(); const t = e.clipboardData.getData('text/plain'); document.execCommand('insertText', false, t); });
    ed.addEventListener('blur', () => setTimeout(() => { if (this.editing && document.activeElement !== ed) this.endEdit(); }, 120));
    ed.addEventListener('pointerdown', e => e.stopPropagation());
  },
  startEdit(id) {
    const s = D.get(id); if (!s) return;
    this.editing = id; const ed = $('#editor');
    ed.hidden = false; ed.innerText = s.type === 'frame' ? (s.name || '') : (s.text || '');
    this.editPlace();
    const focus = () => { if (this.editing !== id) return; ed.focus(); const r = document.createRange(); r.selectNodeContents(ed); const sl = getSelection(); sl.removeAllRanges(); sl.addRange(r); };
    focus(); setTimeout(() => { if (this.editing === id && document.activeElement !== ed) focus(); }, 0); // the press that started editing can steal focus
    R.dirty();
  },
  editPlace() {
    const s = D.get(this.editing); if (!s) return; const ed = $('#editor'), z = D.cam.z;
    const size = s.type === 'frame' ? 13 : isLinear(s) ? (FS[s.style.fs] || 24) * .8 : (FS[s.style.fs] || 24);
    const font = s.type === 'frame' ? FONTS.sans : FONTS[s.style.font] || FONTS.hand;
    Object.assign(ed.style, { fontFamily: font, fontSize: size + 'px', lineHeight: 1.35, color: s.type === 'sticky' ? '#1d1d20' : s.type === 'frame' ? cssVar('--mut') : col(s.style.color), textAlign: s.style.align === 'start' ? 'left' : s.style.align === 'end' ? 'right' : 'center', display: 'block', padding: '0', transform: `scale(${z})`, background: 'transparent', minHeight: '' });
    let box;
    if (s.type === 'text') { ed.style.textAlign = s.style.align === 'middle' ? 'left' : ed.style.textAlign; box = { x: s.x, y: s.y, w: s.autoW ? null : s.w }; }
    else if (s.type === 'frame') { box = { x: s.x, y: s.y - 22 / z, w: 300 / z }; ed.style.transform = 'none'; ed.style.fontSize = '13px'; }
    else if (isLinear(s)) { const m = labelPos(s); box = { x: m.x - 130, y: m.y - size * .7, w: 260 }; ed.style.background = cssVar('--bg'); }
    else { const pad = s.type === 'sticky' ? 16 : 12; box = { x: s.x + pad, y: s.y + pad, w: s.w - pad * 2, h: s.h - pad * 2 }; ed.style.display = 'flex'; ed.style.flexDirection = 'column'; ed.style.justifyContent = 'center'; ed.style.minHeight = box.h + 'px'; }
    const sp = R.toScreen(box);
    ed.style.left = sp.x + 'px'; ed.style.top = sp.y + 'px';
    ed.style.width = box.w != null ? box.w + 'px' : 'auto';
    if (s.type === 'frame') ed.style.width = '300px';
    if (s.rot && isBox(s)) ed.style.transform += ` rotate(${s.rot}rad)`;
  },
  editSync() {
    const s = D.get(this.editing); if (!s) return; const ed = $('#editor');
    if (s.type === 'text') {
      const t = ed.innerText.replace(/\n$/, '');
      const size = FS[s.style.fs] || 24, L = R.lines(t || ' ', FONTS[s.style.font], size, s.autoW ? null : s.w);
      if (s.autoW) s.w = Math.max(20, L.width + 4); s.h = Math.max(size * 1.35, L.lines.length * L.lh); s._v++; R.dirty();
    }
    if (s.type === 'sticky') { const t = ed.innerText; const size = FS[s.style.fs] || 24, L = R.lines(t || ' ', FONTS[s.style.font], size, s.w - 32); const need = L.lines.length * L.lh + 32; if (need > s.h) { s.h = need; s._v++; R.dirty(); this.editPlace(); } }
  },
  endEdit() {
    const id = this.editing; if (!id) return; const s = D.get(id); const ed = $('#editor');
    this.editing = null; ed.hidden = true;
    if (s) {
      const t = ed.innerText.replace(/\n+$/, '');
      if (s.type === 'frame') s.name = t || 'Frame'; else s.text = t;
      if (s.type === 'text') { this.editingId = null; if (!t.trim()) { D.remove([id]); H.commit(); return; } const size = FS[s.style.fs] || 24, L = R.lines(t, FONTS[s.style.font], size, s.autoW ? null : s.w); if (s.autoW) s.w = L.width + 4; s.h = L.lines.length * L.lh; }
      s._v++; D.changed([id]); H.commit(); LiveRender.kick();
    }
    getSelection()?.removeAllRanges(); R.dirty();
  },
  // ----- overlay drawing (screen space) -----
  drawOverlay(ctx) {
    const z = D.cam.z, st = this.st, acc = cssVar('--acc') || '#4f8cff';
    if (this.editing) this.editPlace();
    // hover outline
    if (this.hover && this.tool === 'select' && !st && !D.sel.has(this.hover)) { const s = D.get(this.hover); if (s) outlineShape(ctx, s, acc, 1.2, .55); }
    // drop target frame
    if (st?.k === 'move' && st.dropFrame) outlineShape(ctx, st.dropFrame, acc, 2, .9);
    // selection
    const sel = D.selected();
    if (sel.length && this.tool === 'select' && !(st?.k === 'move' && st.moved && sel.length > 10)) {
      sel.forEach(s => outlineShape(ctx, s, acc, sel.length > 1 ? 1 : 1.5, sel.length > 1 ? .6 : 1));
      const hs = selHandles(sel); const b = selBounds();
      if (sel.length > 1 || !isLinear(sel[0])) {
        const corners = selCorners(sel);
        ctx.strokeStyle = acc; ctx.lineWidth = 1.2; ctx.beginPath(); corners.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.closePath(); ctx.stroke();
      }
      hs.forEach(h => {
        ctx.beginPath();
        if (h.k === 'rot') { ctx.arc(h.p.x, h.p.y, 6, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = acc; ctx.lineWidth = 1.5; ctx.stroke(); return; }
        if (h.k === 'bend') { ctx.arc(h.p.x, h.p.y, 5, 0, 7); ctx.fillStyle = acc; ctx.fill(); return; }
        if (h.k === 'lp') { ctx.arc(h.p.x, h.p.y, 6, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = acc; ctx.lineWidth = 2; ctx.stroke(); return; }
        ctx.rect(h.p.x - 4.5, h.p.y - 4.5, 9, 9); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = acc; ctx.lineWidth = 1.5; ctx.stroke();
      });
      if (st?.k === 'resize' || st?.k === 'rotate') { const s0 = sel[0]; const sb = R.toScreen({ x: b.x + b.w / 2, y: b.y + b.h }); ctx.font = '12px Inter'; ctx.fillStyle = acc; const t = st.k === 'rotate' ? Math.round(((s0.rot || 0) * 180 / Math.PI) % 360) + '°' : `${Math.round(b.w)} × ${Math.round(b.h)}`; ctx.fillText(t, sb.x - ctx.measureText(t).width / 2, sb.y + 22); }
    }
    // marquee
    if (st?.k === 'marquee') { const a = R.toScreen(st.a), b = R.toScreen(st.b); ctx.fillStyle = acc + '22'; ctx.strokeStyle = acc; ctx.lineWidth = 1; ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y); ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y); }
    // snapping guides
    ctx.strokeStyle = '#ff4fa3'; ctx.lineWidth = 1;
    this.guides.forEach(g => { ctx.beginPath(); if (g.x != null) { const a = R.toScreen({ x: g.x, y: g.y0 }), b = R.toScreen({ x: g.x, y: g.y1 }); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); } else { const a = R.toScreen({ x: g.x0, y: g.y }), b = R.toScreen({ x: g.x1, y: g.y }); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); } ctx.stroke(); });
    // in-progress previews (world space)
    ctx.save(); ctx.setTransform(R.dpr * z, 0, 0, R.dpr * z, R.dpr * D.cam.x * z, R.dpr * D.cam.y * z);
    if (st?.k === 'draw') { const fake = { id: 'tmp', type: 'draw', x: 0, y: 0, pts: st.pts, hl: st.hl, style: D.style, _v: Math.random() }; R.drawShape(ctx, fake); }
    if (st?.k === 'create') {
      let r = rectOf(st.a, st.b); if (st.shift) { const m = Math.max(r.w, r.h); r = { ...r, w: m, h: m }; }
      const fake = { id: 'tmp', type: st.type === 'geo' ? 'geo' : st.type, geo: D.style.geo, ...r, style: D.style, text: '', name: 'Frame' };
      if (st.type === 'frame') { ctx.strokeStyle = acc; ctx.lineWidth = 1 / z; ctx.strokeRect(r.x, r.y, r.w, r.h); } else R.drawShape(ctx, fake);
    }
    if (st?.k === 'line') {
      const fake = { id: 'tmp', type: st.type, x: st.a.x, y: st.a.y, pts: [{ x: 0, y: 0 }, { x: st.b.x - st.a.x, y: st.b.y - st.a.y }], start: st.startBind, end: st.endT ? bindFor(st.endT, st.b) : null, style: D.style };
      R.drawShape(ctx, fake);
    }
    ctx.restore();
    if (st?.k === 'line' && st.endT) outlineShape(ctx, st.endT, acc, 2, .8);
    if (st?.k === 'lpt' && st.tgt) outlineShape(ctx, st.tgt, acc, 2, .8);
    // eraser trail
    if (st?.k === 'erase' && st.trail.length > 1) { ctx.strokeStyle = DARK ? '#ffffff55' : '#00000033'; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.beginPath(); st.trail.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke(); }
    // laser
    const now = performance.now(); this.laser = this.laser.filter(l => now - l.t < 900);
    if (this.laser.length > 1) {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (let i = 1; i < this.laser.length; i++) { const a = this.laser[i - 1], b = this.laser[i]; const age = (now - b.t) / 900; if (b.t - a.t > 120) continue; ctx.strokeStyle = `rgba(255,70,70,${1 - age})`; ctx.lineWidth = 5 * (1 - age) + 1; ctx.beginPath(); ctx.moveTo(a.p.x, a.p.y); ctx.lineTo(b.p.x, b.p.y); ctx.stroke(); }
      R.dirty();
    }
  },
};
function cursorFor(h) { return { n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', ne: 'nesw-resize', sw: 'nesw-resize', nw: 'nwse-resize', se: 'nwse-resize' }[h] || 'default'; }
const rectOf = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) });
function snapAngle(a, p) { const ang = Math.round(Math.atan2(p.y - a.y, p.x - a.x) / (Math.PI / 12)) * (Math.PI / 12), d = dist(a, p); return { x: a.x + Math.cos(ang) * d, y: a.y + Math.sin(ang) * d }; }
function bindFor(t, p, precise = false) {
  const q = local(t, p);
  return { bind: t.id, nx: precise ? clamp((q.x - t.x) / t.w, 0, 1) : .5, ny: precise ? clamp((q.y - t.y) / t.h, 0, 1) : .5, precise };
}
function zoomAt(sp, z) { z = clamp(z, .04, 16); const w = R.toWorld(sp); D.cam = { x: sp.x / z - w.x, y: sp.y / z - w.y, z }; R.dirty(); }
function zoomTo(b, pad = 80, maxZ = 2, animate = true) {
  if (!b) return;
  const z = clamp(Math.min((R.W - pad * 2) / Math.max(b.w, 1), (R.H - pad * 2) / Math.max(b.h, 1)), .04, maxZ);
  const target = { x: R.W / 2 / z - (b.x + b.w / 2), y: R.H / 2 / z - (b.y + b.h / 2), z };
  if (!animate) { D.cam = target; R.dirty(); return; }
  const c0 = { ...D.cam }, t0 = performance.now();
  const step = () => { const t = Math.min(1, (performance.now() - t0) / 380), e = 1 - (1 - t) ** 3; const z = c0.z * Math.pow(target.z / c0.z, e); const cx = lerp(R.W / 2 / c0.z - c0.x, R.W / 2 / target.z - target.x, e), cy = lerp(R.H / 2 / c0.z - c0.y, R.H / 2 / target.z - target.y, e); D.cam = { x: R.W / 2 / z - cx, y: R.H / 2 / z - cy, z }; R.dirty(); if (t < 1) requestAnimationFrame(step); };
  step();
}
function zoomFit(sel = false) { const list = sel ? D.selected() : D.shapes; zoomTo(unionB(list.map(bounds)), 80, sel ? 4 : 1); }
// selection geometry
function selBounds() { return unionB(D.selected().map(bounds)); }
function selCorners(sel) {
  if (sel.length === 1 && isBox(sel[0]) && sel[0].rot) return outline({ ...sel[0], type: 'box' }).map(p => R.toScreen(p));
  const b = selBounds(); return [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }].map(p => R.toScreen(p));
}
function selHandles(sel) {
  const out = [];
  if (sel.length === 1 && isLinear(sel[0])) {
    const s = sel[0], [a, b] = linePts(s);
    out.push({ k: 'lp', id: s.id, end: false, p: R.toScreen(a) }, { k: 'lp', id: s.id, end: true, p: R.toScreen(b) });
    const m = s.bend ? qPt(a, bendCtrl(a, b, s.bend), b, .5) : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    out.push({ k: 'bend', id: s.id, p: R.toScreen(m), r: 5 }); return out;
  }
  if (sel.some(s => s.locked)) return out;
  const c = selCorners(sel); const [nw, ne, se, swc] = c;
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const sb = { w: dist(nw, ne), h: dist(nw, swc) };
  [['nw', nw], ['ne', ne], ['se', se], ['sw', swc]].forEach(([h, p]) => out.push({ k: 'size', h, p }));
  if (sb.w > 36) { out.push({ k: 'size', h: 'n', p: mid(nw, ne) }, { k: 'size', h: 's', p: mid(swc, se) }); }
  if (sb.h > 36) { out.push({ k: 'size', h: 'e', p: mid(ne, se) }, { k: 'size', h: 'w', p: mid(nw, swc) }); }
  const top = mid(nw, ne), ang = Math.atan2(ne.y - nw.y, ne.x - nw.x) - Math.PI / 2;
  out.push({ k: 'rot', p: { x: top.x + Math.cos(ang) * 22, y: top.y + Math.sin(ang) * 22 } });
  return out;
}
function outlineShape(ctx, s, color, w, alpha) {
  ctx.save(); ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = w;
  if (isLinear(s)) { const pl = linePolyline(s).map(p => R.toScreen(p)); ctx.beginPath(); pl.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke(); }
  else if (s.type === 'draw') { const b = bounds(s), a = R.toScreen(b); ctx.strokeRect(a.x, a.y, b.w * D.cam.z, b.h * D.cam.z); }
  else { const o = (s.type === 'geo' ? outline(s) : outline({ ...s, type: 'box' })).map(p => R.toScreen(p)); ctx.beginPath(); o.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.closePath(); ctx.stroke(); }
  ctx.restore();
}
// set of shapes that move together with the selection (frame children, bound labels)
function dragSet() {
  const ids = new Set(D.sel);
  D.selected().forEach(s => { if (s.type === 'frame') childrenOf(s).forEach(c => ids.add(c.id)); });
  return [...ids].map(i => D.get(i)).filter(Boolean);
}
function adoptInto(f) { D.shapes.forEach(s => { if (s.id !== f.id && s.type !== 'frame' && !s.parent && bInB(bounds(s), f)) s.parent = f.id; }); }
function snapMove(orig, dx, dy) {
  const th = 6 / D.cam.z; const moving = new Set(orig.map(o => o.id));
  const b0 = unionB(orig.map(o => bounds(o))); if (!b0) return { dx: 0, dy: 0, g: [] };
  const b = { ...b0, x: b0.x + dx, y: b0.y + dy };
  const vb = R.view(); const others = D.shapes.filter(s => !moving.has(s.id) && !isLinear(s)).map(bounds).filter(o => bHit(o, vb));
  const xs = [b.x, b.x + b.w / 2, b.x + b.w], ys = [b.y, b.y + b.h / 2, b.y + b.h];
  let bx = null, by = null;
  others.forEach(o => {
    [o.x, o.x + o.w / 2, o.x + o.w].forEach(ox => xs.forEach(x => { const d = ox - x; if (Math.abs(d) < th && (!bx || Math.abs(d) < Math.abs(bx.d))) bx = { d, x: ox, o }; }));
    [o.y, o.y + o.h / 2, o.y + o.h].forEach(oy => ys.forEach(y => { const d = oy - y; if (Math.abs(d) < th && (!by || Math.abs(d) < Math.abs(by.d))) by = { d, y: oy, o }; }));
  });
  const g = [];
  if (bx) g.push({ x: bx.x, y0: Math.min(b.y, bx.o.y) - 10, y1: Math.max(b.y + b.h, bx.o.y + bx.o.h) + 10 });
  if (by) g.push({ y: by.y, x0: Math.min(b.x, by.o.x) - 10, x1: Math.max(b.x + b.w, by.o.x + by.o.w) + 10 });
  return { dx: bx?.d || 0, dy: by?.d || 0, g };
}
// ----- commands -----
function duplicate(list, off) {
  const map = new Map(); const out = [];
  const all = [...list]; list.forEach(s => { if (s.type === 'frame') childrenOf(s).forEach(c => !all.includes(c) && all.push(c)); });
  const gmap = new Map();
  all.forEach(s => { const c = strip(s); c.id = uid(); map.set(s.id, c.id); c.x += off.x; c.y += off.y; if (c.group) { if (!gmap.has(c.group)) gmap.set(c.group, uid()); c.group = gmap.get(c.group); } out.push(c); });
  out.forEach(c => { if (c.parent && map.has(c.parent)) c.parent = map.get(c.parent); if (c.start?.bind && map.has(c.start.bind)) c.start.bind = map.get(c.start.bind); if (c.end?.bind && map.has(c.end.bind)) c.end.bind = map.get(c.end.bind); });
  out.forEach(c => D.add(c, { under: c.type === 'frame' }));
  Embeds.sync(); return out.map(c => D.get(c.id));
}
function group() { const sel = D.selected(); if (sel.length < 2) return; const g = uid(); sel.forEach(s => s.group = g); D.changed([]); H.commit(); UI.toast('Grouped'); }
function ungroup() { D.selected().forEach(s => delete s.group); D.changed([]); H.commit(); }
function toggleLock() { const sel = D.selected(); const v = !sel.every(s => s.locked); sel.forEach(s => s.locked = v); D.changed([]); H.commit(); UI.toast(v ? 'Locked' : 'Unlocked'); }
function order(kind) {
  const ids = new Set(D.sel); if (!ids.size) return;
  const sel = D.shapes.filter(s => ids.has(s.id)), rest = D.shapes.filter(s => !ids.has(s.id));
  if (kind === 'front') D.shapes = [...rest, ...sel];
  else if (kind === 'back') { const fr = rest.filter(s => s.type === 'frame'); D.shapes = [...fr, ...sel, ...rest.filter(s => s.type !== 'frame')]; }
  else {
    const arr = D.shapes; const idx = arr.map((s, i) => ids.has(s.id) ? i : -1).filter(i => i >= 0);
    if (kind === 'forward') for (let k = idx.length - 1; k >= 0; k--) { const i = idx[k]; if (i < arr.length - 1 && !ids.has(arr[i + 1].id)) [arr[i], arr[i + 1]] = [arr[i + 1], arr[i]]; }
    else for (const i of idx) if (i > 0 && !ids.has(arr[i - 1].id)) [arr[i], arr[i - 1]] = [arr[i - 1], arr[i]];
  }
  D.changed([]); H.commit();
}
function align(kind) {
  const sel = D.selected(); if (sel.length < 2) return; const b = selBounds();
  sel.forEach(s => { const sb = bounds(s); let dx = 0, dy = 0;
    if (kind === 'left') dx = b.x - sb.x; if (kind === 'right') dx = b.x + b.w - sb.x - sb.w; if (kind === 'cx') dx = b.x + b.w / 2 - sb.x - sb.w / 2;
    if (kind === 'top') dy = b.y - sb.y; if (kind === 'bottom') dy = b.y + b.h - sb.y - sb.h; if (kind === 'cy') dy = b.y + b.h / 2 - sb.y - sb.h / 2;
    s.x += dx; s.y += dy; s._v++; });
  D.changed([]); H.commit();
}
function distribute(axis) {
  const sel = D.selected(); if (sel.length < 3) return;
  const k = axis === 'h' ? 'x' : 'y', kk = axis === 'h' ? 'w' : 'h';
  const arr = sel.map(s => ({ s, b: bounds(s) })).sort((a, b) => a.b[k] - b.b[k]);
  const total = arr.reduce((t, a) => t + a.b[kk], 0), span = arr[arr.length - 1].b[k] + arr[arr.length - 1].b[kk] - arr[0].b[k];
  const gap = (span - total) / (arr.length - 1); let cur = arr[0].b[k];
  arr.forEach(a => { const d = cur - a.b[k]; a.s[k] += d; a.s._v++; cur += a.b[kk] + gap; });
  D.changed([]); H.commit();
}
// ----- clipboard -----
const Clip = {
  buf: null,
  copy() {
    const sel = dragSet(); if (!sel.length) return;
    const shapes = sel.map(strip); const assets = {};
    shapes.forEach(s => { if (s.asset) assets[s.asset] = D.assets.get(s.asset)?.src; });
    this.buf = { shapes, assets };
    const txt = 'panno:' + JSON.stringify({ shapes, assets: Object.keys(assets).length < 3 ? assets : {} });
    navigator.clipboard?.writeText(txt).catch(() => {});
    UI.toast(`Copied ${sel.length}`);
  },
  pasteShapes(data, at) {
    for (const [k, v] of Object.entries(data.assets || {})) if (v && !D.assets.has(k)) Assets.put(k, v);
    const b = unionB(data.shapes.map(s => bounds({ ...s, pts: s.pts || [] })));
    const off = at && b ? { x: at.x - b.x - b.w / 2, y: at.y - b.y - b.h / 2 } : { x: 24, y: 24 };
    const out = duplicate(data.shapes.map(s => ({ ...s })), off);
    // duplicate() adds copies; pasted inputs were plain objects so remap is done there
    D.select(out.filter(s => !s.parent || !out.find(o => o.id === s.parent)).map(s => s.id)); H.commit();
  },
  async onPaste(e) {
    if (e.target.closest?.('input,textarea,[contenteditable=true]')) return;
    e.preventDefault();
    const at = Tools.wmouse; const dt = e.clipboardData;
    const files = [...(dt?.files || [])];
    if (files.length) { for (const f of files) await addFile(f, at); return; }
    const t = dt?.getData('text/plain') || '';
    if (/^(panno|muse-board):/.test(t)) { try { const d = JSON.parse(t.slice(t.indexOf(':') + 1)); if (!Object.keys(d.assets || {}).length && this.buf) d.assets = this.buf.assets; this.pasteShapes(d, at); } catch {} return; }
    if (this.buf && !t) { this.pasteShapes(this.buf, at); return; }
    if (/^https?:\/\/\S+\.(png|jpe?g|gif|webp|avif|svg)(\?\S*)?$/i.test(t.trim())) { await addImageURL(t.trim(), at); return; }
    if (t.trim()) {
      const html = dt.getData('text/html');
      if (/^\s*<(!doctype|html)/i.test(t)) { Applets.create({ html: t, at, name: 'Pasted app' }); return; }
      const s = D.add({ type: 'text', x: at.x, y: at.y, w: 20, h: 20, text: t.slice(0, 5000), autoW: t.length < 80 });
      if (!s.autoW) s.w = 420;
      const L = R.lines(s.text, FONTS[s.style.font], FS[s.style.fs], s.autoW ? null : s.w); if (s.autoW) s.w = L.width + 4; s.h = L.lines.length * L.lh; s._v++;
      D.select([s.id]); H.commit();
    }
  }
};
async function addFile(f, at) {
  if (/\.(json|muse|panno)$/i.test(f.name)) { try { const d = JSON.parse(await f.text()); if (d.shapes || d.pages) await Pages.importDoc(d); } catch { UI.toast('Could not read that file', true); } return; }
  if (f.type.startsWith('image/')) { const src = await blobToDataURL(f); return placeImage(src, at); }
  if (f.type.startsWith('video/')) { const src = await blobToDataURL(f); const id = Assets.put(null, src); const s = D.add({ type: 'video', x: at.x - 240, y: at.y - 135, w: 480, h: 270, asset: id }); Embeds.sync(); D.select([s.id]); H.commit(); }
}
async function addImageURL(url, at) {
  try { const b = await (await fetch(url)).blob(); return placeImage(await blobToDataURL(b), at); }
  catch { UI.toast('That image blocks copying; try saving it first', true); }
}
async function placeImage(src, at, opts = {}) {
  const { w, h } = await imgSize(src); const id = Assets.put(null, src);
  const max = opts.max || 520 / Math.max(D.cam.z, .25), k = Math.min(1, max / Math.max(w, h));
  const s = D.add({ type: 'image', x: (at?.x ?? 0) - w * k / 2, y: (at?.y ?? 0) - h * k / 2, w: w * k, h: h * k, asset: id, prompt: opts.prompt, source: opts.source });
  const f = frameAt(bounds(s)); if (f) s.parent = f.id;
  D.select([s.id]); H.commit(); return s;
}
