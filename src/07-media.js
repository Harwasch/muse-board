// ===== fal.ai client (queue API for long jobs, direct for live render) =====
const Fal = {
  hdr() { return { Authorization: 'Key ' + Settings.get('falKey'), 'Content-Type': 'application/json' }; },
  async err(r) {
    let m = r.status + ''; try { const j = await r.json(); m = (typeof j.detail === 'string' ? j.detail : j.detail?.[0]?.msg || j.message || JSON.stringify(j)).slice(0, 200); } catch {}
    const e = new Error(m); e.status = r.status; return e;
  },
  async run(model, input, opts = {}) {
    if (model.startsWith('replicate:')) return Rep.raw(model.slice(10), input, opts);
    if (!Settings.get('falKey')) throw new Error('nofal');
    const body = JSON.stringify(input);
    if (opts.sync) {
      const r = await fetch('https://fal.run/' + model, { method: 'POST', headers: this.hdr(), body, signal: opts.signal });
      if (!r.ok) throw await this.err(r); return r.json();
    }
    const r = await fetch('https://queue.fal.run/' + model, { method: 'POST', headers: this.hdr(), body, signal: opts.signal });
    if (!r.ok) throw await this.err(r);
    const q = await r.json(); let wait = 500; const t0 = Date.now();
    for (;;) {
      await sleep(wait); wait = Math.min(wait * 1.35, 3000);
      const s = await fetch(q.status_url, { headers: this.hdr(), signal: opts.signal });
      if (!s.ok) throw await this.err(s);
      const st = await s.json(); opts.onStatus?.(st);
      if (st.status === 'COMPLETED') break;
      if (st.status === 'FAILED' || st.error) throw new Error(st.error || 'job failed');
      if (Date.now() - t0 > 15 * 60e3) throw new Error('timed out');
    }
    const o = await fetch(q.response_url, { headers: this.hdr(), signal: opts.signal });
    if (!o.ok) throw await this.err(o); return o.json();
  },
  // put a file on fal's CDN and get a public URL back; falls back to a data URL if that fails
  async upload(blob, name = 'clip') {
    if (!blob) throw new Error('nothing to upload');
    if (!Settings.get('falKey')) return blobToDataURL(blob);
    const type = blob.type || 'application/octet-stream', ext = (type.split('/')[1] || 'bin').split(';')[0];
    try {
      const r = await fetch('https://rest.fal.ai/storage/upload/initiate?storage_type=fal-cdn-v3', { method: 'POST', headers: this.hdr(), body: JSON.stringify({ content_type: type, file_name: name + '.' + ext }) });
      if (!r.ok) throw await this.err(r);
      const { upload_url, file_url } = await r.json();
      const p = await fetch(upload_url, { method: 'PUT', headers: { 'Content-Type': type }, body: blob });
      if (!p.ok) throw await this.err(p);
      return file_url;
    } catch (e) { if (blob.size > 40e6) throw e; console.warn('fal upload failed, sending inline', e); return blobToDataURL(blob); }
  },
  url(out) { return out?.images?.[0]?.url || out?.image?.url || out?.video?.url || out?.output?.url || null; },
  async toData(u) { if (!u || u.startsWith('data:')) return u; try { const b = await (await fetch(u)).blob(); return await blobToDataURL(b); } catch { return u; } },
  msg(e) {
    if (e?.message === 'nofal') return 'Add your fal.ai key in Settings';
    if (e?.rep) return e.message;
    if (e?.status === 401 || e?.status === 403) return 'fal.ai key was rejected';
    if (e?.status === 422) return 'fal.ai rejected the request: ' + e.message;
    if (/Failed to fetch|NetworkError/i.test(e?.message || '')) return 'Could not reach fal.ai (network)';
    return 'fal.ai: ' + (e?.message || e);
  }
};

// image data for a shape, downscaled; returns {url, w, h}
function shapeImageData(s, max = 1536, type = 'image/jpeg') {
  const im = Assets.img(s.asset); if (!im) throw new Error('image not loaded');
  const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
  const w = Math.round(im.naturalWidth * k), h = Math.round(im.naturalHeight * k);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
  if (type === 'image/jpeg') { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); }
  x.drawImage(im, 0, 0, w, h); return { url: c.toDataURL(type, .92), w, h, canvas: c };
}
// render shapes for a model to read: light theme on white so sketches read as ink on paper
function renderForModel(b, maxSide = 1024, ids = null) {
  const k = maxSide / Math.max(b.w, b.h), was = DARK; DARK = false;
  try { return renderRegion(b, k, { bg: '#ffffff', ids }).toDataURL('image/jpeg', .9); } finally { DARK = was; }
}
const sz64 = (w, h, max = 1024) => { const k = max / Math.max(w, h); return { width: Math.max(256, Math.round(w * k / 64) * 64), height: Math.max(256, Math.round(h * k / 64) * 64) }; };

