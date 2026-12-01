// ===== generation quality: Fast / Standard / Best, plus a per-task model pick =====
const FAL_TASKS = [['gen', 'Generate'], ['edit', 'Edit'], ['vary', 'Variations'], ['i2v', 'Animate'], ['t2v', 'Text to video'], ['v2v', 'Video edit'], ['kf', 'Start and end frame'], ['up', 'Upscale'], ['fill', 'Fill and expand'], ['cut', 'Cut out'], ['live', 'Live render'], ['stt', 'Speech to text']];
const FAL_KNOWN = {
  gen: ['fal-ai/flux-2/klein/4b', 'fal-ai/flux/schnell', 'google/nano-banana-2.1', 'fal-ai/nano-banana-2', 'fal-ai/nano-banana-pro', 'openai/gpt-image-2.5/sunburst/text-to-image', 'openai/gpt-image-2'],
  edit: ['fal-ai/flux-2-pro/edit', 'fal-ai/flux-pro/kontext', 'google/nano-banana-2.1/edit', 'fal-ai/nano-banana-2/edit', 'fal-ai/nano-banana-pro/edit', 'openai/gpt-image-2.5/sunburst/edit', 'openai/gpt-image-2/edit'],
  vary: ['fal-ai/flux/dev/redux', 'google/nano-banana-2.1/edit', 'openai/gpt-image-2.5/sunburst/edit'],
  i2v: ['bytedance/seedance-2.0/fast/image-to-video', 'bytedance/seedance-2.0/image-to-video', 'bytedance/seedance-2.5/image-to-video', 'fal-ai/kling-video/o3/pro/image-to-video', 'fal-ai/kling-video/v2.1/standard/image-to-video', 'fal-ai/kling-video/v3/pro/image-to-video', 'kling/v4/image-to-video'],
  v2v: ['fal-ai/kling-video/o3/pro/video-to-video/edit', 'alibaba/happy-horse/video-edit', 'xai/grok-imagine-video/edit-video'],
  kf: ['fal-ai/kling-video/o3/pro/image-to-video', 'bytedance/seedance-2.5/image-to-video'],
  t2v: ['bytedance/seedance-2.0/fast/text-to-video', 'fal-ai/kling-video/v3/pro/text-to-video'],
  up: ['fal-ai/clarity-upscaler'], fill: ['fal-ai/flux-pro/v1/fill'], cut: ['fal-ai/birefnet/v2'], live: ['fal-ai/fast-lightning-sdxl/image-to-image'], stt: ['fal-ai/wizper']
};
// models whose inputs Fal.build already knows; anything else found by search is mapped from its schema
const FAL_FAMILY = /nano-banana|gpt-image|redux|seedream|qwen-image|flux|seedance|kling|happy-horse|grok-imagine|birefnet|clarity|wizper|sdxl|ffmpeg|workflow-utilities/;
const FAL_ENDFRAME = /o3\/pro\/image-to-video|seedance-2\.5|end_image|replicate:/;
const FAL_MERGE = 'fal-ai/ffmpeg-api/merge-videos';
const TIER_NAMES = { fast: 'Fast', standard: 'Standard', best: 'Best' };
const Tiers = {
  // three bars, filled up to the tier
  icon(t = Settings.tier()) { const n = { fast: 1, standard: 2, best: 3 }[t]; return `<svg viewBox="0 0 24 24">${[0, 1, 2].map(i => `<rect x="${5 + i * 5.5}" y="${15 - i * 4}" width="3.5" height="${5 + i * 4}" rx="1" ${i < n ? 'fill="currentColor"' : ''} stroke-width="1.4"/>`).join('')}</svg>`; },
  seg(id) { const t = Settings.tier(); return `<div class="seg tierseg" id="${id || ''}">${Object.keys(TIER_NAMES).map(k => `<button data-tier="${k}" class="${t === k ? 'on' : ''}">${this.icon(k)}<span>${TIER_NAMES[k]}</span></button>`).join('')}</div>`; },
  bind(root) { root.querySelectorAll('[data-tier]').forEach(b => b.onclick = e => { e.preventDefault(); this.set(b.dataset.tier); root.querySelectorAll('[data-tier]').forEach(x => x.classList.toggle('on', x.dataset.tier === b.dataset.tier)); }); },
  set(t) { if (!FAL_TIERS[t]) return; LS.set('tier', t); const b = $('#ttier'); if (b) b.innerHTML = this.icon(); },
  pop() {
    const p = $('#tierpop'); if (!p.hidden) { p.hidden = true; return; }
    p.innerHTML = this.seg() + `<button class="btn" id="tmodels">Models</button>`;
    this.bind(p); $('#tmodels').onclick = () => { p.hidden = true; this.models(); };
    p.hidden = false;
    const b = $('#ttier').getBoundingClientRect(), r = p.getBoundingClientRect();
    Object.assign(p.style, { left: clamp(b.left + b.width / 2 - r.width / 2, 8, innerWidth - r.width - 8) + 'px', top: b.top - r.height - 10 + 'px' });
    const off = e => { if (!e.target.closest('#tierpop,#ttier')) { p.hidden = true; removeEventListener('pointerdown', off, true); } };
    addEventListener('pointerdown', off, true);
  },
  // one row per task: follow the tier, or pin a model
  models() {
    const picks = Settings.picks(), short = m => m.startsWith('replicate:') ? 'Replicate · ' + m.slice(10) : m.replace(/^(fal-ai|bytedance|openai|google|alibaba|xai)\//, '');
    const row = ([k, name]) => {
      const cur = picks[k] || '', opts = [...new Set([...FAL_KNOWN[k] || [], cur].filter(Boolean))];
      const tierModel = FAL_TIERS[Settings.tier()][k] || FAL_DEFAULTS[k];
      return `<div class="fld mrow"><label>${name}</label><select data-m="${k}"><option value="">${esc(short(tierModel))}${FAL_TIERS.fast[k] ? ' (tier)' : ''}</option>${opts.map(m => `<option value="${esc(m)}" ${cur === m ? 'selected' : ''}>${esc(short(m))}</option>`).join('')}<option value="*">Search…</option></select></div>`;
    };
    UI.modal(`<h2>Models</h2>${this.seg('mtier')}<div class="mgrid">${FAL_TASKS.map(row).join('')}</div><div class="btns"><button class="btn" id="mreset">Reset</button><button class="btn pri" id="mdone">Done</button></div>`, c => {
      this.bind(c);
      c.querySelectorAll('[data-tier]').forEach(b => { const f = b.onclick; b.onclick = e => { f(e); this.save(c); this.models(); }; });
      c.querySelectorAll('[data-m]').forEach(el => el.onchange = async () => {
        if (el.value !== '*') return;
        this.save(c); ModelSearch.open(el.dataset.m, () => this.models());
      });
      $('#mreset', c).onclick = () => { LS.set('falPick', {}); this.models(); };
      $('#mdone', c).onclick = () => { this.save(c); UI.closeModal(); };
    });
  },
  save(c) { const p = {}; c.querySelectorAll('[data-m]').forEach(el => { if (el.value && el.value !== '*') p[el.dataset.m] = el.value; }); LS.set('falPick', p); }
};

// fal model families take different inputs; build them from one description of the job
Object.assign(Fal, {
  ar(w, h) { const opts = ['21:9', '16:9', '3:2', '4:3', '5:4', '1:1', '4:5', '3:4', '2:3', '9:16'], r = Math.log(w / h); return opts.reduce((b, o) => { const [a, c] = o.split(':'); return Math.abs(Math.log(a / c) - r) < Math.abs(Math.log(b.split(':')[0] / b.split(':')[1]) - r) ? o : b; }, '1:1'); },
  gptSize(w, h, best) { const P = best ? 2359296 : 1048576, r = clamp(w / h, 1 / 3, 3); const W = Math.round(Math.sqrt(P * r) / 16) * 16, H = Math.round(Math.sqrt(P / r) / 16) * 16; return { width: W, height: H }; },
  build(task, m, o) {
    const T = o.tier || Settings.tier(), i = {}, img = o.image, w = o.w || 1024, h = o.h || 1024;
    if (o.prompt) i.prompt = o.prompt;
    if (['gen', 'edit', 'vary'].includes(task)) {
      if (/nano-banana/.test(m)) { if (task === 'gen') i.aspect_ratio = this.ar(w, h); i.resolution = T === 'best' ? '2K' : T === 'fast' && /nano-banana-2(\/|$)/.test(m) ? '0.5K' : '1K'; i.num_images = 1; if (img) i.image_urls = [img]; }
      else if (/gpt-image/.test(m)) { if (task === 'gen') i.image_size = this.gptSize(w, h, T === 'best'); i.quality = T === 'best' ? 'high' : T === 'fast' ? 'low' : 'medium'; i.num_images = 1; if (img) i.image_urls = [img]; }
      else if (/redux/.test(m)) { delete i.prompt; i.image_url = img; i.image_size = sz64(w, h); i.num_images = 1; }
      else if (/seedream|qwen-image-edit|flux-2|image_urls/.test(m)) { if (img) i.image_urls = [img]; if (task === 'gen') i.image_size = sz64(w, h); }
      else { if (img) i.image_url = img; if (task === 'gen') { i.image_size = sz64(w, h); i.num_images = 1; i.enable_safety_checker = true; } }
      if (task === 'vary' && !/redux/.test(m)) i.prompt = 'A fresh variation of this image: same subject, style and palette, with a different composition and details.';
    } else if (task === 'v2v') {
      const ref = img;
      i.video_url = o.video;
      if (/kling/.test(m)) { i.prompt = ref ? `Edit @Video1 so every frame matches the look of @Image1. ${o.prompt || ''} Keep the motion, timing and camera of @Video1 exactly.` : o.prompt; if (ref) i.image_urls = [ref]; i.keep_audio = true; }
      else if (/happy-horse/.test(m)) { if (ref) { i.reference_image_urls = [ref]; i.prompt = `Match the look of @Image1. ${o.prompt || ''}`; } i.resolution = T === 'best' ? '1080p' : '720p'; }
      else if (/grok/.test(m)) i.resolution = '720p';
      else if (ref) i.image_url = ref;
    } else if (task === 'kf' || task === 'i2v' || task === 't2v') {
      const var_ = w >= h ? '16:9' : '9:16', sec = Math.round(o.seconds || 5);
      const end = task === 'kf' ? o.end : null;
      if (/kling-video\/o3/.test(m)) { if (img) i.image_url = img; if (end) i.end_image_url = end; i.duration = String(clamp(sec, 3, 15)); i.generate_audio = false; if (task === 't2v') i.aspect_ratio = var_; }
      else if (/seedance-2\.5/.test(m)) { if (img) i.image_url = img; if (end) i.end_image_url = end; i.duration = String(clamp(sec, 4, 30)); i.resolution = T === 'best' ? '1080p' : '720p'; i.generate_audio = false; if (task === 't2v') i.aspect_ratio = var_; }
      else if (/seedance/.test(m)) { if (img) i.image_url = img; if (end) i.end_image_url = end; i.resolution = /fast/.test(m) ? (T === 'fast' ? '480p' : '720p') : '1080p'; i.duration = sec > 7 ? '10' : '5'; i.generate_audio = false; if (task === 't2v') i.aspect_ratio = var_; }
      else if (/kling/.test(m)) { if (img) { if (/v3|kling\/v4/.test(m)) i.start_image_url = img; else i.image_url = img; } if (end) i.end_image_url = end; i.duration = sec > 7 ? '10' : '5'; if (task === 't2v') i.aspect_ratio = var_; }
      else { if (img) i.image_url = img; if (end) i.end_image_url = end; if (task === 't2v') i.aspect_ratio = var_; }
    } else { if (img) i.image_url = img; }
    return i;
  },
  // run a task with the chosen model; on a schema mismatch, retry once with the bare minimum
  async go(task, o, opts) {
    const m = o.model || Settings.fal(task);
    if (m.startsWith('replicate:')) return Rep.go(task, m.slice(10), o, opts);
    const sc = !FAL_FAMILY.test(m) && ModelSchema.get(m);
    try { return await this.run(m, sc ? mapInput(sc, task, o) : this.build(task, m, o), opts); }
    catch (e) {
      if (e?.status === 404 && FAL_DEFAULTS[task] && m !== FAL_DEFAULTS[task]) { UI.toast(`${m.split('/').slice(-2).join('/')} isn't on fal.ai, used the default`, true); return this.go(task, { ...o, model: FAL_DEFAULTS[task] }, opts); }
      if (e?.status !== 422) throw e;
      const min = {}; if (o.prompt || task === 'vary') min.prompt = this.build(task, m, o).prompt || o.prompt;
      if (o.image) { if (/image_urls|nano-banana|gpt-image/.test(JSON.stringify(e.message)) || /nano-banana|gpt-image/.test(m)) min.image_urls = [o.image]; else min.image_url = o.image; }
      if (o.video) min.video_url = o.video; if (o.end) min.end_image_url = o.end;
      return this.run(m, min, opts);
    }
  }
});

// ===== a vision model looks at an image and suggests how to animate it =====
const Motion = {
  cache: new Map(),
  async ideas(s, signal) {
    const key = s.asset; if (this.cache.has(key)) return this.cache.get(key);
    const img = shapeImageData(s, 768).url;
    const txt = await Claude.text(`This image will be turned into a 5-second video clip. Suggest how it should move.
Return only JSON: {"prompt": "...", "ideas": [{"label": "...", "prompt": "..."}]}
- prompt: the single best motion prompt for this exact image, one or two sentences: what moves, how, and the camera.
- ideas: 4 other directions, each label one or two words (e.g. "Slow zoom", "Wind", "Rain", "Comes alive"), each with its own full motion prompt.
Refer to what is actually in the image.`, { model: 'claude-haiku-5-5', effort: 'low', maxTokens: 900, images: [img], signal });
    const m = txt.match(/\{[\s\S]*\}/); if (!m) throw new Error('no ideas');
    const j = JSON.parse(m[0]);
    const out = { prompt: String(j.prompt || '').trim(), ideas: (j.ideas || []).filter(x => x?.label && x?.prompt).slice(0, 5).map(x => ({ label: String(x.label).split(/\s+/).slice(0, 2).join(' '), prompt: String(x.prompt) })) };
    if (out.prompt) this.cache.set(key, out); return out;
  }
};
