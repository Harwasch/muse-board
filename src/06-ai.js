// ===== settings (everything lives only in this browser's localStorage) =====
const FAL_DEFAULTS = {
  gen: 'fal-ai/flux/schnell', edit: 'fal-ai/flux-pro/kontext', fill: 'fal-ai/flux-pro/v1/fill', vary: 'fal-ai/flux/dev/redux',
  live: 'fal-ai/fast-lightning-sdxl/image-to-image', i2v: 'fal-ai/kling-video/v2.1/standard/image-to-video',
  t2v: 'fal-ai/kling-video/v3/pro/text-to-video', cut: 'fal-ai/birefnet/v2', up: 'fal-ai/clarity-upscaler', stt: 'fal-ai/wizper',
  v2v: 'fal-ai/kling-video/o3/pro/video-to-video/edit', kf: 'fal-ai/kling-video/o3/pro/image-to-video'
};
// three quality tiers for everything that runs on fal.ai; a pick in Models overrides the tier for that task
const FAL_TIERS = {
  fast: { gen: 'fal-ai/flux-2/klein/4b', edit: 'fal-ai/flux-2-pro/edit', vary: 'fal-ai/flux/dev/redux', i2v: 'bytedance/seedance-2.0/fast/image-to-video', t2v: 'bytedance/seedance-2.0/fast/text-to-video' },
  standard: { gen: 'google/nano-banana-2.1', edit: 'google/nano-banana-2.1/edit', vary: 'google/nano-banana-2.1/edit', i2v: 'bytedance/seedance-2.0/fast/image-to-video', t2v: 'bytedance/seedance-2.0/fast/text-to-video' },
  best: { gen: 'openai/gpt-image-2.5/sunburst/text-to-image', edit: 'openai/gpt-image-2.5/sunburst/edit', vary: 'openai/gpt-image-2.5/sunburst/edit', i2v: 'bytedance/seedance-2.0/image-to-video', t2v: 'fal-ai/kling-video/v3/pro/text-to-video' }
};
const SET_DEFAULTS = {
  anthropicKey: '', falKey: '', deepgramKey: '', replicateKey: '', replicateProxy: '', model: 'claude-opus-5-5', effortVoice: 'low', effortTyped: 'medium',
  snapshot: true, tts: true, webSearch: true, wake: '', wheelZoom: false, snapGrid: false, lang: '', voice: '', fal: FAL_DEFAULTS
};
const Settings = {
  get(k) { const v = LS.get(k, SET_DEFAULTS[k]); return k === 'fal' ? { ...FAL_DEFAULTS, ...(v || {}) } : v; },
  set(k, v) { LS.set(k, v); },
  tier() { const t = LS.get('tier', 'standard'); return FAL_TIERS[t] ? t : 'standard'; },
  picks() {
    if (!LS.get('falMigrated', false)) { // older builds kept model overrides in 'fal'
      const old = LS.get('fal', {}) || {}, p = { ...(LS.get('falPick', {}) || {}) };
      for (const k in old) if (old[k] && old[k] !== FAL_DEFAULTS[k]) p[k] = old[k];
      LS.set('falPick', p); LS.set('falMigrated', true);
    }
    return LS.get('falPick', {}) || {};
  },
  fal(k, tier) { return (!tier && this.picks()[k]) || FAL_TIERS[tier || this.tier()][k] || FAL_DEFAULTS[k]; },
  open(focus) {
    const g = k => this.get(k), sel = (k, opts) => `<select data-k="${k}">${opts.map(([v, t]) => `<option value="${v}" ${g(k) === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
    const tg = (k, t) => `<div class="tg"><span>${t}</span><span class="sw2 ${g(k) ? 'on' : ''}" data-t="${k}" role="switch"></span></div>`;
        const voices = (speechSynthesis?.getVoices?.() || []).filter(v => /^en/i.test(v.lang) || v.lang === navigator.language);
    UI.modal(`<h2>Settings</h2>
      <div class="fld"><label>Anthropic API key</label><input data-k="anthropicKey" type="password" autocomplete="off" placeholder="sk-ant-…" value="${esc(g('anthropicKey'))}"></div>
      <div class="fld"><label>fal.ai API key</label><input data-k="falKey" type="password" autocomplete="off" placeholder="key-id:secret" value="${esc(g('falKey'))}"></div>
      <div class="fld"><label>Replicate API token</label><input data-k="replicateKey" type="password" autocomplete="off" placeholder="optional · r8_…" value="${esc(g('replicateKey'))}"></div>
      <div class="fld"><label>Replicate relay</label><input data-k="replicateProxy" autocomplete="off" placeholder="https://…" value="${esc(g('replicateProxy'))}"></div>
      <div class="fld"><label>Deepgram API key</label><input data-k="deepgramKey" type="password" autocomplete="off" placeholder="optional" value="${esc(g('deepgramKey'))}"></div>
      <h3>Claude</h3>
      <div class="fld"><label>Model</label>${sel('model', [['claude-opus-5-5', 'Claude Opus 5.5'], ['claude-sonnet-5-5', 'Claude Sonnet 5.5'], ['claude-haiku-5-5', 'Claude Haiku 5.5']])}</div>
      <div class="row" style="gap:10px"><div class="fld" style="flex:1"><label>Effort · voice</label>${sel('effortVoice', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']])}</div><div class="fld" style="flex:1"><label>Effort · typed</label>${sel('effortTyped', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['xhigh', 'Extra high']])}</div></div>
      ${tg('snapshot', 'Let Claude see the view')}${tg('webSearch', 'Web search')}${tg('tts', 'Speak replies')}
      <div class="fld"><label>Voice</label><select data-k="voice"><option value="">Default</option>${voices.map(v => `<option ${g('voice') === v.name ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></div>
      <div class="fld"><label>Wake word for always-on mic</label><input data-k="wake" placeholder="none" value="${esc(g('wake'))}"></div>
      <h3>Canvas</h3>${tg('wheelZoom', 'Mouse wheel zooms')}${tg('snapGrid', 'Snap to grid')}
      <h3>Camera</h3><div class="row"><button class="btn" id="srecal">Calibrate eyes</button><button class="btn" id="smore">Add calibration</button><button class="btn${Vision.glasses ? ' on' : ''}" id="sglass">Glasses</button><button class="btn" id="scal">Calibration lab</button><button class="btn" id="slab">Tracking lab</button><button class="btn" id="srec">Record gaze</button><button class="btn" id="snrec">Neural recording</button></div>
      <h3>Images & video</h3><div class="row" style="gap:10px;align-items:center">${Tiers.seg('stier')}<button class="btn" id="smodels">Models</button></div>
      <div class="btns"><button class="btn" id="scancel">Cancel</button><button class="btn pri" id="ssave">Save</button></div>`, c => {
      c.querySelectorAll('[data-t]').forEach(el => el.onclick = () => el.classList.toggle('on'));
      $('#srecal', c).onclick = () => { this.closeSave(c); Vision.calibrate(); };
      $('#smore', c).onclick = () => { this.closeSave(c); Vision.calibMore(); };
      $('#sglass', c).onclick = e => { e.currentTarget.classList.toggle('on'); Vision.setGlasses(e.currentTarget.classList.contains('on')); };
      Tiers.bind(c); $('#smodels', c).onclick = () => { this.closeSave(c); Tiers.models(); };
      $('#scal', c).onclick = () => { this.closeSave(c); CalLab.open(); };
      $('#slab', c).onclick = () => { this.closeSave(c); Lab.open(); };
      $('#srec', c).onclick = () => { this.closeSave(c); Lab.open('record'); };
      $('#snrec', c).onclick = () => { this.closeSave(c); Lab.open('neural'); };
      $('#scancel', c).onclick = () => UI.closeModal();
      $('#ssave', c).onclick = () => { this.closeSave(c); UI.toast('Saved'); };
      if (focus) c.querySelector(`[data-k="${focus}"]`)?.focus();
    });
  },
  closeSave(c) {
    c.querySelectorAll('[data-k]').forEach(el => this.set(el.dataset.k, el.value.trim()));
    c.querySelectorAll('[data-t]').forEach(el => this.set(el.dataset.t, el.classList.contains('on')));
    UI.closeModal();
  },
  need(k) {
    if (this.get(k)) return true;
    if (k === 'falKey' && this.get('replicateKey')) return true; // Replicate-picked models run without fal
    UI.toast(k === 'anthropicKey' ? 'Add your Anthropic key in Settings' : 'Add your fal.ai key in Settings', true);
    this.open(k); return false;
  }
};

// ===== export =====
const Exporter = {
  region() {
    const list = D.sel.size ? D.selected() : D.shapes;
    if (!list.length) return null;
    const b = unionB(list.map(bounds)), p = 32; return { b: { x: b.x - p, y: b.y - p, w: b.w + p * 2, h: b.h + p * 2 }, ids: D.sel.size ? list.flatMap(s => s.type === 'frame' ? [s.id, ...childrenOf(s).map(c => c.id)] : [s.id]) : null };
  },
  canvas(scale = 2) {
    const r = this.region(); if (!r) { UI.toast('Nothing to export'); return null; }
    const k = Math.min(scale, 8000 / Math.max(r.b.w, r.b.h));
    return renderRegion(r.b, k, { ids: r.ids });
  },
  download(url, name) { const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); },
  fname(ext) { return (D.name || 'board').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() + '.' + ext; },
  png() { const c = this.canvas(); if (c) c.toBlob(b => { const u = URL.createObjectURL(b); this.download(u, this.fname('png')); setTimeout(() => URL.revokeObjectURL(u), 4000); }); },
  async copy() {
    const c = this.canvas(); if (!c) return;
    try { const b = await new Promise(r => c.toBlob(r)); await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]); UI.toast('Copied'); }
    catch { UI.toast('Clipboard blocked; exported instead'); this.png(); }
  },
  svg() { // vector-ish wrapper around a crisp raster, so it opens anywhere
    const c = this.canvas(2); if (!c) return; const r = this.region().b;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(r.w)}" height="${Math.round(r.h)}" viewBox="0 0 ${Math.round(r.w)} ${Math.round(r.h)}"><image width="100%" height="100%" href="${c.toDataURL('image/png')}"/></svg>`;
    const u = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })); this.download(u, this.fname('svg')); setTimeout(() => URL.revokeObjectURL(u), 4000);
  },
  async json() {
    const doc = await Pages.exportDoc();
    const u = URL.createObjectURL(new Blob([JSON.stringify(doc)], { type: 'application/json' })); this.download(u, this.fname('panno')); setTimeout(() => URL.revokeObjectURL(u), 4000);
  }
};