// ===== image & video generation and editing =====
const Media = {
  // runs a job against a shape that shows a shimmer until done
  async job(s, label, fn) {
    if (!Settings.need('falKey')) { if (s && !s.asset && s.busy) D.remove([s.id]); return; }
    if (s) D.update(s.id, { busy: true, busyLabel: label });
    try { await fn(); }
    catch (e) { console.warn(e); UI.toast(Fal.msg(e), true); if (s && D.get(s.id) && !D.get(s.id).asset) D.remove([s.id]); }
    finally { if (s && D.get(s.id)) D.update(s.id, { busy: false }); H.commit(); R.dirty(); }
  },
  async setImage(s, url, keep = 'w') {
    const src = await Fal.toData(url); const { w, h } = await imgSize(src);
    const id = Assets.put(null, src); const p = { asset: id };
    if (keep === 'w') { p.h = s.w * h / w; p.y = s.y + (s.h - p.h) / 2; } else if (keep === 'h') { p.w = s.h * w / h; }
    D.update(s.id, p); AI.flash(new Set([s.id]));
  },
  placeholder(box, extra = {}) { return D.add({ type: 'image', ...box, busy: true, busyLabel: 'Generating', ...extra }); },
  near(b, w = b.w, h = b.h) { return { x: b.x + b.w + 40, y: b.y, w, h }; },

  async promptGenerate(at) {
    const r = await UI.ask({ title: 'Generate image', placeholder: 'A lighthouse on a cliff at golden hour, oil painting', ok: 'Generate', extra: `<div class="row" style="gap:8px"><select data-x="aspect"><option value="1:1">Square</option><option value="16:9">Wide</option><option value="9:16">Tall</option><option value="4:3">4:3</option></select>${Tiers.seg()}</div>`, mount: c => Tiers.bind(c) });
    if (!r?.text) return;
    const [aw, ah] = (r.aspect || '1:1').split(':').map(Number), base = 480 / Math.max(D.cam.z, .3);
    const w = aw >= ah ? base : base * aw / ah, h = aw >= ah ? base * ah / aw : base;
    const c = at || center(R.view()); this.generate(r.text, { box: { x: c.x - w / 2, y: c.y - h / 2, w, h } });
  },
  generate(prompt, { box } = {}) {
    if (!prompt) return null;
    if (!Settings.get('falKey')) { Settings.need('falKey'); return null; }
    const s = this.placeholder(box, { prompt });
    this.job(s, 'Generating', async () => {
      const out = await Fal.go('gen', { prompt, w: box.w, h: box.h });
      await this.setImage(s, Fal.url(out));
    });
    return s;
  },
  async editImage(s, prompt) {
    if (!s) return;
    prompt ||= (await UI.ask({ title: 'Edit image', placeholder: 'Make it night time, add falling snow', ok: 'Edit' }))?.text; if (!prompt) return;
    this.job(s, 'Editing', async () => {
      const out = await Fal.go('edit', { prompt, image: shapeImageData(s).url, w: s.w, h: s.h });
      await this.setImage(s, Fal.url(out)); D.update(s.id, { prompt: (s.prompt ? s.prompt + ' · ' : '') + prompt });
    });
  },
  async vary(s) {
    if (!s) return; const t = this.placeholder(this.near(s), { prompt: s.prompt });
    this.job(t, 'Variation', async () => {
      const out = await Fal.go('vary', { image: shapeImageData(s, 1024).url, w: s.w, h: s.h });
      await this.setImage(t, Fal.url(out));
    });
  },
  upscale(s) { if (s) this.job(s, 'Upscaling', async () => { const out = await Fal.run(Settings.fal('up'), { image_url: shapeImageData(s, 1024).url, upscale_factor: 2 }); await this.setImage(s, Fal.url(out)); }); },
  cutout(s) { if (s) this.job(s, 'Cutting out', async () => { const out = await Fal.run(Settings.fal('cut'), { image_url: shapeImageData(s, 2048).url }); await this.setImage(s, Fal.url(out)); }); },
  async expandImage(s, opts) {
    if (!s) return;
    if (!opts) {
      const r = await UI.ask({ title: 'Expand image', placeholder: 'Optional: what should appear around it', ok: 'Expand', extra: `<div class="row"><select data-x="side"><option value="all">All sides</option><option value="left">Left</option><option value="right">Right</option><option value="top">Top</option><option value="bottom">Bottom</option></select></div>` });
      if (!r) return; opts = { side: r.side, prompt: r.text };
    }
    this.job(s, 'Expanding', async () => {
      const src = shapeImageData(s, 1024, 'image/png'), iw = src.w, ih = src.h, f = .5;
      const side = opts.side || 'all';
      const W = Math.round(side === 'top' || side === 'bottom' ? iw : iw * (1 + f)), Hh = Math.round(side === 'left' || side === 'right' ? ih : ih * (1 + f));
      const ox = side === 'all' ? (W - iw) / 2 : side === 'left' ? W - iw : 0, oy = side === 'all' ? (Hh - ih) / 2 : side === 'top' ? Hh - ih : 0;
      const ic = document.createElement('canvas'); ic.width = W; ic.height = Hh; const ix = ic.getContext('2d'); ix.fillStyle = '#808080'; ix.fillRect(0, 0, W, Hh); ix.drawImage(src.canvas, ox, oy);
      const mc = document.createElement('canvas'); mc.width = W; mc.height = Hh; const mx = mc.getContext('2d'); mx.fillStyle = '#fff'; mx.fillRect(0, 0, W, Hh); mx.fillStyle = '#000'; mx.fillRect(ox + 2, oy + 2, iw - 4, ih - 4);
      const out = await Fal.run(Settings.fal('fill'), { prompt: opts.prompt || s.prompt || 'continue the scene naturally, seamless, same style and lighting', image_url: ic.toDataURL('image/jpeg', .92), mask_url: mc.toDataURL('image/png') });
      const k = s.w / iw; const src2 = await Fal.toData(Fal.url(out));
      D.update(s.id, { asset: Assets.put(null, src2), x: s.x - ox * k, y: s.y - oy * k, w: W * k, h: Hh * k }); AI.flash(new Set([s.id]));
    });
  },
  inpaint(s) { if (s) Paint.start(s); },
  // the dialog opens at once; a vision model fills in a prompt and a few one-word directions
  async animate(s, prompt, { auto } = {}) {
    if (!s) return;
    if (!prompt && auto) { try { prompt = Settings.get('anthropicKey') ? (await Motion.ideas(s)).prompt : ''; } catch {} }
    if (!prompt && !auto) {
      const ctl = new AbortController(); let touched = false;
      const r = await UI.ask({ title: 'Animate', placeholder: 'Slow camera push in, leaves drifting in the wind', ok: 'Animate', value: '',
        extra: `<div class="ideas" id="aideas">${Settings.get('anthropicKey') ? '<span class="chip shimmer">Looking at the image</span>' : ''}</div><div class="row" style="margin-top:8px">${Tiers.seg()}</div>`,
        mount: (c, q) => {
          Tiers.bind(c); q.oninput = () => touched = true;
          if (!Settings.get('anthropicKey')) return;
          Motion.ideas(s, ctl.signal).then(o => {
            const box = $('#aideas', c); if (!box) return;
            if (!touched && o.prompt) { q.value = o.prompt; q.select(); }
            const all = [{ label: 'Best', prompt: o.prompt }, ...o.ideas].filter(x => x.prompt);
            box.innerHTML = all.map((x, i) => `<button class="chip ${i === 0 ? 'on' : ''}" data-i="${i}">${esc(x.label)}</button>`).join('');
            box.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { q.value = all[+b.dataset.i].prompt; touched = true; box.querySelectorAll('.chip').forEach(x => x.classList.toggle('on', x === b)); q.focus(); });
          }).catch(() => { const box = $('#aideas', c); if (box) box.innerHTML = ''; });
        } });
      ctl.abort();
      if (r == null) return; prompt = r.text;
    }
    const v = D.add({ type: 'video', ...this.near(s), busy: true, busyLabel: 'Animating', prompt: prompt || 'subtle natural motion' });
    const img = shapeImageData(s, 1280).url;
    this.job(v, 'Animating · about a minute', async () => {
      const out = await Fal.go('i2v', { prompt: prompt || 'subtle natural motion, cinematic', image: img, w: s.w, h: s.h }); await this.setVideo(v, Fal.url(out));
    });
    return v;
  },
  textVideo(prompt, box) {
    if (!prompt) return; if (!Settings.need('falKey')) return;
    const v = D.add({ type: 'video', ...box, busy: true, busyLabel: 'Filming', prompt });
    this.job(v, 'Filming · about a minute', async () => { const out = await Fal.go('t2v', { prompt, w: box.w, h: box.h }); await this.setVideo(v, Fal.url(out)); });
    return v;
  },
  async setVideo(v, url) {
    if (!url) throw new Error('no video returned');
    const src = await Fal.toData(url); const id = 'v' + uid(); D.assets.set(id, { src, img: null, ok: false });
    D.update(v.id, { asset: id }); Embeds.sync();
  },
  async renderSelection(ids, prompt) {
    const list = (ids || [...D.sel]).map(i => D.get(i)).filter(Boolean); if (!list.length) { UI.toast('Select what to render'); return; }
    prompt ||= (await UI.ask({ title: 'Render as image', value: 'a finished, realistic image', ok: 'Render' }))?.text; if (!prompt) return;
    const all = list.flatMap(s => s.type === 'frame' ? [s, ...childrenOf(s)] : [s]);
    const b = unionB(all.map(bounds)); const t = this.placeholder(this.near(b), { prompt });
    const img = renderForModel(b, 1024, all.map(s => s.id));
    this.job(t, 'Rendering', async () => {
      const out = await Fal.go('edit', { prompt: `Turn this sketch into ${prompt}. Keep the same composition, layout and subjects.`, image: img, w: b.w, h: b.h });
      await this.setImage(t, Fal.url(out));
    });
  }
};

