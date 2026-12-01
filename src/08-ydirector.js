// ===== Director: a generative video editor. Pause, say what should change, and every edit becomes a branch =====
IC.film = '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>';
IC.branch = '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="9" r="2"/><path d="M6 7v10M18 11c0 4-6 3-12 6"/>';
const FPS = 24;
const DIR_SYS = `You turn a director's spoken note about a paused video frame into a model request. Decide:
- "look": the change is about how things look (colour, light, style, weather, time of day, costume, props, set dressing, a character's appearance, adding or removing a static thing). It is done by editing this frame as an image and then carrying that look through the shot.
- "flow": the change is about what happens or how it moves (an action, blocking, a character entering or leaving, camera move, pacing, what happens next).
For flow, set "rejoin" true when the note changes only a short moment and the shot should then carry on as before (e.g. "she waves here"), false when it changes what happens from here on (e.g. "then he runs off").
"prompt" is the instruction for the model in plain words, specific and visual; for flow, describe the motion and the camera from this frame. "seconds" is how long the new motion should run (3 to 10, default 5).
Reply with only JSON: {"kind":"look"|"flow","prompt":"...","rejoin":true|false,"seconds":5,"label":"two to four words"}`;

const Director = {
  s: null, el: null, v: null, T: 0, playing: false, drafts: null, jobs: new Map(), thumbs: new Map(), durs: new Map(),
  // ---- the branch tree lives on the video shape ----
  tree() { return this.s.dir; },
  node(id = this.tree().cur) { return this.tree().nodes.find(n => n.id === id); },
  len(n = this.node()) { return n.segs.reduce((a, g) => a + (g.o - g.i), 0); },
  segAt(T, n = this.node()) { let t = 0; for (let k = 0; k < n.segs.length; k++) { const g = n.segs[k], d = g.o - g.i; if (T < t + d || k === n.segs.length - 1) return { k, g, t0: t, local: g.i + clamp(T - t, 0, d) }; t += d; } },
  src(a) { return D.assets.get(a)?.src || ''; },
  async dur(a) {
    if (this.durs.has(a)) return this.durs.get(a);
    const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true; v.src = this.src(a);
    let d = await new Promise(res => { v.onloadedmetadata = () => res(v.duration); v.onerror = () => res(5); setTimeout(() => res(5), 8000); });
    if (d === Infinity) { // recorded webm has no duration until it is read to the end
      v.currentTime = 1e7;
      d = await new Promise(res => { const f = () => isFinite(v.duration) && res(v.duration); v.ondurationchange = f; v.ontimeupdate = f; setTimeout(() => res(5), 5000); });
    }
    const out = isFinite(d) && d > 0 ? d : 5; this.durs.set(a, out); return out;
  },
  async open(s) {
    if (!s || s.type !== 'video' || !s.asset) { UI.toast('Select a video to direct', true); return; }
    if (!Settings.need('falKey')) return;
    this.s = s;
    if (!s.dir) { const d = await this.dur(s.asset); TT.withLive(() => { D.update(s.id, { dir: { cur: 'n0', nodes: [{ id: 'n0', parent: null, at: 0, segs: [{ a: s.asset, i: 0, o: d }], label: 'Original', kind: 'root', t: Date.now() }] } }); H.commit(); }); this.s = D.get(s.id); }
    this.T = 0; this.drafts = null; this.mount(); this.load(0); this.renderTL(); this.thumbStrip();
  },
  close() {
    if (!this.el) return; this.pause();
    const n = this.node();
    if (n.segs.length === 1 && n.segs[0].a !== this.s.asset) TT.withLive(() => { D.update(this.s.id, { asset: n.segs[0].a }); H.commit(); Embeds.sync(); });
    removeEventListener('keydown', this.kd, true); removeEventListener('resize', this.rs); this.el.remove(); this.el = null; this.v = null; this.s = null;
  },
  mount() {
    this.el?.remove();
    const el = this.el = document.createElement('div'); el.id = 'dir';
    el.innerHTML = `<div class="dstage"><div class="dbox"><video id="dv" playsinline preload="auto"></video><img id="dlook" hidden><div id="dbusy" hidden></div></div></div>
      <div id="dlookbar" hidden></div>
      <div class="dcmd"><button class="ib" id="dplay" title="Play (Space)">${icon('play')}</button><input id="dq" placeholder="Pause anywhere, then say or type a change" autocomplete="off"><button class="ib" id="dmic" title="Speak">${icon('mic')}</button><button class="ib" id="dgo" title="Make it">${icon('send')}</button><span id="dtime"></span><button class="ib" id="dexp" title="Put this version on the board">${icon('download')}</button><button class="ib" id="dx" title="Close (Esc)">${icon('x')}</button></div>
      <canvas id="dtl"></canvas>`;
    document.body.appendChild(el);
    this.v = $('#dv'); this.v.muted = false;
    this.v.ontimeupdate = () => {}; this.v.onended = () => this.next(); this.v.onloadedmetadata = () => this.fit();
    $('#dplay').onclick = () => this.toggle(); $('#dx').onclick = () => this.close();
    $('#dgo').onclick = () => this.command($('#dq').value); $('#dexp').onclick = () => this.export();
    $('#dmic').onclick = () => { this.pause(); Voice.dictateInto($('#dq')); };
    $('#dq').onkeydown = e => {
      if (e.key === 'Enter') { e.preventDefault(); const t = e.target.value; e.target.blur(); this.command(t); }
      else if (e.key === 'Escape') e.target.blur();
      else if (!e.target.value && /^Arrow/.test(e.key)) { e.target.blur(); this.key(e); return; } // empty box: arrows still scrub
      e.stopPropagation();
    };
    $('#dq').onfocus = () => this.pause();
    const tl = $('#dtl'); tl.onpointerdown = e => this.tlDown(e);
    this.kd = e => this.key(e); addEventListener('keydown', this.kd, true);
    addEventListener('resize', this.rs = () => { if (this.el) { this.fit(); this.renderTL(); } });
  },
  // the picture as big as the stage allows
  fit() {
    const st = this.el?.querySelector('.dstage'), v = this.v; if (!st || !v?.videoWidth) return;
    const r = v.videoWidth / v.videoHeight, w = Math.min(st.clientWidth, st.clientHeight * r), b = this.el.querySelector('.dbox');
    b.style.width = w + 'px'; b.style.height = w / r + 'px';
  },
  // ---- playback across a branch's segments ----
  async load(T, play) {
    const n = this.node(); T = clamp(T, 0, Math.max(0, this.len(n) - 1 / FPS)); this.T = T;
    const p = this.segAt(T, n), v = this.v; if (!v) return;
    const want = this.src(p.g.a);
    if (v._a !== p.g.a) { v._a = p.g.a; v.src = want; await new Promise(r => { v.onloadeddata = r; setTimeout(r, 4000); }); }
    try { v.currentTime = p.local; } catch {}
    this.seg = p; this.renderTL();
    if (play) this.play();
  },
  play() {
    if (!this.v || this.drafts) return; this.playing = true; this.v.play().catch(() => {}); $('#dplay').innerHTML = icon('pause');
    const tick = () => {
      if (!this.playing || !this.v) return;
      const p = this.seg, v = this.v;
      this.T = p.t0 + (v.currentTime - p.g.i);
      if (v.currentTime >= p.g.o - .02) { this.next(); return; }
      this.renderTL(); this.raf = requestAnimationFrame(tick);
    };
    cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(tick);
  },
  next() {
    const n = this.node(), p = this.seg;
    if (p && p.k < n.segs.length - 1) this.load(p.t0 + (p.g.o - p.g.i) + 1e-3, true);
    else { this.pause(); this.load(this.len(n) - 1 / FPS); }
  },
  pause() { this.playing = false; cancelAnimationFrame(this.raf); try { this.v?.pause(); } catch {} const b = $('#dplay'); if (b) b.innerHTML = icon('play'); },
  toggle() { this.playing ? this.pause() : (this.T >= this.len() - .05 ? this.load(0, true) : this.play()); },
  step(dt) { this.pause(); const t = this.T + dt; clearTimeout(this.lt); this.T = clamp(t, 0, this.len()); this.renderTL(); const p = this.segAt(this.T); if (p.g.a === this.v._a) { this.seg = p; try { this.v.currentTime = p.local; } catch {} } else this.lt = setTimeout(() => this.load(this.T), 30); },
  key(e) {
    if (!this.el) return;
    if (document.activeElement === $('#dq')) return;
    if ($('#modal') && !$('#modal').hidden) return;
    const k = e.key; let used = true;
    if (k === 'ArrowRight' || k === 'ArrowLeft') this.step((k === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 1 : 1 / FPS) * (e.repeat && !e.shiftKey ? 2 : 1));
    else if (k === 'ArrowUp' || k === 'ArrowDown') this.lane(k === 'ArrowUp' ? -1 : 1);
    else if (k === ' ') this.toggle();
    else if (k === 'Escape') { if (this.drafts) this.dropLook(); else this.close(); }
    else if (k === 'Enter') { if (this.drafts) this.applyLook(); else $('#dq').focus(); }
    else if (k === 'Home') this.load(0); else if (k === 'End') this.load(this.len() - 1 / FPS);
    else if (k.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) { this.pause(); $('#dq').focus(); used = false; }
    else used = false;
    if (used) { e.preventDefault(); e.stopPropagation(); }
  },
  // ---- branches ----
  order() { const N = this.tree().nodes, out = []; const walk = id => { out.push(id); N.filter(n => n.parent === id).sort((a, b) => a.t - b.t).forEach(c => walk(c.id)); }; walk('n0'); return out; },
  lane(d) { const o = this.order(), i = o.indexOf(this.tree().cur); const j = clamp(i + d, 0, o.length - 1); if (j !== i) this.go(o[j]); },
  go(id, T = this.T) { if (this.drafts) this.dropLook(); TT.withLive(() => { const dir = { ...this.tree(), cur: id }; D.update(this.s.id, { dir }); }); this.s = D.get(this.s.id); this.v._a = null; this.load(T); this.thumbStrip(); },
  addNode(parent, at, segs, kind, label) {
    const id = 'n' + uid().slice(0, 7);
    TT.withLive(() => { const t = this.tree(), dir = { cur: id, nodes: [...t.nodes, { id, parent, at, segs, kind, label, t: Date.now() }] }; D.update(this.s.id, { dir }); H.commit(); });
    this.s = D.get(this.s.id); return id;
  },
  // ---- the frame under the playhead ----
  frame(max = 1280) {
    const v = this.v, k = Math.min(1, max / Math.max(v.videoWidth || 1, v.videoHeight || 1));
    const c = document.createElement('canvas'); c.width = Math.round((v.videoWidth || 1280) * k); c.height = Math.round((v.videoHeight || 720) * k);
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); return { url: c.toDataURL('image/jpeg', .92), w: c.width, h: c.height };
  },
  async frameAt(a, t, max = 1280) {
    const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = this.src(a);
    await new Promise(r => { v.onloadeddata = r; setTimeout(r, 5000); }); v.currentTime = t; await new Promise(r => { v.onseeked = r; setTimeout(r, 3000); });
    const k = Math.min(1, max / Math.max(v.videoWidth || 1, v.videoHeight || 1)), c = document.createElement('canvas'); c.width = Math.round((v.videoWidth || 1280) * k); c.height = Math.round((v.videoHeight || 720) * k);
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .9);
  },
  // ---- one command: look or flow ----
  async command(text) {
    text = String(text || '').trim(); if (!text) return; $('#dq').value = ''; this.pause();
    if (this.drafts) return this.lookAgain(text);
    let plan = { kind: /\b(colou?r|light|lit|style|look|tone|night|day|sunset|rain|snow|fog|wear|wearing|shirt|dress|hair|paint|texture|background|sky|filter|grade)\b/i.test(text) ? 'look' : 'flow', prompt: text, rejoin: false, seconds: 5, label: text.split(/\s+/).slice(0, 4).join(' ') };
    if (Settings.get('anthropicKey')) {
      try {
        const f = this.frame(640);
        const raw = await Claude.text(`Director's note at ${this.T.toFixed(1)} s of a ${this.len().toFixed(1)} s shot: "${text}"`, { system: DIR_SYS, model: 'claude-haiku-5-5', effort: 'low', maxTokens: 700, images: [f.url] });
        const j = JSON.parse((raw.match(/\{[\s\S]*\}/) || ['{}'])[0]); if (j.kind === 'look' || j.kind === 'flow') plan = { ...plan, ...j, seconds: clamp(+j.seconds || 5, 3, 10) };
      } catch (e) { console.warn(e); }
    }
    plan.note = text;
    return plan.kind === 'look' ? this.look(plan) : this.flow(plan);
  },
  // look: edit this frame as an image, as many times as wanted, then carry it through the shot
  async look(plan) {
    const f = this.frame();
    this.drafts = { base: f, list: [], i: -1, plan, T: this.T, node: this.tree().cur };
    await this.lookAgain(plan.prompt, true);
  },
  async lookAgain(prompt, first) {
    const d = this.drafts; if (!d) return;
    const from = first || d.i < 0 ? d.base.url : d.list[d.i].url;
    this.busy('Editing the frame');
    try {
      const out = await Fal.go('edit', { prompt, image: from, w: d.base.w, h: d.base.h });
      const url = await Fal.toData(Fal.url(out)); if (!url) throw new Error('no image returned');
      d.list = d.list.slice(0, d.i + 1); d.list.push({ url, prompt }); d.i = d.list.length - 1; d.plan.prompt = first ? prompt : d.plan.prompt + '; ' + prompt;
    } catch (e) { UI.toast(Fal.msg(e), true); if (first && !d.list.length) this.drafts = null; }
    finally { this.busy(''); }
    this.lookUI();
  },
  lookUI() {
    const d = this.drafts, img = $('#dlook'), bar = $('#dlookbar');
    if (!d || !d.list.length) { img.hidden = true; bar.hidden = true; return; }
    img.src = d.list[d.i].url; img.hidden = false; bar.hidden = false;
    bar.innerHTML = `<button class="ib" id="dlp" title="Before" ${d.i < 0 ? 'disabled' : ''}>${icon('undo')}</button><span class="ddots">${['', ...d.list].map((_, k) => `<i class="${k - 1 === d.i ? 'on' : ''}" data-v="${k - 1}"></i>`).join('')}</span><button class="ib" id="dln" title="After" ${d.i >= d.list.length - 1 ? 'disabled' : ''}>${icon('redo')}</button><button class="btn" id="dldrop">Drop</button><button class="btn pri" id="dlok">${icon('film')}<span>Apply to shot</span></button>`;
    const show = i => { d.i = i; if (i < 0) { img.src = d.base.url; } this.lookUI(); };
    $('#dlp').onclick = () => show(d.i - 1); $('#dln').onclick = () => show(d.i + 1);
    bar.querySelectorAll('[data-v]').forEach(b => b.onclick = () => show(+b.dataset.v));
    $('#dldrop').onclick = () => this.dropLook(); $('#dlok').onclick = () => this.applyLook();
    if (d.i < 0) img.src = d.base.url;
  },
  dropLook() { this.drafts = null; $('#dlook').hidden = true; $('#dlookbar').hidden = true; },
  async applyLook() {
    const d = this.drafts; if (!d || d.i < 0) return this.dropLook();
    const ref = d.list[d.i].url, parent = this.node(d.node), p = this.segAt(d.T, parent);
    this.dropLook();
    const job = this.pending(parent.id, p.t0, 'look', d.plan.label || d.plan.note);
    try {
      const clip = await this.clipFor(p.g);
      const out = await Fal.go('v2v', { prompt: d.plan.prompt, video: clip.url, image: ref, w: this.v.videoWidth, h: this.v.videoHeight });
      const a = await this.putVideo(Fal.url(out)), nd = await this.dur(a);
      const segs = parent.segs.map((g, k) => k !== p.k ? g : { a, i: clamp(g.i - clip.from, 0, nd), o: clamp(g.o - clip.from, 0, nd) });
      this.done(job, this.addNode(parent.id, p.t0, segs, 'look', d.plan.label || d.plan.note), d.T);
    } catch (e) { this.fail(job, e); }
  },
  // flow: regenerate the motion from this frame; rejoin the old shot when the note was a moment
  async flow(plan) {
    const parent = this.node(), T = this.T, start = this.frame(), p = this.segAt(T, parent);
    const rest = this.len(parent) - T, rejoin = plan.rejoin && rest > plan.seconds + .5 && FAL_ENDFRAME.test(Settings.fal('i2v') + '|' + Settings.fal('kf'));
    const job = this.pending(parent.id, T, 'flow', plan.label || plan.note);
    try {
      let out, endT;
      if (rejoin) {
        endT = T + plan.seconds; const q = this.segAt(endT, parent), end = await this.frameAt(q.g.a, q.local);
        out = await Fal.go('kf', { prompt: plan.prompt, image: start.url, end, seconds: plan.seconds, w: start.w, h: start.h });
      } else out = await Fal.go('i2v', { prompt: plan.prompt, image: start.url, seconds: plan.seconds, w: start.w, h: start.h });
      const a = await this.putVideo(Fal.url(out)), nd = await this.dur(a);
      const segs = this.cut(parent, 0, T).concat([{ a, i: 0, o: nd }], rejoin ? this.cut(parent, endT, this.len(parent)) : []);
      this.done(job, this.addNode(parent.id, T, segs, 'flow', plan.label || plan.note), T + .05);
    } catch (e) { this.fail(job, e); }
  },
  // the part of a branch between two times, as segments
  cut(n, A, B) {
    const out = []; let t = 0;
    for (const g of n.segs) { const d = g.o - g.i, s0 = Math.max(A, t), s1 = Math.min(B, t + d); if (s1 - s0 > 1 / FPS) out.push({ a: g.a, i: g.i + s0 - t, o: g.i + s1 - t }); t += d; }
    return out;
  },
  // a source clip for a video-edit model: the whole clip when short, else up to 10 s around the segment
  async clipFor(g) {
    const full = await this.dur(g.a);
    if (full <= 10.5) return { url: await this.hosted(g.a), from: 0 };
    const mid = (g.i + g.o) / 2, from = clamp(mid - 5, 0, Math.max(0, full - 10)), to = Math.min(full, from + 10);
    UI.status('Cutting the shot');
    try { const b = await this.record(g.a, from, to); return { url: await Fal.upload(b), from }; } finally { UI.status(''); }
  },
  async hosted(a) { const r = D.assets.get(a); if (r?.url) return r.url; const src = this.src(a); const u = await Fal.upload(await dataURLToBlob(src)); if (r) r.url = u; return u; },
  // re-encode a time range by playing it into a recorder (no ffmpeg in the browser)
  async record(a, from, to) {
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.src = this.src(a);
    await new Promise(r => { v.onloadeddata = r; setTimeout(r, 5000); }); v.currentTime = from; await new Promise(r => { v.onseeked = r; setTimeout(r, 3000); });
    const st = v.captureStream?.() || v.mozCaptureStream?.(); if (!st) throw new Error('this browser cannot cut video; use a clip under 10 seconds');
    const mime = ['video/webm;codecs=vp9', 'video/webm', 'video/mp4'].find(m => MediaRecorder.isTypeSupported(m));
    const rec = new MediaRecorder(st, { mimeType: mime, videoBitsPerSecond: 6e6 }), chunks = [];
    rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    const stopped = new Promise(r => rec.onstop = r);
    rec.start(250); await v.play();
    await new Promise(r => { const t = () => (v.currentTime >= to || v.ended) ? r() : requestAnimationFrame(t); t(); });
    v.pause(); rec.stop(); await stopped; return new Blob(chunks, { type: mime });
  },
  async putVideo(url) { if (!url) throw new Error('no video returned'); const src = await Fal.toData(url); const id = 'v' + uid(); D.assets.set(id, { src, img: null, ok: false, url: /^https?:/.test(url) ? url : undefined }); return id; },
  // ---- jobs show as branches that are still growing ----
  pending(parent, at, kind, label) { const id = 'j' + uid().slice(0, 5); this.jobs.set(id, { parent, at, kind, label, t: performance.now() }); this.renderTL(); this.anim(); UI.toast(kind === 'look' ? 'Carrying the look through the shot · keep editing meanwhile' : 'Filming the new take · keep editing meanwhile'); return id; },
  done(job, id, T) { this.jobs.delete(job); if (!this.el) return; if (!this.playing && !this.drafts && !$('#dq').value) this.go(id, T); else this.renderTL(); AI.flash?.(new Set([this.s.id])); },
  fail(job, e) { this.jobs.delete(job); console.warn(e); UI.toast(Fal.msg(e), true); this.renderTL(); },
  anim() { if (this._an || !this.jobs.size) return; const f = () => { this._an = 0; if (!this.el || !this.jobs.size) { this.renderTL(); return; } this.renderTL(); this._an = requestAnimationFrame(f); }; this._an = requestAnimationFrame(f); },
  busy(t) { const b = $('#dbusy'); if (!b) return; b.hidden = !t; b.textContent = t; },
  // ---- the timeline: thumbnails of this branch, and every branch as a lane that forks off its parent ----
  async thumbStrip() {
    const n = this.node(), L = this.len(n), key = n.id; if (this.thumbs.has(key)) return this.renderTL();
    const N = 14, list = []; this.thumbs.set(key, list);
    for (let k = 0; k < N; k++) {
      if (!this.el) return; const p = this.segAt((k + .5) / N * L, n);
      try { const u = await this.frameAt(p.g.a, p.local, 160); const im = new Image(); im.src = u; await im.decode().catch(() => {}); list[k] = im; this.renderTL(); } catch {}
    }
  },
  geo() {
    const c = $('#dtl'), W = c.clientWidth, o = this.order(), lanes = o.length + this.jobs.size;
    const H = 64 + Math.min(6, lanes) * 22; return { c, W, H, x0: 16, x1: W - 16, o };
  },
  renderTL() {
    if (!this.el) return;
    const t = $('#dtime'); if (t) t.textContent = `${this.T.toFixed(2)} / ${this.len().toFixed(1)} s`;
    const { c, W, H, x0, x1, o } = this.geo(), dpr = devicePixelRatio || 1;
    if (c.width !== W * dpr || c.height !== H * dpr) { c.width = W * dpr; c.height = H * dpr; c.style.height = H + 'px'; }
    const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const cs = getComputedStyle(document.body), ink = cs.getPropertyValue('--ink') || '#ddd', mut = cs.getPropertyValue('--mut') || '#888', ai = cs.getPropertyValue('--ai') || '#d97757';
    const N = this.tree().nodes, maxL = Math.max(...N.map(n => this.len(n)), ...[...this.jobs.values()].map(j => j.at + 5), 1);
    const X = T => x0 + (x1 - x0) * T / maxL, cur = this.node();
    // thumbnails of the current branch
    const th = this.thumbs.get(cur.id) || [], ty = 6, tH = 40, tw = (X(this.len(cur)) - x0) / 14;
    g.save(); g.beginPath(); g.roundRect(x0, ty, X(this.len(cur)) - x0, tH, 6); g.clip(); g.fillStyle = 'rgba(128,128,128,.15)'; g.fillRect(x0, ty, x1, tH);
    th.forEach((im, k) => { if (im?.complete) { const r = im.naturalWidth / im.naturalHeight, w = tw, h = w / r, yy = ty + (tH - h) / 2; g.drawImage(im, x0 + k * tw, yy < ty ? ty - (h - tH) / 2 : yy, w, Math.max(h, tH)); } });
    g.restore();
    // segment cuts on the current branch
    let acc = 0; g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 2; cur.segs.slice(0, -1).forEach(s => { acc += s.o - s.i; g.beginPath(); g.moveTo(X(acc), ty); g.lineTo(X(acc), ty + tH); g.stroke(); });
    // lanes
    const laneY = i => 60 + i * 22, rows = [...o.map(id => ({ id, n: N.find(n => n.id === id) })), ...[...this.jobs.entries()].map(([id, j]) => ({ id, job: j }))];
    this._rows = rows.map((r, i) => ({ ...r, y: laneY(i) }));
    rows.forEach((r, i) => {
      const y = laneY(i) + 8, on = r.id === cur.id;
      if (r.job) {
        const pi = rows.findIndex(q => q.id === r.job.parent), py = laneY(pi) + 8, xa = X(r.job.at), ph = ((performance.now() - r.job.t) / 900) % 1;
        g.strokeStyle = ai; g.globalAlpha = .5 + .5 * Math.abs(Math.sin(ph * Math.PI)); g.lineWidth = 3; g.setLineDash([6, 5]); g.lineDashOffset = -ph * 22;
        g.beginPath(); g.moveTo(xa, py); g.bezierCurveTo(xa + 10, py, xa, y, xa + 14, y); g.lineTo(X(r.job.at + 5), y); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
        g.fillStyle = mut; g.font = '11px system-ui'; g.fillText((r.job.kind === 'look' ? 'Look · ' : 'Take · ') + (r.job.label || '').slice(0, 40), X(r.job.at + 5) + 8, y + 4); return;
      }
      const n = r.n, L = this.len(n), xa = X(n.at);
      if (n.parent) { const pi = rows.findIndex(q => q.id === n.parent), py = laneY(pi) + 8; g.strokeStyle = on ? ai : mut; g.globalAlpha = on ? 1 : .55; g.lineWidth = on ? 3 : 2; g.beginPath(); g.moveTo(xa, py); g.bezierCurveTo(xa + 10, py, xa, y, xa + 14, y); g.stroke(); }
      g.strokeStyle = on ? ai : mut; g.globalAlpha = on ? 1 : .55; g.lineWidth = on ? 3 : 2; g.beginPath(); g.moveTo(n.parent ? xa + 14 : x0, y); g.lineTo(X(L), y); g.stroke(); g.globalAlpha = 1;
      g.fillStyle = n.kind === 'look' ? '#a78bfa' : n.kind === 'flow' ? '#2dd4bf' : mut; g.beginPath(); g.arc(n.parent ? xa : x0, n.parent ? laneY(rows.findIndex(q => q.id === n.parent)) + 8 : y, 4, 0, 7); g.fill();
      g.fillStyle = on ? ink : mut; g.font = (on ? '600 ' : '') + '11px system-ui'; const lbl = (n.label || '').slice(0, 40), lx = X(L) + 8;
      if (lx + g.measureText(lbl).width < W) g.fillText(lbl, lx, y + 4); else { g.textAlign = 'right'; g.fillText(lbl, xa - 8, y + 4); g.textAlign = 'left'; }
    });
    // playhead
    const px = X(this.T); g.strokeStyle = ink; g.lineWidth = 2; g.beginPath(); g.moveTo(px, 2); g.lineTo(px, H - 2); g.stroke();
    g.fillStyle = ink; g.beginPath(); g.moveTo(px - 5, 0); g.lineTo(px + 5, 0); g.lineTo(px, 6); g.fill();
    this._X = X; this._maxL = maxL;
  },
  tlDown(e) {
    const c = $('#dtl'), r = c.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, { x0, x1 } = this.geo();
    const toT = x => clamp((x - x0) / (x1 - x0) * this._maxL, 0, this._maxL);
    const row = (this._rows || []).find(q => !q.job && Math.abs(y - (q.y + 8)) < 10);
    if (row && row.id !== this.tree().cur) { this.go(row.id, Math.min(toT(x), this.len(row.n))); return; }
    this.pause(); this.step(toT(x) - this.T);
    const mv = ev => this.step(toT(ev.clientX - r.left) - this.T), up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  },
  // ---- the branch you're on, as one video on the board ----
  async export() {
    const n = this.node(), s = this.s;
    const put = a => TT.withLive(() => { const v = D.add({ type: 'video', x: s.x + s.w + 40, y: s.y, w: s.w, h: s.h, asset: a, prompt: n.label }); H.commit(); Embeds.sync(); return v; });
    if (n.segs.length === 1 && n.segs[0].i < .05) { put(n.segs[0].a); UI.toast('Put this version on the board'); return; }
    UI.status('Joining the takes');
    try {
      const urls = []; for (const g of n.segs) { const full = await this.dur(g.a); urls.push(g.i < .05 && g.o > full - .05 ? await this.hosted(g.a) : await Fal.upload(await this.record(g.a, g.i, g.o))); }
      const out = await Fal.run(FAL_MERGE, { video_urls: urls });
      put(await this.putVideo(Fal.url(out) || out?.video_url)); UI.toast('Put this version on the board');
    } catch (e) { UI.toast(Fal.msg(e), true); } finally { UI.status(''); }
  }
};

{ // Direct on any selected video
  const render = SelBar.render;
  SelBar.render = function (sel) {
    render.call(this, sel);
    if (sel.length !== 1 || sel[0].type !== 'video' || !sel[0].asset) return;
    const el = $('#selbar'); el.insertAdjacentHTML('afterbegin', `<button class="sb ai" data-dir="1" title="Edit by talking, with branches">${icon('film')}<span>Direct</span></button><span class="sep"></span>`);
    el.querySelector('[data-dir]').onclick = e => { e.stopPropagation(); Director.open(sel[0]); };
  };
}
