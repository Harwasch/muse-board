// ===== gaze extras: fixation filter, likely target + attention memory, iris edge fit, tracking lab =====

// Fixation filter. Eyes hold still (fixations) and then jump (saccades); a fixation is averaged over
// time so the dot sits still, and a jump starts a new fixation at once instead of gliding.
const GazeFilter = {
  fix: null, pend: [], fast: null, drift: 0, sig: 40,
  reset() { this.fix = null; this.pend = []; this.fast = null; this.drift = 0; },
  start(p, t, w = 1) { this.fix = { x: p.x, y: p.y, w, t0: t, t }; this.pend = []; this.fast = { x: p.x, y: p.y }; this.drift = 0; },
  f(p, t) {
    const F = this.fix; if (!F) { this.start(p, t); return this.out(); }
    const d = Math.hypot(p.x - F.x, p.y - F.y), jump = Math.max(90, 3 * this.sig);
    if (d > jump) { // a big jump needs two agreeing frames, so one bad frame can't move the dot
      this.pend.push(p);
      if (this.pend.length >= 2) {
        const [a, b] = this.pend.slice(-2);
        if (Math.hypot(a.x - b.x, a.y - b.y) < jump) this.start({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, t, 2);
        else this.pend = [p];
      }
      return this.out();
    }
    this.pend = [];
    this.sig = Math.sqrt(lerp(this.sig * this.sig, d * d, .03));
    // small jumps: a fast average that stays away from the fixation for a few frames
    this.fast = { x: lerp(this.fast.x, p.x, .35), y: lerp(this.fast.y, p.y, .35) };
    const fd = Math.hypot(this.fast.x - F.x, this.fast.y - F.y);
    this.drift = fd > Math.max(40, 1.6 * this.sig) ? this.drift + 1 : 0;
    if (this.drift >= 5) { this.start(this.fast, t, 3); return this.out(); }
    const dt = Math.max(0, t - F.t); F.t = t; F.w = F.w * Math.exp(-dt / .6) + 1;
    F.x += (p.x - F.x) / F.w; F.y += (p.y - F.y) / F.w;
    return this.out();
  },
  out() { const F = this.fix; return { x: F.x, y: F.y, dur: F.t - F.t0 }; },
  shift(dx, dy) { if (this.fix) { this.fix.x += dx; this.fix.y += dy; } if (this.fast) { this.fast.x += dx; this.fast.y += dy; } }
};

// What the user is most likely looking at, and what they looked at recently.
const Look = {
  cur: null, p: 0, since: 0, cand: null, candT: 0, segs: [], lastT: 0, glow: 0,
  reset() { this.end(performance.now()); this.cur = null; this.p = 0; this.cand = null; R.dirty(); },
  end(now) { const s = this.segs[this.segs.length - 1]; if (s && !s.t1) s.t1 = now; },
  update(sp) {
    const now = performance.now(); if (now - this.lastT < 90) return; this.lastT = now;
    const sig = Math.max(35, (Vision.model?.medPx || 50) * 1.2), vb = R.view();
    let best = null, bs = 0, sum = .25; // .25 = "nothing in particular"
    for (const s of D.shapes) {
      if (s.hidden) continue; const b = bounds(s); if (!bHit(b, vb)) continue;
      const a = R.toScreen(b), c = R.toScreen({ x: b.x + b.w, y: b.y + b.h });
      const dx = Math.max(a.x - sp.x, 0, sp.x - c.x), dy = Math.max(a.y - sp.y, 0, sp.y - c.y), d = Math.hypot(dx, dy);
      if (d > 3 * sig) continue;
      const area = Math.abs((c.x - a.x) * (c.y - a.y)), prior = (isLinear(s) || s.type === 'draw' ? .6 : 1) / (1 + Math.sqrt(area) / 600);
      const sc = Math.exp(-d * d / (2 * sig * sig)) * prior; sum += sc;
      if (sc > bs) { bs = sc; best = s; }
    }
    const p = best ? bs / sum : 0, id = best && p > .3 ? best.id : null;
    // switch only after the new target has held for 150 ms
    if (id !== this.cur) {
      if (this.cand !== id) { this.cand = id; this.candT = now; }
      else if (now - this.candT > 150) {
        this.end(now); this.cur = id; this.since = now;
        if (id) this.segs.push({ id, t0: now, t1: 0 });
        this.segs = this.segs.filter(s => !s.t1 || now - s.t1 < 60000);
      }
    } else this.cand = id;
    if (Math.abs(p - this.p) > .02 || id !== this.cur) { this.p = p; R.dirty(); }
  },
  // for Claude: what they're looking at now and what they looked at in the last 20 s
  context(win = 20000) {
    const now = performance.now(), agg = new Map();
    for (const s of this.segs) {
      const t1 = s.t1 || now; if (now - t1 > win) continue;
      const dur = t1 - Math.max(s.t0, now - win), g = agg.get(s.id) || { id: s.id, seconds: 0, ago: 0 };
      g.seconds += dur / 1000; g.ago = Math.min(g.ago || Infinity, (now - t1) / 1000); agg.set(s.id, g);
    }
    const recent = [...agg.values()].filter(g => g.seconds >= .25 && D.get(g.id)).sort((a, b) => a.ago - b.ago).slice(0, 6)
      .map(g => ({ id: g.id, seconds: +g.seconds.toFixed(1), ago: +g.ago.toFixed(1) }));
    const out = { recent };
    if (this.cur && D.get(this.cur)) { out.on = this.cur; out.confidence = +this.p.toFixed(2); }
    return out;
  },
  draw(ctx) {
    const want = Vision.gaze && !Vision.calib && !Lab.on && this.cur && D.get(this.cur) ? .18 + .4 * this.p : 0;
    this.glow = lerp(this.glow, want, .25); if (Math.abs(this.glow - want) > .01) R.dirty();
    if (this.glow < .02) return;
    const s = D.get(this.cur || this.lastId); if (!s) return; this.lastId = s.id;
    const b = bounds(s), a = R.toScreen(b), c = R.toScreen({ x: b.x + b.w, y: b.y + b.h }), pad = 6;
    ctx.save(); ctx.globalAlpha = this.glow; ctx.strokeStyle = cssVar('--acc') || '#7aa2ff'; ctx.lineWidth = 2;
    ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 14;
    rr(ctx, a.x - pad, a.y - pad, c.x - a.x + 2 * pad, c.y - a.y + 2 * pad, 10); ctx.stroke(); ctx.restore();
  }
};
R.overlays.push(ctx => Look.draw(ctx));

// Iris edge fit on the full-resolution camera pixels: rays from MediaPipe's iris centre find the dark
// iris → bright white edge on the left and right (lids hide top and bottom), then a circle is fitted.
const Iris = {
  cv: null,
  patch(src, x0, y0, n) {
    const c = this.cv ||= document.createElement('canvas'); if (c.width !== n) { c.width = c.height = n; }
    const g = c.getContext('2d', { willReadFrequently: true }); g.clearRect(0, 0, n, n); g.drawImage(src, x0, y0, n, n, 0, 0, n, n);
    const d = g.getImageData(0, 0, n, n).data, G = new Float32Array(n * n), B = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) G[i] = d[i * 4] * .299 + d[i * 4 + 1] * .587 + d[i * 4 + 2] * .114;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { // 3×3 blur
      let s = 0, k = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const xx = x + i, yy = y + j; if (xx >= 0 && yy >= 0 && xx < n && yy < n) { s += G[yy * n + xx]; k++; } }
      B[y * n + x] = s / k;
    }
    return B;
  },
  refine(src, cx, cy, r) {
    if (!(r > 2.5 && r < 80)) return null;
    const half = Math.ceil(r * 1.9) + 3, n = 2 * half, x0 = Math.round(cx) - half, y0 = Math.round(cy) - half;
    const G = this.patch(src, x0, y0, n);
    const at = (u, v) => { u -= .5; v -= .5; const i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= n - 1 || j >= n - 1) return NaN; const fu = u - i, fv = v - j, k = j * n + i; return G[k] * (1 - fu) * (1 - fv) + G[k + 1] * fu * (1 - fv) + G[k + n] * (1 - fu) * fv + G[k + n + 1] * fu * fv; };
    const lx = cx - x0, ly = cy - y0, pts = [], st = .25;
    for (const side of [0, Math.PI]) for (let a = -50; a <= 50; a += 5) {
      const th = side + a * Math.PI / 180, ux = Math.cos(th), uy = Math.sin(th), vals = [];
      for (let rho = .5 * r; rho <= 1.6 * r; rho += st) vals.push(at(lx + ux * rho, ly + uy * rho));
      let bi = -1, bg = 0;
      for (let i = 1; i < vals.length - 1; i++) { const g = (vals[i + 1] - vals[i - 1]) / (2 * st); if (g > bg) { bg = g; bi = i; } }
      if (bi < 1 || bg < 3) continue;
      const gm = (vals[bi] - vals[bi - 2]) / (2 * st), gp = (vals[bi + 2] - vals[bi]) / (2 * st), den = gm - 2 * bg + gp;
      const off = isFinite(den) && den < 0 ? clamp(.5 * (gm - gp) / den, -.5, .5) : 0, rho = .5 * r + (bi + off) * st;
      pts.push({ x: lx + ux * rho, y: ly + uy * rho, w: bg });
    }
    if (pts.length < 10) return null;
    const circ = P => { // weighted algebraic circle fit
      const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], B = [[0], [0], [0]];
      P.forEach(p => { const v = [p.x, p.y, 1], z = -(p.x * p.x + p.y * p.y); for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) A[i][j] += p.w * v[i] * v[j]; B[i][0] += p.w * v[i] * z; } });
      const s = solveLin(A, B).map(x => x[0]), x = -s[0] / 2, y = -s[1] / 2; return { x, y, r: Math.sqrt(Math.max(0, x * x + y * y - s[2])) };
    };
    let c = circ(pts), P = pts;
    for (let it = 0; it < 2; it++) {
      const res = P.map(p => Math.abs(Math.hypot(p.x - c.x, p.y - c.y) - c.r)), med = [...res].sort((a, b) => a - b)[res.length >> 1];
      const keep = P.filter((_, i) => res[i] <= Math.max(.8, 2.5 * med)); if (keep.length < 8) break; P = keep; c = circ(P);
    }
    if (!(c.r > .7 * r && c.r < 1.35 * r) || Math.hypot(c.x - lx, c.y - ly) > .6 * r) return null;
    return { x: c.x + x0, y: c.y + y0, r: c.r, n: P.length };
  },
  // landmarks with both iris centres replaced by the edge fit (where it succeeds)
  apply(r, src, W, H) {
    const L = r.faceLandmarks?.[0]; if (!L || L.length < 478) return r;
    // The fit is applied as a smoothed correction to MediaPipe's centre: a fit that disagrees sharply with
    // the running correction is ignored (unless it repeats 3 frames), and a failed fit fades the correction
    // out, so a bad frame can no longer throw the dot across the screen.
    const L2 = L.slice(); let ok = 0; const O = this.off ||= {};
    for (const [c, ring] of [[468, [469, 470, 471, 472]], [473, [474, 475, 476, 477]]]) {
      const cx = L[c].x * W, cy = L[c].y * H, rad = ring.reduce((a, i) => a + Math.hypot(L[i].x * W - cx, L[i].y * H - cy), 0) / 4;
      const f = this.refine(src, cx, cy, rad), o = O[c] ||= { x: 0, y: 0, bad: 0, n: 0 };
      const good = f && f.n >= 14 && Math.hypot(f.x - cx, f.y - cy) < .4 * rad;
      if (good) {
        const dx = (f.x - cx) / rad, dy = (f.y - cy) / rad, jump = o.n > 3 && Math.hypot(dx - o.x, dy - o.y) > .25;
        if (jump && ++o.bad < 3) { o.x *= .97; o.y *= .97; }
        else { const k = jump ? 1 : .35; o.x = lerp(o.x, dx, k); o.y = lerp(o.y, dy, k); o.bad = 0; o.n++; ok++; }
      } else { o.x *= .9; o.y *= .9; o.bad = 0; }
      L2[c] = { ...L[c], x: (cx + o.x * rad) / W, y: (cy + o.y * rad) / H };
    }
    this.okRate = lerp(this.okRate ?? 1, ok / 2, .05);
    return { ...r, faceLandmarks: [L2] };
  }
};