// ===== inpaint: paint a mask over an image, then describe the change =====
const Paint = {
  s: null, strokes: [], cur: null, size: 40,
  start(s) {
    if (this.s) this.stop(); if (!Settings.need('falKey')) return;
    this.s = s; this.strokes = []; D.select([s.id]); zoomTo(bounds(s), 120, 3);
    const p = document.createElement('div'); p.id = 'paintui'; p.className = 'panel';
    p.style.cssText = 'position:fixed;left:50%;bottom:76px;transform:translateX(-50%);display:flex;gap:6px;align-items:center;padding:6px;z-index:31;width:min(620px,calc(100vw - 24px))';
    p.innerHTML = `<input id="pprompt" style="flex:1" placeholder="Paint over an area, then say what goes there"><input id="psize" type="range" min="8" max="160" value="${this.size}" style="width:90px"><button class="btn" id="pclear">Clear</button><button class="btn" id="pcancel">Cancel</button><button class="btn aib" id="papply">Fill</button>`;
    document.body.appendChild(p);
    $('#psize').oninput = e => this.size = +e.target.value;
    $('#pclear').onclick = () => { this.strokes = []; R.dirty(); };
    $('#pcancel').onclick = () => this.stop();
    $('#papply').onclick = () => this.apply();
    $('#pprompt').onkeydown = e => { if (e.key === 'Enter') this.apply(); if (e.key === 'Escape') this.stop(); };
    this._d = e => { if (!e.target.closest('#stage') || e.button !== 0) return; e.stopImmediatePropagation(); e.preventDefault(); this.cur = [this.loc(e)]; this.strokes.push({ pts: this.cur, r: this.size / D.cam.z }); R.dirty(); };
    this._m = e => { if (!this.cur) return; e.stopImmediatePropagation(); this.cur.push(this.loc(e)); R.dirty(); };
    this._u = e => { if (!this.cur) return; e.stopImmediatePropagation(); this.cur = null; };
    addEventListener('pointerdown', this._d, true); addEventListener('pointermove', this._m, true); addEventListener('pointerup', this._u, true);
    $('#stage').style.cursor = 'crosshair'; UI.toast('Paint where to change');
  },
  loc(e) { return R.toWorld({ x: e.clientX, y: e.clientY }); },
  stop() {
    removeEventListener('pointerdown', this._d, true); removeEventListener('pointermove', this._m, true); removeEventListener('pointerup', this._u, true);
    $('#paintui')?.remove(); this.s = null; this.strokes = []; this.cur = null; $('#stage').style.cursor = ''; R.dirty();
  },
  draw(ctx) {
    if (!Paint.s) return; const z = D.cam.z;
    ctx.save(); ctx.strokeStyle = 'rgba(224,122,85,.55)'; ctx.lineCap = ctx.lineJoin = 'round';
    for (const st of Paint.strokes) { ctx.lineWidth = st.r * z; ctx.beginPath(); st.pts.forEach((p, i) => { const q = R.toScreen(p); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y + .01); }); if (st.pts.length === 1) { const q = R.toScreen(st.pts[0]); ctx.lineTo(q.x + .1, q.y); } ctx.stroke(); }
    ctx.restore();
  },
  apply() {
    const s = this.s, prompt = $('#pprompt').value.trim();
    if (!this.strokes.length) { UI.toast('Paint over the area first'); return; }
    if (!prompt) { $('#pprompt').focus(); return; }
    const src = shapeImageData(s, 1024), k = src.w / s.w;
    const mc = document.createElement('canvas'); mc.width = src.w; mc.height = src.h; const m = mc.getContext('2d');
    m.fillStyle = '#000'; m.fillRect(0, 0, src.w, src.h); m.strokeStyle = '#fff'; m.lineCap = m.lineJoin = 'round';
    for (const st of this.strokes) { m.lineWidth = st.r * k; m.beginPath(); st.pts.forEach((p, i) => { const q = local(s, p); const x = (q.x - s.x) * k, y = (q.y - s.y) * k; i ? m.lineTo(x, y) : m.moveTo(x, y); }); if (st.pts.length === 1) { const q = local(s, st.pts[0]); m.lineTo((q.x - s.x) * k + .1, (q.y - s.y) * k); } m.stroke(); }
    const mask = mc.toDataURL('image/png'); this.stop();
    Media.job(s, 'Repainting', async () => {
      const out = await Fal.run(Settings.fal('fill'), { prompt, image_url: src.url, mask_url: mask });
      await Media.setImage(s, Fal.url(out)); D.update(s.id, { prompt: (s.prompt ? s.prompt + ' · ' : '') + prompt });
    });
  }
};
R.overlays.push(ctx => Paint.draw(ctx));

