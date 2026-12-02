// Calibration lab: you drive the dot with the mouse and hold (mouse or Space) to record. Each stroke is
// scored on the current model before it's learned from, then joins this setup's calibration.
// The screen map shows every kept sample, binned, with an arrow to where the model puts it;
// the panel shows error per stroke, the fit's parameters, and head-pose coverage.
const CalLab = {
  on: false, CELL: 36, JUMP: 40, SKIP: 300,
  async open() {
    if (this.on || Vision.calib) return;
    if (!Vision.gaze) { await Vision.toggle('gaze', true); if (!Vision.gaze) return; }
    if (Vision.prof == null) Vision.loadProfile();
    this.on = true; this.build();
    Object.assign(this, { mouse: null, track: [], rec: false, stroke: null, skipT: 0, fitting: false, hist: [], params: [], raw: null, pose: null, show: { raw: true, filt: true, err: false }, side: 'r', pool: [] });
    if (Vision.ready()) this.params.push(this.snap());
    this.el.hidden = false; this.hint.hidden = false; this.recalc(); this.panel(); this.loop();
  },
  close() {
    if (!this.on) return; this.on = false; this.rec = false; cancelAnimationFrame(this.raf);
    this.el.hidden = true; removeEventListener('keydown', this.kd, true); removeEventListener('keyup', this.ku, true);
    if (Vision.ready()) UI.toast(`Calibration · ${Math.round(Vision.model.test || Vision.model.medPx)} px · ${(Vision.data?.cal.length || 0)} samples`);
  },
  build() {
    if (!this.el) {
      const el = this.el = document.createElement('div'); el.id = 'clab'; el.hidden = true;
      el.innerHTML = `<canvas class="map"></canvas><div class="hint">Hold to record · Space works too · right-click a point to delete it</div>
        <div class="cp panel"><div class="st"></div>
        <div class="lb">Error per stroke, px</div><canvas class="ch" width="320" height="96"></canvas>
        <div class="lb">Fit</div><div class="pr"></div>
        <div class="lb">Head pose</div><canvas class="hp" width="320" height="150"></canvas>
        <div class="row"><button class="btn on" data-k="raw">Raw</button><button class="btn on" data-k="filt">Filtered</button><button class="btn" data-k="err">Pose error</button><button class="btn" data-k="hide">Hide</button><button class="btn pri" data-k="done">Done</button></div></div>`;
      document.body.appendChild(el);
      this.cv = $('.map', el); this.cp = $('.cp', el); this.hint = $('.hint', el);
      el.addEventListener('pointermove', e => this.move(e.clientX, e.clientY));
      el.addEventListener('pointerdown', e => {
        if (e.target.closest('button')) return;
        if (this.cp.contains(e.target)) { this.side = this.side === 'r' ? 'l' : 'r'; this.cp.classList.toggle('l', this.side === 'l'); } // pressed under the panel: move it away
        if (e.button === 2) { e.preventDefault(); this.del(e.clientX, e.clientY); return; }
        if (e.button === 0) { e.preventDefault(); el.setPointerCapture(e.pointerId); this.start(); }
      });
      el.addEventListener('pointerup', e => { if (e.button === 0) this.end(); });
      el.addEventListener('contextmenu', e => e.preventDefault());
      this.cp.querySelectorAll('button').forEach(b => b.onclick = () => {
        const k = b.dataset.k;
        if (k === 'done') return this.close();
        if (k === 'hide') { this.cp.classList.add('gone'); return; }
        this.show[k] = !this.show[k]; b.classList.toggle('on', this.show[k]); if (k === 'err') this.poseCache = null; this.panel();
      });
    }
    this.kd = e => {
      if (e.key === 'Escape') { e.stopPropagation(); this.close(); }
      else if (e.code === 'Space') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) this.start(); }
      else if (e.key === 'h') this.cp.classList.toggle('gone');
    };
    this.ku = e => { if (e.code === 'Space') { e.preventDefault(); this.end(); } };
    addEventListener('keydown', this.kd, true); addEventListener('keyup', this.ku, true);
  },
  // ---- recording ----
  move(x, y) {
    const now = performance.now(); this.mouse = { x, y }; this.track.push({ t: now, x, y });
    while (this.track.length > 2 && now - this.track[1].t > 1500) this.track.shift();
    // a fast move makes the eyes jump after the dot: skip the next 300 ms
    const back = this.track.find(p => now - p.t <= 60) || this.track[0];
    if (Math.hypot(x - back.x, y - back.y) > this.JUMP) this.skipT = now + this.SKIP;
    if (this.rec) this.dodge();
  },
  start() { if (!this.mouse || this.rec || this.fitting) return; this.rec = true; this.stroke = []; this.hint.hidden = true; },
  frame(F) {
    this.pose = F; this.raw = Vision.predict(F);
    if (this.rec && performance.now() >= this.skipT) this.stroke.push({ F, t: performance.now() });
  },
  at(t) { // where the dot was at time t (window px)
    const T = this.track; let i = T.findIndex(p => p.t >= t); if (i < 0) return T[T.length - 1]; if (i === 0) return T[0];
    const a = T[i - 1], b = T[i], k = (t - a.t) / (b.t - a.t || 1); return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) };
  },
  end() {
    if (!this.rec) return; this.rec = false;
    const lag = Vision.model?.lag ?? 100;
    const S = (this.stroke || []).map(s => { const p = this.at(s.t - lag); return { F: s.F, y: Vision.toScr(p.x, p.y), src: 'lab' }; });
    this.stroke = null; if (S.length < 6) return;
    this.fitting = true; this.panel();
    setTimeout(() => { try { this.learn(S); } finally { this.fitting = false; this.recalc(); this.panel(); } }, 20);
  },
  learn(S) {
    const V = Vision, U = V.SU;
    if (!V.ready()) { // no calibration yet: fit from scratch once there's enough
      this.pool.push(...S); if (this.pool.length < 80) return;
      const m = V.fit(V.thin(this.pool, 900), U, U); if (!m) return;
      Object.assign(m, { v: 4, test: m.medPx, testDeg: m.deg, hq: !!V.hq, at: Date.now(), lag: 100, judged: true });
      V.model = m; V.data = { cal: V.thin(this.pool, 1500).map(s => ({ F: V.slim(s.F), y: s.y, src: 'lab' })), clicks: [] };
      V.saveModel(); V.saveData(); this.pool = []; this.params.push(this.snap()); return;
    }
    const before = this.score(S), t0 = performance.now();
    V.refitAll(S); V.model.test = this.trail(before); V.saveModel();
    this.hist.push({ n: V.data.cal.length, e: before, ms: performance.now() - t0 }); this.params.push(this.snap());
  },
  trail(e) { const h = [...this.hist.slice(-4).map(x => x.e), e].filter(isFinite).sort((a, b) => a - b); return h.length ? h[h.length >> 1] : Vision.model.test; },
  // error of the current model on samples it hasn't learned: average per 36 px cell, then median
  score(S) {
    const by = this.bin(S); return by.length ? by.map(c => c.e).sort((a, b) => a - b)[by.length >> 1] : NaN;
  },
  bin(S) {
    const V = Vision, c = V.SU / this.CELL, by = new Map();
    S.forEach((s, i) => {
      const p = V.predict(s.F); if (!p) return; const t = V.fromScr(s.y), k = Math.round(s.y[0] * c) + ',' + Math.round(s.y[1] * c);
      const g = by.get(k) || { tx: 0, ty: 0, px: 0, py: 0, n: 0, lab: 0, idx: [] };
      g.tx += t.x; g.ty += t.y; g.px += p.x; g.py += p.y; g.n++; g.lab += s.src === 'lab'; g.idx.push(i); by.set(k, g);
    });
    return [...by.values()].map(g => { const o = { tx: g.tx / g.n, ty: g.ty / g.n, px: g.px / g.n, py: g.py / g.n, n: g.n, lab: g.lab / g.n, idx: g.idx }; o.e = Math.hypot(o.px - o.tx, o.py - o.ty); return o; });
  },
  del(x, y) {
    const c = this.cells?.reduce((b, c) => { const d = Math.hypot(c.tx - x, c.ty - y); return d < (b?.d ?? 24) ? { c, d } : b; }, null)?.c;
    if (!c || !Vision.data || this.fitting) return; const drop = new Set(c.idx);
    Vision.data.cal = Vision.data.cal.filter((_, i) => !drop.has(i)); Vision.saveData();
    this.fitting = true; this.panel();
    setTimeout(() => { try { Vision.refitAll(null); this.params.push(this.snap()); } finally { this.fitting = false; this.recalc(); this.panel(); } }, 20);
  },
  snap() { const m = Vision.model; return { q: m.q.slice(), mix: m.mix || 0 }; },
  recalc() { this.cells = Vision.ready() && Vision.data ? this.bin(Vision.data.cal) : []; this.poseCache = null; },
  dodge() { // keep the panel out of the way of the dot while recording
    if (!this.mouse || this.cp.classList.contains('gone')) return; const r = this.cp.getBoundingClientRect(), m = 60;
    if (this.mouse.x > r.left - m && this.mouse.x < r.right + m && this.mouse.y > r.top - m && this.mouse.y < r.bottom + m) { this.side = this.side === 'r' ? 'l' : 'r'; this.cp.classList.toggle('l', this.side === 'l'); }
  },
  // ---- drawing ----
  loop() {
    if (!this.on) return; this.raf = requestAnimationFrame(() => this.loop());
    const cv = this.cv, dpr = devicePixelRatio || 1, W = innerWidth, H = innerHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const ok = cssVar('--ok'), bad = cssVar('--bad'), amb = '#f2b84b', acc = cssVar('--acc'), ai = cssVar('--ai'), mut = cssVar('--mut');
    const col = e => e < 60 ? ok : e < 150 ? amb : bad;
    for (const c of this.cells || []) {
      g.strokeStyle = col(c.e); g.globalAlpha = .55; g.lineWidth = 1.5; g.beginPath(); g.moveTo(c.tx, c.ty); g.lineTo(c.px, c.py); g.stroke();
      g.globalAlpha = 1; g.fillStyle = col(c.e); g.beginPath(); g.arc(c.tx, c.ty, c.lab > .5 ? 3.5 : 2.5, 0, 7); g.fill();
      g.globalAlpha = .5; g.beginPath(); g.arc(c.px, c.py, 1.5, 0, 7); g.fill(); g.globalAlpha = 1;
    }
    if (this.show.raw && this.raw) { g.strokeStyle = mut; g.lineWidth = 1.5; g.beginPath(); g.arc(this.raw.x, this.raw.y, 7, 0, 7); g.stroke(); }
    if (this.show.filt && Vision.gp && performance.now() - Vision.gt < 400) { g.fillStyle = acc; g.globalAlpha = .45; g.beginPath(); g.arc(Vision.gp.x, Vision.gp.y, 16, 0, 7); g.fill(); g.globalAlpha = 1; }
    if (this.mouse) {
      const skip = performance.now() < this.skipT, { x, y } = this.mouse;
      g.fillStyle = this.rec ? (skip ? mut : ai) : 'rgba(0,0,0,0)'; g.strokeStyle = this.rec && !skip ? ai : mut; g.lineWidth = 2;
      g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); g.stroke(); g.fillStyle = cssVar('--ink'); g.beginPath(); g.arc(x, y, 1.8, 0, 7); g.fill();
    }
    if (++this.tick % 6 === 0) this.drawPose();
  },
  tick: 0,
  panel() {
    const m = Vision.model, D = Vision.data, n = D?.cal.length || 0, lab = D?.cal.filter(s => s.src === 'lab').length || 0;
    $('.st', this.cp).textContent = this.fitting ? 'Fitting…' : !Vision.ready() ? `${this.pool.length} / 80 samples to first fit` :
      `${Math.round(m.test || m.medPx)} px · ${n} samples · ${lab} yours`;
    this.drawChart(); this.drawParams(); this.drawPose();
  },
  drawChart() {
    const cv = $('.ch', this.cp), g = cv.getContext('2d'), W = cv.width, H = cv.height, h = this.hist.filter(x => isFinite(x.e));
    g.clearRect(0, 0, W, H); const mut = cssVar('--mut'), line = cssVar('--line'), acc = cssVar('--acc');
    g.font = '10px system-ui'; g.fillStyle = mut;
    if (!h.length) { g.fillText('—', 6, H / 2); return; }
    const top = Math.max(100, ...h.map(x => x.e)) * 1.1, x0 = h[0].n, x1 = Math.max(x0 + 1, h[h.length - 1].n), L = 30, B = H - 14;
    const X = n => L + (n - x0) / (x1 - x0) * (W - L - 6), Y = e => B - e / top * (B - 4);
    g.strokeStyle = line; g.lineWidth = 1; [0, top / 2].forEach(v => { g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(W, Y(v)); g.stroke(); g.fillText(Math.round(v), 2, Y(v) + 3); });
    g.fillText(x0, L, H - 2); g.textAlign = 'right'; g.fillText(x1 + ' samples', W - 2, H - 2); g.textAlign = 'left';
    g.fillStyle = mut; h.forEach(p => { g.beginPath(); g.arc(X(p.n), Y(p.e), 2.5, 0, 7); g.fill(); });
    g.strokeStyle = acc; g.lineWidth = 2; g.beginPath(); // running median of 5
    h.forEach((p, i) => { const w = h.slice(Math.max(0, i - 4), i + 1).map(x => x.e).sort((a, b) => a - b), y = Y(w[w.length >> 1]); i ? g.lineTo(X(p.n), y) : g.moveTo(X(p.n), y); });
    g.stroke();
  },
  PNAMES: ['Gain x', 'Gain y', 'Left eye x', 'Left eye y', 'Right eye x', 'Right eye y', 'Screen tilt', 'Iris depth', 'Linear mix'],
  drawParams() {
    const box = $('.pr', this.cp), P = this.params;
    if (!P.length) { box.textContent = ''; return; }
    const series = this.PNAMES.map((_, i) => P.map(p => i < 8 ? p.q[i] : p.mix));
    box.innerHTML = this.PNAMES.map((nm, i) => {
      const s = series[i].map(Number), v = s[s.length - 1], lo = Math.min(...s), hi = Math.max(...s), r = hi - lo || 1, w = 90, h = 18;
      const pts = s.map((y, j) => `${(s.length < 2 ? w : j / (s.length - 1) * w).toFixed(1)},${(h - 2 - (y - lo) / r * (h - 4)).toFixed(1)}`).join(' ');
      const val = i === 6 ? (v * 180 / Math.PI).toFixed(1) + '°' : i === 8 ? v.toFixed(1) : v.toFixed(2);
      return `<div class="pp"><span>${nm}</span><svg width="${w}" height="${h}"><polyline points="${pts}" fill="none" stroke="var(--acc)" stroke-width="1.5"/></svg><b>${val}</b></div>`;
    }).join('');
  },
  // yaw × pitch coverage (or median error per bin), plus distance and side-to-side histograms
  drawPose() {
    const cv = $('.hp', this.cp); if (!cv || this.cp.classList.contains('gone')) return;
    const g = cv.getContext('2d'), W = cv.width, H = cv.height, V = Vision; g.clearRect(0, 0, W, H);
    const mut = cssVar('--mut'), line = cssVar('--line'), acc = cssVar('--acc'), ai = cssVar('--ai');
    const deg = r => r * 180 / Math.PI, poseOf = F => ({ yaw: deg(Math.atan2(F.n[0], F.n[2])), pit: deg(Math.atan2(F.n[1], F.n[2])), dz: F.Dz, lx: (F.T || [0])[0] });
    const S = V.data?.cal || [], err = this.show.err && V.ready();
    if (!this.poseCache) this.poseCache = S.map(s => { const o = poseOf(s.F); if (err) { const p = V.predict(s.F), t = V.fromScr(s.y); o.e = p ? Math.hypot(p.x - t.x, p.y - t.y) : NaN; } return o; });
    const Pz = this.poseCache, NX = 12, NY = 10, YAW = 30, PIT = 25, gw = 150, gh = 125, ox = 22, oy = 4;
    const cell = Array.from({ length: NX * NY }, () => []);
    Pz.forEach(p => { const i = Math.floor((p.yaw + YAW) / (2 * YAW) * NX), j = Math.floor((p.pit + PIT) / (2 * PIT) * NY); if (i >= 0 && i < NX && j >= 0 && j < NY) cell[j * NX + i].push(p); });
    const mx = Math.max(1, ...cell.map(c => c.length));
    g.strokeStyle = line; g.lineWidth = 1; g.strokeRect(ox + .5, oy + .5, gw, gh);
    cell.forEach((c, k) => {
      if (!c.length) return; const i = k % NX, j = Math.floor(k / NX), x = ox + i * gw / NX, y = oy + (NY - 1 - j) * gh / NY;
      if (err) { const e = c.map(p => p.e).filter(isFinite).sort((a, b) => a - b)[c.length >> 1] || 0; g.fillStyle = e < 60 ? cssVar('--ok') : e < 150 ? '#f2b84b' : cssVar('--bad'); g.globalAlpha = .35 + .6 * Math.min(1, c.length / 20); }
      else { g.fillStyle = acc; g.globalAlpha = .15 + .85 * Math.log1p(c.length) / Math.log1p(mx); }
      g.fillRect(x + .5, y + .5, gw / NX - 1, gh / NY - 1); g.globalAlpha = 1;
    });
    g.font = '10px system-ui'; g.fillStyle = mut; g.textAlign = 'center';
    g.fillText('yaw ±30°', ox + gw / 2, H - 4); g.save(); g.translate(9, oy + gh / 2); g.rotate(-Math.PI / 2); g.fillText('pitch ±25°', 0, 0); g.restore();
    const cur = this.pose && this.pose.n && poseOf(this.pose);
    if (cur) { const x = ox + (cur.yaw + YAW) / (2 * YAW) * gw, y = oy + gh - (cur.pit + PIT) / (2 * PIT) * gh; g.strokeStyle = ai; g.lineWidth = 2; g.beginPath(); g.arc(clamp(x, ox, ox + gw), clamp(y, oy, oy + gh), 5, 0, 7); g.stroke(); g.lineWidth = 1; }
    const hist = (vals, lo, hi, nb, x0, y0, w, h, label, now) => {
      const b = Array(nb).fill(0); vals.forEach(v => { const i = Math.floor((v - lo) / (hi - lo) * nb); if (i >= 0 && i < nb) b[i]++; }); const m = Math.max(1, ...b);
      g.fillStyle = acc; b.forEach((c, i) => { const bh = c / m * h; g.globalAlpha = c ? .85 : 0; g.fillRect(x0 + i * w / nb + .5, y0 + h - bh, w / nb - 1, bh); }); g.globalAlpha = 1;
      g.strokeStyle = line; g.beginPath(); g.moveTo(x0, y0 + h + .5); g.lineTo(x0 + w, y0 + h + .5); g.stroke();
      if (now != null) { const x = x0 + clamp((now - lo) / (hi - lo), 0, 1) * w; g.strokeStyle = ai; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y0 + h); g.stroke(); g.lineWidth = 1; }
      g.fillStyle = mut; g.textAlign = 'left'; g.fillText(label, x0, y0 + h + 12);
    };
    hist(Pz.map(p => p.dz), 30, 90, 12, 190, 6, 124, 42, 'distance 30–90 cm', cur?.dz);
    hist(Pz.map(p => p.lx), -20, 20, 12, 190, 76, 124, 42, 'side to side ±20 cm', cur?.lx);
    g.textAlign = 'left';
  }
};
