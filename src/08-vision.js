// ===== camera vision: eye tracking + hand gestures (MediaPipe, all on-device) =====
const MP_VER = '1.2.2';
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VER}`;
const MP_MODELS = 'https://storage.googleapis.com/mediapipe-models';
const GAZE_BS = ['eyeLookDownLeft', 'eyeLookDownRight', 'eyeLookInLeft', 'eyeLookInRight', 'eyeLookOutLeft', 'eyeLookOutRight', 'eyeLookUpLeft', 'eyeLookUpRight', 'eyeSquintLeft', 'eyeSquintRight', 'eyeWideLeft', 'eyeWideRight'];
const BS_NAMES = ['eyeLookUpLeft', 'eyeLookDownLeft', 'eyeLookInLeft', 'eyeLookOutLeft', 'eyeLookUpRight', 'eyeLookDownRight', 'eyeLookInRight', 'eyeLookOutRight', 'eyeBlinkLeft', 'eyeBlinkRight'];

// small linear algebra for ridge regression
function solveLin(A, b) { // Gaussian elimination, A n×n, b n×m
  const n = A.length, m = b[0].length, M = A.map((r, i) => [...r, ...b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]]; const d = M[c][c] || 1e-9;
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / d; if (f) for (let k = c; k < n + m; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r.slice(n).map(v => v / (M[i][i] || 1e-9)));
}
function ridge(X, Y, lam) {
  const p = X[0].length, A = Array.from({ length: p }, () => Array(p).fill(0)), B = Array.from({ length: p }, () => Array(Y[0].length).fill(0));
  X.forEach((x, n) => { for (let i = 0; i < p; i++) { for (let j = 0; j < p; j++) A[i][j] += x[i] * x[j]; for (let k = 0; k < Y[0].length; k++) B[i][k] += x[i] * Y[n][k]; } });
  for (let i = 1; i < p; i++) A[i][i] += lam; // no penalty on bias
  return solveLin(A, B);
}

const Vision = {
  gaze: false, hands: false, stream: null, vis: null, fs: null, face: null, hand: null, raf: 0, lastT: 0, loading: null, starting: null,
  feat: null, featT: 0, recent: [], data: LS.get('gazeData', null), refitT: 0, gp: null, gt: 0, fx: new OneEuro(.5, .006), fy: new OneEuro(.5, .006), bias: { x: 0, y: 0 },
  model: LS.get('gazeModel3d', null), hq: LS.get('gazeHQ', false), calib: null, preview: LS.get('camPreview', true),

  async toggle(kind) {
    this[kind] = !this[kind];
    this.btns();
    if (this.gaze || this.hands) {
      try { await this.start(); }
      catch (e) {
        console.warn(e); this[kind] = false; this.btns();
        UI.toast(this.why(e), true);
        if (!this.gaze && !this.hands) this.stop(); return;
      }
      if (!this[kind]) return; // turned off while starting
      if (kind === 'gaze') { if (!this.model?.q || !!this.model.hq !== !!this.hq) this.calibrate(); else if (Date.now() - (this.model.touched || 0) > 12 * 3600e3) this.touchUp(); }
    } else this.stop();
    if (!this.gaze) { $('#gdot').hidden = true; this.gp = null; Look.reset(); }
    if (!this.hands) { $('#hcur').hidden = true; this.endHand(); }
    Guide.show(this.hands);
  },
  btns() { $('#beye')?.classList.toggle('on', this.gaze); $('#bges')?.classList.toggle('on', this.hands); },
  why(e) {
    const n = (e?.name || '') + ' ' + (e?.message || '');
    if (e?.message === 'nocam') return 'This browser gives pages no camera here; open it in Chrome or from a hosted link';
    if (e?.message === 'camtimeout') return "The camera didn't answer; close other apps using it, then try again";
    if (/NotAllowed|Permission|Security/i.test(n)) return 'Camera blocked. Allow it in the address bar camera icon, and in your OS camera privacy settings';
    if (/NotFound|Overconstrained/i.test(n)) return 'No camera found';
    if (/NotReadable|TrackStart|Abort/i.test(n)) return 'Camera is busy or blocked by the OS; close other camera apps and check privacy settings';
    if (/import|fetch|wasm|model/i.test(n)) return 'Camera works, but the vision models could not download';
    return 'Camera failed: ' + n.trim().slice(0, 120);
  },
  async camera() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('nocam');
    const ask = c => Promise.race([navigator.mediaDevices.getUserMedia(c), sleep(15000).then(() => { throw new Error('camtimeout'); })]);
    try { return await ask({ video: { facingMode: 'user', width: { ideal: this.hq ? 1280 : 640 }, height: { ideal: this.hq ? 720 : 480 }, frameRate: { ideal: 30 } }, audio: false }); }
    catch (e) { if (/Overconstrained|NotReadable/i.test(e?.name)) return await ask({ video: true, audio: false }); throw e; }
  },
  live() { return !!this.stream && this.stream.getVideoTracks().some(t => t.readyState === 'live'); },
  async load() {
    if (this.vis) return;
    try {
      this.vis = await import(`${MP_BASE}/vision_bundle.mjs`);
      this.fs = await this.vis.FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
    } catch (e) { this.vis = null; this.loading = null; throw e; }
  },
  async make(Cls, model, opts) {
    const base = { modelAssetPath: model };
    try { return await Cls.createFromOptions(this.fs, { baseOptions: { ...base, delegate: 'GPU' }, runningMode: 'VIDEO', ...opts }); }
    catch { return await Cls.createFromOptions(this.fs, { baseOptions: { ...base, delegate: 'CPU' }, runningMode: 'VIDEO', ...opts }); }
  },
  // one start at a time; a stop() during it wins
  start() { return this.starting ||= this._start().finally(() => { this.starting = null; }); },
  async _start() {
    const gen = this.gen = (this.gen || 0) + 1;
    if (!this.live()) {
      this.release();
      UI.status('Asking for the camera');
      let s; try { s = await this.camera(); } finally { UI.status(''); }
      if (gen !== this.gen || !(this.gaze || this.hands)) { s.getTracks().forEach(t => t.stop()); return; }
      this.stream = s;
      const v = $('#camv'); v.muted = true; v.playsInline = true; v.srcObject = s; v.play().catch(() => {});
      $('#cam').ondblclick = () => { this.preview = false; LS.set('camPreview', false); this.showPreview(); UI.toast('Camera preview hidden · Shift+C shows it'); };
    }
    this.showPreview();
    UI.status('Loading vision models');
    try {
      await (this.loading ||= this.load());
      if (this.gaze && !this.face) this.face = await this.make(this.vis.FaceLandmarker, `${MP_MODELS}/face_landmarker/face_landmarker/float16/1/face_landmarker.task`, { numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true });
      if (this.hands && !this.hand) this.hand = await this.make(this.vis.HandLandmarker, `${MP_MODELS}/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`, { numHands: 2, minHandDetectionConfidence: .6, minTrackingConfidence: .5 });
    } finally { UI.status(''); }
    if (gen !== this.gen || !(this.gaze || this.hands)) return;
    if (!this.raf) this.loop();
  },
  release() {
    this.stream?.getTracks().forEach(t => t.stop()); this.stream = null;
    const v = $('#camv'); if (v) { v.pause(); v.srcObject = null; }
  },
  stop() {
    this.gen = (this.gen || 0) + 1; // cancels a start in flight
    cancelAnimationFrame(this.raf); this.raf = 0; this.lastT = 0;
    this.release();
    $('#cam').hidden = true; $('#gdot').hidden = true; Look.reset(); $('#hcur').hidden = true; this.endHand(); Guide.show(false);
  },
  showPreview() { $('#cam').hidden = !(this.preview && this.stream); Guide.dock(); },
  togglePreview() { this.preview = !this.preview; LS.set('camPreview', this.preview); this.showPreview(); },
  loop() {
    this.raf = requestAnimationFrame(() => this.loop());
    const v = $('#camv'); if (!v || v.readyState < 2 || v.currentTime === this.lastT) return; this.lastT = v.currentTime;
    const now = performance.now(), c = $('#camc');
    if (this.preview && (c.width !== v.videoWidth || c.height !== v.videoHeight)) { c.width = v.videoWidth; c.height = v.videoHeight; }
    const g = this.preview ? c.getContext('2d') : null; g?.clearRect(0, 0, c.width, c.height);
    try {
      if (this.gaze && this.face && !Lab.on) this.onFace(this.face.detectForVideo(v, now), v, g);
      if (this.hands && this.hand) this.onHands(this.hand.detectForVideo(v, now + .1), v, g);
    } catch (e) { console.warn(e); }
  },

  // ---------- gaze: geometric 3D model ----------
  // The face matrix gives head pose; each eye's iris offset (in the head's own frame) gives an
  // eye-in-head angle; the gaze ray from the eye is cut with the camera plane (z = 0, cm), and
  // calibration fits a gain, a per-eye zero and an affine map from that plane to the screen.
  // Head motion is handled by the geometry, so it no longer has to be learned.
  FOV: 63, // MediaPipe's assumed vertical field of view
  features(r, v) {
    const L = r.faceLandmarks?.[0], M = r.facialTransformationMatrixes?.[0]?.data;
    if (!L || L.length < 478 || !M || M.length < 16) return null;
    const d = Array.from(M), cm = Math.abs(d[14]) > Math.abs(d[11]);
    const at = (i, j) => cm ? d[j * 4 + i] : d[i * 4 + j];
    let Rm = [0, 1, 2].map(i => [0, 1, 2].map(j => at(i, j))), T = [at(0, 3), at(1, 3), at(2, 3)];
    for (let j = 0; j < 3; j++) { const n = Math.hypot(Rm[0][j], Rm[1][j], Rm[2][j]) || 1; for (let i = 0; i < 3; i++) Rm[i][j] /= n; }
    // express pose in image axes: x right, y up, face at negative z
    const S = [Math.sign(Rm[0][0] * (L[263].x - L[33].x)) || 1, Math.sign(Rm[1][1]) || 1, T[2] > 0 ? -1 : 1];
    Rm = Rm.map((row, i) => row.map(x => x * S[i])); T = T.map((x, i) => x * S[i]);
    const ax = [Rm[0][0], Rm[1][0], Rm[2][0]], ay = [Rm[0][1], Rm[1][1], Rm[2][1]];
    let n = [Rm[0][2], Rm[1][2], Rm[2][2]]; if (n[2] < 0) n = n.map(x => -x);
    const Dz = -T[2]; if (!(Dz > 8 && Dz < 400) || n[2] < .2) return null;
    const asp = v.videoWidth / v.videoHeight, f = 1 / Math.tan(this.FOV * Math.PI / 360);
    const U = p => [(p.x - .5) * 2 * asp / f * Dz, (.5 - p.y) * 2 / f * Dz, -Dz];
    const inPlane = (dx, dy) => [dx, dy, -(dx * n[0] + dy * n[1]) / n[2]];
    const bs = {}; (r.faceBlendshapes?.[0]?.categories || []).forEach(c => bs[c.categoryName] = c.score);
    if (((bs.eyeBlinkLeft || 0) + (bs.eyeBlinkRight || 0)) / 2 > .5) return { blink: true };
    const eye = (a, b, top, bot, iris) => {
      const pa = U(L[a]), pb = U(L[b]), I = U(L[iris]);
      const wv = inPlane(pb[0] - pa[0], pb[1] - pa[1]), w = Math.hypot(...wv) || 1; // true eye width, unforeshortened
      const open = Math.hypot((L[top].x - L[bot].x) * asp, L[top].y - L[bot].y) / (Math.hypot((L[a].x - L[b].x) * asp, L[a].y - L[b].y) || 1);
      if (open < .1) return null;
      // raw iris offset from the eye's center, in image-plane cm; ray() turns it into head-frame angles
      return { d: [I[0] - (pa[0] + pb[0]) / 2, I[1] - (pa[1] + pb[1]) / 2], s: 3 / w, E: I };
    };
    const eyes = [eye(33, 133, 159, 145, 468), eye(362, 263, 386, 374, 473)];
    if (!eyes[0] && !eyes[1]) return { blink: true };
    const W = v.videoWidth, Hh = v.videoHeight;
    return { eyes, ax, ay, n, T, Dz, bs: GAZE_BS.map(k => bs[k] || 0), pts: [{ x: L[468].x * W, y: L[468].y * Hh }, { x: L[473].x * W, y: L[473].y * Hh }] };
  },
  // gaze ray → point on the camera plane, in cm
  // iris offset in the head's own frame, in cm of a 3 cm-wide eye. The iris sits p cm proud of the
  // eye-corner plane, so head turns shift it in the image; solving with p removes that parallax.
  headOff(F, e, p) {
    const a = F.ax, b = F.ay, n = F.n, rx = e.d[0] - p * n[0], ry = e.d[1] - p * n[1], det = a[0] * b[1] - b[0] * a[1];
    if (Math.abs(det) < 1e-3) return null;
    return [(rx * b[1] - b[0] * ry) / det * e.s, (a[0] * ry - rx * a[1]) / det * e.s];
  },
  ray(F, q) {
    let sx = 0, sy = 0, k = 0;
    F.eyes.forEach((e0, i) => {
      if (!e0) return; const h = this.headOff(F, e0, q[7] ?? .4); if (!h) return; const e = { h, E: e0.E };
      const th = q[0] * (e.h[0] - q[2 + 2 * i]), ph = q[1] * (e.h[1] - q[3 + 2 * i]);
      const dl = [Math.sin(th) * Math.cos(ph), Math.sin(ph), Math.cos(th) * Math.cos(ph)];
      const g = [0, 1, 2].map(j => F.ax[j] * dl[0] + F.ay[j] * dl[1] + F.n[j] * dl[2]);
      // screen plane through the camera, leaning back by q[6] radians about the x axis
      const tau = q[6] || 0, N = [0, -Math.sin(tau), Math.cos(tau)], ng = N[1] * g[1] + N[2] * g[2];
      if (ng < .05) return;
      const t = -(N[1] * e.E[1] + N[2] * e.E[2]) / ng; sx += e.E[0] + t * g[0]; sy += e.E[1] + t * g[1]; k++;
    });
    return k ? [sx / k, sy / k] : null;
  },
  toFrac(A, p) { return [A[0][0] * p[0] + A[1][0] * p[1] + A[2][0], A[0][1] * p[0] + A[1][1] * p[1] + A[2][1]]; },
  fitA(P, Y) { // least squares affine [Sx, Sy, 1] → screen fraction
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], B = [[0, 0], [0, 0], [0, 0]];
    P.forEach((p, k) => { const x = [p[0], p[1], 1]; for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) A[i][j] += x[i] * x[j]; B[i][0] += x[i] * Y[k][0]; B[i][1] += x[i] * Y[k][1]; } });
    for (let i = 0; i < 3; i++) A[i][i] += 1e-6;
    return solveLin(A, B);
  },
  // Levenberg–Marquardt over q = [kx, ky, b0x, b0y, b1x, b1y, screen tilt, iris protrusion]; the affine map is solved exactly inside
  fit(S, W = innerWidth, Hh = innerHeight, o = {}) {
    const k0 = 1 / 1.2, avg = (i, j) => { const v = S.map(s => s.F.eyes[i] && this.headOff(s.F, s.F.eyes[i], .4)?.[j]).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b) / v.length : 0; };
    const qp = o.q0 ? o.q0.slice() : [k0, k0, avg(0, 0), avg(0, 1), avg(1, 0), avg(1, 1), 0, .4], free = o.free ? new Set(o.free) : null;
    const evalq = (q, set) => {
      const P = set.map(s => this.ray(s.F, q)), ok = P.map((p, i) => p ? i : -1).filter(i => i >= 0);
      if (ok.length < 8) return null;
      const A = this.fitA(ok.map(i => P[i]), ok.map(i => set[i].y)), r = [];
      set.forEach((s, i) => { const p = P[i]; if (!p) { r.push(W, Hh); return; } const fr = this.toFrac(A, p); r.push((fr[0] - s.y[0]) * W, (fr[1] - s.y[1]) * Hh); });
      // weak priors settle the scale/offset ambiguity left when the head barely moves
      r.push(250 * (q[0] - k0), 250 * (q[1] - k0), 300 * q[6], 30 * (q[7] - .4)); for (let i = 2; i < 6; i++) r.push(40 * (q[i] - qp[i]));
      return { r, A, P };
    };
    const sse = r => r.reduce((a, b) => a + b * b, 0);
    const lm = (q, set) => {
      let cur = evalq(q, set); if (!cur) return null; let lam = 1e-2;
      for (let it = 0; it < 50; it++) {
        const J = q.map((_, j) => { if (free && !free.has(j)) return cur.r.map(() => 0); const h = 1e-4 * Math.max(1, Math.abs(q[j])), qq = q.slice(); qq[j] += h; const e = evalq(qq, set); return e ? e.r.map((v, k) => (v - cur.r[k]) / h) : cur.r.map(() => 0); });
        const m = q.length, JtJ = Array.from({ length: m }, () => Array(m).fill(0)), Jtr = Array.from({ length: m }, () => [0]);
        for (let a = 0; a < m; a++) { for (let b = a; b < m; b++) { let s = 0; for (let k = 0; k < cur.r.length; k++) s += J[a][k] * J[b][k]; JtJ[a][b] = JtJ[b][a] = s; } let s = 0; for (let k = 0; k < cur.r.length; k++) s += J[a][k] * cur.r[k]; Jtr[a][0] = -s; }
        let improved = false;
        for (let tries = 0; tries < 8 && !improved; tries++) {
          const Mx = JtJ.map((row, a) => row.map((v, b) => a === b ? v * (1 + lam) + 1e-9 : v));
          const dq = solveLin(Mx, Jtr).map(x => x[0]), qn = q.map((v, i) => v + dq[i]), nx = evalq(qn, set);
          if (nx && sse(nx.r) < sse(cur.r)) { const gain = sse(cur.r) - sse(nx.r); q = qn; cur = nx; lam = Math.max(lam / 3, 1e-7); improved = true; if (gain < 1e-6 * sse(cur.r)) it = 99; }
          else lam *= 4;
        }
        if (!improved) break;
      }
      return { q, A: cur.A, P: cur.P };
    };
    const errs = (m, set) => set.map((s, i) => { const p = m.P[i]; if (!p) return Infinity; const fr = this.toFrac(m.A, p); return Math.hypot((fr[0] - s.y[0]) * W, (fr[1] - s.y[1]) * Hh); });
    let m = lm(qp.slice(), S); if (!m) return null;
    // drop outliers (glances away, bad frames) and refit
    const e1 = errs(m, S), med = e1.filter(isFinite).sort((a, b) => a - b)[Math.floor(e1.length / 2)] || 0;
    const keep = S.filter((_, i) => e1[i] < Math.max(3 * med, 40));
    if (keep.length >= 20 && keep.length < S.length) { const m2 = lm(m.q, keep); if (m2) { m = m2; S = keep; } }
    // what you see after smoothing: average the prediction for each dot, then compare
    const by = new Map(); S.forEach((s, i) => { const p = m.P[i]; if (!p) return; const k = s.y.join(), fr = this.toFrac(m.A, p), g = by.get(k) || { y: s.y, x: 0, z: 0, n: 0 }; g.x += fr[0]; g.z += fr[1]; g.n++; by.set(k, g); });
    const e = [...by.values()].map(g => Math.hypot((g.x / g.n - g.y[0]) * W, (g.z / g.n - g.y[1]) * Hh)).sort((a, b) => a - b), medPx = e[Math.floor(e.length / 2)] || 0;
    const pxPerCm = Math.sqrt(Math.abs(m.A[0][0] * W * m.A[1][1] * Hh - m.A[1][0] * W * m.A[0][1] * Hh)) || 1;
    const Dm = S.reduce((a, s) => a + s.F.Dz, 0) / S.length;
    return { v: 3, q: m.q, A: m.A, medPx, deg: Math.atan(medPx / pxPerCm / Dm) * 180 / Math.PI, n: S.length };
  },
  predict(F) {
    const m = this.model; if (!m?.q || !F?.eyes) return null;
    const p = this.ray(F, m.q); if (!p) return null;
    let fr = this.toFrac(m.A, p);
    if (m.lin && m.mix) { const l = this.linPred(m.lin, F); if (l) fr = [fr[0] + m.mix * (l[0] - fr[0]), fr[1] + m.mix * (l[1] - fr[1])]; }
    return { x: fr[0] * innerWidth, y: fr[1] * innerHeight };
  },
  onFace(r, v, g) {
    if (this.hq) r = Iris.apply(r, v, v.videoWidth, v.videoHeight);
    const F = this.features(r, v); if (!F) return;
    if (g && F.pts) { g.fillStyle = '#e07a55'; F.pts.forEach(p => { g.beginPath(); g.arc(p.x, p.y, 3, 0, 7); g.fill(); }); }
    if (F.blink) return;
    this.feat = F; this.featT = performance.now(); this.recent.push({ F, t: this.featT }); if (this.recent.length > 12) this.recent.shift();
    if (this.calib?.collect) this.calib.samples.push({ F, y: this.calib.target, t: performance.now() });
    const p = this.predict(F); if (!p) return;
    const o = GazeFilter.f({ x: p.x + this.bias.x, y: p.y + this.bias.y }, performance.now() / 1000);
    this.gp = { x: clamp(o.x, 0, innerWidth), y: clamp(o.y, 0, innerHeight) }; this.gt = performance.now(); this.fixDur = o.dur;
    if (!this.calib) { const d = $('#gdot'); d.hidden = false; d.style.left = this.gp.x + 'px'; d.style.top = this.gp.y + 'px'; Look.update(this.gp); }
  },
  gazeWorld() { return this.gaze && this.gp && performance.now() - this.gt < 700 ? R.toWorld(this.gp) : null; },
  // A click is a label only when the eyes had already settled near it: a fixation of 200 ms or more,
  // within about 2.5× the tested error. The last few frames before the click become labelled samples,
  // and the whole model is refit with them (shifting by a shared offset made free-look error worse on
  // a real recording: head pose, not a constant offset, drives most of the error).
  nudge(sp) {
    if (!this.gaze || !this.gp || this.calib || !this.model?.q || performance.now() - this.gt > 200 || (this.fixDur || 0) < .2) return;
    const err = clamp(2.5 * (this.model.test || this.model.medPx || 120), 220, 600);
    if (Math.hypot(sp.x - this.gp.x, sp.y - this.gp.y) > err) return;
    const now = performance.now(), y = [sp.x / innerWidth, sp.y / innerHeight];
    const S = this.recent.filter(r => now - r.t < 260).slice(-4).map(r => ({ F: this.slim(r.F), y }));
    if (!S.length) return;
    const D = this.data || (this.data = { cal: [], clicks: [], free: null });
    D.clicks.push({ at: Date.now(), S }); D.clicks = D.clicks.filter(c => Date.now() - c.at < 14 * 864e5).slice(-40);
    this.nudges = (this.nudges || 0) + 1; this.saveData();
    clearTimeout(this.refitT); this.refitT = setTimeout(() => this.refit(), 400);
  },
  slim(F) { // what the models need from a frame, rounded so a few hundred fit in storage
    const r = a => a.map(v => Math.round(v * 1e4) / 1e4);
    return { eyes: F.eyes.map(e => e && { d: r(e.d), s: Math.round(e.s * 1e4) / 1e4, E: r(e.E) }), ax: r(F.ax), ay: r(F.ay), n: r(F.n), T: r(F.T || [0, 0, -F.Dz]), Dz: Math.round(F.Dz * 100) / 100, bs: r(F.bs || GAZE_BS.map(() => 0)) };
  },
  saveData() { // trims the calibration samples if storage is full
    for (let i = 0; i < 3; i++) { try { localStorage.setItem('panno:gazeData', JSON.stringify(this.data)); return; } catch (e) { this.data.cal = this.data.cal.slice(-Math.floor(this.data.cal.length / 2)); } }
  },
  keepCal(S) { // spread up to 300 calibration samples across the session
    const k = Math.max(1, S.length / 300); const out = []; for (let i = 0; i < S.length && out.length < 300; i += k) out.push(S[Math.floor(i)]);
    this.data = { cal: out.map(s => ({ F: this.slim(s.F), y: s.y })), clicks: [], free: null }; this.saveData();
  },
  // ---- the learned (linear) half: ridge on head-frame iris offsets, head pose and eye blendshapes.
  // On a real recording it beat the 3D model (≈165 vs 250 px) once there was enough head-pose variety,
  // and did far worse with little; so it only joins in once clicks have given it variety and it wins
  // on clicks it hasn't seen.
  linX(F) {
    const h0 = F.eyes[0] && this.headOff(F, F.eyes[0], .4), h1 = F.eyes[1] && this.headOff(F, F.eyes[1], .4);
    if (!h0 && !h1) return null; const a = h0 || h1, b = h1 || h0, h = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const n = F.n, T = F.T || [0, 0, -F.Dz], Dz = F.Dz, E = F.eyes.filter(Boolean).reduce((s, e, _, A) => [s[0] + e.E[0] / A.length, s[1] + e.E[1] / A.length], [0, 0]);
    const yaw = n[0] / n[2], pit = n[1] / n[2];
    return [[...a, ...b, ...n, ...F.ax, F.ay[0], F.ay[1], ...T, Dz],
      [E[0], E[1], Dz * yaw, Dz * pit, Dz * h[0], Dz * h[1], h[0], h[1], yaw, pit, Dz, F.ax[1], ...(F.bs || GAZE_BS.map(() => 0))]];
  },
  linFit(S, lam = 10) {
    const X = S.map(s => this.linX(s.F)), ok = S.map((_, i) => i).filter(i => X[i]); if (ok.length < 40) return null;
    return [0, 1].map(k => {
      const R = ok.map(i => X[i][k]), p = R[0].length, mu = Array(p).fill(0), sd = Array(p).fill(0);
      R.forEach(r => r.forEach((v, j) => mu[j] += v / R.length)); R.forEach(r => r.forEach((v, j) => sd[j] += (v - mu[j]) ** 2 / R.length));
      for (let j = 0; j < p; j++) sd[j] = Math.sqrt(sd[j]) || 1;
      const Z = R.map(r => [1, ...r.map((v, j) => (v - mu[j]) / sd[j])]);
      // ridge() leaves the first column unpenalised; scale λ to match per-sample ridge on standardised data
      return { mu, sd, W: ridge(Z, ok.map(i => S[i].y), lam) };
    });
  },
  linPred(L, F) {
    const X = this.linX(F); if (!X) return null; let x = 0, y = 0;
    L.forEach((m, k) => { const z = [1, ...X[k].map((v, j) => (v - m.mu[j]) / m.sd[j])]; z.forEach((v, j) => { x += v * m.W[j][0] / 2; y += v * m.W[j][1] / 2; }); });
    return [x, y];
  },
  refit() {
    const D = this.data, m0 = this.model; if (!D || !m0?.q || this.calib) return;
    const W = innerWidth, Hh = innerHeight, cl = D.clicks.flatMap(c => c.S);
    if (!D.cal.length && D.clicks.length < 5) return;
    const set = (cal, groups) => [...cal, ...groups.flatMap(c => [...c.S, ...c.S, ...c.S])]; // clicks count 3×
    const free = D.free && D.clicks.length < 8 ? D.free : null;
    const g = this.fit(set(D.cal, D.clicks), W, Hh, { q0: m0.q, free }); if (!g) return;
    let lin = null, mix = 0;
    if (D.clicks.length >= 10) { // let the linear half in only if it wins on the last 3 clicks, left out of its fit
      const hold = D.clicks.slice(-3), rest = D.clicks.slice(0, -3), g2 = this.fit(set(D.cal, rest), W, Hh, { q0: m0.q, free }), l2 = g2 && this.linFit(set(D.cal, rest));
      if (l2) {
        const errAt = w => hold.map(c => { let sx = 0, sy = 0, n = 0; c.S.forEach(s => { const p = this.ray(s.F, g2.q); if (!p) return; let f = this.toFrac(g2.A, p); const l = this.linPred(l2, s.F); if (l) f = [f[0] + w * (l[0] - f[0]), f[1] + w * (l[1] - f[1])]; sx += f[0]; sy += f[1]; n++; }); return n ? Math.hypot((sx / n - c.S[0].y[0]) * W, (sy / n - c.S[0].y[1]) * Hh) : 1e9; }).sort((a, b) => a - b)[1];
        const e0 = errAt(0), cand = [.5, 1].map(w => [w, errAt(w)]).sort((a, b) => a[1] - b[1])[0];
        if (cand[1] < .9 * e0) { mix = cand[0]; lin = this.linFit(set(D.cal, D.clicks)); }
      }
    }
    this.model = { ...m0, q: g.q, A: g.A, medPx: g.medPx, deg: g.deg, lin, mix: lin ? mix : 0, clicks: D.clicks.length };
    LS.set('gazeModel3d', this.model);
  },
  setHQ(on, model) {
    this.hq = !!on; LS.set('gazeHQ', this.hq);
    if (model) { this.model = { ...model, hq: this.hq }; LS.set('gazeModel3d', this.model); this.data = null; LS.set('gazeData', null); this.bias = { x: 0, y: 0 }; GazeFilter.reset(); }
    if (this.stream) { this.release(); if (this.gaze || this.hands) this.start(); }
  },
  // ---- calibration ----
  // Full (about 25 s): a moving dot, 5 still dots, 2 dots while moving the head, then 4 test dots.
  // Your eye numbers (gains, resting iris positions, iris depth) are kept; a quick touch-up (5 dots,
  // about 6 s) refits only the screen numbers (screen map and tilt) when the laptop or camera moves.
  EYE_Q: [0, 1, 2, 3, 4, 5, 7],
  async runDots(C, pts, settle, hold) {
    const dot = C.dot;
    for (const [fx, fy] of pts) {
      if (C.cancel) return;
      C.at(fx, fy); dot.style.transform = 'scale(1.6)'; await sleep(settle); dot.style.transform = 'scale(.6)';
      C.target = [fx, fy]; C.collect = true; await sleep(hold); C.collect = false;
    }
  },
  async pursuit(C, secs) { // the dot glides; each sample is labelled later with where the dot was a moment earlier
    const dot = C.dot, t0 = performance.now(); dot.style.transition = 'none'; dot.style.transform = 'scale(.75)';
    const pos = s => [.5 + .43 * Math.sin(2 * Math.PI * s / 5 - Math.PI / 2) * Math.min(1, s / .8), .5 + .41 * Math.sin(2 * Math.PI * s / 3.4)];
    C.track = []; C.collect = true; C.target = null;
    await new Promise(res => {
      const step = () => {
        if (C.cancel) return res();
        const s = (performance.now() - t0) / 1000; if (s > secs) return res();
        const [x, y] = pos(s); C.at(x, y); C.track.push({ t: performance.now(), y: [x, y] }); requestAnimationFrame(step);
      };
      step();
    });
    C.collect = false; dot.style.transition = '';
  },
  labelPursuit(S, track, lagMs) {
    const at = t => { let i = track.findIndex(p => p.t >= t); if (i <= 0) return i === 0 ? track[0].y : null; const a = track[i - 1], b = track[i], k = (t - a.t) / (b.t - a.t || 1); return [lerp(a.y[0], b.y[0], k), lerp(a.y[1], b.y[1], k)]; };
    return S.map(s => { const y = at(s.t - lagMs); return y ? { F: s.F, y } : null; }).filter(Boolean);
  },
  bestLag(S, track) { // pick the eye's lag behind the moving dot by how well a quick fit lines up
    if (S.length < 30) return 100;
    let best = 100, be = Infinity;
    for (const lag of [0, 40, 80, 120, 160, 220]) {
      const L = this.labelPursuit(S, track, lag), q0 = [1 / 1.2, 1 / 1.2, 0, 0, 0, 0, 0, .4];
      const P = L.map(s => this.ray(s.F, q0)), ok = P.map((p, i) => p ? i : -1).filter(i => i >= 0); if (ok.length < 20) continue;
      const A = this.fitA(ok.map(i => P[i]), ok.map(i => L[i].y));
      const e = ok.reduce((a, i) => { const f = this.toFrac(A, P[i]); return a + (f[0] - L[i].y[0]) ** 2 + (f[1] - L[i].y[1]) ** 2; }, 0) / ok.length;
      if (e < be) { be = e; best = lag; }
    }
    return best;
  },
  testErr(m, S) { // per test dot: error of the averaged prediction
    const by = new Map();
    S.forEach(s => { const p = this.ray(s.F, m.q); if (!p) return; const f = this.toFrac(m.A, p), k = s.y.join(), g = by.get(k) || { y: s.y, x: 0, z: 0, n: 0 }; g.x += f[0]; g.z += f[1]; g.n++; by.set(k, g); });
    return [...by.values()].filter(g => g.n >= 4).map(g => ({ y: g.y, e: Math.hypot((g.x / g.n - g.y[0]) * innerWidth, (g.z / g.n - g.y[1]) * innerHeight) }));
  },
  async calibOpen(intro) {
    const el = $('#calib'), msg = $('#calmsg'); el.hidden = false; $('#gdot').hidden = true;
    el.querySelectorAll('.pt').forEach(x => x.remove());
    const C = this.calib = { samples: [], collect: false, target: null, cancel: false, track: null, msg };
    C.esc = e => { if (e.key === 'Escape') C.cancel = true; }; addEventListener('keydown', C.esc);
    msg.className = 'msg'; msg.textContent = intro; await sleep(1200); msg.textContent = '';
    C.dot = document.createElement('div'); C.dot.className = 'pt'; el.appendChild(C.dot);
    C.at = (fx, fy) => { C.dot.style.left = fx * innerWidth + 'px'; C.dot.style.top = fy * innerHeight + 'px'; };
    return C;
  },
  calibClose(C) { removeEventListener('keydown', C.esc); $('#calib').hidden = true; C.dot?.remove(); this.calib = null; },
  take(C) { const s = C.samples; C.samples = []; return s; },
  async calibrate() {
    if (!this.gaze) { await this.toggle('gaze'); if (this.model && !this.calib) return; if (!this.gaze) return; }
    if (this.calib) return;
    const C = await this.calibOpen('Follow the dot with your eyes');
    await this.pursuit(C, 8); const pur = this.take(C);
    await this.runDots(C, [[.5, .5], [.07, .09], [.93, .09], [.93, .91], [.07, .91]], 600, 900); const still = this.take(C);
    if (!C.cancel) {
      C.msg.className = 'msg top'; C.msg.textContent = 'Keep your eyes on the dot and slowly move your head around';
      await this.runDots(C, [[.5, .5], [.3, .7]], 500, 2600); C.msg.textContent = '';
    }
    const head = this.take(C);
    if (!C.cancel) { C.msg.className = 'msg top'; C.msg.textContent = 'Last: 4 test dots'; }
    await this.runDots(C, [[.3, .27], [.7, .27], [.7, .73], [.3, .73]], 650, 800); const test = this.take(C);
    const track = C.track || []; this.calibClose(C);
    if (C.cancel) return;
    const lag = this.bestLag(pur, track), core = [...still, ...head], withPur = [...core, ...this.labelPursuit(pur, track, lag)];
    if (withPur.length < 60) { UI.toast("Couldn't see your eyes well enough; try better light", true); return; }
    // the test dots are not used in the fit, so their error is the honest number; it also decides
    // whether the moving-dot samples help (they don't if the eyes didn't follow the dot)
    const medOf = te => te.length ? te.map(t => t.e).sort((a, b) => a - b)[te.length >> 1] : Infinity;
    const cands = [[withPur, this.fit(withPur)], ...(core.length >= 60 ? [[core, this.fit(core)]] : [])].filter(c => c[1]).map(([S, f]) => ({ S, m: f, te: this.testErr(f, test) }));
    if (!cands.length) { UI.toast("Couldn't fit your eyes; try again with your face centered", true); return; }
    cands.sort((a, b) => medOf(a.te) - medOf(b.te));
    let { m, te, S: base } = cands[0]; const med = te.length ? medOf(te) : m.medPx;
    const bad = te.filter(t => t.e > Math.max(80, 2 * med));
    // the linear half joins only if it beats the 3D model on the test dots (it needs plenty of head movement)
    let lin = null, mix = 0; const l0 = this.linFit(base);
    if (l0 && test.length) {
      const errW = w => { const by = new Map(); test.forEach(s => { const p = this.ray(s.F, m.q); if (!p) return; let f = this.toFrac(m.A, p); const l = this.linPred(l0, s.F); if (l) f = [f[0] + w * (l[0] - f[0]), f[1] + w * (l[1] - f[1])]; const k = s.y.join(), g = by.get(k) || { y: s.y, x: 0, z: 0, n: 0 }; g.x += f[0]; g.z += f[1]; g.n++; by.set(k, g); }); return medOf([...by.values()].map(g => ({ e: Math.hypot((g.x / g.n - g.y[0]) * innerWidth, (g.z / g.n - g.y[1]) * innerHeight) }))); };
      const c = [.5, 1].map(w => [w, errW(w)]).sort((a, b) => a[1] - b[1])[0]; if (c[1] < .9 * med) { mix = c[0]; lin = 1; }
    }
    const all = [...base, ...test]; const m2 = this.fit(all); if (m2) m = m2; // then learn from them too
    if (lin) { m.lin = this.linFit(all); m.mix = mix; }
    m.test = med; m.testDeg = (m.deg || 0) * med / (m.medPx || 1);
    m.hq = !!this.hq; m.at = Date.now(); m.touched = Date.now(); m.lag = lag; m.pursuit = base === withPur;
    this.model = m; LS.set('gazeModel3d', m); this.keepCal(all); this.bias = { x: 0, y: 0 }; GazeFilter.reset();
    UI.toast(`Eyes calibrated · tested at about ${Math.round(med)} px (${m.testDeg.toFixed(1)}°)${bad.length ? ` · ${bad.length} weak spot${bad.length > 1 ? 's' : ''} added to the fit` : ''}`);
  },
  async touchUp() {
    if (!this.model?.q) return this.calibrate();
    if (!this.gaze) { await this.toggle('gaze'); if (!this.gaze) return; }
    if (this.calib) return;
    const C = await this.calibOpen('Quick touch-up: look at each dot');
    await this.runDots(C, [[.5, .5], [.08, .1], [.92, .1], [.92, .9], [.08, .9]], 500, 700); const S = this.take(C);
    this.calibClose(C); if (C.cancel) return;
    const m = this.fit(S, innerWidth, innerHeight, { q0: this.model.q, free: [6] });
    if (!m) { UI.toast("Couldn't see your eyes well enough for the touch-up", true); return; }
    this.model = { ...this.model, q: m.q, A: m.A, touched: Date.now(), lin: null, mix: 0 }; LS.set('gazeModel3d', this.model);
    // the screen moved: old samples describe the old setup, so the touch-up dots become the base and clicks refit the screen map first
    this.data = { cal: S.map(s => ({ F: this.slim(s.F), y: s.y })), clicks: [], free: [6] }; this.saveData(); this.bias = { x: 0, y: 0 }; GazeFilter.reset();
    UI.toast(`Touched up · about ${Math.round(m.medPx)} px`);
  },

  // ---------- hands ----------
  h: null, // active single-hand interaction
  two: null, hist: [], cool: 0, poseT: { fist: 0, thumb: 0 }, seenT: 0,
  sp(lm) { // mirrored camera → screen, using a comfortable central region
    const x = 1 - lm.x, y = lm.y;
    return { x: clamp((x - .15) / .7, 0, 1) * innerWidth, y: clamp((y - .12) / .6, 0, 1) * innerHeight };
  },
  state(L) {
    const d = (a, b) => Math.hypot(L[a].x - L[b].x, L[a].y - L[b].y), size = d(0, 9) || .1;
    const ext = (tip, pip) => d(0, tip) > d(0, pip) * 1.15;
    const fingers = [ext(8, 6), ext(12, 10), ext(16, 14), ext(20, 18)];
    const pinchD = d(4, 8) / size;
    const thumbUp = L[4].y < L[2].y - size * .45 && L[4].y < L[5].y - size * .2 && !fingers.some(Boolean);
    return { fingers, open: fingers.filter(Boolean).length >= 4, fist: !fingers.some(Boolean) && !thumbUp && d(4, 9) / size < .9, thumbUp, pinchD, size,
      pt: { x: (L[4].x + L[8].x) / 2, y: (L[4].y + L[8].y) / 2 }, wrist: L[0] };
  },
  onHands(r, v, g) {
    const hands = (r.landmarks || []).map(L => ({ L, ...this.state(L) }));
    const now = performance.now();
    if (!hands.length) {
      $('#hcur').hidden = true; this.endHand(); this.two = null; this.hist = []; this.poseT = { fist: 0, thumb: 0 };
      if (g) this.drawHands(g, [], v, []);
      Guide.set({ seen: false, n: 0 }); return;
    }
    this.seenT = now;
    // pinch with hysteresis per hand index
    // pinch: closes at .32; lets go as soon as the fingers clearly start to open (rising .1 above the
    // tightest point of this pinch) or pass .42, so release follows the hand instead of lagging
    this.pinchMin ||= [];
    hands.forEach((h, i) => {
      const was = this.pinchWas?.[i], mn = was ? Math.min(this.pinchMin[i] ?? h.pinchD, h.pinchD) : h.pinchD;
      this.pinchRel ||= [];
      const letGo = was && (h.pinchD >= .42 || h.pinchD - mn >= .1);
      this.pinchRel[i] = letGo ? (this.pinchRel[i] || 0) + 1 : 0;
      h.pinch = was ? this.pinchRel[i] < 2 : h.pinchD < .32; // two frames in a row, so one noisy frame doesn't drop a drag
      this.pinchMin[i] = h.pinch ? mn : undefined;
    });
    this.pinchWas = hands.map(h => h.pinch);
    if (g) this.drawHands(g, hands.map(h => h.L), v, hands);
    // two-hand zoom
    const pin = hands.filter(h => h.pinch);
    if (pin.length >= 2) {
      const a = this.sp(pin[0].pt), b = this.sp(pin[1].pt), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, dd = dist(a, b);
      if (!this.two) { this.endHand(); this.two = { d0: dd, z0: D.cam.z, w0: R.toWorld(m) }; }
      const z = clamp(this.two.z0 * dd / Math.max(this.two.d0, 20), .04, 16);
      D.cam = { x: m.x / z - this.two.w0.x, y: m.y / z - this.two.w0.y, z }; R.dirty();
      Guide.set({ seen: true, n: hands.length, active: 'zoom', cur: m, mode: 'zoom', label: Math.round(z * 100) + '%' }); return;
    }
    if (this.two) { this.two = null; Save.soon(); }
    const h = pin[0] || hands[0];
    const raw = this.sp(h.pt), t = now / 1000;
    this.hx ||= new OneEuro(1.2, .008); this.hy ||= new OneEuro(1.2, .008);
    const sp = { x: this.hx.f(raw.x, t), y: this.hy.f(raw.y, t) }, wp = R.toWorld(sp);
    if (h.pinch) this.pinchMove(sp, wp, now); else if (this.h) this.endHand(sp, wp);
    let pose = null;
    if (!h.pinch && !this.h) pose = this.poses(h, now);
    // what the person sees: which pose we read, and how far along a held one is
    const s = this.h;
    let st;
    if (s) st = s.mode === 'wait' ? { active: 'pinch', mode: 'pinch', prog: clamp((now - s.t0) / 650, 0, 1), hint: 'hold' }
      : { active: s.mode === 'talk' ? 'hold' : 'pinch', mode: s.mode, label: { drag: 'Grab', pan: 'Pan', talk: 'Talk' }[s.mode] };
    else if (pose) st = pose;
    else st = { active: 'point', mode: 'point', near: h.pinchD < .5 ? 1 - (h.pinchD - .32) / .18 : 0 };
    Guide.set({ seen: true, n: hands.length, cur: sp, ...st });
  },
  pinchMove(sp, wp, now) {
    let s = this.h;
    if (!s) {
      const hit = shapeAt(wp, 10 / D.cam.z);
      s = this.h = { mode: 'wait', sp0: sp, wp0: wp, t0: now, hit, cam0: { ...D.cam } };
      if (hit && !D.sel.has(hit.id)) D.select([hit.id]);
      return;
    }
    const moved = dist(sp, s.sp0);
    if (s.mode === 'wait') {
      if (moved > 14) {
        if (s.hit) {
          const ids = new Set(D.sel.size ? D.sel : [s.hit.id]);
          [...ids].forEach(id => { const x = D.get(id); if (x?.type === 'frame') childrenOf(x).forEach(c => ids.add(c.id)); });
          s.orig = [...ids].map(id => D.get(id)).filter(x => x && !x.locked).map(x => ({ id: x.id, x: x.x, y: x.y }));
          s.mode = 'drag';
        } else s.mode = 'pan';
      } else if (now - s.t0 > 650) { s.mode = 'talk'; Voice.startAt(sp, s.hit ? center(bounds(s.hit)) : wp, 'hand'); }
    }
    if (s.mode === 'drag') { const dx = wp.x - s.wp0.x, dy = wp.y - s.wp0.y; s.orig.forEach(o => D.update(o.id, { x: o.x + dx, y: o.y + dy })); }
    else if (s.mode === 'pan') { D.cam = { ...D.cam, x: s.cam0.x + (sp.x - s.sp0.x) / D.cam.z, y: s.cam0.y + (sp.y - s.sp0.y) / D.cam.z }; R.dirty(); }
    else if (s.mode === 'talk') Voice.onMove(sp, wp);
  },
  endHand(sp, wp) {
    const s = this.h; if (!s) return; this.h = null;
    if (s.mode === 'drag') { H.commit(); LiveRender.kick(); }
    else if (s.mode === 'pan') Save.soon();
    else if (s.mode === 'talk') Voice.endHold(wp || null, false);
  },
  poses(h, now) { // returns what to show; fires undo / redo / cancel
    if (now < this.cool) return { active: this.lastFire, mode: 'point' };
    const fire = (k, label, fn) => { fn(); this.cool = now + 1100; this.lastFire = k; Guide.flash(k, label); return { active: k, mode: 'point', prog: 1 }; };
    // wave: open palm swinging side to side → undo
    let wave = 0;
    if (h.open) {
      this.hist.push({ x: h.wrist.x, t: now }); this.hist = this.hist.filter(p => now - p.t < 1200);
      let turns = 0, dir = 0, ext = this.hist[0]?.x;
      for (const p of this.hist) { const d = p.x - ext; if (Math.abs(d) > .035) { const s = Math.sign(d); if (dir && s !== dir) turns++; dir = s; ext = p.x; } else if ((dir > 0 && p.x > ext) || (dir < 0 && p.x < ext)) ext = p.x; }
      if (turns >= 3) { this.hist = []; return fire('wave', H.i > 0 ? 'Undo' : 'Nothing to undo', () => H.undo()); }
      wave = turns / 3;
    } else this.hist = [];
    // held poses
    const need = { fist: 650, thumb: 450 };
    for (const k of ['fist', 'thumb']) {
      const on = k === 'fist' ? h.fist : h.thumbUp;
      if (!on) { this.poseT[k] = 0; continue; }
      if (!this.poseT[k]) this.poseT[k] = now;
      const p = (now - this.poseT[k]) / need[k];
      if (p >= 1) {
        this.poseT[k] = 0;
        if (k === 'thumb') return fire('thumb', H.i < H.stack.length - 1 ? 'Redo' : 'Nothing to redo', () => H.redo());
        if (Voice.hold) return fire('fist', 'Cancelled', () => Voice.cancelHold());
        if (D.sel.size) return fire('fist', 'Deselected', () => { D.select([]); R.dirty(); });
        return fire('fist', 'Nothing to cancel', () => {});
      }
      return { active: k, mode: k, prog: p };
    }
    if (wave > 0) return { active: 'wave', mode: 'point', prog: wave };
    return null;
  },
  drawHands(g, all, v, hs) {
    const W = v.videoWidth, Hh = v.videoHeight, C = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17]];
    g.lineWidth = 2;
    all.forEach((L, k) => {
      const on = hs[k]?.pinch;
      g.strokeStyle = on ? 'rgba(224,122,85,.95)' : 'rgba(122,162,247,.9)'; g.fillStyle = '#e07a55';
      C.forEach(ch => { g.beginPath(); ch.forEach((i, j) => j ? g.lineTo(L[i].x * W, L[i].y * Hh) : g.moveTo(L[i].x * W, L[i].y * Hh)); g.stroke(); });
      [4, 8].forEach(i => { g.beginPath(); g.arc(L[i].x * W, L[i].y * Hh, on ? 6 : 4, 0, 7); g.fill(); });
      g.setLineDash(on ? [] : [3, 3]); g.strokeStyle = on ? '#e07a55' : 'rgba(255,255,255,.5)';
      g.beginPath(); g.moveTo(L[4].x * W, L[4].y * Hh); g.lineTo(L[8].x * W, L[8].y * Hh); g.stroke(); g.setLineDash([]);
    });
  }
};
addEventListener('pointerdown', e => { if (e.button === 0) Vision.nudge({ x: e.clientX, y: e.clientY }); }, true);
addEventListener('keydown', e => { if (e.shiftKey && e.key === 'C' && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName) && !document.activeElement?.isContentEditable) Vision.togglePreview(); });

// ---------- gesture guide + hand cursor feedback ----------
const GUIDE = [['point', '✋', 'Move'], ['pinch', '🤏', 'Grab · pan'], ['hold', '🤏', 'Hold · talk'], ['zoom', '🤏🤏', 'Zoom'], ['wave', '👋', 'Undo'], ['thumb', '👍', 'Redo'], ['fist', '✊', 'Cancel']];
const Guide = {
  on: false, min: LS.get('guideMin', false), fl: null, last: {},
  build() {
    const g = $('#gguide'); if (g.dataset.b) return; g.dataset.b = 1;
    g.innerHTML = `<div class="gh"><span class="gdot"></span><span id="gstat">Show a hand</span><button class="ib" id="gmin" title="Guide"></button></div>`
      + `<div class="grows">${GUIDE.map(([k, e, w]) => `<div class="gr" data-g="${k}"><span class="ge">${e}</span><span>${w}</span><i></i></div>`).join('')}</div>`;
    $('#gmin').onclick = () => { this.min = !this.min; LS.set('guideMin', this.min); this.paintMin(); };
    $('#hcur').innerHTML = '<svg viewBox="0 0 44 44"><circle class="r0" cx="22" cy="22" r="18"/><circle class="r1" cx="22" cy="22" r="18" pathLength="100"/></svg><b></b><span class="hl" hidden></span>';
    this.paintMin();
  },
  paintMin() { $('#gguide').classList.toggle('min', this.min); $('#gmin').innerHTML = icon(this.min ? 'plus' : 'minus'); },
  show(on) { this.build(); this.on = on; $('#gguide').hidden = !on; if (on) { this.dock(); this.set({ seen: false }); } },
  dock() { const g = $('#gguide'); if (g) g.style.bottom = (Vision.preview && Vision.stream ? 230 : 70) + 'px'; },
  flash(k, label) { this.fl = { k, label, t: performance.now() }; },
  set(st) {
    if (!this.on) return;
    const now = performance.now(), fl = this.fl && now - this.fl.t < 900 ? this.fl : null;
    const stat = st.seen ? (st.n > 1 ? 'Two hands' : 'Hand found') : 'Show a hand';
    if (this.last.stat !== stat) { $('#gstat').textContent = stat; $('#gguide').classList.toggle('seen', !!st.seen); this.last.stat = stat; }
    const active = fl ? fl.k : st.active, progRow = st.hint === 'hold' ? 'hold' : active, prog = fl ? 1 : (st.prog || 0);
    $$('#gguide .gr').forEach(r => {
      const k = r.dataset.g; r.classList.toggle('on', k === active || (k === progRow && prog > 0)); r.classList.toggle('done', !!fl && k === fl.k);
      r.querySelector('i').style.width = (k === progRow ? prog * 100 : 0) + '%';
    });
    const cur = $('#hcur');
    if (!st.seen || !st.cur) { cur.hidden = true; return; }
    cur.hidden = false; cur.style.left = st.cur.x + 'px'; cur.style.top = st.cur.y + 'px';
    const mode = fl ? 'done' : st.mode || 'point';
    if (this.last.mode !== mode) { cur.className = 'm-' + mode; this.last.mode = mode; }
    cur.style.setProperty('--n', clamp(st.near || 0, 0, 1).toFixed(2));
    const ringP = st.hint === 'hold' || mode === 'fist' || mode === 'thumb' || (active === 'wave' && st.prog) || fl ? prog : 0;
    cur.querySelector('.r1').style.strokeDashoffset = 100 - ringP * 100;
    const label = fl ? fl.label : st.label || (st.hint === 'hold' && prog > .25 ? 'Talk…' : '') || (mode === 'fist' ? 'Cancel…' : mode === 'thumb' ? 'Redo…' : active === 'wave' && st.prog ? 'Undo…' : '');
    if (this.last.label !== label) { const l = cur.querySelector('.hl'); l.textContent = label; l.hidden = !label; this.last.label = label; }
  }
};