// ===== live render: a fast image model mirrors what you draw =====
const LiveRender = {
  on: false, t: 0, busy: false, pending: false, last: '', img: null, region: null, ghost: false,
  toggle() {
    this.on = !this.on; $('#blive')?.classList.toggle('on', this.on);
    const p = $('#live');
    if (!this.on) { p.hidden = true; this.img = null; R.dirty(); return; }
    if (!Settings.need('falKey')) { this.on = false; $('#blive')?.classList.remove('on'); return; }
    p.innerHTML = `<div class="lhead"><input id="lprompt" value="${esc(LS.get('livePrompt', 'detailed, cinematic lighting, high quality'))}" spellcheck="false"><button class="ib" id="lclose" title="Close">${icon('x')}</button></div>
      <img id="liveimg" alt=""><div class="row" style="justify-content:space-between"><input id="lstr" type="range" min="40" max="95" value="${LS.get('liveStrength', 75)}" style="flex:1" title="How far to go from your drawing"><span class="chip" id="lghost" style="cursor:pointer">On canvas</span><button class="btn" id="lplace">Place</button></div>`;
    p.hidden = false;
    $('#lclose').onclick = () => this.toggle();
    $('#lprompt').oninput = e => { LS.set('livePrompt', e.target.value); this.kick(); };
    $('#lstr').oninput = e => { LS.set('liveStrength', +e.target.value); this.kick(); };
    $('#lghost').onclick = e => { this.ghost = !this.ghost; e.target.classList.toggle('on', this.ghost); e.target.style.color = this.ghost ? 'var(--ai)' : ''; R.dirty(); };
    $('#lplace').onclick = () => { const src = $('#liveimg').src; if (src.startsWith('data:') || src.startsWith('http')) { const b = this.region || R.view(); placeImage(src, { x: b.x + b.w * 1.5 + 40, y: b.y + b.h / 2 }, { max: b.w, prompt: $('#lprompt').value }); } };
    this.last = ''; this.kick(0);
  },
  pick() { // the selected frame, the frame around the selection, else the view
    const sel = D.selected(); let f = sel.find(s => s.type === 'frame') || (sel[0]?.parent && D.get(sel[0].parent));
    if (!f) { const frames = D.shapes.filter(s => s.type === 'frame' && bHit(bounds(s), R.view())); if (frames.length === 1) f = frames[0]; }
    if (f) return { b: { x: f.x, y: f.y, w: f.w, h: f.h }, ids: [f.id, ...childrenOf(f).map(c => c.id)] };
    const v = R.view(), m = Math.min(v.w, v.h) * .04; return { b: { x: v.x + m, y: v.y + m, w: v.w - 2 * m, h: v.h - 2 * m }, ids: null };
  },
  kick(ms = 220) { if (!this.on) return; clearTimeout(this.t); this.t = setTimeout(() => this.go(), ms); },
  async go() {
    if (!this.on) return; if (this.busy) { this.pending = true; return; }
    const { b, ids } = this.pick(); this.region = b;
    const sz = sz64(b.w, b.h, 768), img = renderForModel(b, 768, ids);
    const prompt = $('#lprompt')?.value || '', strength = (LS.get('liveStrength', 75)) / 100;
    const key = hashStr(img) + '|' + prompt + '|' + strength; if (key === this.last) return; this.last = key;
    this.busy = true;
    try {
      const out = await Fal.run(Settings.fal('live'), { image_url: img, prompt, strength, num_inference_steps: 4, image_size: sz, sync_mode: true, enable_safety_checker: true }, { sync: true });
      const u = Fal.url(out); if (u && this.on) { const el = $('#liveimg'); el.src = u; const im = new Image(); im.onload = () => { this.img = im; R.dirty(); }; im.src = u; }
    } catch (e) { console.warn(e); UI.toast(Fal.msg(e), true); }
    finally { this.busy = false; if (this.pending) { this.pending = false; this.kick(30); } }
  },
  draw(ctx) {
    const L = LiveRender; if (!L.on || !L.ghost || !L.img || !L.region) return;
    const b = L.region, p = R.toScreen({ x: b.x + b.w + 40 / D.cam.z, y: b.y }), z = D.cam.z;
    ctx.save(); ctx.globalAlpha = .96; ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 16; ctx.drawImage(L.img, p.x, p.y, b.w * z, b.h * z); ctx.restore();
  }
};
R.overlays.push(ctx => LiveRender.draw(ctx));
D.listeners.add(() => LiveRender.on && LiveRender.kick());