// Tracking lab: one 720p camera feed, three pipelines on the same frames, one calibration, one test.
//   A: 640-wide copy (today's input size) · B: full 720p · C: 720p plus the iris edge fit
const LAB_VARIANTS = [['A', '640 wide', '#8a8d96'], ['B', '720p', '#7aa2ff'], ['C', '720p + iris fit', '#e07a55']];
const Lab = {
  on: false,
  async open(mode = 'compare') {
    if (this.on) return; this.on = true;
    if (Vision.gaze || Vision.hands) { Vision.gaze = Vision.hands = false; Vision.stop(); Vision.btns(); }
    const el = $('#lab'); el.hidden = false; this.panel('Starting camera');
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }, audio: false });
      const v = this.v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = this.stream; await v.play();
      this.panel('Loading models');
      await (Vision.loading ||= Vision.load());
      const url = `${MP_MODELS}/face_landmarker/face_landmarker/float16/1/face_landmarker.task`, o = { numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true };
      this.lmA = await Vision.make(Vision.vis.FaceLandmarker, url, o); this.lmB = await Vision.make(Vision.vis.FaceLandmarker, url, o);
    } catch (e) { console.warn(e); UI.toast(Vision.why(e), true); this.close(); return; }
    if (!this.on) return;
    const W = this.v.videoWidth, H = this.v.videoHeight, sw = Math.min(640, W), sh = Math.round(sw * H / W);
    this.small = Object.assign(document.createElement('canvas'), { width: sw, height: sh });
    this.res = { W, H, sw, sh }; this.frames = 0; this.t0 = performance.now(); this.lastT = -1; this.models = null; this.stats = null;
    this.neural = mode === 'neural'; this.loop(); await (mode === 'record' ? this.record() : this.neural ? this.neuralRec() : this.run());
  },
  loop() {
    if (!this.on) return; this.raf = requestAnimationFrame(() => this.loop());
    const v = this.v; if (!v || v.readyState < 2 || v.currentTime === this.lastT) return; this.lastT = v.currentTime;
    const now = performance.now(), { W, H, sw, sh } = this.res;
    this.small.getContext('2d').drawImage(v, 0, 0, sw, sh);
    let rA, rB; try { rB = this.lmB.detectForVideo(v, now); if (!this.neural) rA = this.lmA.detectForVideo(this.small, now); } catch (e) { return; }
    const rC = Iris.apply(rB, v, W, H); this.rC = rC;
    if (this.neural) { this.frames++; if (this.rec) this.recFrame(rB, null, now); return; }
    const F = [Vision.features(rA, { videoWidth: sw, videoHeight: sh }), Vision.features(rB, v), Vision.features(rC, v)];
    this.frames++;
    if (this.rec) this.recFrame(rB, F[1], now);
    if (this.collect) F.forEach((f, i) => { if (f && !f.blink) this.collect[i].push({ F: f, y: this.target }); });
    if (this.models && !this.collect) this.live(F);
  },
  live(F) {
    LAB_VARIANTS.forEach(([k], i) => {
      const m = this.models[i], d = $('#lab .ld' + k); if (!m || !F[i]?.eyes) { if (d) d.hidden = true; return; }
      const p = Vision.ray(F[i], m.q); if (!p) return; const fr = Vision.toFrac(m.A, p);
      const f = this.filt[i] ||= Object.assign(Object.create(GazeFilter), { fix: null, pend: [], fast: null, drift: 0, sig: 40 }); const o = f.f({ x: fr[0] * innerWidth, y: fr[1] * innerHeight }, performance.now() / 1000);
      d.hidden = false; d.style.left = clamp(o.x, 0, innerWidth) + 'px'; d.style.top = clamp(o.y, 0, innerHeight) + 'px';
    });
  },
  async dots(pts, settle, hold, msg) {
    const el = $('#lab'), dot = document.createElement('div'); dot.className = 'pt'; el.appendChild(dot);
    $('#labmsg').textContent = msg; await sleep(1200); $('#labmsg').textContent = '';
    for (const [fx, fy] of pts) {
      if (!this.on) break;
      dot.style.left = fx * innerWidth + 'px'; dot.style.top = fy * innerHeight + 'px';
      dot.style.transform = 'scale(1.6)'; await sleep(settle); dot.style.transform = 'scale(.6)';
      this.target = [fx, fy]; this.collect = LAB_VARIANTS.map(() => []); await sleep(hold);
      const got = this.collect; this.collect = null; this.got.push(...got.map((g, i) => g.map(s => ({ ...s, v: i }))).flat());
    }
    dot.remove();
  },
  async run() {
    this.models = null; this.filt = []; $('#labpanel').hidden = true; $$('#lab .ld').forEach(d => d.hidden = true);
    const cal = []; for (const fy of [.08, .5, .92]) for (const fx of [.06, .5, .94]) cal.push([fx, fy]); cal.push([.28, .29], [.72, .29], [.28, .71], [.72, .71]);
    this.got = []; await this.dots(cal, 650, 950, 'Follow the dot with your eyes'); if (!this.on) return;
    const head = this.got.slice(); this.got = [];
    $('#labmsg').className = 'msg top'; await this.dots([[.5, .5], [.25, .3], [.75, .7]], 500, 2600, 'Keep your eyes on the dot and slowly move your head around'); $('#labmsg').className = 'msg'; if (!this.on) return;
    const calib = [...head, ...this.got]; this.got = [];
    const test = []; for (const fy of [.2, .5, .8]) for (const fx of [.18, .5, .82]) test.push([fx, fy]);
    await this.dots(test, 700, 1300, 'Now the test: look at each dot'); if (!this.on) return;
    this.panel('Fitting');  await sleep(30);
    this.models = LAB_VARIANTS.map((_, i) => Vision.fit(calib.filter(s => s.v === i), innerWidth, innerHeight));
    this.stats = LAB_VARIANTS.map((_, i) => this.score(this.models[i], this.got.filter(s => s.v === i)));
    const secs = (performance.now() - this.t0) / 1000; this.fps = this.frames / secs;
    LS.set('gazeLab', { at: Date.now(), res: this.res, stats: this.stats });
    this.panel();
  },
  score(m, S) {
    if (!m || S.length < 20) return null;
    const by = new Map();
    S.forEach(s => { const p = Vision.ray(s.F, m.q); if (!p) return; const fr = Vision.toFrac(m.A, p), k = s.y.join(), g = by.get(k) || { y: s.y, P: [] }; g.P.push([fr[0] * innerWidth, fr[1] * innerHeight]); by.set(k, g); });
    const med = a => { const b = a.filter(isFinite).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : NaN; };
    const acc = [], jit = [];
    for (const g of by.values()) {
      if (g.P.length < 5) continue;
      const mx = g.P.reduce((a, p) => a + p[0], 0) / g.P.length, my = g.P.reduce((a, p) => a + p[1], 0) / g.P.length;
      acc.push(Math.hypot(mx - g.y[0] * innerWidth, my - g.y[1] * innerHeight));
      jit.push(Math.sqrt(g.P.reduce((a, p) => a + (p[0] - mx) ** 2 + (p[1] - my) ** 2, 0) / g.P.length));
    }
    return { acc: med(acc), jit: med(jit), fit: m.medPx, n: S.length };
  },
  panel(status) {
    const p = $('#labpanel'); p.hidden = false;
    if (status) { p.innerHTML = `<div class="lh">${esc(status)}</div>`; return; }
    const S = this.stats, fmt = x => x == null || !isFinite(x) ? '–' : Math.round(x);
    const bestI = S.reduce((b, s, i) => s && (b < 0 || s.acc < S[b].acc) ? i : b, -1);
    p.innerHTML = `<div class="lh">Tracking lab<span>${this.res.W}×${this.res.H} · ${Math.round(this.fps || 0)} fps · iris fit ${Math.round((Iris.okRate ?? 0) * 100)}%</span></div>
      <table><tr><th></th><th>Accuracy</th><th>Jitter</th></tr>${LAB_VARIANTS.map(([k, name, col], i) => `<tr${i === bestI ? ' class="best"' : ''}><td><i style="background:${col}"></i>${name}</td><td>${fmt(S[i]?.acc)} px</td><td>${fmt(S[i]?.jit)} px</td></tr>`).join('')}</table>
      <div class="lb"><button class="btn" id="labagain">Run again</button><button class="btn" id="labrec">Record for tuning</button>${bestI === 2 ? '<button class="btn pri" id="labuse">Use iris fit</button>' : ''}<button class="btn" id="labclose">Close</button></div>`;
    $('#labagain').onclick = () => this.run(); $('#labclose').onclick = () => this.close(); $('#labrec').onclick = () => this.record();
    const u = $('#labuse'); if (u) u.onclick = () => { this.close(); Vision.setHQ(true); UI.toast('Iris fit on'); };
  },
  // ---- recording for tuning: ~90 s of face points, head pose and small eye crops while you look at
  // known dots under deliberate head moves; saved as a file so models can be compared on real data ----
  async record() {
    this.models = null; this.filt = []; $('#labpanel').hidden = true; $$('#lab .ld').forEach(d => d.hidden = true);
    const R0 = this.rec = { t0: performance.now(), frames: [], S: [], n: 0, ph: 'intro', tag: '', dot: null, hold: false };
    const el = $('#lab'), msg = $('#labmsg'), dot = document.createElement('div'); dot.className = 'pt'; el.appendChild(dot); dot.hidden = true;
    const say = async (t, ms = 1600) => { msg.className = 'msg'; msg.textContent = t; dot.hidden = true; await sleep(ms); msg.textContent = ''; dot.hidden = false; };
    const at = (fx, fy) => { R0.dot = [fx, fy]; dot.style.left = fx * innerWidth + 'px'; dot.style.top = fy * innerHeight + 'px'; };
    const hold = async (pts, ph, tag, settle, ms) => {
      for (const [fx, fy] of pts) {
        if (!this.on) return; at(fx, fy); R0.hold = false; R0.ph = ph; R0.tag = tag;
        dot.style.transform = 'scale(1.6)'; await sleep(settle); dot.style.transform = 'scale(.6)';
        R0.hold = true; await sleep(ms); R0.hold = false;
      }
    };
    try {
      await say('Recording for tuning, about 90 seconds. Keep your head still and look at each dot');
      const grid = []; for (const fy of [.08, .5, .92]) for (const fx of [.06, .5, .94]) grid.push([fx, fy]); grid.push([.28, .29], [.72, .29], [.28, .71], [.72, .71]);
      await hold(grid, 'still', 'still', 600, 900); if (!this.on) return;
      await say('Follow the moving dot with your eyes', 1300); if (!this.on) return;
      R0.ph = 'pursuit'; R0.tag = 'pursuit'; dot.style.transform = 'scale(.75)'; dot.style.transition = 'none';
      const t0 = performance.now(), pos = s => [.5 + .43 * Math.sin(2 * Math.PI * s / 5 - Math.PI / 2) * Math.min(1, s / .8), .5 + .41 * Math.sin(2 * Math.PI * s / 3.4)];
      await new Promise(res => { const step = () => { const s = (performance.now() - t0) / 1000; if (!this.on || s > 8) return res(); at(...pos(s)); requestAnimationFrame(step); }; step(); });
      dot.style.transition = ''; R0.dot = null; if (!this.on) return;
      const POSES = [['in', 'Lean in close'], ['back', 'Lean back'], ['left', 'Turn your head left'], ['right', 'Turn your head right'], ['updown', 'Tilt your head up and down'], ['slide', 'Slide your head side to side']];
      for (const [tag, t] of POSES) {
        await say(t + ', eyes on the dot', 1400); if (!this.on) return;
        msg.className = 'msg top'; msg.textContent = t;
        await hold([[.3, .35], [.7, .65]], 'pose', tag, 600, 2400); msg.textContent = ''; if (!this.on) return;
      }
      await say('Last: move your head naturally and look at each dot', 1500); if (!this.on) return;
      const free = []; for (const fy of [.2, .5, .8]) for (const fx of [.18, .5, .82]) free.push([fx, fy]);
      await hold(free.sort(() => Math.random() - .5), 'free', 'free', 600, 1100);
    } finally { dot.remove(); msg.className = 'msg'; msg.textContent = ''; this.rec = null; }
    if (!this.on) return;
    this.recDone = R0; this.panel('Checking the recording'); await sleep(30);
    this.recAnalyze(R0); this.recPanel();
  },
  // ---- neural recording: ~4.5 min, 25 dots edge to edge, eyes on each dot while the head keeps moving,
  // so head pose is not tied to where you look; full 478 landmarks, all blendshapes, head matrix, eye crops ----
  async neuralRec() {
    this.models = null; $('#labpanel').hidden = true; $$('#lab .ld').forEach(d => d.hidden = true);
    const R0 = this.rec = { t0: performance.now(), frames: [], S: [], n: 0, ph: 'intro', tag: '', dot: null, hold: false, full: true, stop: false };
    const go = () => this.on && !R0.stop, wait = async ms => { const e = performance.now() + ms; while (go() && performance.now() < e) await sleep(Math.min(100, e - performance.now())); };
    const el = $('#lab'), msg = $('#labmsg'), dot = document.createElement('div'); dot.className = 'pt'; el.appendChild(dot); dot.hidden = true;
    const say = async (t, ms) => { msg.className = 'msg'; msg.textContent = t; dot.hidden = true; await wait(ms); msg.textContent = ''; dot.hidden = false; };
    const top = t => { msg.className = 'msg top'; msg.textContent = t; };
    const at = (fx, fy) => { R0.dot = [fx, fy]; dot.style.left = fx * innerWidth + 'px'; dot.style.top = fy * innerHeight + 'px'; };
    const hold = async (fx, fy, ph, tag, settle, ms) => {
      at(fx, fy); R0.hold = false; R0.ph = ph; R0.tag = tag; dot.classList.remove('run'); dot.style.transform = 'scale(1.5)';
      await wait(settle); if (!go()) return;
      dot.style.transform = 'scale(.6)'; dot.style.setProperty('--d', ms + 'ms'); void dot.offsetWidth; dot.classList.add('run');
      R0.hold = true; await wait(ms); R0.hold = false; dot.classList.remove('run');
    };
    const MOVES = [['circle', 'Circle your head slowly'], ['lean', 'Lean in and back slowly'], ['turn', 'Turn your head side to side'], ['nod', 'Nod slowly up and down']];
    try {
      await say('Neural recording, about 4½ minutes. Keep your eyes on the dot and keep your head moving as asked. Esc ends early', 3200);
      const xs = [.03, .26, .5, .74, .97], ys = [.05, .27, .5, .73, .95], pts = [];
      ys.forEach(fy => xs.forEach(fx => pts.push([fx, fy]))); pts.sort(() => Math.random() - .5);
      for (let i = 0; i < pts.length && go(); i++) {
        const [tag, t] = MOVES[(i + Math.floor(Math.random() * 4)) % 4];
        top(`${i + 1} / ${pts.length} · ${t}`); await hold(...pts[i], 'move', tag, 700, 8000);
      }
      if (go()) await say('Now keep your head still', 1500);
      const still = [[.5, .5], [.03, .05], [.97, .05], [.97, .95], [.03, .95], [.5, .05], [.97, .5], [.5, .95], [.03, .5]];
      for (let i = 0; i < still.length && go(); i++) { top(`Head still · ${i + 1} / ${still.length}`); await hold(...still[i], 'still', 'still', 600, 1200); }
      if (go()) await say('Last: look at each dot and move naturally', 1500);
      for (let i = 0; i < 14 && go(); i++) { top(`Natural · ${i + 1} / 14`); await hold(.03 + Math.random() * .94, .05 + Math.random() * .9, 'free', 'free', 600, 1500); }
    } finally { dot.remove(); msg.className = 'msg'; msg.textContent = ''; this.rec = null; }
    if (!this.on) return;
    this.recDone = R0; this.recRows = null; this.neuralPanel();
  },
  neuralPanel() {
    const p = $('#labpanel'), R0 = this.recDone, F = R0.frames, n = F.length, found = F.filter(f => f.L16).length;
    const yaw = [], pitch = [], dist = [];
    F.forEach(f => { const M = f.M; if (!M) return; yaw.push(Math.atan2(M[8], M[10]) * 57.3); pitch.push(Math.asin(Math.max(-1, Math.min(1, -M[9]))) * 57.3); dist.push(-M[14]); });
    const rg = a => { if (!a.length) return '–'; a.sort((x, y) => x - y); return `${Math.round(a[Math.floor(a.length * .05)])} to ${Math.round(a[Math.floor(a.length * .95)])}`; };
    const secs = (F.at(-1)?.t || 0) / 1000;
    p.hidden = false;
    p.innerHTML = `<div class="lh">Neural recording<span>${Math.round(secs)} s · ${n} frames · ${Math.round(n / Math.max(1, secs))} fps</span></div>
      <table class="rt"><tr><td>Face found</td><td><b>${Math.round(found / Math.max(1, n) * 100)}%</b></td></tr><tr><td>Turn (°)</td><td><b>${rg(yaw)}</b></td></tr><tr><td>Tilt (°)</td><td><b>${rg(pitch)}</b></td></tr><tr><td>Distance (cm)</td><td><b>${rg(dist)}</b></td></tr></table>
      <div class="lb"><button class="btn pri" id="labsave">Save recording</button><button class="btn" id="labclose">Close</button></div>`;
    $('#labsave').onclick = () => this.recSave(); $('#labclose').onclick = () => this.close();
  },
  REC_IDX: [1, 2, 4, 6, 8, 9, 10, 152, 168, 234, 454, 127, 356, 61, 291, 199, 33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246, 263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466, 468, 469, 470, 471, 472, 473, 474, 475, 476, 477],
  recFrame(r, F, now) {
    const R0 = this.rec, L = r.faceLandmarks?.[0], M = r.facialTransformationMatrixes?.[0]?.data, q = v => +v.toFixed(5);
    const fr = { t: Math.round(now - R0.t0), ph: R0.ph, tag: R0.tag, hold: R0.hold ? 1 : 0 };
    if (R0.dot) fr.dot = R0.dot.map(v => +v.toFixed(4));
    if (L && L.length >= 478 && R0.full) {
      const a = new Int16Array(478 * 3); for (let i = 0; i < 478; i++) { a[i * 3] = Math.round(L[i].x * 2e4); a[i * 3 + 1] = Math.round(L[i].y * 2e4); a[i * 3 + 2] = Math.round(L[i].z * 2e4); }
      fr.L16 = this.b64(new Uint8Array(a.buffer));
      const Lc = this.rC?.faceLandmarks?.[0]; if (Lc) fr.ic = [468, 473].flatMap(i => [q(Lc[i].x), q(Lc[i].y)]);
      if (R0.n % 2 === 0) fr.crop = [this.crop(L, 33, 133), this.crop(L, 362, 263)];
    } else if (L && L.length >= 478) {
      fr.L = this.REC_IDX.flatMap(i => [q(L[i].x), q(L[i].y), q(L[i].z)]);
      const Lc = this.rC?.faceLandmarks?.[0]; if (Lc) fr.ic = [468, 473].flatMap(i => [q(Lc[i].x), q(Lc[i].y)]);
      if (R0.n % 2 === 0) fr.crop = [this.crop(L, 33, 133), this.crop(L, 362, 263)];
    }
    if (M) fr.M = Array.from(M, q);
    const bs = {}; (r.faceBlendshapes?.[0]?.categories || []).forEach(c => { if (R0.full || /^eye/.test(c.categoryName)) bs[c.categoryName] = +c.score.toFixed(3); }); fr.bs = bs;
    R0.frames.push(fr); R0.n++;
    if (!R0.full && F && !F.blink && R0.hold && R0.dot) R0.S.push({ F, y: R0.dot, ph: R0.ph, tag: R0.tag });
  },
  b64(u) { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); },
  crop(L, a, b) { // 60×36 grayscale, eye corners level, 1.6× the corner distance wide; base64
    const { W, H } = this.res, ax = L[a].x * W, ay = L[a].y * H, bx = L[b].x * W, by = L[b].y * H;
    const cw = 60, ch = 36, d = Math.hypot(bx - ax, by - ay) || 1, sc = cw / (1.6 * d);
    const c = this.cropCv ||= Object.assign(document.createElement('canvas'), { width: cw, height: ch }), g = c.getContext('2d', { willReadFrequently: true });
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cw, ch); g.translate(cw / 2, ch / 2); g.scale(sc, sc); g.rotate(-Math.atan2(by - ay, bx - ax)); g.translate(-(ax + bx) / 2, -(ay + by) / 2);
    g.drawImage(this.v, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0);
    const px = g.getImageData(0, 0, cw, ch).data; let bin = '';
    for (let i = 0; i < cw * ch; i++) bin += String.fromCharCode(Math.round(px[i * 4] * .299 + px[i * 4 + 1] * .587 + px[i * 4 + 2] * .114));
    return btoa(bin);
  },
  recAnalyze(R0) {
    const errs = (m, S) => {
      if (!m) return NaN; const by = new Map();
      S.forEach(s => { const p = Vision.ray(s.F, m.q); if (!p) return; const f = Vision.toFrac(m.A, p), k = s.tag + s.y.join(), g = by.get(k) || { y: s.y, x: 0, z: 0, n: 0 }; g.x += f[0]; g.z += f[1]; g.n++; by.set(k, g); });
      const e = [...by.values()].filter(g => g.n >= 4).map(g => Math.hypot((g.x / g.n - g.y[0]) * innerWidth, (g.z / g.n - g.y[1]) * innerHeight)).sort((a, b) => a - b);
      return e.length ? e[e.length >> 1] : NaN;
    };
    const S = R0.S, still = S.filter(s => s.ph === 'still'), notFree = S.filter(s => s.ph !== 'free');
    const m1 = Vision.fit(still, innerWidth, innerHeight), m2 = Vision.fit(notFree, innerWidth, innerHeight);
    const TAGS = [['still', 'Still'], ['in', 'Lean in'], ['back', 'Lean back'], ['left', 'Turn left'], ['right', 'Turn right'], ['updown', 'Tilt'], ['slide', 'Slide'], ['free', 'Free move']];
    this.recRows = TAGS.map(([t, name]) => ({ name, a: errs(m1, S.filter(s => s.tag === t)), b: errs(m2, S.filter(s => s.tag === t)) }));
  },
  recPanel() {
    const p = $('#labpanel'), R0 = this.recDone, rows = this.recRows || [], fmt = x => isFinite(x) ? Math.round(x) : '–';
    const mx = Math.max(150, ...rows.flatMap(r => [r.a, r.b]).filter(isFinite));
    const bar = (v, c) => `<span class="rb"><i style="width:${isFinite(v) ? Math.min(100, v / mx * 100) : 0}%;background:${c}"></i></span><b>${fmt(v)}</b>`;
    p.hidden = false;
    p.innerHTML = `<div class="lh">Recording<span>${Math.round((R0.frames.at(-1)?.t || 0) / 1000)} s · ${R0.frames.length} frames</span></div>
      <div class="rk"><span><i style="background:#8a8d96"></i>Calibrated still</span><span><i style="background:#7aa2ff"></i>Calibrated with head moves</span></div>
      <table class="rt">${rows.map(r => `<tr><td>${esc(r.name)}</td><td>${bar(r.a, '#8a8d96')}</td><td>${bar(r.b, '#7aa2ff')}</td></tr>`).join('')}</table>
      <div class="lb"><button class="btn pri" id="labsave">Save recording</button><button class="btn" id="labclose">Close</button></div>`;
    $('#labsave').onclick = () => this.recSave(); $('#labclose').onclick = () => this.close();
  },
  async recSave() {
    const R0 = this.recDone; if (!R0) return;
    const doc = R0.full ? { kind: 'panno-gaze-neural', v: 1, at: new Date().toISOString(), screen: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio }, video: { W: this.res.W, H: this.res.H }, fov: Vision.FOV,
      L16: { points: 478, xyz: 3, scale: 2e4, type: 'int16 little-endian, base64' }, crop: { w: 60, h: 36, widthOverCorners: 1.6, eyes: [[33, 133], [362, 263]], every: 2 }, frames: R0.frames }
    : { kind: 'panno-gaze-recording', v: 1, at: new Date().toISOString(), screen: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio }, video: { W: this.res.W, H: this.res.H }, fov: Vision.FOV,
      idx: this.REC_IDX, crop: { w: 60, h: 36, widthOverCorners: 1.6, eyes: [[33, 133], [362, 263]], every: 2 }, summary: this.recRows, frames: R0.frames };
    let blob = new Blob([JSON.stringify(doc)], { type: 'application/json' }), ext = 'json';
    if (typeof CompressionStream !== 'undefined') { try { blob = await new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob(); ext = 'json.gz'; } catch {} }
    const d = new Date(), z = n => String(n).padStart(2, '0'), u = URL.createObjectURL(blob);
    Exporter.download(u, `panno-gaze-${R0.full ? 'neural-' : ''}${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}.${ext}`); setTimeout(() => URL.revokeObjectURL(u), 8000);
    UI.toast(`Saved (${(blob.size / 1e6).toFixed(1)} MB). Send it to Claude in your chat.`);
  },
  close() {
    this.on = false; this.collect = null; this.rec = null; cancelAnimationFrame(this.raf);
    this.stream?.getTracks().forEach(t => t.stop()); this.stream = null; if (this.v) this.v.srcObject = null;
    try { this.lmA?.close(); this.lmB?.close(); } catch {} this.lmA = this.lmB = null;
    $('#lab').hidden = true; $('#labpanel').hidden = true; $$('#lab .ld').forEach(d => d.hidden = true); $('#lab .pt')?.remove();
  }
};
addEventListener('keydown', e => { if (e.key === 'Escape' && Lab.on) { if (Lab.rec?.full) Lab.rec.stop = true; else Lab.close(); } });
