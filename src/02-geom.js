// ===== geometry =====
const isLinear = s => s.type === 'arrow' || s.type === 'line';
const isBox = s => !isLinear(s) && s.type !== 'draw';
function center(s) { return { x: s.x + s.w / 2, y: s.y + s.h / 2 }; }
// local polygon of a geo shape (unrotated, relative to x,y)
function geoPoly(s) {
  const w = s.w, h = s.h, g = s.geo || 'rect';
  if (g === 'diamond') return [{ x: w / 2, y: 0 }, { x: w, y: h / 2 }, { x: w / 2, y: h }, { x: 0, y: h / 2 }];
  if (g === 'triangle') return [{ x: w / 2, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
  if (g === 'hexagon') return [{ x: w * .25, y: 0 }, { x: w * .75, y: 0 }, { x: w, y: h / 2 }, { x: w * .75, y: h }, { x: w * .25, y: h }, { x: 0, y: h / 2 }];
  if (g === 'star') { const p = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? .4 : 1; p.push({ x: w / 2 + Math.cos(a) * w / 2 * r, y: h / 2 + Math.sin(a) * h / 2 * r * 1.05 + h * .03 }); } return p; }
  if (g === 'ellipse') { const p = []; for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2; p.push({ x: w / 2 + Math.cos(a) * w / 2, y: h / 2 + Math.sin(a) * h / 2 }); } return p; }
  return [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
}
// world outline of any box shape
function outline(s) {
  const poly = s.type === 'geo' ? geoPoly(s) : [{ x: 0, y: 0 }, { x: s.w, y: 0 }, { x: s.w, y: s.h }, { x: 0, y: s.h }];
  const c = { x: s.w / 2, y: s.h / 2 };
  return poly.map(p => { const r = s.rot ? rotPt(p, c, s.rot) : p; return { x: r.x + s.x, y: r.y + s.y }; });
}
// linear shape world points (resolving bindings)
function linePts(s) {
  let a = { x: s.x + s.pts[0].x, y: s.y + s.pts[0].y }, b = { x: s.x + s.pts[s.pts.length - 1].x, y: s.y + s.pts[s.pts.length - 1].y };
  const ta = s.start?.bind && D.get(s.start.bind), tb = s.end?.bind && D.get(s.end.bind);
  const mid = s.bend ? null : null;
  if (ta) a = anchorPt(ta, s.start);
  if (tb) b = anchorPt(tb, s.end);
  // clip to outlines
  const ref = (p, other) => p;
  if (ta && !s.start.precise) a = edgeHit(ta, b, a) || a;
  if (tb && !s.end.precise) b = edgeHit(tb, a, b) || b;
  if (ta && s.start.precise) a = anchorPt(ta, s.start);
  if (tb && s.end.precise) b = anchorPt(tb, s.end);
  return [a, b];
}
function anchorPt(t, bind) {
  const nx = bind.nx ?? .5, ny = bind.ny ?? .5;
  const p = { x: t.x + t.w * nx, y: t.y + t.h * ny };
  return t.rot ? rotPt(p, center(t), t.rot) : p;
}
function edgeHit(t, from, to) {
  // from: outside point, to: anchor (inside). Return the first intersection of segment from->to with the outline, plus a gap
  const poly = outline(t); let best = null;
  for (let i = 0; i < poly.length; i++) {
    const h = segIntersect(from, to, poly[i], poly[(i + 1) % poly.length]);
    if (h && (!best || h.t < best.t)) best = h;
  }
  if (!best) return null;
  const d = dist(from, to) || 1, gap = 6;
  return { x: best.x - (to.x - from.x) / d * gap, y: best.y - (to.y - from.y) / d * gap };
}
// quadratic control point for bent arrows
function bendCtrl(a, b, bend) {
  const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, d = dist(a, b) || 1;
  const nx = -(b.y - a.y) / d, ny = (b.x - a.x) / d;
  // control so the curve passes through m + n*bend
  return { x: m.x + nx * bend * 2, y: m.y + ny * bend * 2 };
}
function qPt(a, c, b, t) { const u = 1 - t; return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y }; }
function linePolyline(s) {
  const [a, b] = linePts(s);
  if (!s.bend) return [a, b];
  const c = bendCtrl(a, b, s.bend), out = [];
  for (let i = 0; i <= 24; i++) out.push(qPt(a, c, b, i / 24));
  return out;
}
function bounds(s) {
  if (isLinear(s)) { const p = linePolyline(s); return bboxOf(p, 4); }
  if (s.type === 'draw') { const xs = s.pts.map(p => p.x), ys = s.pts.map(p => p.y), pad = sw(s) / 2; return { x: s.x + Math.min(...xs) - pad, y: s.y + Math.min(...ys) - pad, w: Math.max(...xs) - Math.min(...xs) + pad * 2, h: Math.max(...ys) - Math.min(...ys) + pad * 2 }; }
  if (!s.rot) return { x: s.x, y: s.y, w: s.w, h: s.h };
  return bboxOf(outline({ ...s, type: 'box' }));
}
function bboxOf(pts, pad = 0) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  pts.forEach(p => { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); });
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
}
function unionB(list) {
  if (!list.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  list.forEach(b => { x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); });
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
const sw = s => SW[s.style?.sw] || 3.5;
const inB = (p, b, m = 0) => p.x >= b.x - m && p.x <= b.x + b.w + m && p.y >= b.y - m && p.y <= b.y + b.h + m;
const bInB = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
const bHit = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
function local(s, p) { return s.rot ? rotPt(p, center(s), -s.rot) : p; }
// hit test; tol in world units
function hit(s, p, tol) {
  if (s.hidden) return false;
  if (isLinear(s)) { const pl = linePolyline(s); for (let i = 0; i < pl.length - 1; i++) if (distToSeg(p, pl[i], pl[i + 1]) <= tol + sw(s) / 2) return true; if (s.text) { const m = labelPos(s); if (Math.abs(p.x - m.x) < 60 && Math.abs(p.y - m.y) < 16) return true; } return false; }
  if (s.type === 'draw') {
    const b = bounds(s); if (!inB(p, b, tol)) return false;
    const q = { x: p.x - s.x, y: p.y - s.y };
    if (s.closed && s.style.fill !== 'none' && ptInPoly(q, s.pts)) return true;
    for (let i = 0; i < s.pts.length - 1; i++) if (distToSeg(q, s.pts[i], s.pts[i + 1]) <= tol + sw(s) * (s.hl ? 2.5 : .6)) return true;
    return s.pts.length === 1 && dist(q, s.pts[0]) <= tol + sw(s);
  }
  const q = local(s, p);
  const lb = { x: s.x, y: s.y, w: s.w, h: s.h };
  if (!inB(q, lb, tol)) return false;
  if (s.type === 'frame') {
    // frames: hit on title bar or border only (so you can select things inside)
    if (q.y < s.y + 2 && q.y > s.y - 30 / D.cam.z && q.x < s.x + Math.max(140, (s.name || 'Frame').length * 9)) return true;
    return q.x - s.x < tol || s.x + s.w - q.x < tol || q.y - s.y < tol || s.y + s.h - q.y < tol;
  }
  if (s.type === 'geo') {
    const poly = geoPoly(s).map(v => ({ x: v.x + s.x, y: v.y + s.y }));
    if (ptInPoly(q, poly)) return s.style.fill !== 'none' || !!s.text || true;
    for (let i = 0; i < poly.length; i++) if (distToSeg(q, poly[i], poly[(i + 1) % poly.length]) <= tol + sw(s)) return true;
    return false;
  }
  return true;
}
function labelPos(s) {
  const pl = linePolyline(s);
  if (pl.length === 2) return { x: (pl[0].x + pl[1].x) / 2, y: (pl[0].y + pl[1].y) / 2 };
  return pl[Math.floor(pl.length / 2)];
}
// top-most shape at point
function shapeAt(p, tol = 6 / D.cam.z, filter = () => true) {
  for (let i = D.shapes.length - 1; i >= 0; i--) {
    const s = D.shapes[i]; if (!filter(s)) continue;
    if (s.type === 'frame') continue;
    if (hit(s, p, tol)) return s;
  }
  for (let i = D.shapes.length - 1; i >= 0; i--) { const s = D.shapes[i]; if (s.type === 'frame' && filter(s) && hit(s, p, tol)) return s; }
  return null;
}
// smallest frame containing a box
function frameAt(b, exclude) {
  let best = null;
  D.shapes.forEach(f => { if (f.type === 'frame' && f.id !== exclude && bInB(b, f) && (!best || f.w * f.h < best.w * best.h)) best = f; });
  return best;
}
function groupOf(s) { return s.group ? D.shapes.filter(x => x.group === s.group) : [s]; }
function childrenOf(f) { return D.shapes.filter(s => s.parent === f.id); }
// freehand outline (variable width polygon) -------------------------------
function strokeOutline(pts, size, opts = {}) {
  if (pts.length < 2) return null;
  // smooth
  const sm = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) sm.push({ x: (pts[i - 1].x + pts[i].x * 2 + pts[i + 1].x) / 4, y: (pts[i - 1].y + pts[i].y * 2 + pts[i + 1].y) / 4, p: pts[i].p });
  sm.push(pts[pts.length - 1]);
  const L = [], Rr = [], n = sm.length;
  let total = 0; const acc = [0]; for (let i = 1; i < n; i++) { total += dist(sm[i - 1], sm[i]); acc.push(total); }
  for (let i = 0; i < n; i++) {
    const a = sm[Math.max(0, i - 1)], b = sm[Math.min(n - 1, i + 1)];
    let dx = b.x - a.x, dy = b.y - a.y; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    const pr = opts.pressure === false ? .5 : (sm[i].p ?? .5);
    let w = size * (.55 + pr * .9) / 2;
    const taperS = Math.min(1, acc[i] / Math.max(1, size * 2.5)), taperE = Math.min(1, (total - acc[i]) / Math.max(1, size * 2.5));
    if (!opts.noTaper) w *= Math.max(.35, Math.min(taperS, taperE) ** .5);
    L.push({ x: sm[i].x - dy * w, y: sm[i].y + dx * w }); Rr.push({ x: sm[i].x + dy * w, y: sm[i].y - dx * w });
  }
  return { L, R: Rr.reverse(), start: sm[0], end: sm[n - 1] };
}
function simplify(pts, eps) {
  if (pts.length < 3) return pts;
  let dmax = 0, idx = 0; const a = pts[0], b = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) { const d = distToSeg(pts[i], a, b); if (d > dmax) { dmax = d; idx = i; } }
  if (dmax > eps) { const l = simplify(pts.slice(0, idx + 1), eps), r = simplify(pts.slice(idx), eps); return l.slice(0, -1).concat(r); }
  return [a, b];
}
// seeded jitter for sketchy rendering
function rng(seed) { let s = (hashStr(seed) % 2147483646) + 1; return () => (s = s * 16807 % 2147483647) / 2147483647; }
function hashStr(t) { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return Math.abs(h); }