// ===== web image search (Openverse + Wikimedia Commons, both keyless and CORS-open) =====
const Search = {
  results: [],
  toggle() { $('#search').hidden ? this.open() : ($('#search').hidden = true); $('#bsearch')?.classList.toggle('on', !$('#search').hidden); },
  open(q = '') {
    const p = $('#search');
    p.innerHTML = `<div class="lhead"><input id="sq" placeholder="Search the web for images" value="${esc(q)}"><button class="ib" id="sgo">${icon('search')}</button><button class="ib" id="sclose">${icon('x')}</button></div><div id="sgrid"></div><div class="chip" id="smeta" style="align-self:flex-start">Openverse · Wikimedia Commons</div>`;
    p.hidden = false; $('#bsearch')?.classList.add('on');
    $('#sq').focus(); $('#sq').onkeydown = e => { if (e.key === 'Enter') this.show($('#sq').value); if (e.key === 'Escape') this.toggle(); };
    $('#sgo').onclick = () => this.show($('#sq').value); $('#sclose').onclick = () => this.toggle();
    if (q) this.show(q);
  },
  async query(q) {
    q = q.trim(); if (!q) return [];
    const ov = fetch(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=20`).then(r => r.json()).then(j => (j.results || []).map(x => ({ title: x.title, thumb: x.thumbnail, full: x.url, page: x.foreign_landing_url, by: x.creator, lic: x.license, w: x.width, h: x.height })));
    const wm = fetch(`https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrsearch=${encodeURIComponent('filetype:bitmap ' + q)}&gsrnamespace=6&gsrlimit=20&prop=imageinfo&iiprop=url|size&iiurlwidth=1280`).then(r => r.json()).then(j => Object.values(j.query?.pages || {}).sort((a, b) => a.index - b.index).map(p => { const i = p.imageinfo?.[0] || {}; return { title: p.title.replace(/^File:|\.\w+$/g, ''), thumb: i.thumburl, full: i.thumburl || i.url, page: i.descriptionurl, w: i.thumbwidth, h: i.thumbheight }; }));
    const [a, b] = await Promise.allSettled([ov, wm]); const A = a.value || [], B = b.value || [], out = [];
    for (let i = 0; i < Math.max(A.length, B.length); i++) { if (A[i]) out.push(A[i]); if (B[i]) out.push(B[i]); }
    return out.filter(x => x.thumb);
  },
  async show(q) {
    const g = $('#sgrid'); g.innerHTML = '<div class="chip">Searching…</div>';
    const res = this.results = await this.query(q);
    g.innerHTML = ''; if (!res.length) { g.innerHTML = '<div class="chip">No results</div>'; return; }
    res.forEach(m => {
      const im = document.createElement('img'); im.src = m.thumb; im.title = m.title || ''; im.draggable = true; im.loading = 'lazy';
      im.ondragstart = e => e.dataTransfer.setData('application/x-muse-img', JSON.stringify(m));
      im.onclick = () => this.place(m, center(R.view()));
      im.onerror = () => im.remove(); g.appendChild(im);
    });
  },
  async load(m) {
    for (const u of [m.full, m.thumb]) {
      if (!u) continue;
      try { const r = await fetch(u); if (!r.ok) continue; const b = await r.blob(); if (!b.type.startsWith('image/')) continue; return await blobToDataURL(b); } catch {}
    }
    return null;
  },
  async place(m, at) {
    UI.status('Adding image'); const src = await this.load(m); UI.status('');
    if (!src) { UI.toast('That image blocks copying; try another', true); return null; }
    return placeImage(src, at, { source: m.page, prompt: m.title });
  },
  // for Claude: placeholder now, best result when it arrives
  find(q, box) {
    const s = D.add({ type: 'image', ...box, busy: true, busyLabel: 'Searching', prompt: q });
    (async () => {
      try {
        const res = await this.query(q); let src = null, m = null;
        for (m of res.slice(0, 5)) { src = await this.load(m); if (src) break; }
        if (!src) throw new Error('none');
        const { w, h } = await imgSize(src);
        D.update(s.id, { asset: Assets.put(null, src), h: s.w * h / w, busy: false, source: m.page, prompt: m.title || q }); AI.flash(new Set([s.id]));
      } catch { D.remove([s.id]); UI.toast(`No web image found for “${q}”`, true); }
      H.commit();
    })();
    return s;
  }
};

// ===== applets: small web apps living on the canvas =====
const APPLET_SYSTEM = `You write small, polished, single-file web apps that run inside a box on a whiteboard.
Output format: first line "TITLE: <2-4 words>", then one complete HTML document in a \`\`\`html code block. Nothing else.
- Inline all CSS and JS. Fill the viewport (the box) and adapt to its size; no page scrollbars unless content needs them.
- Dark, clean UI: background #1b1c20, text #ececef, accent #e07a55, system-ui/Inter font, rounded corners, generous spacing.
- Sandboxed iframe: no localStorage, cookies or top navigation; keep state in memory. External scripts only from cdn.jsdelivr.net or unpkg.com with exact versions. fetch works only for CORS-open public APIs.
- AI helpers available: await window.panno.ask(prompt) → string (Claude), await window.panno.image(prompt) → image data URL, await window.panno.board() → array of whiteboard shapes, await window.panno.add({type:'sticky'|'text', text, color}) adds to the board.
- Make it genuinely work end to end, with sensible defaults and no placeholder content.`;
const Applets = {
  wrap(html, id) {
    const bridge = `<script>(()=>{let n=0;const P=new Map();addEventListener('message',e=>{const d=e.data;if(!d||d.__museR!==1)return;const p=P.get(d.n);if(!p)return;P.delete(d.n);d.err?p[1](new Error(d.err)):p[0](d.v)});const call=(k,a)=>new Promise((res,rej)=>{const i=++n;P.set(i,[res,rej]);parent.postMessage({__muse:1,id:${JSON.stringify(id)},n:i,k,a},'*')});window.panno=window.muse={ask:p=>call('ask',String(p)),image:p=>call('image',String(p)),board:()=>call('board'),add:s=>call('add',s)};})();<\/script>`;
    const base = `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;background:#1b1c20;color:#ececef;font-family:Inter,system-ui,sans-serif}</style>`;
    if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, m => m + base + bridge);
    if (/<html[^>]*>/i.test(html)) return html.replace(/<html[^>]*>/i, m => m + '<head>' + base + bridge + '</head>');
    return `<!doctype html><html><head>${base}${bridge}</head><body>${html}</body></html>`;
  },
  create({ html, at, name = 'Applet', w = 480, h = 360, quiet }) {
    at ||= center(R.view());
    const s = D.add({ type: 'applet', x: at.x - w / 2, y: at.y - h / 2, w, h, html, name });
    Embeds.sync(); if (!quiet) { D.select([s.id]); H.commit(); } return s;
  },
  async prompt(at, existing) {
    const r = await UI.ask({ title: existing ? 'Change applet' : 'Make an applet', placeholder: existing ? 'Add a dark/light toggle' : 'A pomodoro timer with a progress ring', ok: existing ? 'Update' : 'Build' });
    if (r?.text) this.build(r.text, at, existing);
  },
  extract(t) {
    const title = (t.match(/^\s*TITLE:\s*(.+)$/m) || [])[1]?.trim();
    const m = t.match(/```(?:html)?\s*\n([\s\S]*?)```/i) || t.match(/```(?:html)?\s*\n([\s\S]*)$/i);
    let html = m ? m[1] : (t.match(/<!doctype[\s\S]*|<html[\s\S]*/i) || [''])[0];
    return { title, html: html.trim() };
  },
  async build(desc, at, existing) {
    if (!Settings.need('anthropicKey')) return;
    let s = existing;
    if (!s) { const c = at || center(R.view()), w = 520, h = 400; s = D.add({ type: 'applet', x: c.x - w / 2, y: c.y - h / 2, w, h, html: '', name: desc.slice(0, 40) }); D.select([s.id]); }
    D.update(s.id, { busy: true, busyLabel: 'Building' });
    const prompt = existing ? `Here is the current app:\n\`\`\`html\n${existing.html}\n\`\`\`\nChange it: ${desc}\nReturn the full updated document.` : `Build: ${desc}\nThe box is ${Math.round(s.w)}x${Math.round(s.h)} px.`;
    try {
      const t = await Claude.text(prompt, { system: APPLET_SYSTEM, effort: 'medium', maxTokens: 64000, onText: snap => { const n = snap.length; D.update(s.id, { busyLabel: `Building · ${n > 999 ? (n / 1000).toFixed(1) + 'k' : n} chars` }); } });
      const { title, html } = this.extract(t); if (html.length < 30) throw new Error('no html');
      D.update(s.id, { html, name: title || s.name, busy: false }); Embeds.sync(); AI.flash(new Set([s.id])); H.commit();
    } catch (e) {
      console.warn(e); UI.toast(Claude.errMsg(e), true);
      if (!existing && !D.get(s.id)?.html) D.remove([s.id]); else D.update(s.id, { busy: false });
    }
  },
  code(s) {
    if (!s) return;
    UI.modal(`<h2>${esc(s.name || 'Applet')}</h2><textarea id="acode" spellcheck="false" style="font-family:'JetBrains Mono',monospace;font-size:12px;min-height:50vh;white-space:pre">${esc(s.html)}</textarea><div class="btns"><button class="btn" id="acancel">Cancel</button><button class="btn pri" id="asave">Save</button></div>`, c => {
      $('#acancel', c).onclick = () => UI.closeModal();
      $('#asave', c).onclick = () => { D.update(s.id, { html: $('#acode', c).value }); Embeds.sync(); H.commit(); UI.closeModal(); };
    });
  },
  // requests from applets (each applet may only talk about itself)
  calls: [],
  async onMessage(e) {
    const d = e.data; if (!d || d.__muse !== 1) return;
    const el = Embeds.els.get(d.id); const f = el?.querySelector('iframe'); if (!f || f.contentWindow !== e.source) return;
    const reply = (v, err) => e.source.postMessage({ __museR: 1, n: d.n, v, err }, '*');
    const now = Date.now(); this.calls = this.calls.filter(t => now - t < 60e3);
    try {
      if (d.k === 'board') return reply(D.shapes.map(shapeBrief));
      if (d.k === 'add') { const a = d.a || {}; const ctx = { refs: new Map(), created: [], errors: [], flash: new Set(), count: 0 }; const s = D.get(d.id); Act.create({ type: a.type === 'text' ? 'text' : 'sticky', text: String(a.text || '').slice(0, 2000), color: a.color, x: s.x + s.w + 40, y: s.y + (Math.random() * s.h) }, ctx); H.commit(); return reply(ctx.created[0]); }
      if (this.calls.length > 30) return reply(null, 'rate limited');
      this.calls.push(now);
      if (d.k === 'ask') return reply(await Claude.text(String(d.a).slice(0, 20000), { system: 'You answer requests coming from a small app on a whiteboard. Reply with just the content asked for, concise, no preamble.', effort: 'low' }));
      if (d.k === 'image') { const out = await Fal.go('gen', { prompt: String(d.a).slice(0, 2000), w: 1024, h: 1024 }); return reply(await Fal.toData(Fal.url(out))); }
      reply(null, 'unknown call');
    } catch (err) { reply(null, err?.message === 'nokey' ? 'No Anthropic key' : err?.message === 'nofal' ? 'No fal.ai key' : String(err?.message || err)); }
  }
};
addEventListener('message', e => Applets.onMessage(e));