// ===== Claude client (official SDK, loaded in the browser) =====
const SDK_URL = 'https://esm.sh/@anthropic-ai/sdk@1.8.0';
const Claude = {
  _mod: null, _client: null, _key: '',
  async client() {
    const key = Settings.get('anthropicKey'); if (!key) throw new Error('nokey');
    if (!this._mod) this._mod = (await import(SDK_URL)).default;
    if (!this._client || this._key !== key) { this._client = new this._mod({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 2 }); this._key = key; }
    return this._client;
  },
  // stream one turn; uses server-side refusal fallback where the model supports it
  async stream(params, handlers = {}, signal) {
    const c = await this.client();
    const model = params.model || Settings.get('model');
    const body = { max_tokens: 32000, thinking: { type: 'adaptive' }, ...params, model };
    const withFb = model !== 'claude-haiku-5-5';
    const go = fb => {
      const s = c.beta.messages.stream(fb ? { ...body, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : body, { signal });
      for (const [ev, fn] of Object.entries(handlers)) s.on(ev, fn);
      return s.finalMessage();
    };
    try { return await go(withFb); }
    catch (e) {
      if (withFb && e?.status === 400 && /fallback/i.test(e?.message || '')) return go(false);
      throw e;
    }
  },
  // plain text helper (applets, small asks)
  async text(prompt, { system, effort = 'low', model, onText, signal, maxTokens = 16000, images } = {}) {
    const content = [...(images || []).map(d => ({ type: 'image', source: { type: 'base64', media_type: d.split(';')[0].slice(5), data: d.split(',')[1] } })), { type: 'text', text: prompt }];
    const m = await this.stream({ model, system, max_tokens: maxTokens, output_config: { effort }, messages: [{ role: 'user', content }] }, onText ? { text: (_, snap) => onText(snap) } : {}, signal);
    if (m.stop_reason === 'refusal') throw new Error('refusal');
    return m.content.filter(b => b.type === 'text').map(b => b.text).join('');
  },
  errMsg(e) {
    if (e?.message === 'nokey') return 'Add your Anthropic key in Settings';
    if (e?.message === 'refusal') return 'Claude declined that request';
    if (e?.name === 'AbortError' || /abort/i.test(e?.message || '')) return 'Stopped';
    const s = e?.status;
    if (s === 401) return 'Anthropic key was rejected';
    if (s === 429) return 'Claude is rate limited; try again shortly';
    if (s === 529 || s >= 500) return 'Claude is busy; try again';
    if (/Failed to fetch|NetworkError|import/i.test(e?.message || '')) return 'Could not reach Claude (network)';
    return 'Claude error: ' + (e?.message || e).toString().slice(0, 160);
  }
};

// ===== board ↔ Claude: context, tools, action executor =====
let AI_SYSTEM = `You are the AI inside Panno, an infinite-canvas whiteboard. The user talks or types to you and you change the board directly by calling edit_canvas.

Coordinates: world units, x grows right, y grows DOWN. Every shape has x,y (top-left), w,h. Typical sizes: sticky 200x200; geo box 160x110; text font sizes s=16 m=24 l=36 xl=56 px; frame 640x420. Leave ~40 units of space between things. Keep layouts tidy: align to a grid, consistent spacing, no overlaps unless intended.

Deixis: "here", "this", "that", "there" refer to the pointer (where the user held right-click), then what they are looking at, then the selection. If the pointer moved while they spoke, "pointer_end" is usually the destination ("put it there").
Eye tracking (when "gaze" is present): gaze.x,y is the estimated look point (approximate, off by roughly 1-2 cm on screen); gaze.on is the item they are most likely looking at, with gaze.confidence 0-1; gaze.recent lists items they looked at in the last 20 s (newest first, "ago" seconds since, "seconds" of looking). Use it for "this"/"that"/"it" when nothing is pointed at, and for "that one", "the other one", "compare them", "these" (the items in gaze.recent). If confidence is low and the choice matters, pick the most plausible item and say which one you used. New content goes at or near the pointer, else in empty space in the current view.

Shapes: geo (geo: rect|ellipse|diamond|triangle|hexagon|star, optional label text), text, sticky, frame (name; children whose parent is the frame move with it), arrow/line (from/to = shape ids or refs, or x1,y1,x2,y2; label text; bend), draw (freehand: points [[x,y],...] world coords; closed), image, video, applet.
Style fields: color (ink grey red orange yellow green teal blue violet pink, or #hex), fill (none|semi|solid|pattern), size (s|m|l|xl: stroke width, or font size for text), font (hand|sans|serif|mono), dash (solid|dashed|dotted), align (start|middle|end), opacity 0-1, arrowStart/arrowEnd (none|arrow|triangle|dot|bar), sketch (true for hand-drawn look). Sticky colors use color too.

edit_canvas actions (each has "op"; give new shapes a "ref" so later actions can point at them):
- create {type, ref, x,y,w,h | cx,cy, text, geo, name, from, to, x1,y1,x2,y2, points, closed, ...style}
- update {id, x,y,w,h, dx,dy, rot (degrees), text, name, geo, ...style}
- delete {ids}
- group {ids} · ungroup {ids} · order {ids, to: front|back} · align {ids, how: left|cx|right|top|cy|bottom} · distribute {ids, axis: h|v}
- select {ids} · zoom {ids} or {x,y,w,h} · undo · redo · tool {name: select|draw|marker|eraser|geo|arrow|line|text|sticky|frame|laser|hand}
- generate_image {prompt, ref, x,y,w,h | cx,cy} (AI image; runs in the background)
- edit_image {id, prompt} (change an existing image in place) · vary_image {id} · remove_background {id} · upscale_image {id}
- expand_image {id, side: all|left|right|top|bottom, prompt}
- render_sketch {ids, prompt} (turn drawn shapes into a finished image placed beside them)
- animate_image {id, prompt} (image to video) · video {prompt, x,y,w,h} (text to video)
- search_image {query, ref, x,y,w | cx,cy} (real photo from the web: use for real places, people, landmarks, products)
- research {id, question} (look something up on the web in the background; finding cards appear beside shape id as drafts)
- applet {html, name, ref, x,y,w,h, id?} (a small working web app placed on the canvas: one complete HTML document, inline CSS/JS, dark UI (#1b1c20 background, #ececef text, Inter/system font), responsive to its box, no external network except public CDNs and CORS-open APIs. Inside, window.muse.ask(prompt) returns a Promise of Claude's text reply, window.muse.board() returns a Promise of the board as JSON, window.muse.add(shape) adds a shape. Pass id to replace an existing applet.)

Drafts: shapes with draft:true are suggestions waiting for the user to keep or drop (they nod or shake their head, or use the buttons). If the user asks to change a draft, update it in place (it stays a draft). "Keep it" = update {id, draft:false}; "drop it" = delete.
History: board_history {hours_ago} shows what the board held earlier and what changed since. Use it for "what did we have yesterday", "bring back the part I deleted" (then recreate with create actions).

Rules:
- Do everything in ONE edit_canvas call with all actions, in reading order. Use ids from the board listing exactly.
- For diagrams/flowcharts: boxes with labels, arrows with from/to refs, consistent sizes and spacing. For mind maps: centered root, branches radiating. For lists/notes: stickies in a grid.
- Prefer real images (search_image) for real things; generate_image for imaginative or stylized things.
- "say": one short spoken-style sentence (max ~20 words) confirming what you did or answering. No markdown.
- If the user only asks a question, answer in "say" and send an empty actions list.
- Use look only if you truly need to see part of the board in more detail.`;

const AI_TOOLS = [
  {
    name: 'edit_canvas', eager_input_streaming: true,
    description: 'Apply changes to the whiteboard and say a short reply to the user. Call once with every action.',
    input_schema: { type: 'object', properties: { say: { type: 'string', description: 'Short spoken reply.' }, actions: { type: 'array', items: { type: 'object', properties: { op: { type: 'string' } }, required: ['op'] } } }, required: ['actions'] }
  },
  {
    name: 'look', description: 'See a region of the board as an image (world coordinates).',
    input_schema: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' }, w: { type: 'number' }, h: { type: 'number' } }, required: ['x', 'y', 'w', 'h'] }
  }
];
const OPS = new Set(['create', 'update', 'delete', 'group', 'ungroup', 'order', 'align', 'distribute', 'select', 'zoom', 'undo', 'redo', 'tool', 'generate_image', 'edit_image', 'vary_image', 'remove_background', 'upscale_image', 'expand_image', 'render_sketch', 'animate_image', 'video', 'search_image', 'applet', 'research']);

const r0 = v => Math.round(v);
function shapeBrief(s) {
  const o = { id: s.id, type: s.type, x: r0(s.x), y: r0(s.y), w: r0(s.w), h: r0(s.h) };
  if (isLinear(s)) { const [a, b] = linePts(s); Object.assign(o, { x1: r0(a.x), y1: r0(a.y), x2: r0(b.x), y2: r0(b.y) }); delete o.w; delete o.h; if (s.start?.bind) o.from = s.start.bind; if (s.end?.bind) o.to = s.end.bind; }
  if (s.text) o.text = s.text.slice(0, 300);
  if (s.type === 'geo') o.geo = s.geo || 'rect';
  if (s.type === 'frame') o.name = s.name;
  if (s.type === 'applet') o.name = s.name;
  if (s.type === 'image' || s.type === 'video') { if (s.prompt) o.prompt = s.prompt.slice(0, 160); if (s.source) o.source = s.source; }
  if (s.type === 'draw') o.stroke = s.hl ? 'highlighter' : 'pen';
  const st = s.style || {};
  if (s.type === 'sticky') o.color = st.sticky; else if (st.color && st.color !== 'ink') o.color = st.color;
  if (st.fill && st.fill !== 'none' && s.type === 'geo') o.fill = st.fill;
  if (s.parent) o.parent = s.parent; if (s.group) o.group = s.group; if (s.locked) o.locked = true; if (s.rot) o.rot = r0(s.rot * 180 / Math.PI);
  if (s.busy) o.busy = true;
  if (s.draft) o.draft = true;
  if (s.type === 'frame' && s.transcript) o.transcript_lines = s.transcript.length;
  return o;
}
function boardContext(opts = {}) {
  const v = R.view(), shapes = D.shapes;
  let list = shapes;
  if (shapes.length > 350) {
    const ref = opts.point || center(v);
    const vis = shapes.filter(s => bHit(bounds(s), v));
    const rest = shapes.filter(s => !bHit(bounds(s), v)).sort((a, b) => dist(center(bounds(a)), ref) - dist(center(bounds(b)), ref)).slice(0, Math.max(0, 350 - vis.length));
    list = [...vis, ...rest].slice(0, 350);
  }
  const ctx = { board: D.name, view: { x: r0(v.x), y: r0(v.y), w: r0(v.w), h: r0(v.h) }, zoom: +D.cam.z.toFixed(2), theme: DARK ? 'dark' : 'light', selection: [...D.sel] };
  if (opts.point) { ctx.pointer = { x: r0(opts.point.x), y: r0(opts.point.y) }; const s = shapeAt(opts.point, 10 / D.cam.z); if (s) ctx.pointer.on = s.id; }
  if (opts.endPoint && dist(opts.endPoint, opts.point || opts.endPoint) * D.cam.z > 30) { ctx.pointer_end = { x: r0(opts.endPoint.x), y: r0(opts.endPoint.y) }; const s = shapeAt(opts.endPoint, 10 / D.cam.z); if (s) ctx.pointer_end.on = s.id; }
  if (opts.gaze) {
    ctx.gaze = { x: r0(opts.gaze.x), y: r0(opts.gaze.y) };
    const L = Vision.gaze && typeof Look !== 'undefined' ? Look.context() : null;
    if (L) Object.assign(ctx.gaze, L); else { const s = shapeAt(opts.gaze, 30 / D.cam.z); if (s) ctx.gaze.on = s.id; }
  }
  ctx.shape_count = shapes.length; ctx.shapes = list.map(shapeBrief);
  return ctx;
}
function viewSnapshot(b = R.view(), maxSide = 1280) {
  const k = Math.min(2, maxSide / Math.max(b.w, b.h));
  const cv = renderRegion(b, k);
  return cv.toDataURL('image/jpeg', .82);
}
const imgBlock = d => ({ type: 'image', source: { type: 'base64', media_type: d.slice(5, d.indexOf(';')), data: d.split(',')[1] } });

// executes one action from Claude against the store
const Act = {
  num: v => (typeof v === 'number' && isFinite(v) ? v : (typeof v === 'string' && v.trim() !== '' && isFinite(+v) ? +v : undefined)),
  rid(ctx, x) { if (x == null) return null; x = String(x); return ctx.refs.get(x) || (D.get(x) ? x : null); },
  ids(ctx, a) { return [].concat(a.ids ?? a.id ?? []).map(x => this.rid(ctx, x)).filter(Boolean); },
  style(a, type) {
    const st = {};
    if (a.color) { if (type === 'sticky') st.sticky = STICKY[a.color] ? a.color : 'yellow'; else st.color = a.color; }
    if (a.fill) st.fill = ['semi', 'solid', 'pattern'].includes(a.fill) ? a.fill : 'none';
    if (a.size && FS[a.size]) { if (type === 'text') st.fs = a.size; else if (type === 'sticky' || type === 'geo') { st.sw = a.size; } else st.sw = a.size; }
    if (a.fontSize && FS[a.fontSize]) st.fs = a.fontSize;
    if (a.font && FONTS[a.font]) st.font = a.font;
    if (a.dash) st.dash = a.dash;
    if (a.align) st.align = a.align;
    if (a.opacity != null) st.opacity = clamp(+a.opacity || 1, .05, 1);
    if (a.arrowStart) st.arrowStart = a.arrowStart; if (a.arrowEnd) st.arrowEnd = a.arrowEnd;
    if (a.sketch != null) st.sketch = !!a.sketch;
    return st;
  },
  box(a, dw, dh) {
    const n = this.num; let w = n(a.w) ?? dw, h = n(a.h) ?? dh;
    let x = n(a.x), y = n(a.y);
    if (x == null && n(a.cx) != null) x = n(a.cx) - w / 2; if (y == null && n(a.cy) != null) y = n(a.cy) - h / 2;
    const v = R.view(); if (x == null) x = v.x + v.w / 2 - w / 2; if (y == null) y = v.y + v.h / 2 - h / 2;
    return { x, y, w: Math.max(4, w), h: Math.max(4, h) };
  },
  fitText(s) {
    if (s.type !== 'text') return;
    const L = R.lines(s.text || '', FONTS[s.style.font], FS[s.style.fs] || 24, s.autoW ? null : s.w);
    if (s.autoW) s.w = L.width + 4; s.h = Math.max(1, L.lines.length) * L.lh;
  },
  run(a, ctx) {
    if (!a || typeof a !== 'object' || !OPS.has(a.op)) { ctx.errors.push(`skipped invalid action ${JSON.stringify(a)?.slice(0, 80)}`); return; }
    try { this[a.op] ? this[a.op](a, ctx) : this.media(a, ctx); ctx.count++; }
    catch (e) { console.warn(e); ctx.errors.push(`${a.op} failed: ${e.message}`); }
  },
  create(a, ctx) {
    const T = a.type === 'note' ? 'sticky' : a.type === 'rect' || a.type === 'shape' ? 'geo' : a.type;
    let s;
    if (T === 'geo' || T === 'sticky' || T === 'frame') {
      const d = T === 'sticky' ? [200, 200] : T === 'frame' ? [640, 420] : [160, 110];
      const b = this.box(a, ...d);
      s = { type: T, ...b, text: T === 'frame' ? undefined : (a.text ?? a.label ?? '') };
      if (T === 'geo') s.geo = a.geo || 'rect';
      if (T === 'frame') s.name = a.name || a.text || 'Frame';
    } else if (T === 'text') {
      const b = this.box(a, 200, 32); s = { type: 'text', x: b.x, y: b.y, w: this.num(a.w) || 20, h: 30, text: String(a.text ?? ''), autoW: this.num(a.w) == null };
    } else if (T === 'arrow' || T === 'line') {
      const fa = this.rid(ctx, a.from), ta = this.rid(ctx, a.to);
      const A = fa ? center(D.get(fa)) : { x: this.num(a.x1) ?? this.num(a.x) ?? 0, y: this.num(a.y1) ?? this.num(a.y) ?? 0 };
      const B = ta ? center(D.get(ta)) : { x: this.num(a.x2) ?? A.x + 160, y: this.num(a.y2) ?? A.y };
      s = { type: T, x: A.x, y: A.y, w: 0, h: 0, pts: [{ x: 0, y: 0 }, { x: B.x - A.x, y: B.y - A.y }], start: fa ? { bind: fa, nx: .5, ny: .5, precise: false } : null, end: ta ? { bind: ta, nx: .5, ny: .5, precise: false } : null, bend: this.num(a.bend) || 0, text: a.text ?? a.label ?? '' };
      if (T === 'line') s.style = { arrowEnd: 'none', arrowStart: 'none' };
    } else if (T === 'draw') {
      const pts = (a.points || []).map(p => Array.isArray(p) ? { x: +p[0], y: +p[1] } : { x: +p.x, y: +p.y }).filter(p => isFinite(p.x) && isFinite(p.y));
      if (pts.length < 2) throw new Error('draw needs points');
      const b = bboxOf(pts); s = { type: 'draw', x: b.x, y: b.y, pts: pts.map(p => ({ x: p.x - b.x, y: p.y - b.y, p: .5 })), closed: !!a.closed, hl: !!a.highlighter };
    } else throw new Error('unknown type ' + a.type);
    s.style = { ...(s.style || {}), ...this.style(a, T) };
    if (ctx.draft) s.draft = ctx.draft;
    const shape = D.add(s, { under: T === 'frame' });
    if (T === 'text') this.fitText(shape);
    if (T === 'frame') adoptInto(shape); else if (!isLinear(shape)) { const f = frameAt(bounds(shape), shape.id); if (f) shape.parent = f.id; }
    if (a.ref) ctx.refs.set(String(a.ref), shape.id);
    ctx.created.push(shape.id); ctx.flash.add(shape.id);
  },
  update(a, ctx) {
    const id = this.rid(ctx, a.id); const s = id && D.get(id); if (!s) throw new Error('no shape ' + a.id);
    const n = this.num, p = {};
    const dx = (n(a.dx) || 0) + (n(a.x) != null && !isLinear(s) ? n(a.x) - s.x : 0), dy = (n(a.dy) || 0) + (n(a.y) != null && !isLinear(s) ? n(a.y) - s.y : 0);
    if (n(a.cx) != null && n(a.x) == null) p._cx = n(a.cx); if (n(a.cy) != null && n(a.y) == null) p._cy = n(a.cy);
    if (n(a.w) != null) { p.w = Math.max(4, n(a.w)); if (s.type === 'text') s.autoW = false; }
    if (n(a.h) != null) p.h = Math.max(4, n(a.h));
    if (n(a.rot) != null) p.rot = n(a.rot) * Math.PI / 180;
    if (a.text != null || a.label != null) p.text = String(a.text ?? a.label);
    if (a.name != null) p.name = String(a.name);
    if (a.geo) p.geo = a.geo;
    if (a.from !== undefined && isLinear(s)) { const f = this.rid(ctx, a.from); p.start = f ? { bind: f, nx: .5, ny: .5, precise: false } : null; }
    if (a.to !== undefined && isLinear(s)) { const t = this.rid(ctx, a.to); p.end = t ? { bind: t, nx: .5, ny: .5, precise: false } : null; }
    const st = this.style(a, s.type); if (Object.keys(st).length) p.style = st;
    const cx = p._cx, cy = p._cy; delete p._cx; delete p._cy;
    D.update(id, p);
    let mx = dx, my = dy;
    if (cx != null) mx += cx - (s.x + s.w / 2); if (cy != null) my += cy - (s.y + s.h / 2);
    if (mx || my) {
      const move = [s, ...(s.type === 'frame' ? childrenOf(s) : [])];
      move.forEach(m => { m.x += mx; m.y += my; m._v++; });
      if (isLinear(s) && n(a.x1) == null) { /* moved whole line */ }
    }
    if (isLinear(s) && (n(a.x1) != null || n(a.x2) != null)) {
      const [A, B] = linePts(s); const nA = { x: n(a.x1) ?? A.x, y: n(a.y1) ?? A.y }, nB = { x: n(a.x2) ?? B.x, y: n(a.y2) ?? B.y };
      s.x = nA.x; s.y = nA.y; s.pts = [{ x: 0, y: 0 }, { x: nB.x - nA.x, y: nB.y - nA.y }]; s._v++;
    }
    this.fitText(s);
    if (!isLinear(s) && s.type !== 'frame' && (mx || my)) { const f = frameAt(bounds(s), s.id); s.parent = f ? f.id : undefined; }
    if (a.draft === false) delete s.draft;
    D.changed([id]); ctx.flash.add(id);
  },
  research(a, ctx) { const id = this.rid(ctx, a.id); const s = id && D.get(id); if (!s) throw new Error('no shape ' + a.id); Research.run(s, String(a.question || '')); },
  delete(a, ctx) { const ids = this.ids(ctx, a); if (ids.length) D.remove(ids); },
  group(a, ctx) { const ids = this.ids(ctx, a); if (ids.length > 1) { const g = uid(); ids.forEach(i => D.get(i).group = g); } },
  ungroup(a, ctx) { this.ids(ctx, a).forEach(i => delete D.get(i).group); },
  order(a, ctx) { const set = new Set(this.ids(ctx, a)); const mv = D.shapes.filter(s => set.has(s.id)), rest = D.shapes.filter(s => !set.has(s.id)); D.shapes = a.to === 'back' ? [...mv, ...rest] : [...rest, ...mv]; D.changed([]); },
  align(a, ctx) { const keep = [...D.sel]; D.select(this.ids(ctx, a)); align(a.how || 'left'); D.select(keep.filter(i => D.get(i))); },
  distribute(a, ctx) { const keep = [...D.sel]; D.select(this.ids(ctx, a)); distribute(a.axis === 'v' ? 'v' : 'h'); D.select(keep.filter(i => D.get(i))); },
  select(a, ctx) { ctx.select = this.ids(ctx, a); },
  zoom(a, ctx) { ctx.zoom = a; },
  undo() { H.undo(); }, redo() { H.redo(); },
  tool(a) { if (TOOLS.some(t => t.id === a.name)) Tools.set(a.name); },
  applet(a, ctx) {
    const html = String(a.html || ''); if (html.length < 20) throw new Error('applet needs html');
    const old = this.rid(ctx, a.id);
    if (old && D.get(old)?.type === 'applet') { D.update(old, { html, name: a.name || D.get(old).name, busy: false }); Embeds.sync(); ctx.flash.add(old); if (a.ref) ctx.refs.set(String(a.ref), old); return; }
    const b = this.box(a, 480, 360);
    const s = Applets.create({ html, name: a.name || 'Applet', at: { x: b.x + b.w / 2, y: b.y + b.h / 2 }, w: b.w, h: b.h, quiet: true });
    if (a.ref) ctx.refs.set(String(a.ref), s.id); ctx.created.push(s.id); ctx.flash.add(s.id);
  },
  // background media jobs: create placeholders now, fill in when ready
  media(a, ctx) {
    const one = () => { const id = this.rid(ctx, a.id); const s = id && D.get(id); if (!s) throw new Error('no shape ' + a.id); return s; };
    const n = this.num;
    switch (a.op) {
      case 'generate_image': {
        const b = this.box(a, 512, 512); const s = Media.generate(String(a.prompt || ''), { box: b, quiet: true });
        if (s && a.ref) ctx.refs.set(String(a.ref), s.id); if (s) ctx.created.push(s.id); break;
      }
      case 'search_image': {
        const w = n(a.w) || 400; const b = this.box(a, w, n(a.h) || w * .7);
        const s = Search.find(String(a.query || a.prompt || ''), b);
        if (s && a.ref) ctx.refs.set(String(a.ref), s.id); if (s) ctx.created.push(s.id); break;
      }
      case 'edit_image': Media.editImage(one(), a.prompt); break;
      case 'vary_image': Media.vary(one()); break;
      case 'remove_background': Media.cutout(one()); break;
      case 'upscale_image': Media.upscale(one()); break;
      case 'expand_image': Media.expandImage(one(), { side: a.side || 'all', prompt: a.prompt || '' }); break;
      case 'animate_image': Media.animate(one(), a.prompt, { auto: true }); break;
      case 'video': { const b = this.box(a, 480, 270); Media.textVideo(String(a.prompt || ''), b); break; }
      case 'render_sketch': { const ids = this.ids(ctx, a); Media.renderSelection(ids.length ? ids : null, a.prompt); break; }
    }
  }
};

// ===== the assistant =====
const AI = {
  busy: 0, point: null, history: [], ctl: null, tools: {}, extraTools: [], queue: Promise.resolve(), flashT: 0, flashIds: new Set(),
  openBar(opts = {}) {
    this.point = opts.point || null;
    const bar = $('#aibar'); bar.hidden = false; const q = $('#aiq'); q.value = opts.text || ''; q.focus();
    q.placeholder = this.point ? 'Ask Claude about this spot' : 'Ask Claude to change the board';
    this.autosize();
  },
  closeBar() { $('#aibar').hidden = true; this.point = null; },
  autosize() { const q = $('#aiq'); q.style.height = 'auto'; q.style.height = Math.min(160, q.scrollHeight) + 'px'; },
  submitBar() {
    const q = $('#aiq'), t = q.value.trim(); if (!t) return;
    const point = this.point; q.value = ''; this.autosize(); this.closeBar();
    this.ask(t, { point });
  },
  // queue so overlapping voice commands run in order
  ask(text, opts = {}) { this.queue = this.queue.then(() => this.run(text, opts)).catch(() => {}); return this.queue; },
  stop() { this.ctl?.abort(); },
  out(text, done = false) {
    const o = $('#aiout'); if (!text) { o.hidden = true; return; }
    o.textContent = text; o.hidden = false; clearTimeout(this._ot);
    if (done) this._ot = setTimeout(() => o.hidden = true, Math.min(14000, 3500 + text.length * 60));
  },
  // opts.bg: a background job (meeting, research) with its own stop button, no spoken reply or history
  // opts.draft: a group id; every shape it creates is a draft · opts.system: extra instructions
  async run(text, opts = {}) {
    if (!Settings.need('anthropicKey')) return;
    const bg = !!opts.bg, ctl = bg ? (opts.ctl || new AbortController()) : (this.ctl = new AbortController());
    if (!bg) this.busy++;
    const status = m => { if (!bg) UI.status(m); }, out = (t, d) => { if (!bg) this.out(t, d); };
    const point = opts.point || (Tools.wmouse && opts.voice ? Tools.wmouse : null);
    const gaze = opts.gaze || (bg ? null : Vision.gazeWorld?.());
    const ctx = { refs: new Map(), created: [], errors: [], flash: new Set(), count: 0, select: null, zoom: null, draft: opts.draft || null, pending: [] };
    if (opts.draft) Drafts.open(opts.draft, opts.label);
    status('Claude is thinking'); out('');
    const content = [];
    if (!bg && Settings.get('snapshot') && D.shapes.length) {
      const v = R.view(); content.push(imgBlock(viewSnapshot(v)));
      content.push({ type: 'text', text: `The image above shows the current view: world x ${r0(v.x)}..${r0(v.x + v.w)}, y ${r0(v.y)}..${r0(v.y + v.h)}.` });
    }
    const bc = boardContext({ point, endPoint: opts.endPoint, gaze });
    content.push({ type: 'text', text: `<board>\n${JSON.stringify(bc)}\n</board>\n\n${opts.voice ? '(spoken) ' : ''}${text}` });
    const messages = [];
    if (!bg) this.history.slice(-6).forEach(h => { messages.push({ role: 'user', content: h.q }); messages.push({ role: 'assistant', content: h.a || 'Done.' }); });
    messages.push({ role: 'user', content });
    const tools = [...AI_TOOLS, ...this.extraTools]; if (TT.count()) tools.push(TT.TOOL);
    const ms = opts.maxSearch ?? 3; if (ms && Settings.get('webSearch')) tools.push({ type: 'web_search_20260209', name: 'web_search', max_uses: ms });
    let say = '', streamed = '';
    try {
      for (let turn = 0; turn < 6; turn++) {
        let cur = null;
        const msg = await Claude.stream({
          system: AI_SYSTEM + (opts.system ? '\n\n' + opts.system : ''), tools, messages, max_tokens: 48000, output_config: { effort: opts.effort || (opts.voice ? Settings.get('effortVoice') : Settings.get('effortTyped')) }
        }, {
          streamEvent: ev => {
            if (ev.type === 'content_block_start' && ev.content_block?.type === 'tool_use' && ev.content_block.name === 'edit_canvas') { cur = { done: 0 }; status('Drawing'); }
            if (ev.type === 'content_block_start' && ev.content_block?.type === 'server_tool_use') status('Searching the web');
          },
          inputJson: (_, snap) => { // apply finished actions while the rest is still streaming
            if (!cur || !snap || !Array.isArray(snap.actions)) return;
            while (cur.done < snap.actions.length - 1) { Act.run(snap.actions[cur.done], ctx); cur.done++; this.flash(ctx.flash); }
            if (typeof snap.say === 'string' && snap.say) out(snap.say);
          },
          contentBlock: b => {
            if (b.type === 'tool_use' && b.name === 'edit_canvas' && cur) {
              const acts = Array.isArray(b.input?.actions) ? b.input.actions : [];
              while (cur.done < acts.length) { Act.run(acts[cur.done], ctx); cur.done++; }
              b._applied = true; if (typeof b.input?.say === 'string') say = b.input.say; this.flash(ctx.flash); cur = null;
            }
          },
          text: (_, snap) => { streamed = snap; out(snap); }
        }, ctl.signal);
        messages.push({ role: 'assistant', content: msg.content });
        if (ctx.pending.length) { status('Working'); await Promise.allSettled(ctx.pending.splice(0)); this.flash(ctx.flash); }
        if (msg.stop_reason === 'refusal') throw new Error('refusal');
        if (msg.stop_reason === 'pause_turn') continue;
        const uses = msg.content.filter(b => b.type === 'tool_use');
        if (msg.stop_reason !== 'tool_use' || !uses.length) { if (!say) say = msg.content.filter(b => b.type === 'text').map(b => b.text).join('').trim(); break; }
        if (msg.stop_reason === 'max_tokens') { ctx.errors.push('response was cut off'); break; }
        // only go another round when Claude needs results back
        const needMore = uses.some(u => u.name !== 'edit_canvas') || ctx.errors.length;
        if (!needMore) break;
        const results = await Promise.all(uses.map(async u => {
          if (u.name === 'look') {
            const i = u.input || {}; const b = { x: +i.x || 0, y: +i.y || 0, w: Math.max(20, +i.w || 800), h: Math.max(20, +i.h || 600) };
            return { type: 'tool_result', tool_use_id: u.id, content: [imgBlock(viewSnapshot(b, 1024)), { type: 'text', text: JSON.stringify(D.shapes.filter(s => bHit(bounds(s), b)).map(shapeBrief)) }] };
          }
          if (this.tools[u.name]) { try { return { type: 'tool_result', tool_use_id: u.id, content: await this.tools[u.name](u.input || {}) }; } catch (e) { return { type: 'tool_result', tool_use_id: u.id, content: String(e.message || e), is_error: true }; } }
          if (u.name === 'board_history') return { type: 'tool_result', tool_use_id: u.id, content: await TT.historyFor(+u.input?.hours_ago || 1) };
          const r = { ok: !ctx.errors.length, applied: ctx.count, refs: Object.fromEntries(ctx.refs), errors: ctx.errors.splice(0) };
          return { type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(r), is_error: !r.ok };
        }));
        messages.push({ role: 'user', content: results });
        status('Claude is thinking');
      }
      if (ctx.select && !bg) D.select(ctx.select);
      if (ctx.zoom && !bg) { const z = ctx.zoom; const ids = Act.ids(ctx, z); const b = ids.length ? unionB(ids.map(i => bounds(D.get(i)))) : (isFinite(+z.w) ? { x: +z.x, y: +z.y, w: +z.w, h: +z.h } : null); if (b) zoomTo(b, 80, 2); }
      if (ctx.after && !bg) ctx.after();
      if (ctx.count) { H.commit(); LiveRender.kick(); }
      const reply = say || streamed || (ctx.count ? 'Done.' : '');
      if (bg) return { reply, created: ctx.created };
      this.out(reply, true);
      if (reply && (opts.voice || opts.speak) && !opts.quiet && Settings.get('tts')) TTS.say(reply);
      this.history.push({ q: `${opts.voice ? '(spoken) ' : ''}${text}`, a: reply + (ctx.created.length ? ` [created ${ctx.created.length} shapes]` : '') });
      if (this.history.length > 12) this.history.shift();
      return { reply, created: ctx.created };
    } catch (e) {
      if (ctx.count) H.commit();
      if (bg) throw e;
      this.out(Claude.errMsg(e), true); console.warn(e);
    } finally {
      if (!bg) { this.busy--; if (!this.busy) UI.status(''); this.ctl = null; }
    }
  },
  // brief glow on shapes Claude just touched
  flash(ids) {
    ids.forEach(i => this.flashIds.add(i)); ids.clear?.(); this.flashT = performance.now(); R.dirty();
  },
  drawFlash(ctx) {
    if (!this.flashIds.size) return;
    const t = (performance.now() - this.flashT) / 1000; if (t > 1.6) { this.flashIds.clear(); return; }
    const a = 1 - t / 1.6;
    ctx.save(); ctx.strokeStyle = `rgba(224,122,85,${a})`; ctx.lineWidth = 2.5; ctx.shadowColor = 'rgba(224,122,85,.8)'; ctx.shadowBlur = 12 * a;
    for (const id of this.flashIds) { const s = D.get(id); if (!s) continue; const b = bounds(s), p = R.toScreen(b), z = D.cam.z; rr(ctx, p.x - 4, p.y - 4, b.w * z + 8, b.h * z + 8, 8); ctx.stroke(); }
    ctx.restore(); R.dirty();
  }
};

// ===== text to speech =====
const TTS = {
  speaking: false,
  say(text) {
    if (!('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/[*_#`]/g, ''));
    const name = Settings.get('voice'); const v = speechSynthesis.getVoices().find(x => x.name === name); if (v) u.voice = v;
    u.rate = 1.05; u.onstart = () => { this.speaking = true; Voice.pauseAlways(true); }; u.onend = u.onerror = () => { this.speaking = false; Voice.pauseAlways(false); };
    speechSynthesis.speak(u);
  },
  stop() { speechSynthesis?.cancel(); this.speaking = false; }
};

// ===== voice: hold right-click to talk, always-on mode, dictation =====
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const Voice = {
  hold: null, always: false, alwaysRec: null, paused: false, stream: null, an: null, raf: 0, level: 0,
  async mic() { // keep one mic stream open after first use for instant starts + level meter
    if (this.stream?.active) return this.stream;
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    try { const ac = new (window.AudioContext || window.webkitAudioContext)(); const src = ac.createMediaStreamSource(this.stream); this.an = ac.createAnalyser(); this.an.fftSize = 512; src.connect(this.an); } catch {}
    return this.stream;
  },
  meter() {
    if (!this.an) return 0; const d = new Uint8Array(this.an.fftSize); this.an.getByteTimeDomainData(d);
    let s = 0; for (const v of d) { const x = (v - 128) / 128; s += x * x; } return Math.sqrt(s / d.length);
  },
  ring(sp, on) {
    const el = $('#voice');
    if (!on) { el.hidden = true; cancelAnimationFrame(this.raf); return; }
    el.hidden = false; el.style.left = sp.x + 'px'; el.style.top = sp.y + 'px';
    if (!el.firstChild) el.innerHTML = `<svg width="120" height="120" viewBox="-60 -60 120 120"><circle r="22" fill="var(--ai)" opacity=".18"/><circle id="vlev" r="22" fill="none" stroke="var(--ai)" stroke-width="2.5"/><circle id="vspin" r="30" fill="none" stroke="var(--ai)" stroke-width="2" stroke-dasharray="20 168" stroke-linecap="round" opacity=".7"/><g fill="var(--ai)">${[-8, -4, 0, 4, 8].map((x, i) => `<rect class="vb" x="${x - 1.2}" y="-3" width="2.4" height="6" rx="1.2"/>`).join('')}</g></svg>`;
    const loop = () => {
      const lv = this.meter(); this.level = lerp(this.level, lv, .35);
      const r = 22 + Math.min(18, this.level * 160); $('#vlev').setAttribute('r', r.toFixed(1));
      $('#vspin').setAttribute('transform', `rotate(${(performance.now() / 4) % 360})`);
      $$('.vb').forEach((b, i) => { const h = 6 + Math.min(22, this.level * 220 * (.6 + .4 * Math.sin(performance.now() / 90 + i * 1.7))); b.setAttribute('height', h.toFixed(1)); b.setAttribute('y', (-h / 2).toFixed(1)); });
      this.raf = requestAnimationFrame(loop);
    };
    cancelAnimationFrame(this.raf); loop();
  },
  caption(text, sp) {
    const el = $('#vtext'); if (!text) { el.hidden = true; return; }
    el.innerHTML = text; el.hidden = false;
    const p = sp || { x: innerWidth / 2, y: innerHeight - 150 };
    el.style.left = clamp(p.x + 34, 8, innerWidth - 400) + 'px'; el.style.top = clamp(p.y - 14, 8, innerHeight - 60) + 'px';
  },
  // a capture session: Web Speech when present, else record and transcribe with fal
  capture(onText) {
    const lang = Settings.get('lang') || navigator.language || 'en-US';
    const ses = { final: '', interim: '', ended: false, done: null };
    ses.finished = new Promise(r => ses.done = r);
    if (SR) {
      const r = new SR(); r.lang = lang; r.interimResults = true; r.continuous = true; r.maxAlternatives = 1;
      r.onresult = e => { let f = '', i = ''; for (const res of e.results) (res.isFinal ? (f += res[0].transcript) : (i += res[0].transcript)); ses.final = f; ses.interim = i; onText?.(f, i); };
      r.onerror = e => { ses.err = e.error; if (e.error === 'not-allowed') UI.toast('Microphone blocked by the browser', true); };
      r.onend = () => { ses.ended = true; ses.done(); };
      try { r.start(); } catch { ses.ended = true; ses.done(); }
      ses.stop = () => { try { r.stop(); } catch {} setTimeout(() => ses.done(), 1600); };
      ses.abort = () => { try { r.abort(); } catch {} ses.done(); };
      ses.text = async () => { await ses.finished; return (ses.final + ' ' + ses.interim).trim(); };
    } else {
      let rec, chunks = [];
      this.mic().then(st => { rec = new MediaRecorder(st); rec.ondataavailable = e => chunks.push(e.data); rec.start(); onText?.('', '…'); }).catch(() => UI.toast('Microphone blocked', true));
      ses.stop = () => { try { rec?.stop(); } catch {} };
      ses.abort = () => { try { rec?.stop(); } catch {} chunks = []; ses.done(); };
      ses.text = async () => {
        if (!rec) return ''; await new Promise(r => { if (rec.state === 'inactive') r(); else rec.onstop = r; });
        if (!chunks.length || !Settings.get('falKey')) { if (!Settings.get('falKey')) UI.toast('This browser has no speech engine; add a fal.ai key for transcription', true); return ''; }
        UI.status('Transcribing');
        try { const out = await Fal.run(Settings.fal('stt'), { audio_url: await blobToDataURL(new Blob(chunks, { type: rec.mimeType })) }); return (out.text || out.chunks?.map(c => c.text).join(' ') || '').trim(); }
        catch { return ''; } finally { UI.status(''); }
      };
    }
    return ses;
  },
  // --- hold to talk (right button, or gesture pinch-hold) ---
  rightDown(e, sp, wp) { this.startAt(sp, wp, 'mouse'); },
  startAt(sp, wp, src) {
    if (this.hold) this.hold.ses.abort();
    TTS.stop();
    const h = this.hold = { sp, wp, t: performance.now(), path: [wp], src, gaze: Vision.gazeWorld?.(), spEnd: sp };
    this.mic().catch(() => {});
    h.ses = this.capture((f, i) => { this.caption(`${esc(f)}<i>${esc(i)}</i>`, h.spEnd); });
    this.ring(sp, true);
    R.dirty();
  },
  onMove(sp, wp) { const h = this.hold; if (!h) return; h.spEnd = sp; h.path.push(wp); $('#voice').style.left = sp.x + 'px'; $('#voice').style.top = sp.y + 'px'; R.dirty(); },
  rightUp(e, sp, wp) { this.endHold(wp, true); },
  async endHold(wp, allowMenu) {
    const h = this.hold; if (!h) return; this.hold = null; this.ring(null, false);
    const quick = performance.now() - h.t < 280;
    if (quick && allowMenu && !h.ses.final && !h.ses.interim) { h.ses.abort(); this.caption(''); R.dirty(); UI.ctx(R.toScreen(h.wp), h.wp); return; }
    h.ses.stop(); const text = await h.ses.text(); this.caption(''); R.dirty();
    if (!text) { if (!quick) UI.toast("Didn't catch that"); return; }
    AI.ask(text, { point: h.wp, endPoint: wp || h.path[h.path.length - 1], gaze: h.gaze, voice: true });
  },
  cancelHold() { if (!this.hold) return; this.hold.ses.abort(); this.hold = null; this.ring(null, false); this.caption(''); R.dirty(); },
  drawTrail(ctx) {
    const h = Voice.hold; if (!h || h.path.length < 2) return;
    ctx.save(); ctx.strokeStyle = 'rgba(224,122,85,.75)'; ctx.lineWidth = 2; ctx.setLineDash([5, 6]); ctx.beginPath();
    h.path.forEach((p, i) => { const s = R.toScreen(p); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); }); ctx.stroke(); ctx.restore();
  },
  // --- always-on ---
  toggleAlways() {
    if (!SR) { UI.toast('Always-on voice needs Chrome, Edge or Safari', true); return; }
    this.always = !this.always; $('#bmic')?.classList.toggle('on', this.always);
    if (this.always) { this.mic().catch(() => {}); this.startAlways(); UI.toast('Listening · just talk'); } else { this.alwaysRec?.abort(); this.alwaysRec = null; this.caption(''); }
  },
  pauseAlways(p) { this.paused = p; if (p) { try { this.alwaysRec?.abort(); } catch {} } else if (this.always && !this.alwaysRec) setTimeout(() => this.startAlways(), 250); },
  startAlways() {
    if (!this.always || this.paused || this.alwaysRec) return;
    const r = this.alwaysRec = new SR(); r.lang = Settings.get('lang') || navigator.language || 'en-US'; r.interimResults = true; r.continuous = true;
    r.onresult = e => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) { this.heard(res[0].transcript.trim()); } else interim += res[0].transcript;
      }
      this.caption(interim ? `<i>${esc(interim)}</i>` : '', null);
    };
    r.onerror = e => { if (e.error === 'not-allowed') { this.always = false; $('#bmic')?.classList.remove('on'); UI.toast('Microphone blocked by the browser', true); } };
    r.onend = () => { this.alwaysRec = null; if (this.always && !this.paused) setTimeout(() => this.startAlways(), 200); };
    try { r.start(); } catch { this.alwaysRec = null; }
  },
  heard(t) {
    if (!t || t.length < 2) return;
    const wake = (Settings.get('wake') || '').trim().toLowerCase();
    if (wake) { const i = t.toLowerCase().indexOf(wake); if (i < 0) return; t = t.slice(i + wake.length).replace(/^[\s,.:!?]+/, ''); if (!t) return; }
    if (/^(stop|cancel|never ?mind)\.?$/i.test(t)) { AI.stop(); TTS.stop(); return; }
    if (/^undo\.?$/i.test(t)) { H.undo(); return; } if (/^redo\.?$/i.test(t)) { H.redo(); return; }
    this.caption(`${esc(t)}`, null); setTimeout(() => this.caption(''), 1500);
    const point = Vision.gazeWorld?.() || Tools.wmouse;
    AI.ask(t, { point, gaze: Vision.gazeWorld?.(), voice: true });
  },
  // --- dictate into a text field ---
  dictateInto(el) {
    if (this._dict) { this._dict.stop(); return; }
    const base = el.value ? el.value.trimEnd() + ' ' : '';
    $('#aimic')?.classList.add('on');
    const ses = this._dict = this.capture((f, i) => { el.value = base + f + i; AI.autosize?.(); });
    ses.text().then(t => { el.value = (base + t).trim(); this._dict = null; $('#aimic')?.classList.remove('on'); el.focus(); });
    setTimeout(() => ses.stop?.(), 30000);
  }
};
R.overlays.push(ctx => AI.drawFlash(ctx), ctx => Voice.drawTrail(ctx));
