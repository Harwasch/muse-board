// ===== renderer =====
const R = {
  cv: null, ctx: null, W: 0, H: 0, dpr: 1, _d: true, grid: LS.get('grid', true),
  overlays: [], // functions(ctx) drawn in screen space each frame
  textCache: new Map(),
  init() {
    this.cv = $('#cv'); this.ctx = this.cv.getContext('2d');
    const rs = () => { this.dpr = Math.min(2.5, devicePixelRatio || 1); this.W = innerWidth; this.H = innerHeight; this.cv.width = this.W * this.dpr; this.cv.height = this.H * this.dpr; this.dirty(); };
    addEventListener('resize', rs); rs();
    document.fonts?.ready.then(() => { this.textCache.clear(); this.dirty(); });
    const loop = () => { if (this._d) { this._d = false; this.draw(); } requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  },
  dirty() { this._d = true; },
  toScreen(p) { const c = D.cam; return { x: (p.x + c.x) * c.z, y: (p.y + c.y) * c.z }; },
  toWorld(p) { const c = D.cam; return { x: p.x / c.z - c.x, y: p.y / c.z - c.y }; },
  view() { const a = this.toWorld({ x: 0, y: 0 }), b = this.toWorld({ x: this.W, y: this.H }); return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }; },
  draw() {
    const { ctx, dpr } = this, c = D.cam;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = cssVar('--bg') || '#111214'; ctx.fillRect(0, 0, this.W, this.H);
    if (this.grid) this.drawGrid();
    ctx.setTransform(dpr * c.z, 0, 0, dpr * c.z, dpr * c.x * c.z, dpr * c.y * c.z);
    const vb = this.view();
    for (const s of D.shapes) {
      if (s.parent && D.get(s.parent)) continue;
      if (!bHit(bounds(s), { x: vb.x - 50, y: vb.y - 50, w: vb.w + 100, h: vb.h + 100 })) continue;
      if (s.type === 'frame') this.drawFrame(s, vb); else this.drawShape(ctx, s);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    Tools.drawOverlay?.(ctx);
    this.overlays.forEach(f => { try { f(ctx); } catch (e) { console.warn(e); } });
    Embeds.place();
    SelBar.place();
    UI.zoomLabel?.();
  },
  drawGrid() {
    const { ctx } = this, c = D.cam; let step = 24;
    while (step * c.z < 14) step *= 4;
    const s = step * c.z, ox = ((c.x * c.z) % s + s) % s, oy = ((c.y * c.z) % s + s) % s;
    ctx.fillStyle = cssVar('--grid') || '#2a2c31';
    const r = Math.max(.8, Math.min(1.4, c.z));
    for (let x = ox; x < this.W; x += s) for (let y = oy; y < this.H; y += s) { ctx.fillRect(x - r / 2, y - r / 2, r, r); }
  },
  drawFrame(f, vb) {
    const ctx = this.ctx;
    ctx.save(); ctx.globalAlpha = f.style.opacity ?? 1;
    const bg = f.style.fill === 'none' || !f.style.fill ? (DARK ? '#1a1b1f' : '#ffffff') : fillCol(f.style.color, 'semi');
    ctx.fillStyle = bg; ctx.strokeStyle = DARK ? '#3a3c44' : '#d4d6dc'; ctx.lineWidth = 1 / D.cam.z;
    rr(ctx, f.x, f.y, f.w, f.h, 6); ctx.fill(); ctx.stroke();
    ctx.save(); rr(ctx, f.x, f.y, f.w, f.h, 6); ctx.clip();
    for (const s of D.shapes) if (s.parent === f.id) this.drawShape(ctx, s);
    ctx.restore();
    const fz = 13 / D.cam.z; ctx.font = `500 ${fz}px Inter, sans-serif`; ctx.fillStyle = cssVar('--mut'); ctx.textBaseline = 'bottom';
    if (Tools.editing !== f.id) ctx.fillText(f.name || 'Frame', f.x + 2 / D.cam.z, f.y - 5 / D.cam.z);
    ctx.restore();
  },
  drawShape(ctx, s) {
    if (s.hidden) return;
    ctx.save(); ctx.globalAlpha = s.style.opacity ?? 1;
    if (s.rot && isBox(s)) { const c = center(s); ctx.translate(c.x, c.y); ctx.rotate(s.rot); ctx.translate(-c.x, -c.y); }
    try { (DRAW[s.type] || DRAW.geo)(ctx, s); } catch (e) { console.warn('draw', s.type, e); }
    ctx.restore();
  },
  // text layout with caching
  lines(text, font, size, maxW) {
    const key = font + size + '|' + maxW + '|' + text;
    let v = this.textCache.get(key); if (v) return v;
    const ctx = this.ctx; ctx.save(); ctx.font = `${size}px ${font}`;
    const out = [];
    for (const para of String(text).split('\n')) {
      if (maxW == null) { out.push(para); continue; }
      const words = para.split(/(\s+)/); let line = '';
      for (const w of words) {
        const t = line + w;
        if (ctx.measureText(t).width > maxW && line.trim()) { out.push(line.trimEnd()); line = w.trimStart(); }
        else line = t;
        // hard-break very long words
        while (ctx.measureText(line).width > maxW && line.length > 1) { let k = line.length - 1; while (k > 1 && ctx.measureText(line.slice(0, k)).width > maxW) k--; out.push(line.slice(0, k)); line = line.slice(k); }
      }
      out.push(line);
    }
    const width = Math.max(0, ...out.map(l => ctx.measureText(l).width));
    ctx.restore(); v = { lines: out, width, lh: size * 1.35 };
    if (this.textCache.size > 2000) this.textCache.clear();
    this.textCache.set(key, v); return v;
  },
  text(ctx, s, box, opts = {}) {
    if (!s.text || Tools.editing === s.id) return;
    const size = opts.size || FS[s.style.fs] || 24, font = FONTS[s.style.font] || FONTS.hand;
    const pad = opts.pad ?? 12; const maxW = Math.max(10, box.w - pad * 2);
    const L = this.lines(s.text, font, size, opts.wrap === false ? null : maxW);
    ctx.font = `${opts.weight || ''} ${size}px ${font}`; ctx.fillStyle = opts.color || col(s.style.color);
    ctx.textBaseline = 'middle';
    const th = L.lines.length * L.lh;
    let y0 = opts.valign === 'top' ? box.y + pad + L.lh / 2 : box.y + box.h / 2 - th / 2 + L.lh / 2;
    const al = s.style.align || 'middle';
    L.lines.forEach((ln, i) => {
      const w = ctx.measureText(ln).width;
      const x = al === 'start' ? box.x + pad : al === 'end' ? box.x + box.w - pad - w : box.x + box.w / 2 - w / 2;
      ctx.fillText(ln, x, y0 + i * L.lh);
    });
    return L;
  }
};
function rr(ctx, x, y, w, h, r) { r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2); ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }
function dashFor(s, ctx) { const w = sw(s); if (s.style.dash === 'dashed') ctx.setLineDash([w * 3, w * 2.2]); else if (s.style.dash === 'dotted') ctx.setLineDash([0.01, w * 2]); else ctx.setLineDash([]); }
function polyPath(ctx, pts, closed = true, sk = null) {
  ctx.beginPath();
  if (!sk) { pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); if (closed) ctx.closePath(); return; }
  // sketchy: wobbly segments
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], d = dist(a, b), j = Math.min(4, d * .03 + 1);
    const o1 = (sk() - .5) * j, o2 = (sk() - .5) * j;
    ctx.moveTo(a.x + (sk() - .5) * j, a.y + (sk() - .5) * j);
    ctx.bezierCurveTo(lerp(a.x, b.x, .33) + o1, lerp(a.y, b.y, .33) - o1, lerp(a.x, b.x, .66) + o2, lerp(a.y, b.y, .66) + o2, b.x + (sk() - .5) * j, b.y + (sk() - .5) * j);
  }
}
function hatch(ctx, b, color, gap = 10) {
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.globalAlpha *= .7; ctx.beginPath();
  for (let k = -b.h; k < b.w; k += gap) { ctx.moveTo(b.x + k, b.y + b.h); ctx.lineTo(b.x + k + b.h, b.y); }
  ctx.stroke(); ctx.restore();
}
const DRAW = {
  geo(ctx, s) {
    const poly = geoPoly(s).map(p => ({ x: p.x + s.x, y: p.y + s.y }));
    const c = col(s.style.color), fk = s.style.fill;
    const sk = s.style.sketch ? rng(s.id) : null;
    const path = () => { if (s.geo === 'rect' || !s.geo) { rr(ctx, s.x, s.y, s.w, s.h, Math.min(12, Math.min(s.w, s.h) * .12)); } else if (s.geo === 'ellipse') { ctx.beginPath(); ctx.ellipse(s.x + s.w / 2, s.y + s.h / 2, Math.abs(s.w / 2), Math.abs(s.h / 2), 0, 0, Math.PI * 2); } else polyPath(ctx, poly); };
    if (fk === 'semi' || fk === 'solid') { path(); ctx.fillStyle = fillCol(s.style.color, fk); ctx.fill(); }
    if (fk === 'pattern') { ctx.save(); path(); ctx.clip(); ctx.fillStyle = fillCol(s.style.color, 'semi'); ctx.fill(); hatch(ctx, s, c); ctx.restore(); }
    ctx.strokeStyle = c; ctx.lineWidth = sw(s); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; dashFor(s, ctx);
    if (sk) { polyPath(ctx, poly, true, sk); ctx.stroke(); polyPath(ctx, poly, true, sk); ctx.lineWidth = sw(s) * .6; ctx.stroke(); }
    else { path(); ctx.stroke(); }
    ctx.setLineDash([]);
    R.text(ctx, s, s, { color: fk === 'solid' ? (DARK ? '#111214' : '#ffffff') : col(s.style.color) });
  },
  text(ctx, s) {
    R.text(ctx, s, s, { pad: 0, wrap: s.autoW ? false : true });
  },
  sticky(ctx, s) {
    const bg = STICKY[s.style.sticky] || STICKY.yellow;
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 5;
    ctx.fillStyle = bg; rr(ctx, s.x, s.y, s.w, s.h, 4); ctx.fill(); ctx.restore();
    ctx.fillStyle = 'rgba(0,0,0,.06)'; ctx.fillRect(s.x, s.y, s.w, 6);
    R.text(ctx, s, s, { color: '#1d1d20', pad: 16 });
  },
  draw(ctx, s) {
    const w = sw(s) * (s.hl ? 4 : 1.15), c = col(s.style.color);
    ctx.translate(s.x, s.y);
    if (s.hl) { ctx.globalAlpha *= .42; ctx.globalCompositeOperation = DARK ? 'screen' : 'multiply'; }
    if (s.closed && (s.style.fill === 'semi' || s.style.fill === 'solid')) { polyPath(ctx, s.pts); ctx.fillStyle = fillCol(s.style.color, s.style.fill); ctx.fill(); }
    if (s.pts.length === 1) { ctx.beginPath(); ctx.arc(s.pts[0].x, s.pts[0].y, w / 2, 0, 7); ctx.fillStyle = c; ctx.fill(); return; }
    if (s.hl || s.style.dash !== 'solid') {
      ctx.beginPath(); s.pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
      ctx.strokeStyle = c; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; dashFor(s, ctx); ctx.stroke(); return;
    }
    if (!s._ol || s._olv !== s._v) { s._ol = strokeOutline(s.pts, w, { pressure: s.pressure, noTaper: false }); s._olv = s._v; }
    const o = s._ol; if (!o) return;
    ctx.beginPath(); ctx.moveTo(o.L[0].x, o.L[0].y);
    for (let i = 1; i < o.L.length; i++) { const a = o.L[i - 1], b = o.L[i]; ctx.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2); }
    ctx.arc(o.end.x, o.end.y, dist(o.L[o.L.length - 1], o.R[0]) / 2, 0, 0);
    for (let i = 0; i < o.R.length; i++) { const a = o.R[Math.max(0, i - 1)], b = o.R[i]; ctx.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2); }
    ctx.closePath(); ctx.fillStyle = c; ctx.fill();
    ctx.beginPath(); ctx.arc(o.start.x, o.start.y, dist(o.L[0], o.R[o.R.length - 1]) / 2, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(o.end.x, o.end.y, dist(o.L[o.L.length - 1], o.R[0]) / 2, 0, 7); ctx.fill();
  },
  line(ctx, s) { DRAW.arrow(ctx, s); },
  arrow(ctx, s) {
    const [a, b] = linePts(s), c = col(s.style.color), w = sw(s);
    ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; dashFor(s, ctx);
    const ctrl = s.bend ? bendCtrl(a, b, s.bend) : null;
    const sk = s.style.sketch ? rng(s.id) : null;
    ctx.beginPath(); ctx.moveTo(a.x, a.y);
    if (ctrl) ctx.quadraticCurveTo(ctrl.x, ctrl.y, b.x, b.y);
    else if (sk) { const j = 2; ctx.bezierCurveTo(lerp(a.x, b.x, .3) + (sk() - .5) * j * 2, lerp(a.y, b.y, .3) + (sk() - .5) * j * 2, lerp(a.x, b.x, .7) + (sk() - .5) * j * 2, lerp(a.y, b.y, .7) + (sk() - .5) * j * 2, b.x, b.y); }
    else ctx.lineTo(b.x, b.y);
    ctx.stroke(); ctx.setLineDash([]);
    const head = (tip, from, kind) => {
      if (!kind || kind === 'none') return;
      const ang = Math.atan2(tip.y - from.y, tip.x - from.x), L = Math.max(10, w * 3.6);
      const p1 = { x: tip.x - L * Math.cos(ang - .45), y: tip.y - L * Math.sin(ang - .45) }, p2 = { x: tip.x - L * Math.cos(ang + .45), y: tip.y - L * Math.sin(ang + .45) };
      ctx.beginPath();
      if (kind === 'triangle') { ctx.moveTo(tip.x, tip.y); ctx.lineTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.closePath(); ctx.fill(); }
      else if (kind === 'dot') { ctx.arc(tip.x, tip.y, w * 1.6, 0, 7); ctx.fill(); }
      else if (kind === 'bar') { const q = { x: Math.cos(ang + Math.PI / 2) * L * .5, y: Math.sin(ang + Math.PI / 2) * L * .5 }; ctx.moveTo(tip.x - q.x, tip.y - q.y); ctx.lineTo(tip.x + q.x, tip.y + q.y); ctx.stroke(); }
      else { ctx.moveTo(p1.x, p1.y); ctx.lineTo(tip.x, tip.y); ctx.lineTo(p2.x, p2.y); ctx.stroke(); }
    };
    if (s.type === 'arrow' || s.style.arrowEnd !== 'none') {
      const isA = s.type === 'arrow';
      head(b, ctrl ? qPt(a, ctrl, b, .9) : a, isA ? (s.style.arrowEnd || 'arrow') : 'none');
      head(a, ctrl ? qPt(a, ctrl, b, .1) : b, isA ? s.style.arrowStart : 'none');
    }
    if (s.text && Tools.editing !== s.id) {
      const m = labelPos(s), size = FS[s.style.fs] * .8 || 18, font = FONTS[s.style.font];
      const L = R.lines(s.text, font, size, 260);
      const bw = L.width + 14, bh = L.lines.length * L.lh + 6;
      ctx.fillStyle = cssVar('--bg'); rr(ctx, m.x - bw / 2, m.y - bh / 2, bw, bh, 6); ctx.fill();
      ctx.font = `${size}px ${font}`; ctx.fillStyle = c; ctx.textBaseline = 'middle';
      L.lines.forEach((ln, i) => ctx.fillText(ln, m.x - ctx.measureText(ln).width / 2, m.y - bh / 2 + 3 + L.lh * (i + .5)));
    }
  },
  image(ctx, s) {
    const im = Assets.img(s.asset);
    ctx.save(); rr(ctx, s.x, s.y, s.w, s.h, s.radius ?? 6); ctx.clip();
    if (im) {
      if (s.flipX || s.flipY) { ctx.translate(s.x + (s.flipX ? s.w : 0), s.y + (s.flipY ? s.h : 0)); ctx.scale(s.flipX ? -1 : 1, s.flipY ? -1 : 1); ctx.drawImage(im, 0, 0, s.w, s.h); }
      else ctx.drawImage(im, s.x, s.y, s.w, s.h);
    } else { ctx.fillStyle = DARK ? '#24262b' : '#eceef1'; ctx.fillRect(s.x, s.y, s.w, s.h); }
    ctx.restore();
    if (s.busy) busyFx(ctx, s);
  },
  applet(ctx, s) {
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
    ctx.fillStyle = DARK ? '#24262b' : '#ffffff'; rr(ctx, s.x, s.y - 30, s.w, s.h + 30, 10); ctx.fill(); ctx.restore();
    ctx.fillStyle = DARK ? '#2c2e34' : '#f0f1f3'; rr(ctx, s.x, s.y - 30, s.w, 40, 10); ctx.fill();
    ctx.font = '600 13px Inter, sans-serif'; ctx.fillStyle = col('ink'); ctx.textBaseline = 'middle';
    ctx.fillText('◆ ' + (s.name || 'Applet'), s.x + 12, s.y - 15);
    if (!s.html) { ctx.fillStyle = DARK ? '#1b1c20' : '#fafafa'; ctx.fillRect(s.x, s.y, s.w, s.h); }
    if (s.busy) busyFx(ctx, s);
  },
  video(ctx, s) { ctx.fillStyle = '#000'; rr(ctx, s.x, s.y, s.w, s.h, 8); ctx.fill(); if (s.busy) busyFx(ctx, s); },
};
// shimmering placeholder while AI works on a shape
function busyFx(ctx, s) {
  const t = performance.now() / 1000;
  ctx.save(); rr(ctx, s.x, s.y, s.w, s.h, 8); ctx.clip();
  const g = ctx.createLinearGradient(s.x + (t % 1.6 - .3) * s.w * 1.4, 0, s.x + (t % 1.6 + .1) * s.w * 1.4, 0);
  g.addColorStop(0, 'rgba(224,122,85,0)'); g.addColorStop(.5, 'rgba(224,122,85,.28)'); g.addColorStop(1, 'rgba(224,122,85,0)');
  ctx.fillStyle = DARK ? 'rgba(20,20,24,.55)' : 'rgba(255,255,255,.5)'; ctx.fillRect(s.x, s.y, s.w, s.h);
  ctx.fillStyle = g; ctx.fillRect(s.x, s.y, s.w, s.h);
  ctx.font = `500 ${Math.max(12, Math.min(22, s.w / 18))}px Inter, sans-serif`; ctx.fillStyle = '#f2a27f'; ctx.textBaseline = 'middle';
  const lbl = s.busyLabel || 'Generating'; ctx.fillText(lbl + '.'.repeat(1 + Math.floor(t * 2) % 3), s.x + 14, s.y + s.h - 20);
  ctx.restore(); R.dirty();
}
// draw a region of the board to an offscreen canvas (export, AI vision, live render)
function renderRegion(b, scale = 1, opts = {}) {
  const cv = document.createElement('canvas');
  const W = Math.max(1, Math.round(b.w * scale)), Hh = Math.max(1, Math.round(b.h * scale));
  cv.width = W; cv.height = Hh; const ctx = cv.getContext('2d');
  if (opts.bg !== false) { ctx.fillStyle = opts.bg || cssVar('--bg'); ctx.fillRect(0, 0, W, Hh); }
  ctx.setTransform(scale, 0, 0, scale, -b.x * scale, -b.y * scale);
  const only = opts.ids ? new Set(opts.ids) : null;
  const saveCam = D.cam; D.cam = { x: -b.x, y: -b.y, z: scale };
  for (const s of D.shapes) {
    if (only && !only.has(s.id)) continue;
    if (!only && s.parent && D.get(s.parent)) continue;
    if (!bHit(bounds(s), b)) continue;
    if (s.type === 'frame' && !only) { const old = R.ctx; R.ctx = ctx; R.drawFrame(s, b); R.ctx = old; }
    else if (s.type !== 'frame') R.drawShape(ctx, s);
  }
  D.cam = saveCam;
  return cv;
}
